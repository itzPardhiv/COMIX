import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ArchiveManager } from '../src/main/formats/archiveManager';
import { parseComicInfoXml } from '../src/main/formats/comicInfoParser';
import { isComicImageEntry, sortImageEntries } from '../src/main/formats/naturalSort';
import { ProgressStore } from '../src/main/storage/progressStore';
import {
  buildCssFilterString,
  getDoubleSpreadIndices,
  stepNextPage,
  stepPrevPage,
} from '../src/renderer/utils/pageLayout';

const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');
const RAW_PAGES_DIR = path.join(FIXTURES_DIR, '_raw_pages');

const EXPECTED_ORDER = [
  'ch1/page1.jpg',
  'ch1/page2.png',
  'ch1/page10.webp',
  'ch2/page1.jpg',
  'ch2/page2.png',
  'ch2/page10.jpg',
];

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

describe('COMIX Natural Sort & Filtering', () => {
  it('filters out __MACOSX, AppleDouble ._* files, metadata, and traversal paths', () => {
    expect(isComicImageEntry('ch1/page1.jpg')).toBe(true);
    expect(isComicImageEntry('ch1/page10.webp')).toBe(true);
    expect(isComicImageEntry('__MACOSX/ch1/._page1.jpg')).toBe(false);
    expect(isComicImageEntry('ch1/._page2.png')).toBe(false);
    expect(isComicImageEntry('ComicInfo.xml')).toBe(false);
    expect(isComicImageEntry('Thumbs.db')).toBe(false);
    expect(isComicImageEntry('../escape.jpg')).toBe(false);
    expect(isComicImageEntry('folder/')).toBe(false);
  });

  it('sorts numeric filenames and nested chapters in natural reading order', () => {
    const shuffled = [
      'ch2/page10.jpg',
      'ch1/page10.webp',
      'ch2/page2.png',
      'ch1/page2.png',
      'ch2/page1.jpg',
      'ch1/page1.jpg',
    ];
    const sorted = sortImageEntries(shuffled, (p) => p);
    expect(sorted).toEqual(EXPECTED_ORDER);
  });
});

