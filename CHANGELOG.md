# Changelog

All notable changes to COMIX are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [1.0.2] - 2026-12-19

First public release.

### Reading

- Opens CBR (RAR 4/5, solid and non-solid), CBZ, CB7, CBT (plain, gzip, bzip2, xz), PDF, and
  JPG/PNG/WEBP images or folders of images. Formats are detected from file contents.
- Single-page, two-page (with solo cover) and continuous vertical layouts.
- Manga right-to-left mode, applied to spreads, arrow keys, click zones and the page slider.
  It is picked up automatically from `ComicInfo.xml`.
- Fit to screen, width or height, actual size, smooth zoom, a magnifier loupe and rotation.
- Saves your last page, layout, zoom, bookmarks and colour settings for each comic.
- Recent list with cover thumbnails, a page and bookmark grid, auto-read, fullscreen,
  eye-comfort colour controls and keyboard shortcuts.

### Privacy and security

- Fully offline: no accounts, telemetry, analytics or update checks, and all web requests
  are blocked.
- Hardened Electron: sandboxed, context-isolated renderer, strict CSP, validated IPC,
  blocked navigation, pop-ups and permissions, and restrictive Electron fuses.
- Archive safety: path-traversal and link protection, size, entry, page and time limits,
  and clear messages for encrypted, damaged or unsupported files.
- RAR and 7-Zip decoding uses WebAssembly engines on worker threads (UnRAR via
  node-unrar-js, and 7-Zip 24.09 via 7z-wasm). No external programs are launched.

### Distribution

- Windows x64 NSIS installer and portable executable, built by GitHub Actions with SHA-256
  checksums and a build provenance attestation. The builds are not code-signed.
- Each launch of the portable executable unpacks into its own private folder, so opening a
  second comic while COMIX is running can't disturb the running copy.
- Works from any install or unpack folder, including paths with Windows short names (`~`),
  brackets or `#`.

## [1.0.1] - 2026-12-19 (not released)

Tagged but never published. The release checks found that when COMIX ran from a folder whose
path contains characters such as `~` (as when the portable build unpacks into a Windows
short-name temp folder), it rejected requests from its own window, so no comic could be
opened. Fixed in 1.0.2.

## [1.0.0] - 2026-12-19 (not released)

Tagged but never published. The release checks found that, in the portable build, opening
a second comic while COMIX was running could delete files the running copy still needed.
Fixed in 1.0.1.

[1.0.2]: https://github.com/itzPardhiv/COMIX/releases/tag/v1.0.2
[1.0.1]: https://github.com/itzPardhiv/COMIX/tree/v1.0.1
[1.0.0]: https://github.com/itzPardhiv/COMIX/tree/v1.0.0
