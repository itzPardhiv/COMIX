import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import tar from 'tar-stream';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ArchiveManager } from '../src/main/formats/archiveManager';
import { decodeXmlEntities, parseComicInfoXml } from '../src/main/formats/comicInfoParser';
import { ARCHIVE_LIMITS, resolveSafeChildPath, streamToBuffer } from '../src/main/formats/helpers';
import { isComicImageEntry, isSafeArchivePath } from '../src/main/formats/naturalSort';
import {
  isAllowedAppOrigin,
  isBlockedOutboundUrl,
  validateFilePathArg,
  validateOpenPathsArg,
  validateProgressPayload,
  validateSaveCoverArgs,
  validateSessionId,
} from '../src/main/security/ipcValidation';
import { ProgressStore } from '../src/main/storage/progressStore';

/**
 * Minimal hand-crafted ZIP builder supporting raw entry paths, Unix symlink mode bits,
 * and genuine DEFLATE (method 8) payloads for adversarial archive testing.
 */
function buildRawZip(
  entries: Array<{ name: string; data: Buffer; externalAttr?: number; deflate?: boolean }>
): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf-8');
    const method = e.deflate ? 8 : 0;
    const compressed = e.deflate ? zlib.deflateRawSync(e.data) : e.data;
    const uncompSize = e.data.byteLength;
    const crc = zlib.crc32(e.data) >>> 0;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compressed.byteLength, 18);
    lfh.writeUInt32LE(uncompSize, 22);
    lfh.writeUInt16LE(nameBuf.byteLength, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, compressed);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(0x031e, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(compressed.byteLength, 20);
    cdh.writeUInt32LE(uncompSize, 24);
    cdh.writeUInt16LE(nameBuf.byteLength, 28);
    cdh.writeUInt32LE(e.externalAttr ?? 0, 38);
    cdh.writeUInt32LE(offset, 42);

    centralParts.push(cdh, nameBuf);
    offset += lfh.byteLength + nameBuf.byteLength + compressed.byteLength;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.byteLength, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

describe('COMIX Security: Path Traversal, ZIP-Slip, Symlinks & Bombs', () => {
  let tmpDir: string;
  let manager: ArchiveManager;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comix-sec-test-'));
    const store = new ProgressStore(path.join(tmpDir, 'progress.json'));
    manager = new ArchiveManager(store);
  });

  afterAll(async () => {
    await manager.closeAllSessions();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('blocks traversal, null bytes, Windows device names, drive letters, and ADS colons', () => {
    const unsafePaths = [
      '../evil.jpg',
      '..\\evil.jpg',
      'sub/../../escape.png',
      'C:\\Windows\\system.jpg',
      'C:evil.jpg',
      '\\\\attacker\\share\\evil.webp',
      'folder/evil.jpg:Zone.Identifier',
      'evil\0.jpg',
      'CON.jpg',
      'NUL.png',
      'sub/LPT1.webp',
      `${'a/'.repeat(35)}page.jpg`,
    ];
    for (const p of unsafePaths) {
      expect(isSafeArchivePath(p)).toBe(false);
      expect(isComicImageEntry(p)).toBe(false);
    }

    expect(() => resolveSafeChildPath(tmpDir, '../../outside.bin')).toThrow(/traversal/i);
  });

  it('blocks ZIP-slip traversal, drive paths, and ignores Unix symlinks/ADS inside adversarial CBZ archives', async () => {
    const safeJpg = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample_01.jpg'));

    // 1. Traversal & drive-letter entries are rejected cleanly by yauzl before extraction
    for (const [label, badName, rx] of [
      ['zipslip.cbz', '../../zipslip.jpg', /unsafe file paths/i],
      ['drive.cbz', 'C:\\drive_escape.jpg', /unsafe file paths/i],
    ] as const) {
      const badBuf = buildRawZip([
        { name: badName, data: Buffer.from('evil') },
        { name: 'valid.jpg', data: safeJpg },
      ]);
      const badPath = path.join(tmpDir, label);
      fs.writeFileSync(badPath, badBuf);
      await expect(manager.openPaths([badPath])).rejects.toThrow(rx);
    }
    expect(fs.existsSync(path.join(tmpDir, 'zipslip.jpg'))).toBe(false);

    // 2. Unix symlink, ADS colon, and Windows device name entries are skipped while valid page opens safely
    const symlinkAndValidBuf = buildRawZip([
      { name: 'CON.jpg', data: Buffer.from('reserved') },
      { name: 'page.jpg:Zone.Identifier', data: Buffer.from('ads') },
      { name: 'symlink_page.jpg', data: Buffer.from('/etc/passwd'), externalAttr: (0o120777 << 16) >>> 0 },
      { name: 'valid_page_01.jpg', data: safeJpg },
    ]);
    const advPath = path.join(tmpDir, 'symlink.cbz');
    fs.writeFileSync(advPath, symlinkAndValidBuf);

    const opened = await manager.openPaths([advPath]);
    expect(opened.totalPages).toBe(1);
    expect(opened.pages[0].archivePath).toBe('valid_page_01.jpg');

    const extracted = await manager.getSession(opened.sessionId)!.getPageBuffer(0);
    expect(extracted.equals(safeJpg)).toBe(true);
    await manager.closeSession(opened.sessionId);
  });

  it('rejects genuine DEFLATE ZIP decompression bomb > 100 MB and mid-stream overflow', async () => {
    const bombSize = ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES + 1024 * 1024;
    const bombPayload = Buffer.alloc(bombSize, 0);
    const bombZip = buildRawZip([
      {
        name: 'bomb_page.png',
        data: bombPayload,
        deflate: true,
      },
    ]);
    const bombPath = path.join(tmpDir, 'deflate-bomb.cbz');
    fs.writeFileSync(bombPath, bombZip);

    await expect(manager.openPaths([bombPath])).rejects.toThrow(/100 MB/i);

    async function* oversizedStream() {
      const chunk = Buffer.alloc(1024 * 1024, 0x41);
      for (let i = 0; i < 10; i++) {
        yield chunk;
      }
    }
    await expect(streamToBuffer(oversizedStream(), 3 * 1024 * 1024)).rejects.toThrow(/maximum safe size/i);
  });

  it('blocks TAR-slip, symlink entries, and genuine gzip decompression bombs in CBT archives', async () => {
    const safePng = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample_02.png'));

    // 1. Adversarial TAR with traversal + symlink + valid image
    const pack = tar.pack();
    pack.entry({ name: '../../tarslip.jpg', type: 'file' }, Buffer.from('evil'));
    pack.entry({ name: 'link.jpg', type: 'symlink', linkname: '../../secret.txt' });
    pack.entry({ name: '01.png', type: 'file' }, safePng);
    pack.finalize();
    const tarPath = path.join(tmpDir, 'adversarial.cbt');
    const tarChunks: Buffer[] = [];
    for await (const c of pack) tarChunks.push(c as Buffer);
    fs.writeFileSync(tarPath, Buffer.concat(tarChunks));

    const opened = await manager.openPaths([tarPath]);
    expect(opened.totalPages).toBe(1);
    expect(opened.pages[0].archivePath).toBe('01.png');
    await manager.closeSession(opened.sessionId);
    expect(fs.existsSync(path.join(tmpDir, 'tarslip.jpg'))).toBe(false);

    // 2. Real gzip decompression bomb (101 MB compressed cleanly via tar-stream + gzip)
    const bombPack = tar.pack();
    const bigEntrySize = ARCHIVE_LIMITS.MAX_SINGLE_PAGE_BYTES + 1024 * 1024;
    const entryStream = bombPack.entry({ name: 'bomb.png', size: bigEntrySize });
    const gzBombPath = path.join(tmpDir, 'bomb.cbt');
    await new Promise<void>((resolve, reject) => {
      const out = fs.createWriteStream(gzBombPath);
      const gz = zlib.createGzip();
      out.on('finish', resolve);
      out.on('error', reject);
      bombPack.pipe(gz).pipe(out);
      const zeroBlock = Buffer.alloc(1024 * 1024, 0);
      let written = 0;
      const writeNext = () => {
        while (written < bigEntrySize) {
          const slice =
            bigEntrySize - written >= zeroBlock.byteLength
              ? zeroBlock
              : zeroBlock.subarray(0, bigEntrySize - written);
          written += slice.byteLength;
          if (!entryStream.write(slice)) {
            entryStream.once('drain', writeNext);
            return;
          }
        }
        entryStream.end();
        bombPack.finalize();
      };
      writeNext();
    });

    await expect(manager.openPaths([gzBombPath])).rejects.toThrow(/100 MB/i);
  });

  it('handles malformed, empty, and non-comic archives safely without crashing', async () => {
    const emptyFile = path.join(tmpDir, 'empty.cbz');
    fs.writeFileSync(emptyFile, Buffer.alloc(0));
    await expect(manager.openPaths([emptyFile])).rejects.toThrow(/empty/i);

    for (const [ext, magic] of [
      ['corrupt.cbz', 'PK\x03\x04corrupt-zip-data'],
      ['corrupt.cbr', 'Rar!\x1a\x07\x01\x00corrupt-rar-data'],
      ['corrupt.cb7', '7z\xbc\xaf\x27\x1ccorrupt-7z-data'],
      ['corrupt.cbt', 'corrupt-tar-data-not-valid-ustar'],
      ['corrupt.pdf', '%PDF-1.7-corrupt'],
    ] as const) {
      const badPath = path.join(tmpDir, ext);
      fs.writeFileSync(badPath, Buffer.from(magic, 'latin1'));
      if (ext === 'corrupt.pdf') {
        const res = await manager.openPaths([badPath]);
        expect(res.isPdf).toBe(true);
        await manager.closeSession(res.sessionId);
      } else {
        await expect(manager.openPaths([badPath])).rejects.toThrow();
      }
    }
  });
});

describe('COMIX Security: IPC Origin & Payload Validation', () => {
  it('decodes XML entities in ComicInfo exactly once', () => {
    expect(decodeXmlEntities('Tom &amp; Jerry &lt;3 &#39;hi&#x27; &#x1F600;')).toBe("Tom & Jerry <3 'hi' \u{1F600}");
    expect(decodeXmlEntities('&amp;lt;b&amp;gt; &amp;quot;')).toBe('&lt;b&gt; &quot;');
    expect(decodeXmlEntities('&#0; &#x110000; &bogus;')).toBe('&#0; &#x110000; &bogus;');
    const info = parseComicInfoXml(Buffer.from('<ComicInfo><Title>\n  Rust &amp;amp; Rain \n</Title></ComicInfo>'));
    expect(info?.title).toBe('Rust &amp; Rain');
  });

  it('validates allowed origins and blocks outbound HTTP/HTTPS/WS URLs', () => {
    const expected = 'file:///C:/Program%20Files/COMIX/resources/app.asar/dist/index.html';
    expect(isAllowedAppOrigin('file:///C:/Program%20Files/COMIX/resources/app.asar/dist/index.html', expected)).toBe(true);
    expect(isAllowedAppOrigin('file:///C:/Windows/win.ini', expected)).toBe(false);
    expect(isAllowedAppOrigin('https://evil.example/', expected)).toBe(false);
    expect(isAllowedAppOrigin('about:blank', expected)).toBe(false);

    // Node's pathToFileURL and Chromium encode some characters differently; the app's own
    // window must still be recognised (regression: portable build under %TEMP%\RUNNER~1).
    const tricky = pathToFileURL('C:\\Users\\RUNNER~1\\Temp\\ns1.tmp\\app [x] #1\\dist\\index.html').href;
    expect(tricky).toContain('%7E');
    expect(isAllowedAppOrigin('file:///C:/Users/RUNNER~1/Temp/ns1.tmp/app%20[x]%20%231/dist/index.html', tricky)).toBe(true);
    expect(isAllowedAppOrigin('file:///c:/users/runner~1/temp/ns1.tmp/app%20[x]%20%231/dist/index.html#/x', tricky)).toBe(true);
    expect(isAllowedAppOrigin('file:///C:/Users/RUNNER~1/Temp/ns1.tmp/app%20[x]%20%231/dist/other.html', tricky)).toBe(false);
    expect(isAllowedAppOrigin('file:///C:/Users/RUNNER~1/Temp/ns1.tmp/app%20[x]%20%231/dist/sub/../../index.html', tricky)).toBe(false);
    expect(isAllowedAppOrigin('file://evil-host/C:/Users/RUNNER~1/Temp/ns1.tmp/app%20[x]%20%231/dist/index.html', tricky)).toBe(false);

    expect(isBlockedOutboundUrl('https://example.com/tracker')).toBe(true);
    expect(isBlockedOutboundUrl('http://192.168.1.10/upload')).toBe(true);
    expect(isBlockedOutboundUrl('wss://telemetry.invalid')).toBe(true);
    expect(isBlockedOutboundUrl('comix-page://session/abc/page/0')).toBe(false);
    expect(isBlockedOutboundUrl('file:///C:/Program%20Files/COMIX/resources/app.asar/dist/index.html')).toBe(false);
  });

  it('rejects malformed IPC inputs, null bytes, invalid UUIDs, and out-of-range settings', () => {
    expect(() => validateSessionId('not-a-uuid')).toThrow();
    expect(() => validateSessionId('../etc/passwd')).toThrow();
    expect(validateSessionId('123e4567-e89b-12d3-a456-426614174000')).toBe(
      '123e4567-e89b-12d3-a456-426614174000'
    );

    expect(() => validateFilePathArg('comic.cbz\0.exe')).toThrow();
    expect(() => validateFilePathArg('')).toThrow();
    expect(() => validateOpenPathsArg([])).toThrow();
    expect(() => validateSaveCoverArgs('c:\\a.cbz', 'javascript:alert(1)')).toThrow();

    const sanitized = validateProgressPayload({
      filePath: 'C:\\Comics\\Issue1.cbz',
      title: 'Issue 1',
      format: 'cbz',
      lastPage: 999999,
      totalPages: 20,
      layoutMode: 'invalid-mode',
      rtl: true,
      fitMode: 'fit-screen',
      zoom: 999,
      bookmarks: [-5, 0, 4, 999, 'bad'],
      rotation: 45,
      filters: { brightness: 999, contrast: 10, saturation: 100, warmth: 999, grayscale: false },
    });

    expect(sanitized.lastPage).toBe(19);
    expect(sanitized.layoutMode).toBe('single');
    expect(sanitized.zoom).toBe(4.0);
    expect(sanitized.bookmarks).toEqual([0, 4]);
    expect(sanitized.rotation).toBe(0);
    expect(sanitized.filters).toEqual({
      brightness: 150,
      contrast: 70,
      saturation: 100,
      warmth: 45,
      grayscale: false,
    });
  });
});