describe('COMIX Genuine Archive, PDF, and Image Format Providers', () => {
  let tmpStoreDir: string;
  let progressStore: ProgressStore;
  let manager: ArchiveManager;
  const expectedBuffers = new Map<string, Buffer>();

  beforeAll(() => {
    tmpStoreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comix-vitest-'));
    progressStore = new ProgressStore(path.join(tmpStoreDir, 'progress.json'));
    manager = new ArchiveManager(progressStore);
    for (const rel of EXPECTED_ORDER) {
      expectedBuffers.set(rel, fs.readFileSync(path.join(RAW_PAGES_DIR, rel)));
    }
  });

  afterAll(async () => {
    await manager.closeAllSessions();
    fs.rmSync(tmpStoreDir, { recursive: true, force: true });
  });

  async function verifyArchiveComic(fileName: string, expectedFormat: string) {
    const filePath = path.join(FIXTURES_DIR, fileName);
    const beforeHash = sha256File(filePath);

    const opened = await manager.openPaths([filePath]);
    expect(opened.format).toBe(expectedFormat);
    expect(opened.isPdf).toBe(false);
    expect(opened.totalPages).toBe(EXPECTED_ORDER.length);
    expect(opened.pages.map((p) => p.archivePath)).toEqual(EXPECTED_ORDER);

    const session = manager.getSession(opened.sessionId);
    expect(session).toBeDefined();

    // Verify every extracted page matches original bytes identically
    for (let i = 0; i < EXPECTED_ORDER.length; i++) {
      const buf = await session!.getPageBuffer(i);
      const expected = expectedBuffers.get(EXPECTED_ORDER[i])!;
      expect(buf.equals(expected)).toBe(true);
    }

    await manager.closeSession(opened.sessionId);
    expect(manager.getSession(opened.sessionId)).toBeUndefined();

    // Ensure original comic archive was never modified
    expect(sha256File(filePath)).toBe(beforeHash);
  }

  it('extracts and orders genuine CBZ (ZIP) archive', async () => {
    await verifyArchiveComic('sample_comic.cbz', 'cbz');
  });

  it('extracts and orders genuine non-solid CBR (RAR5) archive', async () => {
    await verifyArchiveComic('sample_nonsolid.cbr', 'cbr');
  });

  it('extracts and orders genuine solid CBR (RAR5) archive', async () => {
    await verifyArchiveComic('sample_solid.cbr', 'cbr');
  });

  it('extracts and orders genuine solid CB7 (7z) archive', async () => {
    await verifyArchiveComic('sample_comic.cb7', 'cb7');
  });

  it('extracts and orders genuine plain CBT (TAR) archive', async () => {
    await verifyArchiveComic('sample_plain.cbt', 'cbt');
  });

  it('extracts and orders genuine gzipped CBT (TAR.GZ) archive', async () => {
    await verifyArchiveComic('sample_gzip.cbt', 'cbt');
  });

  it('opens genuine PDF document cleanly without modifying original', async () => {
    const pdfPath = path.join(FIXTURES_DIR, 'sample_comic.pdf');
    const beforeHash = sha256File(pdfPath);
    const opened = await manager.openPaths([pdfPath]);
    expect(opened.format).toBe('pdf');
    expect(opened.isPdf).toBe(true);
    expect(opened.pdfUrl).toBe(`comix-page://session/${opened.sessionId}/pdf`);
    const session = manager.getSession(opened.sessionId);
    expect(session?.getPdfFilePath?.()).toBe(pdfPath);
    await manager.closeSession(opened.sessionId);
    expect(sha256File(pdfPath)).toBe(beforeHash);
  });

  it('opens standalone JPG, PNG, and WEBP image files and loads sibling folder pages', async () => {
    for (const imgName of ['sample_01.jpg', 'sample_02.png', 'sample_03.webp']) {
      const imgPath = path.join(FIXTURES_DIR, imgName);
      const opened = await manager.openPaths([imgPath]);
      expect(opened.format).toBe('images');
      expect(opened.totalPages).toBe(1);
      const buf = await manager.getSession(opened.sessionId)!.getPageBuffer(0);
      expect(buf.equals(fs.readFileSync(imgPath))).toBe(true);
      await manager.closeSession(opened.sessionId);
    }

    const folderTarget = path.join(FIXTURES_DIR, 'loose_chapter', 'page2.png');
    const folderOpened = await manager.openFolderFromImage(folderTarget);
    expect(folderOpened.totalPages).toBe(6);
    expect(folderOpened.initialPage).toBe(1);
    await manager.closeSession(folderOpened.sessionId);
  });

  it('persists last-read page and recent files locally', () => {
    const samplePath = path.join(FIXTURES_DIR, 'sample_comic.cbz');
    progressStore.saveProgress({
      filePath: samplePath,
      title: 'sample_comic',
      format: 'cbz',
      lastPage: 4,
      totalPages: 6,
      layoutMode: 'double',
      rtl: true,
      fitMode: 'custom',
      zoom: 1.4,
    });

    const reloadedStore = new ProgressStore(path.join(tmpStoreDir, 'progress.json'));
    const saved = reloadedStore.getSavedSettings(samplePath);
    expect(saved).toEqual({
      lastPage: 4,
      totalPages: 6,
      layoutMode: 'double',
      rtl: true,
      fitMode: 'custom',
      zoom: 1.4,
    });

    const recents = reloadedStore.getRecentFiles();
    expect(recents).toHaveLength(1);
    expect(recents[0].exists).toBe(true);
    expect(recents[0].lastPage).toBe(4);
  });

  it('parses ComicInfo.xml metadata and supports double-page solo cover pairing', () => {
    const sampleXml = Buffer.from(
      `<ComicInfo><Series>Starbound</Series><Number>12</Number><Writer>Jane Doe &amp; Co</Writer><Manga>YesAndRightToLeft</Manga></ComicInfo>`,
      'utf-8'
    );
    const parsed = parseComicInfoXml(sampleXml);
    expect(parsed).toEqual({
      series: 'Starbound',
      title: undefined,
      number: '12',
      volume: undefined,
      writer: 'Jane Doe & Co',
      penciller: undefined,
      publisher: undefined,
      year: undefined,
      summary: undefined,
      mangaRtl: true,
    });

    // Solo cover pairing: page 0 alone, then [1,2], [3,4], [5]
    expect(getDoubleSpreadIndices(0, 6, false, true)).toEqual([0]);
    expect(getDoubleSpreadIndices(1, 6, false, true)).toEqual([1, 2]);
    expect(getDoubleSpreadIndices(2, 6, true, true)).toEqual([2, 1]);
    expect(stepNextPage(0, 6, 'double', true)).toBe(1);
    expect(stepNextPage(1, 6, 'double', true)).toBe(3);
    expect(stepPrevPage(3, 'double', true)).toBe(1);
    expect(stepPrevPage(1, 'double', true)).toBe(0);

    expect(
      buildCssFilterString({
        brightness: 110,
        contrast: 105,
        saturation: 100,
        warmth: 15,
        grayscale: true,
      })
    ).toBe('brightness(110%) contrast(105%) sepia(15%) grayscale(100%)');
  });
});
