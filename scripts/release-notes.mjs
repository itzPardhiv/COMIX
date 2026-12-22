// Prints the GitHub release notes for a version: its CHANGELOG section, downloads, checksums,
// how to verify them, what was tested, and licence information.
//
// Usage: node scripts/release-notes.mjs <version> <SHA256SUMS.txt> <workflow-run-url> <owner/repo>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [version, sumsFile, runUrl, repo] = process.argv.slice(2);
if (!version || !sumsFile || !runUrl || !repo) {
  console.error('Usage: node scripts/release-notes.mjs <version> <SHA256SUMS.txt> <run-url> <owner/repo>');
  process.exit(2);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
const lines = changelog.split(/\r?\n/);
const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
const length = lines.slice(start + 1).findIndex((line) => /^## |^\[[^\]]+\]:/.test(line));
const section = start < 0 ? '' : lines.slice(start + 1, length < 0 ? undefined : start + 1 + length).join('\n').trim();
if (!section) {
  console.error(`CHANGELOG.md has no section for ${version}`);
  process.exit(1);
}
const sums = fs.readFileSync(sumsFile, 'utf8').replace(/\r/g, '').trim();
const setup = `COMIX-Setup-${version}.exe`;
const portable = `COMIX-Portable-${version}.exe`;

process.stdout.write(`${section}

## Which file to download

- **${setup}** installs COMIX for your user account and can open comic files when you double-click them.
- **${portable}** runs without installing.

For Windows 10 and 11, 64-bit.

> [!IMPORTANT]
> COMIX isn't code-signed yet, so Windows SmartScreen may say "Windows protected your PC". Check the
> file as shown below, then choose **More info**, then **Run anyway**.

## Check your download

\`\`\`text
${sums}
\`\`\`

\`\`\`powershell
Get-FileHash .\\${setup} -Algorithm SHA256
\`\`\`

GitHub Actions built both files from the tagged source. With the GitHub CLI you can confirm that:

\`\`\`powershell
gh attestation verify .\\${setup} --repo ${repo}
\`\`\`

Before this release was created, [the same run](${runUrl}) tested every format in the app and in the
portable version, then installed COMIX on a clean Windows machine, tested it there and uninstalled it.

COMIX is MIT-licensed. The other projects inside it are listed in
[THIRD_PARTY_NOTICES.md](https://github.com/${repo}/blob/v${version}/THIRD_PARTY_NOTICES.md).
`);
