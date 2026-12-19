import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ArchiveManager } from '../src/main/formats/archiveManager';
import { shutdownRarEngine } from '../src/main/formats/unrarEngine';

const FIXTURES = path.resolve(__dirname, 'fixtures');

afterAll(async () => {
  await shutdownRarEngine();
});

describe('CBR (RAR) engine on a worker thread', () => {
  it('rejects password-protected CBRs with a clear message', async () => {
    const mgr = new ArchiveManager();
    // Data-only encryption: the file list is readable, the pages are not.
    const dataOnly = await mgr.openPaths([path.join(FIXTURES, 'sample_encrypted_data.cbr')]).catch((e) => e);
    expect(String(dataOnly)).toMatch(/encrypted/i);
    // Encrypted headers: not even the file list is readable.
    const headers = await mgr.openPaths([path.join(FIXTURES, 'sample_encrypted_headers.cbr')]).catch((e) => e);
    expect(String(headers)).toMatch(/password-protected|encrypted/i);
  });

  it('reports a truncated CBR as damaged instead of crashing', async () => {
    const mgr = new ArchiveManager();
    let message = '';
    try {
      const res = await mgr.openPaths([path.join(FIXTURES, 'sample_truncated.cbr')]);
      // Some truncated archives still list; the missing pages must then fail cleanly.
      const provider = mgr.getSession(res.sessionId)!;
      for (let i = 0; i < res.totalPages; i++) {
        await provider.getPageBuffer(i);
      }
    } catch (err) {
      message = String(err);
    }
    expect(message).toMatch(/damaged|incomplete|not a valid|failed to read/i);
    await mgr.closeAllSessions();
  });

  it('keeps serving pages after a failed archive (engine recovers)', async () => {
    const mgr = new ArchiveManager();
    await mgr.openPaths([path.join(FIXTURES, 'sample_encrypted_headers.cbr')]).catch(() => undefined);
    const res = await mgr.openPaths([path.join(FIXTURES, 'sample_solid.cbr')]);
    const buf = await mgr.getSession(res.sessionId)!.getPageBuffer(5);
    expect(buf.byteLength).toBeGreaterThan(1000);
    await mgr.closeAllSessions();
  });
});
