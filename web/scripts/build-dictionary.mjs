// Converts the cedict-json package into a compact tab-separated file served to the browser.
// Line format: traditional \t simplified \t numbered pinyin \t definitions joined by "/"
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'dict');
const outFile = join(outDir, 'cedict.txt');

if (process.argv.includes('--if-missing') && existsSync(outFile)) process.exit(0);

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve('cedict-json'));
const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const entries = JSON.parse(readFileSync(join(pkgDir, 'cedict.json'), 'utf8'));

const lines = entries.map((e) =>
  [e.traditional, e.simplified, e.pinyin, e.english.join('/')].join('\t'),
);

mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, lines.join('\n'));
copyFileSync(join(pkgDir, 'LICENSE'), join(outDir, 'LICENSE.txt'));
console.log(`Wrote ${lines.length} CC-CEDICT entries (cedict-json ${pkg.version}) to ${outFile}`);
