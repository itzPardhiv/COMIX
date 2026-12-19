import path from 'node:path';
import { SerialWorkerHost, toUnpackedPath } from './workerHost';

/**
 * RAR engine: the official UnRAR source compiled to WebAssembly (`node-unrar-js`), run on a
 * worker thread so that extracting a large solid CBR never blocks the app's main process.
 * Only the named entries are extracted, always under COMIX-generated file names.
 */

export interface RarHeaderInfo {
  name: string;
  unpSize: number;
  flags: { encrypted: boolean; solid: boolean; directory: boolean };
}

export interface RarListing {
  arcFlags: { solid: boolean; headerEncrypted: boolean };
  headers: RarHeaderInfo[];
  totalEntries: number;
}

type RarJob =
  | { type: 'list'; filePath: string; maxEntries: number }
  | {
      type: 'extract';
      filePath: string;
      targetPath: string;
      /** archive entry name -> safe file name written into targetPath */
      nameMap: Record<string, string>;
    };

const WORKER_SOURCE = String.raw`
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const fs = require('node:fs');
const unrar = require(workerData.modulePath);
const raw = fs.readFileSync(workerData.wasmPath);
const wasmBinary = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);

parentPort.on('message', async ({ id, job }) => {
  try {
    if (job.type === 'list') {
      const extractor = await unrar.createExtractorFromFile({ wasmBinary, filepath: job.filePath });
      const list = extractor.getFileList();
      const headers = [];
      let totalEntries = 0;
      for (const h of list.fileHeaders) {
        totalEntries += 1;
        if (totalEntries <= job.maxEntries) {
          headers.push({
            name: h.name,
            unpSize: h.unpSize,
            flags: { encrypted: !!h.flags.encrypted, solid: !!h.flags.solid, directory: !!h.flags.directory },
          });
        }
      }
      parentPort.postMessage({
        id,
        ok: true,
        result: {
          arcFlags: { solid: !!list.arcHeader.flags.solid, headerEncrypted: !!list.arcHeader.flags.headerEncrypted },
          headers,
          totalEntries,
        },
      });
      return;
    }
    if (job.type === 'extract') {
      const names = new Map(Object.entries(job.nameMap));
      let unexpected = 0;
      const extractor = await unrar.createExtractorFromFile({
        wasmBinary,
        filepath: job.filePath,
        targetPath: job.targetPath,
        filenameTransform: (name) => names.get(name) || '_unexpected_' + unexpected++ + '.bin',
      });
      const extracted = extractor.extract({
        files: (h) => !h.flags.directory && names.has(h.name),
      });
      // Drain the generator completely so UnRAR closes the archive cleanly.
      for (const _item of extracted.files) {
        // nothing to do
      }
      parentPort.postMessage({ id, ok: true, result: null });
      return;
    }
    throw new Error('Unknown RAR engine job.');
  } catch (e) {
    parentPort.postMessage({
      id,
      ok: false,
      error: { message: String((e && e.message) || e), reason: e && e.reason },
    });
  }
});
`;

function resolveEngineFiles(): { modulePath: string; wasmPath: string } {
  const modulePath = toUnpackedPath(require.resolve('node-unrar-js'));
  const wasmPath = toUnpackedPath(require.resolve('node-unrar-js/dist/js/unrar.wasm'));
  return { modulePath, wasmPath: path.resolve(wasmPath) };
}

const host = new SerialWorkerHost<RarJob, unknown>(WORKER_SOURCE, resolveEngineFiles, 'RAR engine');

export function listRar(filePath: string, maxEntries: number): Promise<RarListing> {
  return host.run({ type: 'list', filePath, maxEntries }, 60_000) as Promise<RarListing>;
}

export async function extractRar(
  filePath: string,
  targetPath: string,
  nameMap: Record<string, string>
): Promise<void> {
  await host.run({ type: 'extract', filePath, targetPath, nameMap }, 5 * 60_000);
}

export function shutdownRarEngine(): Promise<void> {
  return host.shutdown();
}
