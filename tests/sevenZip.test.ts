import crypto, { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ArchiveManager } from '../src/main/formats/archiveManager';
import { run7z, shutdown7zEngine } from '../src/main/formats/sevenZipEngine';
import { parse7zTechnicalList } from '../src/main/formats/sevenZipProvider';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const SevenZip = require('7z-wasm/7zz.umd.js');

const RAW_PAGES = path.resolve(__dirname, 'fixtures', '_raw_pages');
const PAGE_JPG = fs.readFileSync(path.join(RAW_PAGES, 'ch1', 'page1.jpg'));
const PAGE_PNG = fs.readFileSync(path.join(RAW_PAGES, 'ch1', 'page2.png'));

let workDir: string;

function sha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function snapshotDir(dir: string): string[] {
  return fs
    .readdirSync(dir)
    .sort()
    .map((name) => {
      const full = path.join(dir, name);
      const st = fs.statSync(full);
      return `${name}:${st.size}:${st.mtimeMs}:${st.isFile() ? sha256(fs.readFileSync(full)) : 'dir'}`;
    });
}

/** Builds an archive with the real 7-Zip engine from files written into a scratch folder. */
async function build7z(
  name: string,
  files: Record<string, Buffer>,
  extraArgs: string[] = []
): Promise<string> {
  const srcDir = fs.mkdtempSync(path.join(workDir, 'src-'));
  for (const [rel, data] of Object.entries(files)) {
    const target = path.join(srcDir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  const res = await run7z({
    args: ['a', '-t7z', ...extraArgs, `/w/${name}`, '/s/*'],
    readOnlyMounts: [{ hostDir: srcDir, mountPoint: '/s' }],
    writableMounts: [{ hostDir: workDir, mountPoint: '/w' }],
  });
  expect(res.code, res.stderr).toBe(0);
  return path.join(workDir, name);
}

/** Uses the WASM module directly (in-memory FS) to craft an archive containing a symlink. */
async function buildSymlink7z(name: string): Promise<string> {
  const m = await SevenZip({ print: () => {}, printErr: () => {}, stdin: () => null, quit: () => {} });
  m.FS.mkdir('/h');
  m.FS.mount(m.NODEFS, { root: workDir }, '/h');
  m.FS.mkdir('/src');
  m.FS.writeFile('/src/page1.jpg', new Uint8Array(PAGE_JPG));
  m.FS.symlink('../../../../outside.jpg', '/src/page2.jpg');
  m.callMain(['a', '-snl', '-t7z', `/h/${name}`, '/src/*']);
  return path.join(workDir, name);
}

beforeAll(() => {
  workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comix-7z-test-'));
});

afterAll(async () => {
  await shutdown7zEngine();
  fs.rmSync(workDir, { recursive: true, force: true });
});

describe('Sandboxed 7-Zip engine (7z-wasm)', () => {
  it('reports its 7-Zip version and runs without spawning a process', async () => {
    const res = await run7z({ args: ['i'] });
    expect(res.code).toBe(0);
    expect(res.stdout).toMatch(/7-Zip \(z\) 24\.09/);
  });

  it('refuses every write into a read-only mount (the comic folder)', async () => {
    const roDir = fs.mkdtempSync(path.join(workDir, 'ro-'));
    fs.writeFileSync(path.join(roDir, 'original.jpg'), PAGE_JPG);
    const before = snapshotDir(roDir);

    const create = await run7z({
      args: ['a', '-t7z', '/in/new.7z', '/in/original.jpg'],
      readOnlyMounts: [{ hostDir: roDir, mountPoint: '/in' }],
    });
    expect(create.code).not.toBe(0);

    const archive = await build7z('ro-source.cb7', { 'p1.jpg': PAGE_JPG });
    fs.copyFileSync(archive, path.join(roDir, 'comic.cb7'));
    const beforeExtract = snapshotDir(roDir);
    const extractIntoSource = await run7z({
      args: ['x', '-t7z', '-y', '-o/in', '/in/comic.cb7'],
      readOnlyMounts: [{ hostDir: roDir, mountPoint: '/in' }],
    });
    expect(extractIntoSource.code).not.toBe(0);
    expect(snapshotDir(roDir)).toEqual(beforeExtract);
    expect(before.length + 1).toBe(beforeExtract.length);
    expect(fs.existsSync(path.join(roDir, 'new.7z'))).toBe(false);
    expect(fs.existsSync(path.join(roDir, 'p1.jpg'))).toBe(false);
  });

  it('stops binary output as soon as it exceeds the configured size limit', async () => {
    const srcDir = fs.mkdtempSync(path.join(workDir, 'bomb-'));
    fs.writeFileSync(path.join(srcDir, 'zeros.bin'), Buffer.alloc(512 * 1024));
    const made = await run7z({
      args: ['a', '-tbzip2', '/w/zeros.bz2', '/w/zeros.bin'],
      writableMounts: [{ hostDir: srcDir, mountPoint: '/w' }],
    });
    expect(made.code).toBe(0);
    const outFile = path.join(srcDir, 'out.bin');
    const res = await run7z({
      args: ['x', '-tbzip2', '-so', '/in/zeros.bz2'],
      readOnlyMounts: [{ hostDir: srcDir, mountPoint: '/in' }],
      stdoutFile: outFile,
      stdoutMaxBytes: 4096,
    });
    expect(res.stdoutLimitExceeded).toBe(true);
    expect(res.code).not.toBe(0);
    expect(fs.statSync(outFile).size).toBeLessThanOrEqual(4096 + 1024 * 1024);
  });

  it('terminates a job that exceeds its timeout and recovers for the next job', async () => {
    // Maximum compression of 24 MB of noise takes seconds, so the 50 ms limit always wins.
    // (A quick job with a 1 ms limit is a race that a fast machine can win.)
    const srcDir = fs.mkdtempSync(path.join(workDir, 'slow-'));
    fs.writeFileSync(path.join(srcDir, 'noise.bin'), randomBytes(24 * 1024 * 1024));
    await expect(
      run7z({
        args: ['a', '-t7z', '-mx=9', '/w/noise.7z', '/w/noise.bin'],
        writableMounts: [{ hostDir: srcDir, mountPoint: '/w' }],
        timeoutMs: 50,
      })
    ).rejects.toThrow(/too long/);
    const after = await run7z({ args: ['i'] });
    expect(after.code).toBe(0);
  });
});

describe('CB7 provider on the sandboxed engine', () => {
  it('opens a solid CB7 with Unicode, nested names and reads byte-identical pages', async () => {
    const archive = await build7z('unicode-solid.cb7', {
      '第1話/ページ01.jpg': PAGE_JPG,
      '第1話/ページ02.png': PAGE_PNG,
      'Ch 2/página 10.jpg': PAGE_JPG,
    }, ['-ms=on']);
    const mgr = new ArchiveManager();
    const res = await mgr.openPaths([archive]);
    expect(res.format).toBe('cb7');
    expect(res.totalPages).toBe(3);
    expect(res.pages.map((p) => p.archivePath)).toEqual([
      'Ch 2/página 10.jpg',
      '第1話/ページ01.jpg',
      '第1話/ページ02.png',
    ]);
    const provider = mgr.getSession(res.sessionId)!;
    expect(sha256(await provider.getPageBuffer(1))).toBe(sha256(PAGE_JPG));
    expect(sha256(await provider.getPageBuffer(2))).toBe(sha256(PAGE_PNG));
    await mgr.closeAllSessions();
  });

  it('skips symlink entries: they are never pages and never extracted', async () => {
    const archive = await buildSymlink7z('symlink.cb7');
    const mgr = new ArchiveManager();
    const res = await mgr.openPaths([archive]);
    expect(res.totalPages).toBe(1);
    expect(res.pages[0].archivePath).toBe('page1.jpg');
    const provider = mgr.getSession(res.sessionId)!;
    expect(sha256(await provider.getPageBuffer(0))).toBe(sha256(PAGE_JPG));
    expect(fs.existsSync(path.join(workDir, '..', 'outside.jpg'))).toBe(false);
    await mgr.closeAllSessions();
  });

  it('uses per-page extraction for large non-solid CB7s', async () => {
    const files: Record<string, Buffer> = {};
    for (let i = 1; i <= 160; i++) {
      files[`p${String(i).padStart(3, '0')}.png`] = PAGE_PNG;
    }
    const archive = await build7z('big-nonsolid.cb7', files, ['-ms=off']);
    const mgr = new ArchiveManager();
    const res = await mgr.openPaths([archive]);
    expect(res.totalPages).toBe(160);
    const provider = mgr.getSession(res.sessionId)!;
    expect(sha256(await provider.getPageBuffer(159))).toBe(sha256(PAGE_PNG));
    await mgr.closeAllSessions();
  });

  it('never modifies the folder containing the comic', async () => {
    const comicDir = fs.mkdtempSync(path.join(workDir, 'library-'));
    const archive = await build7z('library.cb7', { 'a.jpg': PAGE_JPG, 'b.png': PAGE_PNG });
    const target = path.join(comicDir, 'My Comic #1.cb7');
    fs.copyFileSync(archive, target);
    fs.writeFileSync(path.join(comicDir, 'notes.txt'), 'keep me');
    const before = snapshotDir(comicDir);

    const mgr = new ArchiveManager();
    const res = await mgr.openPaths([target]);
    const provider = mgr.getSession(res.sessionId)!;
    await provider.getPageBuffer(0);
    await provider.getPageBuffer(1);
    await mgr.closeAllSessions();

    expect(snapshotDir(comicDir)).toEqual(before);
  });

  it('rejects encrypted CB7 archives with a clear message', async () => {
    const plain = await build7z('enc-data.cb7', { 'p1.jpg': PAGE_JPG }, ['-psecret']);
    const hidden = await build7z('enc-headers.cb7', { 'p1.jpg': PAGE_JPG }, ['-psecret', '-mhe=on']);
    const mgr = new ArchiveManager();
    await expect(mgr.openPaths([plain])).rejects.toThrow(/encrypted/i);
    await expect(mgr.openPaths([hidden])).rejects.toThrow(/password-protected or encrypted/i);
  });

  it('rejects truncated and fake CB7 files with a clear message', async () => {
    const good = await build7z('to-truncate.cb7', { 'p1.jpg': PAGE_JPG, 'p2.png': PAGE_PNG });
    const truncated = path.join(workDir, 'truncated.cb7');
    const bytes = fs.readFileSync(good);
    fs.writeFileSync(truncated, bytes.subarray(0, Math.floor(bytes.length / 2)));
    const fake = path.join(workDir, 'fake.cb7');
    fs.writeFileSync(fake, Buffer.from('this is not an archive at all'));

    const mgr = new ArchiveManager();
    await expect(mgr.openPaths([truncated])).rejects.toThrow(/damaged|not a valid/i);
    await expect(mgr.openPaths([fake])).rejects.toThrow(/damaged|not a valid/i);
  });

  it('parses listings defensively and enforces page and size limits', () => {
    const listing = [
      'Path = x.cb7',
      'Type = 7z',
      'Solid = +',
      '',
      '----------',
      'Path = a.jpg',
      'Size = 10',
      'Attributes = A -rw-r--r--',
      'Encrypted = -',
      '',
      'Path = link.jpg',
      'Size = 5',
      'Attributes = A lrwxrwxrwx',
      '',
      'Path = ../evil.jpg',
      'Size = 5',
      'Attributes = A',
      '',
      'Path = huge.png',
      'Size = 999999999999',
      'Attributes = A',
      '',
    ].join('\n');
    expect(() => parse7zTechnicalList(listing)).toThrow(/larger than 100 MB/);
    const ok = parse7zTechnicalList(listing.replace('Size = 999999999999', 'Size = 1'));
    expect(ok.isSolid).toBe(true);
    expect(ok.entries.map((e) => e.rawPath)).toEqual(['a.jpg', 'huge.png']);
  });
});

describe('Compressed CBT through the sandboxed engine', () => {
  async function buildTar(): Promise<string> {
    const srcDir = fs.mkdtempSync(path.join(workDir, 'tar-src-'));
    fs.mkdirSync(path.join(srcDir, 'ch1'));
    fs.writeFileSync(path.join(srcDir, 'ch1', 'p1.jpg'), PAGE_JPG);
    fs.writeFileSync(path.join(srcDir, 'ch1', 'p2.png'), PAGE_PNG);
    const res = await run7z({
      args: ['a', '-ttar', '/w/book.tar', '/w/ch1'],
      writableMounts: [{ hostDir: srcDir, mountPoint: '/w' }],
    });
    expect(res.code).toBe(0);
    return srcDir;
  }

  for (const kind of ['bzip2', 'xz'] as const) {
    it(`opens a ${kind}-compressed CBT and reads its pages`, async () => {
      const srcDir = await buildTar();
      const outName = `book-${kind}.cbt`;
      const res = await run7z({
        args: ['a', kind === 'bzip2' ? '-tbzip2' : '-txz', `/w/${outName}`, '/w/book.tar'],
        writableMounts: [{ hostDir: srcDir, mountPoint: '/w' }],
      });
      expect(res.code).toBe(0);
      const mgr = new ArchiveManager();
      const opened = await mgr.openPaths([path.join(srcDir, outName)]);
      expect(opened.format).toBe('cbt');
      expect(opened.totalPages).toBe(2);
      const provider = mgr.getSession(opened.sessionId)!;
      expect(sha256(await provider.getPageBuffer(0))).toBe(sha256(PAGE_JPG));
      expect(sha256(await provider.getPageBuffer(1))).toBe(sha256(PAGE_PNG));
      await mgr.closeAllSessions();
    });
  }
});
