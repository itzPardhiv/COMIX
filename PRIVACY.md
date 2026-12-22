# Privacy

COMIX is built to be a private, offline reader. This page lists everything it stores and
everything it does not do. If something here doesn't match what the app actually does, please
report it as a bug.

## What COMIX does not do

- No account, sign-in or registration.
- No analytics, telemetry, usage statistics, advertising or tracking of any kind.
- No update checks and no other "phone home" requests.
- No uploads. Your comics and reading history never leave your PC.
- No changes to your comic files. COMIX only ever reads them.

Network access is blocked inside the app itself: every web request (`http`, `https`, `ws`,
`wss`, `ftp`) from its windows is cancelled, and the Content Security Policy only allows
local resources. Chromium's background networking is switched off. COMIX includes everything
it needs (fonts, PDF decoders, archive engines), so it works the same with no internet
connection.

## What COMIX stores on your PC

All of this stays on your computer, in places you can inspect and delete.

| What | Where | Why |
| --- | --- | --- |
| Recent list and reading progress (`comix-progress.json`) | `%APPDATA%\COMIX\` | Lets you resume each comic where you left off |
| Cover thumbnails (`covers\*.jpg`) | `%APPDATA%\COMIX\covers\` | Shown on the home screen and in the Recent list |
| Electron/Chromium working files (such as a GPU shader cache) | `%APPDATA%\COMIX\` | Created by the app runtime |
| Pages extracted while a comic is open (CBR, CB7 and CBT files) | `%TEMP%\comix-cache\` | Fast page turning. Deleted when you close the comic or quit COMIX; anything left behind by a crash is removed when COMIX next starts (after six hours) |

For each of the last 25 comics you opened, `comix-progress.json` holds: the file's full path
and title, its format, the last page you read and the page count, the time you last opened
it, and your view settings for that comic (layout, manga mode, zoom, fit, rotation, bookmarks,
colour adjustments). Because it stores full file paths, the folder names on your PC appear in
it, so keep that in mind if you share this file.

### Clearing your data

- **In the app:** open **Recent** and choose **Clear list**. This deletes the recent list,
  the saved progress and the cover thumbnails.
- **Completely:** quit COMIX and delete the `%APPDATA%\COMIX` folder. Uninstalling COMIX
  does not delete this folder, so your progress survives a reinstall.

The portable version uses the same `%APPDATA%\COMIX` folder.

## Things outside COMIX's control

- **Windows itself** may contact Microsoft about COMIX, for example SmartScreen reputation
  checks when you run a downloaded program, or Windows Error Reporting if the app crashes.
  These follow your Windows privacy settings, not COMIX.
- **File associations:** if you let the installer associate comic file types with COMIX,
  Windows records that, as it does for any program.
- **Files you open** come from wherever you got them. COMIX never runs anything inside them,
  but it can't vouch for their contents.

## Changes

If a future version changes any of this, the change will be listed in
[CHANGELOG.md](CHANGELOG.md) and on this page.
