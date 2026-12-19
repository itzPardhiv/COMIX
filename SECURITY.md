# Security

COMIX opens files from unknown sources, so its design treats every comic as hostile input.
This page describes the protections in place, the known limitations, and how to report a
problem. It describes what the code does. It is not a promise that COMIX is free of
vulnerabilities.

## Reporting a vulnerability

Please **do not** open a public issue for a security problem. Use GitHub's private reporting
instead:

1. Go to the repository's **Security** tab and choose **Report a vulnerability**
   (<https://github.com/itzPardhiv/COMIX/security/advisories/new>).
2. Include the COMIX version, your Windows version, the steps to reproduce, and, if possible,
   a minimal test file. Please don't attach copyrighted comics. A crafted file that triggers
   the problem is ideal.

COMIX is maintained by one person in their spare time. Reports are handled on a best-effort
basis: you'll get a reply when the report has been read, and fixes for confirmed issues are
released as soon as practical, with credit to you if you want it.

## Supported versions

Only the latest release receives security fixes.

## How COMIX protects you

### The app shell (Electron)

- The reader window runs with `contextIsolation`, the Chromium **sandbox**, `nodeIntegration`
  off (including in workers and sub-frames), `webSecurity` on, and no `<webview>`.
- A strict Content Security Policy allows only the app's own scripts and styles and its
  internal page protocol, with no remote origins. `object-src`, `frame-src` and `media-src`
  are `'none'`.
- Every web request (`http`, `https`, `ws`, `wss`, `ftp`) from the app's pages is cancelled.
  Chromium background networking and spell-check downloads are off.
- New windows are always denied. Navigation and redirects away from the app are blocked in
  every web contents, and webviews can't be attached.
- All permission requests (camera, notifications, geolocation and so on) are denied.
- IPC is limited to a small preload API. The main process checks that each message comes from
  the app's own window and frame, then validates every argument's type, length and range.
- Pages are served through a custom `comix-page://` protocol that only returns pages of
  comics the user has opened, addressed by a random session id and page number, with
  `X-Content-Type-Options: nosniff`.
- [Electron fuses](https://www.electronjs.org/docs/latest/tutorial/fuses) are set at build
  time. *Run as Node*, `NODE_OPTIONS` and the `--inspect` flags are disabled, the app only
  loads from its `app.asar`, and the embedded asar integrity check is enabled.
- There is no auto-updater, no remote content and no `eval` of downloaded code.

### Comic files

- **Content sniffing:** the real format is detected from the file's first bytes, not trusted
  from its extension.
- **Path safety:** entry names are normalised and rejected if they contain `..`, absolute
  or drive paths, UNC prefixes, NTFS alternate-data-stream colons, control characters, Windows
  device names (`CON`, `NUL`, `COM1` and so on) or excessive depth. Anything written to disk
  uses COMIX's own safe file names in a private per-session folder, and reads check that the
  real path stays inside that folder.
- **Links:** symbolic links and hard links inside archives are skipped, and files on disk
  are opened only when they are regular files.
- **Isolated archive engines:** CBR files are read with UnRAR and CB7 files (and bzip2/xz
  CBT files) with 7-Zip 24.09. Both run as **WebAssembly** on worker threads, never as
  external programs. Each 7-Zip job runs in a fresh instance that can only see the comic's
  folder (read-only, which the engine enforces) and its temporary output folder. Each job has
  a time limit, and the engine is restarted if it hangs or crashes.
- **Nothing is executed:** COMIX never runs, opens or passes to the shell anything inside a
  comic file. It only decodes images, the PDF, and `ComicInfo.xml` text.
- **Encrypted files:** password-protected CBR, CB7 and PDF files are detected and
  refused with a message. COMIX never asks for passwords.
- **PDF:** documents are rendered by pdf.js in the sandboxed renderer, with scripting and XFA
  forms disabled and all fonts and decoders bundled locally.

### Resource limits

These limits stop decompression bombs and malformed files from exhausting memory or disk:

| Limit | Value |
| --- | --- |
| Comic file size | 1.5 GB |
| Entries in one archive | 5,000 |
| Pages in one comic | 2,500 |
| Size of a single page once decompressed | 100 MB |
| Total decompressed size of one comic | 2 GB |
| `ComicInfo.xml` size | 512 KB |
| One archive-engine job | 1 to 5 minutes, depending on the step |

Sizes are checked against the archive's headers *and* while the data is actually
decompressed, so a file that lies about its sizes is still stopped.

### Your files and data

Comic files are opened read-only and never modified. Reading progress is stored locally,
see [PRIVACY.md](PRIVACY.md).

## Known limitations

- **The Windows builds are not code-signed.** SmartScreen will warn on first run. Verify the
  SHA-256 checksum or the GitHub build attestation, as described in the [README](README.md#download).
- **Images and PDFs are decoded by Chromium and pdf.js.** COMIX relies on them, and on keeping
  Electron up to date, to handle malicious image or PDF data safely. A vulnerability there
  could affect COMIX.
- **The renderer and its decoders share one process per window.** A renderer exploit would
  be contained by the Chromium sandbox, not by COMIX itself.
- **The archive engines run in the main process's worker threads**, not in a separate
  sandboxed process. They are memory-safe WebAssembly with limited file access, but they are
  not an operating-system security boundary.
- **Pages from some formats are written to `%TEMP%\comix-cache`** while a comic is open.
  Other programs running as your user can read them during that time.
- **Development and build tooling** (electron-builder and its dependencies) has open
  advisories reported by `npm audit`. None of it ships in the app. `npm audit --omit=dev`
  reports no known vulnerabilities in what does ship, as of the latest release.

## Verifying a release

Each release lists SHA-256 checksums in `SHA256SUMS.txt`, and the files are built by GitHub
Actions with a signed build provenance attestation:

```powershell
Get-FileHash .\COMIX-Setup-1.0.1.exe -Algorithm SHA256
```

```powershell
gh attestation verify .\COMIX-Setup-1.0.1.exe --repo itzPardhiv/COMIX
```
