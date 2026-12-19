import path from 'node:path';
import { SerialWorkerHost, toUnpackedPath } from './workerHost';

/**
 * Sandboxed 7-Zip engine.
 *
 * 7-Zip 24.09 compiled to WebAssembly (the `7z-wasm` package) runs inside a Node worker
 * thread. No external executable is spawned and no shell is involved. The WASM module can
 * only reach host files through the directories mounted for a job:
 *
 *   - `readOnlyMounts` expose a folder (the comic's own folder) for reading. Every
 *     write-type file-system call under those mount points is refused inside the worker, so
 *     the user's original files cannot be modified even if the archive is hostile.
 *   - `writableMounts` expose COMIX's private per-session temp folder for extracted pages.
 *
 * Every job runs in a fresh WASM instance and has a hard timeout; a job that exceeds it has
 * its worker terminated.
 */

export interface SevenZipMount {
  hostDir: string;
  mountPoint: string;
}

export interface SevenZipJob {
  args: string[];
  readOnlyMounts?: SevenZipMount[];
  writableMounts?: SevenZipMount[];
  /** Stream binary stdout (`-so`) into this host file instead of capturing it as text. */
  stdoutFile?: string;
  /** Abort the job once binary stdout exceeds this many bytes. */
  stdoutMaxBytes?: number;
  timeoutMs?: number;
}

export interface SevenZipResult {
  code: number;
  stdout: string;
  stderr: string;
  stdoutBytes: number;
  stdoutLimitExceeded: boolean;
}

const DEFAULT_TIMEOUT_MS = 3 * 60 * 1000;
const MOUNT_POINT_RE = /^\/[a-z][a-z0-9_]{0,15}$/;

// Runs inside the worker thread. Kept as plain JavaScript source so it works unchanged in the
// packaged app (where the TypeScript sources are not shipped) and under the test runner.
const WORKER_SOURCE = String.raw`
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const fs = require('node:fs');
const SevenZip = require(workerData.modulePath);
const wasmBinary = fs.readFileSync(workerData.wasmPath);

const WRITE_FLAGS = 1 | 2 | 64 | 512 | 1024; // O_WRONLY | O_RDWR | O_CREAT | O_TRUNC | O_APPEND

function isUnder(p, roots) {
  if (typeof p !== 'string') return false;
  return roots.some((root) => p === root || p.startsWith(root + '/'));
}

function guardReadOnly(FS, roots) {
  const deny = () => {
    if (typeof FS.ErrnoError === 'function') throw new FS.ErrnoError(2);
    throw new Error('COMIX: write access to the comic folder is not allowed.');
  };
  const wrap = (name, pathArgs) => {
    const orig = FS[name];
    if (typeof orig !== 'function') return;
    FS[name] = function (...args) {
      for (const i of pathArgs) {
        if (isUnder(args[i], roots)) deny();
      }
      return orig.apply(this, args);
    };
  };
  const origOpen = FS.open;
  FS.open = function (p, flags, mode) {
    if (isUnder(p, roots)) {
      const numeric = typeof flags === 'string' ? (flags === 'r' || flags === 'rs' ? 0 : WRITE_FLAGS) : flags | 0;
      if (numeric & WRITE_FLAGS) deny();
    }
    return origOpen.call(this, p, flags, mode);
  };
  wrap('unlink', [0]);
  wrap('rmdir', [0]);
  wrap('rename', [0, 1]);
  wrap('symlink', [1]);
  wrap('mkdir', [0]);
  wrap('truncate', [0]);
  wrap('utime', [0]);
}

parentPort.on('message', async ({ id, job }) => {
  const out = [];
  const err = [];
  let code = null;
  let fd = null;
  let stdoutBytes = 0;
  let limitExceeded = false;
  const chunk = Buffer.alloc(1024 * 1024);
  let chunkLen = 0;
  const flush = () => {
    if (fd !== null && chunkLen > 0) {
      fs.writeSync(fd, chunk, 0, chunkLen);
      chunkLen = 0;
    }
  };

  try {
    if (job.stdoutFile) {
      fd = fs.openSync(job.stdoutFile, 'wx', 0o600);
    }
    const options = {
      wasmBinary,
      print: (s) => out.push(s),
      printErr: (s) => err.push(s),
      stdin: () => null,
      quit: (c) => {
        code = c;
      },
    };
    if (fd !== null) {
      options.stdout = (byte) => {
        if (byte === null || byte === undefined) return;
        if (limitExceeded) throw new Error('COMIX: output size limit exceeded');
        stdoutBytes += 1;
        if (job.stdoutMaxBytes && stdoutBytes > job.stdoutMaxBytes) {
          limitExceeded = true;
          throw new Error('COMIX: output size limit exceeded');
        }
        chunk[chunkLen++] = byte & 0xff;
        if (chunkLen === chunk.length) flush();
      };
    }
    const m = await SevenZip(options);
    // Permission bits are irrelevant for extracted pages and must never make temp files read-only.
    const noop = () => undefined;
    m.FS.chmod = noop;
    m.FS.lchmod = noop;
    m.FS.fchmod = noop;

    const roRoots = [];
    for (const mt of job.readOnlyMounts || []) {
      m.FS.mkdir(mt.mountPoint);
      m.FS.mount(m.NODEFS, { root: mt.hostDir }, mt.mountPoint);
      roRoots.push(mt.mountPoint);
    }
    for (const mt of job.writableMounts || []) {
      m.FS.mkdir(mt.mountPoint);
      m.FS.mount(m.NODEFS, { root: mt.hostDir }, mt.mountPoint);
    }
    if (roRoots.length) guardReadOnly(m.FS, roRoots);

    try {
      const ret = m.callMain(job.args);
      if (code === null && typeof ret === 'number') code = ret;
    } catch (e) {
      if (code === null) {
        if (e && typeof e.status === 'number') {
          code = e.status;
        } else {
          code = -1;
          err.push(String((e && e.message) || e));
        }
      }
    }
    flush();
  } catch (e) {
    if (code === null || code === 0) code = -1;
    err.push(String((e && e.message) || e));
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
  parentPort.postMessage({
    id,
    ok: true,
    result: {
      code: code === null ? 0 : code,
      stdout: out.join('\n'),
      stderr: err.join('\n'),
      stdoutBytes,
      stdoutLimitExceeded: limitExceeded,
    },
  });
});
`;

