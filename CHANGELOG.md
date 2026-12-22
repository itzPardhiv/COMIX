# Changelog

All notable changes to COMIX are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## Unreleased

- Titles and credits from `ComicInfo.xml` that contain escaped characters such as `&amp;quot;` are
  now shown correctly.

## [1.1.0] - 2026-12-22

First public release.

### Reading

- Opens CBR (RAR 4 and 5), CBZ, CB7, CBT (plain, gzip, bzip2, xz), PDF, and JPG, PNG and WEBP
  pictures or folders of pictures. The format is detected from the file's contents.
- One page, two pages (with the cover on its own if you like) or continuous scrolling.
- Manga mode, right to left, for spreads, arrow keys, click areas and the page slider. It turns
  on by itself when `ComicInfo.xml` asks for it.
- Fit to screen, width or height, actual size, smooth zoom, a magnifier and rotation.
- Remembers your page, layout, zoom, bookmarks and colour settings for each comic.
- A home screen with the covers of your recent comics, a grid of all pages, automatic page
  turning, full screen, colour adjustments and keyboard shortcuts.

### Look

- Redesigned since the earlier test builds: flat colours, larger covers, a simpler toolbar and a
  new icon. Pages are shown exactly as drawn, with no shading over the middle of a spread.
- Fit to screen uses the full width of the window.

### Privacy and security

- Works offline, with no accounts, telemetry, analytics or update checks. All web requests are
  blocked.
- Sandboxed, context-isolated window with a strict Content Security Policy, checked messages
  between processes, and blocked navigation, pop-ups and permissions.
- Archives are checked for path traversal and links, and have size, page-count and time limits.
  Encrypted, damaged and unsupported files get a clear message.
- RAR and 7-Zip files are read by WebAssembly engines on worker threads. No other programs are
  started.

### Download

- An installer and a portable version for 64-bit Windows, built by GitHub Actions with SHA-256
  checksums and a build provenance attestation. They are not code-signed.

## 1.0.0 to 1.0.2 (not released)

These versions were tagged while testing the release process, and none was published. Testing
them found two bugs in the portable version, both fixed before 1.1.0: opening a second comic
could delete files the running copy still needed (1.0.0), and no comic would open when the path
to COMIX contained characters such as `~` (1.0.1).

[1.1.0]: https://github.com/itzPardhiv/COMIX/releases/tag/v1.1.0
