# COMIX

A comic reader for Windows that works offline and keeps to itself.

**Your comics. Your privacy. Your control.**

![The COMIX home screen, showing six comic covers with reading progress under each](docs/screenshots/library.jpg)

Open a CBR, CBZ, CB7, CBT or PDF and start reading. COMIX remembers the page you stopped on. It has
no account, no ads and no tracking, it doesn't connect to the internet, and it never changes your
comic files.

**[Download the latest version](https://github.com/itzPardhiv/COMIX/releases/latest)** for Windows 10
or 11 (64-bit):

- `COMIX-Setup-<version>.exe` installs it for your user account and can open comic files when you
  double-click them.
- `COMIX-Portable-<version>.exe` runs without installing.

## Windows will warn you the first time

COMIX isn't code-signed yet, so Windows SmartScreen may say "Windows protected your PC". To get past
it, click **More info**, then **Run anyway**.

Check the file first. Run this and compare the result with `SHA256SUMS.txt` on the release page:

```powershell
Get-FileHash .\COMIX-Setup-1.1.0.exe -Algorithm SHA256
```

GitHub Actions builds every release from the code in this repository. If you have the GitHub CLI, you
can confirm that too:

```powershell
gh attestation verify .\COMIX-Setup-1.1.0.exe --repo itzPardhiv/COMIX
```

## Reading

![Two manga pages side by side, read right to left](docs/screenshots/spread.jpg)

Read one page at a time, two pages side by side, or scroll the whole issue. Manga mode reads right to
left, and flips the arrow keys, the click areas and the page slider to match. You can bookmark pages,
jump around from a grid of all pages, zoom in with a magnifier, or let the pages turn on their own.

If a scan is too bright, too yellow or too faint, you can adjust its colours. That only changes what
you see, not the file.

![The tools panel, with page size, reading and colour controls](docs/screenshots/tools.jpg)

| Key | What it does |
| --- | --- |
| Right Arrow or Space | Next page (Left Arrow in manga mode) |
| Left Arrow or Shift + Space | Previous page (Right Arrow in manga mode) |
| Home, End | First page, last page |
| 1, 2, 3 | One page, two pages, scroll |
| M | Manga mode |
| +, −, 0 | Zoom in, zoom out, fit to screen |
| Ctrl + mouse wheel | Smooth zoom |
| F | Full screen |
| G | All pages and bookmarks |
| B | Bookmark this page |
| R | Rotate |
| L | Magnifier |
| A | Turn pages automatically |
| I | About this comic |
| H | Show or hide the toolbar |
| Ctrl + O | Open a comic |

## Formats

| Format | Works with |
| --- | --- |
| CBR | RAR 4 and RAR 5 |
| CBZ | Stored and deflate ZIP |
| CB7 | LZMA, LZMA2 and other common 7-Zip methods |
| CBT | Plain, gzip, bzip2 and xz TAR |
| PDF | Including scanned pages |
| Pictures | JPG, PNG and WEBP, opened one by one or as a folder |

COMIX looks inside the file instead of trusting its name, so a `.cbr` that is really a ZIP still
opens. Page 2 comes before page 10. If a comic includes `ComicInfo.xml`, COMIX reads the title, the
credits and the manga setting from it.

It can't open password-protected files, or files over the [size limits](SECURITY.md#resource-limits).
It tells you when that is the problem.

## Privacy and security

COMIX saves your recent comics, your place in each one and small cover pictures, all on your own PC.
**Recent → Clear list** deletes them. [PRIVACY.md](PRIVACY.md) lists every file it writes.

Comic files come from all over the internet, so COMIX doesn't trust them. It limits how much an
archive can unpack, ignores entries that try to write outside their folder, never runs anything it
finds inside, and blocks its own window from reaching the web. [SECURITY.md](SECURITY.md) covers how
that works, what the known limits are, and how to report a problem privately.

## Uninstall

Go to **Settings → Apps → Installed apps**, find COMIX and choose **Uninstall**. For the portable
version, delete the file. Your reading progress stays in `%APPDATA%\COMIX` until you delete that
folder.

## Build it yourself

You need Windows and [Node.js](https://nodejs.org/) 22.12 or newer.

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

`npm test` runs the unit and security tests, `npm run test:e2e` drives the real app through every
format, and `npm run dist` builds the installer and the portable version into `release/`.

Bug reports and fixes are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how.

## Licence

[MIT](LICENSE). The Windows builds also include Electron, React, pdf.js, 7-Zip, UnRAR and other
projects under their own licences, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

COMIX doesn't come with any comics. The ones in these screenshots were made up for this page.
