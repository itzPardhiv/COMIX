# COMIX

**Your comics. Your privacy. Your control.**

COMIX is a fast, offline comic reader for Windows. It opens CBR, CBZ, CB7, CBT, PDF and image
files, remembers where you stopped, and never sends anything anywhere. You don't need an account,
and it has no ads, no telemetry and no cloud sync. Your comic files are only ever read, never
changed.

![COMIX welcome screen](docs/screenshots/01-welcome.jpg)

## Download

Get the latest version from the [Releases page](https://github.com/itzPardhiv/COMIX/releases/latest):

| File | What it is |
| --- | --- |
| `COMIX-Setup-<version>.exe` | Installer for the current user. Adds Start-menu and desktop shortcuts and offers to open `.cbr`, `.cbz`, `.cb7` and `.cbt` files with COMIX. |
| `COMIX-Portable-<version>.exe` | A single file you can run from anywhere, with no installation. |
| `SHA256SUMS.txt` | Checksums to confirm your download is intact. |

Requires Windows 10 or 11 (64-bit).

> [!NOTE]
> **COMIX is not code-signed yet.** When you first run it, Windows SmartScreen may show
> "Windows protected your PC". Click **More info**, then **Run anyway**. Before you do, you can
> check that the file is the one published here:
>
> ```powershell
> Get-FileHash .\COMIX-Setup-1.0.0.exe -Algorithm SHA256
> ```
>
> The hash must match the line for that file in `SHA256SUMS.txt` on the release page. Every
> release is built by GitHub Actions from this repository and carries a
> [build provenance attestation](https://docs.github.com/actions/security-for-github-actions/using-artifact-attestations).
> With the GitHub CLI you can verify it like this:
> `gh attestation verify COMIX-Setup-1.0.0.exe --repo itzPardhiv/COMIX`

### Uninstall

Open **Settings → Apps → Installed apps**, find **COMIX** and choose **Uninstall**. The portable
version needs no uninstall: just delete the file. In both cases your reading progress stays in
`%APPDATA%\COMIX` until you delete that folder. See [PRIVACY.md](PRIVACY.md).

## Supported formats

| Format | Notes |
| --- | --- |
| **CBR** (RAR) | RAR 4 and RAR 5, solid and non-solid |
| **CBZ** (ZIP) | Stored and deflate-compressed |
| **CB7** (7z) | Solid and non-solid; LZMA, LZMA2 and other common 7-Zip methods |
| **CBT** (TAR) | Plain, gzip, bzip2 and xz compressed |
| **PDF** | Rendered with Mozilla's pdf.js, including scanned (JPEG 2000) pages |
| **Images** | JPG/JPEG, PNG and WEBP. Open several at once, or drop in a folder of pages. |

COMIX reads the file's content to work out its real format, so it doesn't rely on the
extension. A `.cbr` that is really a ZIP still opens. Pages are sorted in natural order
(`page2` before `page10`), and `ComicInfo.xml` metadata is read when present, including
the manga reading-direction flag.

**Not supported:** password-protected or encrypted archives and PDFs, and comics larger than
the [safety limits](SECURITY.md#resource-limits). COMIX shows a clear message for these
files instead of failing silently.

## Reading features

- **Single page**, **two-page spreads** (with an optional solo cover) and **continuous vertical
  scrolling**
- **Manga mode** (right to left), which also mirrors arrow keys, click zones and the page slider
- **Fit to screen, width or height**, actual size, smooth Ctrl + wheel zoom, and a magnifier loupe
- **Resume where you left off**: your last page, layout, zoom and bookmarks are saved for each comic
- **Bookmarks** and a page grid for quick jumps
- **Eye-comfort controls**: brightness, contrast, saturation, night warmth and a black-and-white
  ink mode
- Rotation, auto-read, fullscreen, drag and drop, and a **Recent** list with cover thumbnails

![Two-page spread in manga mode](docs/screenshots/03-cbr-double-rtl.jpg)

| Pages and bookmarks | Display tools |
| --- | --- |
| ![Page grid](docs/screenshots/07-page-grid.jpg) | ![Display tools](docs/screenshots/08-display-tools.jpg) |

### Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Right Arrow / Space | Next page (Left Arrow in manga mode) |
| Left Arrow / Shift + Space | Previous page (Right Arrow in manga mode) |
| Home / End | First / last page |
| 1 / 2 / 3 | Single / double / vertical layout |
| M | Toggle manga (right-to-left) mode |
| + / − / 0 | Zoom in / zoom out / fit to screen |
| Ctrl + mouse wheel | Smooth zoom |
| F / Escape | Toggle fullscreen / exit or close |
| G | Pages and bookmarks grid |
| B | Bookmark the current page |
| R | Rotate 90° |
| L | Magnifier loupe |
| A | Auto-read |
| I | Comic info and metadata |
| H | Show or hide the toolbar |
| Ctrl + O | Open a file |

Click the **?** button in the toolbar for the full list.

## Privacy

COMIX has no accounts, analytics, telemetry, ads or update checks, and it never uploads your
files. The app blocks every web request its windows try to make. The only data it keeps is
your recent list, reading progress and small cover thumbnails, stored on your PC, and you can
clear it from the app. The details are in [PRIVACY.md](PRIVACY.md).

## Security

Comic archives come from anywhere, so COMIX treats every file as untrusted:

- Pages are decoded in sandboxed, isolated renderer and worker code. The app never runs
  anything from inside a comic file and never starts external programs.
- Archive paths are checked against path traversal ("zip slip"), and links inside archives
  are ignored.
- Size, page-count and time limits protect against decompression bombs and malformed files.
- The RAR and 7-Zip engines are WebAssembly builds that run on worker threads. They can only
  see the comic's own folder (read-only) and a private temporary folder.
- Electron is locked down with context isolation, the renderer sandbox, a strict Content
  Security Policy, validated IPC, blocked navigation and pop-ups, and hardened Electron fuses.

No software is free of bugs. [SECURITY.md](SECURITY.md) lists the measures, the known
limitations, and how to report a vulnerability privately.

## Build from source

You need [Node.js](https://nodejs.org/) 22.12 or newer (24 LTS is what CI uses) and Windows 10/11.

```powershell
git clone https://github.com/itzPardhiv/COMIX.git
```

```powershell
cd COMIX
```

```powershell
npm ci
```

```powershell
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the app with live reload |
| `npm test` | Run the unit and security tests (Vitest) |
| `npm run test:e2e` | Build, then drive the real Electron app through every format and the main features |
| `npm run dist` | Build the NSIS installer and the portable executable into `release/` |

The test comics in `tests/fixtures` are synthetic pages generated by
`tests/createFixtures.py`. The repository contains no real comics.

## Contributing

Bug reports, fixes and format edge cases are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).
For security problems, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

COMIX is released under the [MIT License](LICENSE). The Windows builds include third-party
components (Electron/Chromium, React, pdf.js, 7-Zip, UnRAR and others) under their own
licences. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

COMIX is a reader only. It ships no comics, and you are responsible for the files you open
with it.
