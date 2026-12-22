// End-to-end checks against a *packaged* COMIX build (win-unpacked, installed or portable).
//
// The release build disables the Node inspector with an Electron fuse, so this test cannot
// script the main process. Instead it drives the app the way a user does: files are opened
// through the command line (the same path Windows uses for file associations, handled by the
// single-instance relay), and the reader window is inspected over the Chromium DevTools
// protocol.
//
// Usage: node tests/e2e-packaged.mjs [path\to\COMIX.exe]
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, 'fixtures');
const EXE = path.resolve(process.argv[2] ?? path.join(__dirname, '..', 'release', 'win-unpacked', 'COMIX.exe'));
const CACHE_ROOT = path.join(os.tmpdir(), 'comix-cache');

const FORMATS = [
  ['sample_solid.cbr', 'CBR'],
  ['sample_nonsolid.cbr', 'CBR'],
  ['sample_comic.cbz', 'CBZ'],
  ['sample_comic.cb7', 'CB7'],
  ['sample_plain.cbt', 'CBT'],
  ['sample_gzip.cbt', 'CBT'],
  ['sample_comic.pdf', 'PDF'],
  ['sample_jpx.pdf', 'PDF'],
  ['sample_01.jpg', 'IMAGES'],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForCdp(port, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(250);
  }
  throw new Error(`COMIX did not expose a DevTools endpoint on port ${port}`);
}

function launch(userDataDir, port, extraArgs = []) {
  const child = spawn(EXE, [`--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`, ...extraArgs], {
    stdio: 'ignore',
    windowsHide: false,
  });
  // Exit code 0 in the middle of a run means the window was closed (for example by hand);
  // anything else is a crash.
  child.once('exit', (code, signal) => console.log(`  COMIX exited (code ${code ?? signal})`));
  return child;
}

async function connect(port) {
  await waitForCdp(port);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const page = browser.contexts().flatMap((c) => c.pages()).find((p) => !p.url().startsWith('devtools:'));
    if (page) {
      await page.waitForLoadState('domcontentloaded');
      return { browser, page };
    }
    await sleep(200);
  }
  throw new Error('No COMIX window appeared');
}

/** Opens a file the way Windows does for an associated file type: by running COMIX.exe <file>. */
async function openViaCommandLine(userDataDir, file) {
  const started = Date.now();
  const code = await new Promise((resolve, reject) => {
    const relay = spawn(EXE, [`--user-data-dir=${userDataDir}`, file], { stdio: 'ignore' });
    relay.once('error', reject);
    relay.once('exit', (c) => resolve(c));
  });
  return { code, ms: Date.now() - started };
}

/** Prints what is going on when a relayed file did not show up (CI diagnostics). */
async function dumpDiagnostics(browser, page, relay) {
  console.error(`  relay exit code ${relay.code} after ${relay.ms} ms`);
  try {
    const pages = browser.contexts().flatMap((c) => c.pages()).map((p) => p.url());
    console.error(`  windows: ${JSON.stringify(pages)}`);
    const text = await page.evaluate(() => document.body.innerText.slice(0, 600));
    console.error(`  window text: ${JSON.stringify(text)}`);
  } catch (err) {
    console.error(`  could not read the window: ${err}`);
  }
  try {
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'COMIX*' } | ForEach-Object { \"$($_.ProcessId) parent=$($_.ParentProcessId) $($_.CommandLine)\" }"],
      { encoding: 'utf8' }
    );
    console.error(`  processes:\n${out.split(/\r?\n/).filter(Boolean).map((l) => '    ' + l.slice(0, 400)).join('\n')}`);
  } catch (err) {
    console.error(`  could not list processes: ${err}`);
  }
}

