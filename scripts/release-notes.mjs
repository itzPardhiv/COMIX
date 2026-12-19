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
const escaped = version.replace(/\./g, '\\.');
const section = changelog.match(new RegExp(`^## \\[${escaped}\\][^\\n]*\\n([\\s\\S]*?)(?=^## \\[|^\\[[^\\]]+\\]:)`, 'm'));
if (!section) {
  console.error(`CHANGELOG.md has no section for ${version}`);
  process.exit(1);
}
const sums = fs.readFileSync(sumsFile, 'utf8').trim();
const setup = `COMIX-Setup-${version}.exe`;
const portable = `COMIX-Portable-${version}.exe`;

process.stdout.write(`${section[1].trim()}

## Downloads

| File | Use it if |
| --- | --- |
| \`${setup}\` | You want COMIX installed for your user account, with shortcuts and comic file associations |
| \`${portable}\` | You want a single file to run without installing |
| \`SHA256SUMS.txt\` | You want to check your download |

Windows 10 or 11, 64-bit.

> [!IMPORTANT]
> These builds are **not code-signed**, so Windows SmartScreen may say "Windows protected your PC".
> Choose **More info → Run anyway** only after checking the file as shown below.

## Verify your download

SHA-256 checksums:

\`\`\`text
${sums}
\`\`\`

\`\`\`powershell
Get-FileHash .\\${setup} -Algorithm SHA256
\`\`\`

Both executables were built by GitHub Actions from the tagged source and have a signed
[build provenance attestation](https://github.com/${repo}/attestations). To verify one with the GitHub CLI:

\`\`\`powershell
gh attestation verify .\\${setup} --repo ${repo}
\`\`\`

## Build and test results

The [release workflow run](${runUrl}) built these files and only created this release after
every check passed:

- \`npm audit --omit=dev\`: no known vulnerabilities in shipped dependencies
- Type checks, plus unit and security tests (format parsing, path traversal, decompression
  limits, encrypted and damaged archives, the archive engine sandbox)
- End-to-end tests of the development build and of the packaged app: every format, reading
  modes, error messages, blocked network and navigation, and saved progress
- The portable build passed the same packaged-app test
- The installer was installed silently on a clean Windows runner. The installed app passed the
  packaged-app test, then it was uninstalled and its files, shortcuts, file associations and
  Apps & features entry were all confirmed removed

## Licence

COMIX is MIT-licensed. The builds include third-party components under their own licences
(Electron/Chromium, React, pdf.js, 7-Zip under the LGPL, UnRAR under the unRAR licence, and
others). See \`THIRD_PARTY_NOTICES.md\` in the install folder or the
[repository](https://github.com/${repo}/blob/v${version}/THIRD_PARTY_NOTICES.md).
`);
