// Copies the pdf.js resources COMIX needs for fully offline PDF rendering into public/pdfjs/.
// The PDF JavaScript engine (quickjs) is deliberately left out: COMIX never runs scripts
// embedded in PDF files.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'node_modules', 'pdfjs-dist');
const dest = path.join(root, 'public', 'pdfjs');

fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });

for (const dir of ['cmaps', 'standard_fonts', 'iccs']) {
  fs.cpSync(path.join(src, dir), path.join(dest, dir), { recursive: true });
}
fs.mkdirSync(path.join(dest, 'wasm'), { recursive: true });
for (const file of fs.readdirSync(path.join(src, 'wasm'))) {
  if (/quickjs/i.test(file)) continue;
  fs.copyFileSync(path.join(src, 'wasm', file), path.join(dest, 'wasm', file));
}
fs.copyFileSync(path.join(src, 'LICENSE'), path.join(dest, 'LICENSE'));
console.log('pdf.js offline assets copied to public/pdfjs');