function comixProcessIds() {
  const exeName = path.basename(EXE, '.exe');
  const out = execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Get-Process | Where-Object { $_.ProcessName -eq '${exeName}' -or $_.ProcessName -eq 'COMIX' } | ForEach-Object { $_.Id }`,
    ],
    { encoding: 'utf8' }
  );
  return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map(Number);
}

/** Returns every TCP connection and UDP endpoint COMIX processes hold that is not loopback. */
function nonLoopbackSockets(pids) {
  if (pids.length === 0) return [];
  const list = pids.join(',');
  const script = `
    $ids = @(${list})
    $tcp = Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object { $ids -contains $_.OwningProcess } |
      ForEach-Object { "TCP $($_.LocalAddress):$($_.LocalPort) -> $($_.RemoteAddress):$($_.RemotePort) $($_.State)" }
    $udp = Get-NetUDPEndpoint -ErrorAction SilentlyContinue | Where-Object { $ids -contains $_.OwningProcess } |
      ForEach-Object { "UDP $($_.LocalAddress):$($_.LocalPort)" }
    @($tcp) + @($udp) | Where-Object { $_ }
  `;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
  const isLoopback = (addr) => /^(127\.|::1$)/.test(addr);
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((line) => {
      const m = line.match(/^(TCP|UDP) (.+):(\d+)(?: -> (.+):(\d+) (\w+))?$/);
      if (!m) return true;
      const [, proto, local, , remote, , state] = m;
      // Flag anything reachable from, or talking to, another machine.
      if (proto === 'UDP' || state === 'Listen' || state === 'Bound') return !isLoopback(local);
      return !isLoopback(remote);
    });
}

async function waitForExit(child, timeoutMs = 20000) {
  if (child.exitCode !== null) return;
  await Promise.race([
    new Promise((r) => child.once('exit', r)),
    sleep(timeoutMs).then(() => {
      throw new Error('COMIX did not exit after its window closed');
    }),
  ]);
}

async function run() {
  assert.ok(fs.existsSync(EXE), `COMIX executable not found at ${EXE}`);
  console.log(`Testing ${EXE}`);

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comix-pkg-ud-'));
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comix-pkg-files-'));
  const cacheBefore = new Set(fs.existsSync(CACHE_ROOT) ? fs.readdirSync(CACHE_ROOT) : []);
  const fixtureHashesBefore = new Map(
    fs.readdirSync(FIXTURES_DIR).filter((f) => fs.statSync(path.join(FIXTURES_DIR, f)).isFile())
      .map((f) => [f, fs.readFileSync(path.join(FIXTURES_DIR, f)).toString('base64')])
  );

  let port = await freePort();
  let child = launch(userDataDir, port);
  let { browser, page } = await connect(port);
  const consoleErrors = [];
  const requests = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('request', (r) => requests.push(r.url()));

  try {
    await page.waitForSelector('button:has-text("Open Comic File")', { timeout: 15000 });
    const originUrl = page.url();
    assert.ok(originUrl.startsWith('file:///'), `Unexpected app origin ${originUrl}`);

    // 1. Renderer isolation
    const iso = await page.evaluate(() => ({
      require: typeof window.require,
      process: typeof window.process,
      buffer: typeof globalThis.Buffer,
      module: typeof window.module,
      bridge: typeof window.comix,
    }));
    assert.deepEqual(iso, { require: 'undefined', process: 'undefined', buffer: 'undefined', module: 'undefined', bridge: 'object' });

    // 2. Pop-ups are denied
    const popup = await page.evaluate(() => window.open('https://example.com', '_blank'));
    assert.equal(popup, null, 'window.open must be blocked');

    // 3. CSP blocks inline scripts; outbound fetch and WebSocket fail
    const csp = await page.evaluate(async () => {
      const s = document.createElement('script');
      s.textContent = 'window.__inline = true;';
      document.head.appendChild(s);
      let fetchBlocked = false;
      try {
        await fetch('https://example.com/ping');
      } catch {
        fetchBlocked = true;
      }
      const wsBlocked = await new Promise((resolve) => {
        try {
          const ws = new WebSocket('wss://example.com/ws');
          ws.onopen = () => resolve(false);
          ws.onerror = () => resolve(true);
          setTimeout(() => resolve(ws.readyState !== 1), 1500);
        } catch {
          resolve(true);
        }
      });
      return { inline: Boolean(window.__inline), fetchBlocked, wsBlocked };
    });
    assert.deepEqual(csp, { inline: false, fetchBlocked: true, wsBlocked: true });

    // 4. Custom protocol only serves opened sessions and valid cover ids
    const proto = await page.evaluate(async () => {
      const s = async (u) => (await fetch(u)).status;
      return {
        badUuid: await s('comix-page://session/not-a-uuid/page/0'),
        missingSession: await s('comix-page://session/00000000-0000-0000-0000-000000000000/page/0'),
        traversal: await s('comix-page://cover/../../../Windows/win.ini'),
        missingCover: await s('comix-page://cover/0123456789abcdef0123456789abcdef01234567'),
      };
    });
    assert.deepEqual(proto, { badUuid: 400, missingSession: 404, traversal: 400, missingCover: 404 });

    // 5. IPC validation rejects malformed arguments
    const ipc = await page.evaluate(async () => {
      const rejects = async (fn) => {
        try {
          await fn();
          return false;
        } catch {
          return true;
        }
      };
      return {
        nullByte: await rejects(() => window.comix.openPaths(['C:\\test.cbz\0.exe'])),
        badSession: await rejects(() => window.comix.closeSession('invalid-session-id')),
        badCover: await rejects(() => window.comix.saveCover('C:\\test.cbz', 'data:text/html;base64,PHNjcmlwdD4=')),
      };
    });
    assert.deepEqual(ipc, { nullByte: true, badSession: true, badCover: true });

    // 6. Every format opens through the command line (file-association path).
    // Steps 3-5 provoke console errors on purpose; only errors from here on count.
    requests.length = 0;
    consoleErrors.length = 0;
    for (const [file, badge] of FORMATS) {
      const relay = await openViaCommandLine(userDataDir, path.join(FIXTURES_DIR, file));
      const title = path.parse(file).name;
      try {
        await page.waitForSelector(`header :text("${title}")`, { timeout: 20000 });
      } catch (err) {
        await dumpDiagnostics(browser, page, relay);
        throw err;
      }
      if (badge === 'PDF') {
        await page.waitForFunction(() => {
          const c = document.querySelector('canvas');
          return c && c.width > 10 && c.height > 10;
        }, null, { timeout: 15000 });
      } else {
        await page.waitForFunction(() => [...document.querySelectorAll('img')].some((i) => i.complete && i.naturalWidth > 10), null, {
          timeout: 15000,
        });
      }
      // Turn the page in archives to exercise extraction beyond the first page.
      if (badge !== 'IMAGES' && badge !== 'PDF') {
        await page.keyboard.press('ArrowRight');
        await page.waitForFunction(
          () => [...document.querySelectorAll('img')].some((i) => /\/page\/1$/.test(i.getAttribute('src') || '') && i.complete && i.naturalWidth > 10),
          null,
          { timeout: 15000 }
        );
      }
      console.log(`  opened ${file}`);
    }

    // 7. Damaged and password-protected files show a message and the app keeps working
    const corrupt = path.join(workDir, 'corrupt.cbz');
    fs.writeFileSync(corrupt, Buffer.from('PK\x03\x04not-a-valid-zip', 'latin1'));
    for (const bad of [corrupt, path.join(FIXTURES_DIR, 'sample_encrypted_headers.cbr'), path.join(FIXTURES_DIR, 'sample_truncated.cbr')]) {
      await openViaCommandLine(userDataDir, bad);
      await page.waitForSelector('[aria-label="Dismiss error"]', { timeout: 15000 });
      const msg = await page.locator('[aria-label="Dismiss error"]').locator('xpath=..').innerText();
      console.log(`  ${path.basename(bad)}: "${msg.replace(/\s+/g, ' ').trim()}"`);
      await page.click('[aria-label="Dismiss error"]');
    }

    // 8. No web requests were attempted and no non-loopback sockets are open
    const external = requests.filter((u) => /^(https?|wss?|ftp):/i.test(u));
    assert.deepEqual(external, [], `Outbound requests while reading: ${external.join(', ')}`);
    const sockets = nonLoopbackSockets(comixProcessIds());
    assert.deepEqual(sockets, [], `COMIX holds non-loopback network sockets:\n${sockets.join('\n')}`);

    // 9. Navigation away from the app is blocked
    for (const target of ['https://example.com/', 'file:///C:/Windows/win.ini']) {
      await page.evaluate((t) => {
        window.location.href = t;
      }, target);
      await sleep(400);
      assert.equal(page.url(), originUrl, `Navigation to ${target} must be blocked`);
    }

    assert.deepEqual(consoleErrors, [], 'The reader logged errors while opening comics');
  } finally {
    await page.evaluate(() => window.close()).catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
  await waitForExit(child);

  // 10. Progress was saved locally and is offered again on the next launch
  const store = JSON.parse(fs.readFileSync(path.join(userDataDir, 'comix-progress.json'), 'utf8'));
  assert.ok(store.recent.length >= FORMATS.length - 1, 'Recent list should contain the opened comics');
  port = await freePort();
  child = launch(userDataDir, port);
  ({ browser, page } = await connect(port));
  await page.waitForSelector('text=Continue Reading', { timeout: 15000 });
  await page.evaluate(() => window.close()).catch(() => undefined);
  await browser.close().catch(() => undefined);
  await waitForExit(child);

  // 11. Temporary extraction folders are removed on exit and the comic files are untouched
  const leftovers = (fs.existsSync(CACHE_ROOT) ? fs.readdirSync(CACHE_ROOT) : []).filter((d) => !cacheBefore.has(d));
  assert.deepEqual(leftovers, [], `Temporary folders left in ${CACHE_ROOT}`);
  for (const [f, before] of fixtureHashesBefore) {
    assert.equal(fs.readFileSync(path.join(FIXTURES_DIR, f)).toString('base64'), before, `${f} was modified`);
  }

  fs.rmSync(userDataDir, { recursive: true, force: true });
  fs.rmSync(workDir, { recursive: true, force: true });
  console.log('Packaged-app verification PASSED.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
