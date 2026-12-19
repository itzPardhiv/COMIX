import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const FIXTURES_DIR = path.join(__dirname, 'fixtures');
const SCREENSHOT_DIR = path.join(os.tmpdir(), 'comix-e2e-screenshots');

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

async function waitForLoadedImage(page, minCount = 1) {
  await page.waitForFunction(
    (count) => {
      const imgs = Array.from(document.querySelectorAll('img'));
      return imgs.length >= count && imgs.every((img) => img.complete && img.naturalWidth > 0);
    },
    minCount,
    { timeout: 10000 }
  );
}

async function openViaUiPicker(electronApp, win, filePaths, trigger = 'toolbar') {
  await electronApp.evaluate(({ dialog }, targets) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: targets,
    });
  }, filePaths);

  if (trigger === 'welcome') {
    await win.click('button:has-text("Open Comic File")');
  } else if (trigger === 'shortcut') {
    await win.keyboard.press('Control+o');
  } else {
    await win.click('button[title="Open Comic File (Ctrl+O)"]');
  }
}

async function run() {
  const tempAppData = fs.mkdtempSync(path.join(os.tmpdir(), 'comix-appdata-'));
  const consoleErrors = [];
  const consoleWarnings = [];
  const pageErrors = [];

  const packagedExe = process.env.COMIX_EXECUTABLE_PATH;
  const electronApp = await electron.launch(
    packagedExe
      ? {
          executablePath: packagedExe,
          args: [`--user-data-dir=${tempAppData}`],
        }
      : {
          args: [PROJECT_ROOT, `--user-data-dir=${tempAppData}`],
        }
  );

  try {
    const win = await electronApp.firstWindow();
    win.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      } else if (msg.type() === 'warning') {
        consoleWarnings.push(msg.text());
      }
    });
    win.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await win.waitForLoadState('domcontentloaded');
    await win.waitForSelector('button:has-text("Open Comic File")', { timeout: 10000 });
    // Ensure NO spurious error toast appears on clean startup!
    const errorCount = await win.locator('[aria-label="Dismiss error"]').count();
    assert.equal(errorCount, 0, 'Unexpected error banner on clean welcome screen');
    await win.screenshot({ path: path.join(SCREENSHOT_DIR, '01-welcome.png') });

    // 1. Open solid RAR5 CBR via the Welcome Open Comic File button
    const cbrPath = path.join(FIXTURES_DIR, 'sample_solid.cbr');
    await openViaUiPicker(electronApp, win, [cbrPath], 'welcome');
    await waitForLoadedImage(win, 1);

    // Verify page indicator shows 1 / 6
    await win.waitForSelector('button[title="Click to jump to page"]:has-text("1")', { timeout: 5000 });
    let pageCounterText = await win.locator('button[title="Click to jump to page"]').innerText();
    assert.match(pageCounterText.replace(/\s+/g, ' '), /1\s*\/\s*6/);
    await win.screenshot({ path: path.join(SCREENSHOT_DIR, '02-cbr-single.png') });

    // Right Arrow -> Page 2
    await win.keyboard.press('ArrowRight');
    await waitForLoadedImage(win, 1);
    pageCounterText = await win.locator('button[title="Click to jump to page"]').innerText();
    assert.match(pageCounterText.replace(/\s+/g, ' '), /2\s*\/\s*6/);

    // Space -> Page 3
    await win.keyboard.press('Space');
    await waitForLoadedImage(win, 1);
    pageCounterText = await win.locator('button[title="Click to jump to page"]').innerText();
    assert.match(pageCounterText.replace(/\s+/g, ' '), /3\s*\/\s*6/);

    // Left Arrow -> Page 2
    await win.keyboard.press('ArrowLeft');
    await waitForLoadedImage(win, 1);
    pageCounterText = await win.locator('button[title="Click to jump to page"]').innerText();
    assert.match(pageCounterText.replace(/\s+/g, ' '), /2\s*\/\s*6/);

    // Zoom in (+), Zoom out (-), Fit to screen (0)
    await win.keyboard.press('Equal');
    await win.waitForSelector('button:has-text("120%")', { timeout: 3000 });
    await win.keyboard.press('Minus');
    await win.waitForSelector('button:has-text("100%")', { timeout: 3000 });
    await win.keyboard.press('Digit0');
    await win.waitForSelector('button:has-text("Fit")', { timeout: 3000 });

    // Double-page mode -> should render 2 images (pages index 1 and 2)
    await win.click('button[title="Double Page Mode (2)"]');
    await waitForLoadedImage(win, 2);
    const ltrSrcs = await win.locator('img').evaluateAll((els) => els.map((e) => e.getAttribute('src')));
    assert.equal(ltrSrcs.length, 2);
    assert.ok(ltrSrcs[0].endsWith('/page/1') && ltrSrcs[1].endsWith('/page/2'), `Expected LTR [1,2], got ${ltrSrcs}`);

    // RTL Manga Mode -> should swap visual order to [page/2, page/1]
    await win.keyboard.press('m');
    await waitForLoadedImage(win, 2);
    await win.waitForTimeout(120);
    const rtlSrcs = await win.locator('img').evaluateAll((els) => els.map((e) => e.getAttribute('src')));
    assert.ok(rtlSrcs[0].endsWith('/page/2') && rtlSrcs[1].endsWith('/page/1'), `Expected RTL [2,1], got ${rtlSrcs}`);
    await win.screenshot({ path: path.join(SCREENSHOT_DIR, '03-cbr-double-rtl.png') });

    // In manga mode the Left Arrow advances (the next page lies to the left) and Right goes back.
    const spreadStart = async () =>
      Math.min(
        ...(await win.locator('img').evaluateAll((els) => els.map((e) => Number(e.getAttribute('src').split('/').pop()))))
      );
    const rtlBefore = await spreadStart();
    await win.keyboard.press('ArrowLeft');
    await win.waitForFunction((n) => {
      const nums = [...document.querySelectorAll('img')].map((e) => Number(e.getAttribute('src').split('/').pop()));
      return nums.length > 0 && Math.min(...nums) > n;
    }, rtlBefore, { timeout: 5000 });
    await win.keyboard.press('ArrowRight');
    await win.waitForFunction((n) => {
      const nums = [...document.querySelectorAll('img')].map((e) => Number(e.getAttribute('src').split('/').pop()));
      return nums.length > 0 && Math.min(...nums) === n;
    }, rtlBefore, { timeout: 5000 });

    // Reset RTL back to LTR and switch to Vertical Scrolling Mode
    await win.keyboard.press('m');
    await win.click('button[title="Vertical Scrolling Mode (3)"]');
    await waitForLoadedImage(win, 2);
    await win.waitForTimeout(120);
    await win.screenshot({ path: path.join(SCREENSHOT_DIR, '04-vertical.png') });

    // Switch back to Single Page mode
    await win.click('button[title="Single Page Mode (1)"]');
    await waitForLoadedImage(win, 1);

    // Advanced features: Bookmark (B), Pages Grid (G), Display Tools, Rotate (R), Loupe (L), Info (I)
    await win.keyboard.press('b');
    await win.waitForSelector('text=Bookmarked page', { timeout: 3000 });
    await win.keyboard.press('g');
    await win.waitForSelector('text=Pages & Bookmarks', { timeout: 3000 });
    await win.waitForSelector('button:has-text("Bookmarks (1)")', { timeout: 3000 });
    await win.screenshot({ path: path.join(SCREENSHOT_DIR, '07-page-grid.png') });
    await win.keyboard.press('Escape');

    await win.click('button[title="Display, Color & Reader Tools"]');
    await win.waitForSelector('text=Color & Eye Comfort', { timeout: 3000 });
    await win.screenshot({ path: path.join(SCREENSHOT_DIR, '08-display-tools.png') });
    await win.keyboard.press('Escape');

    await win.keyboard.press('r');
    await win.waitForSelector('text=Rotated 90°', { timeout: 3000 });
    await win.keyboard.press('r');
    await win.keyboard.press('r');
    await win.keyboard.press('r');
    await win.waitForSelector('text=Rotation Reset', { timeout: 3000 });

    await win.keyboard.press('i');
    await win.waitForSelector('text=File Size', { timeout: 3000 });
    await win.keyboard.press('Escape');

    // Fullscreen toggle with F and immediate exit with Escape
    await win.keyboard.press('f');
    await win.waitForFunction(async () => await window.comix.isFullscreen(), { timeout: 5000 });
    const fsEntered = await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
    assert.equal(fsEntered, true);

    await win.keyboard.press('Escape');
    await win.waitForFunction(async () => !(await window.comix.isFullscreen()), { timeout: 5000 });
    const fsExited = await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
    assert.equal(fsExited, false);

    // 2. Open CBZ via Ctrl+O shortcut, advance to page 4, wait for persistence
    const cbzPath = path.join(FIXTURES_DIR, 'sample_comic.cbz');
    await openViaUiPicker(electronApp, win, [cbzPath], 'shortcut');
    await win.waitForSelector('header :text("CBZ")', { timeout: 5000 });
    await win.waitForSelector('header :text("sample_comic")', { timeout: 5000 });
    await waitForLoadedImage(win, 1);
    await win.keyboard.press('ArrowRight'); // p2
    await win.keyboard.press('ArrowRight'); // p3
    await win.keyboard.press('ArrowRight'); // p4
    await win.waitForSelector('button[title="Click to jump to page"]:has-text("4")', { timeout: 5000 });
    await win.waitForTimeout(450);

    // 3. Open CB7, CBT (plain & gzip), and JPG/PNG/WEBP via toolbar Open button
    for (const [file, badge] of [
      ['sample_comic.cb7', 'CB7'],
      ['sample_plain.cbt', 'CBT'],
      ['sample_gzip.cbt', 'CBT'],
    ]) {
      const expectedName = path.parse(file).name;
      await openViaUiPicker(electronApp, win, [path.join(FIXTURES_DIR, file)], 'toolbar');
      await win.waitForSelector(`header :text("${badge}")`, { timeout: 5000 });
      await win.waitForSelector(`header :text("${expectedName}")`, { timeout: 5000 });
      await waitForLoadedImage(win, 1);
      const txt = await win.locator('button[title="Click to jump to page"]').innerText();
      assert.match(txt.replace(/\s+/g, ' '), /1\s*\/\s*6/);
    }

    // Narrow windows: at the 780 px minimum width the toolbar must not overlap and the title stays readable.
    const originalSize = await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getSize());
    for (const width of [780, 1024]) {
      await electronApp.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 700), width);
      await win.waitForTimeout(250);
      const layout = await win.evaluate(() => {
        const header = document.querySelector('header');
        const title = header.querySelector('span[title]');
        return { titleWidth: title.getBoundingClientRect().width, overflow: header.scrollWidth - header.clientWidth };
      });
      assert.ok(layout.titleWidth >= 60, `Title squeezed to ${layout.titleWidth}px at ${width}px wide`);
      assert.ok(layout.overflow <= 0, `Toolbar overflows by ${layout.overflow}px at ${width}px wide`);
    }
    await electronApp.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setSize(w, h), originalSize);

    for (const imgFile of ['sample_01.jpg', 'sample_02.png', 'sample_03.webp']) {
      await openViaUiPicker(electronApp, win, [path.join(FIXTURES_DIR, imgFile)], 'toolbar');
      await win.waitForSelector('header :text("IMG")', { timeout: 5000 });
      await win.waitForSelector(`header :text("${imgFile}")`, { timeout: 5000 });
      await waitForLoadedImage(win, 1);
      const txt = await win.locator('button[title="Click to jump to page"]').innerText();
      assert.match(txt.replace(/\s+/g, ' '), /1\s*\/\s*1/);
    }

    // 4. Open genuine multi-page PDF and verify PDF.js canvas renders non-blank pixels
    const pdfPath = path.join(FIXTURES_DIR, 'sample_comic.pdf');
    await openViaUiPicker(electronApp, win, [pdfPath], 'toolbar');
    await win.waitForSelector('header :text("PDF")', { timeout: 5000 });
    await win.waitForFunction(
      () => {
        const canvas = document.querySelector('canvas');
        if (!canvas || canvas.width < 10 || canvas.height < 10) return false;
        const ctx = canvas.getContext('2d');
        if (!ctx) return false;
        const sample = ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 10, 10).data;
        let nonWhite = false;
        for (let i = 0; i < sample.length; i += 4) {
          if (sample[i] < 250 || sample[i + 1] < 250 || sample[i + 2] < 250) {
            nonWhite = true;
            break;
          }
        }
        return nonWhite;
      },
      { timeout: 15000 }
    );
    const pdfCounter = await win.locator('button[title="Click to jump to page"]').innerText();
    assert.match(pdfCounter.replace(/\s+/g, ' '), /1\s*\/\s*6/);
    await win.screenshot({ path: path.join(SCREENSHOT_DIR, '05-pdf.png') });

    // 4b. PDF whose page is a JPEG 2000 image: needs the bundled (local) OpenJPEG decoder
    await openViaUiPicker(electronApp, win, [path.join(FIXTURES_DIR, 'sample_jpx.pdf')], 'toolbar');
    await win.waitForSelector('header :text("sample_jpx")', { timeout: 5000 });
    await win.waitForFunction(
      () => {
        const canvas = document.querySelector('canvas');
        if (!canvas || canvas.width < 10 || canvas.height < 10) return false;
        const ctx = canvas.getContext('2d');
        if (!ctx) return false;
        const d = ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 4), 8, 8).data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) return true;
        }
        return false;
      },
      { timeout: 15000 }
    );
    await win.screenshot({ path: path.join(SCREENSHOT_DIR, '05b-pdf-jpx.png') });
    const decoderWarnings = consoleWarnings.filter((w) => /wasm|jpx|openjpeg|cmap|standard ?font|fetch/i.test(w));
    assert.deepEqual(decoderWarnings, [], `PDF decoder warnings: ${decoderWarnings.join('; ')}`);

    // 5. Reopen CBZ via Recent Drawer UI and verify cover thumbnails + remembered Page 4!
    await win.click('button[title="Recently Read Comics"]');
    await win.waitForSelector('text=Recently Read', { timeout: 5000 });
    await win.waitForFunction(
      () => {
        const covers = Array.from(document.querySelectorAll('img[src^="comix-page://cover/"]'));
        return covers.length >= 3 && covers.every((img) => img.complete && img.naturalWidth > 0);
      },
      undefined,
      { timeout: 5000 }
    );
    await win.screenshot({ path: path.join(SCREENSHOT_DIR, '06-recent-drawer.png') });
    await win.click('button:has-text("sample_comic"):has-text("cbz")');
    await waitForLoadedImage(win, 1);
    const restoredCounter = await win.locator('button[title="Click to jump to page"]').innerText();
    assert.match(restoredCounter.replace(/\s+/g, ' '), /4\s*\/\s*6/);

    assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join('; ')}`);
    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);

    console.log('E2E Electron verification PASSED. Screenshots saved in:', SCREENSHOT_DIR);
  } finally {
    await electronApp.close();
    fs.rmSync(tempAppData, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