function resolveEngineFiles(): { modulePath: string; wasmPath: string } {
  const modulePath = toUnpackedPath(require.resolve('7z-wasm/7zz.umd.js'));
  const wasmPath = path.join(path.dirname(modulePath), '7zz.wasm');
  return { modulePath, wasmPath };
}

const host = new SerialWorkerHost<Omit<SevenZipJob, 'timeoutMs'>, SevenZipResult>(
  WORKER_SOURCE,
  resolveEngineFiles,
  '7-Zip engine'
);

function validateMounts(mounts: SevenZipMount[] | undefined): void {
  for (const m of mounts ?? []) {
    if (!MOUNT_POINT_RE.test(m.mountPoint) || !path.isAbsolute(m.hostDir)) {
      throw new Error('Invalid archive engine mount.');
    }
  }
}

/** Runs one 7-Zip command. Jobs are serialized: one archive operation at a time. */
export async function run7z(job: SevenZipJob): Promise<SevenZipResult> {
  validateMounts(job.readOnlyMounts);
  validateMounts(job.writableMounts);
  return host.run(
    {
      args: job.args,
      readOnlyMounts: job.readOnlyMounts ?? [],
      writableMounts: job.writableMounts ?? [],
      stdoutFile: job.stdoutFile,
      stdoutMaxBytes: job.stdoutMaxBytes,
    },
    job.timeoutMs ?? DEFAULT_TIMEOUT_MS
  );
}

export function shutdown7zEngine(): Promise<void> {
  return host.shutdown();
}

/** Converts a host path into the in-sandbox path of a file inside a mounted folder. */
export function sandboxPath(mountPoint: string, fileName: string): string {
  if (fileName.includes('/') || fileName.includes('\\') || fileName === '..' || fileName === '.') {
    throw new Error('Invalid sandbox file name.');
  }
  return `${mountPoint}/${fileName}`;
}
