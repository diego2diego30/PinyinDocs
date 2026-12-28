// Converts the @langle packages of each language into one text file for the browser.
// Line formats (tab-separated):
//   W  word  IPA  gender  meanings     meanings: "part of speech: meaning", joined by U+001F
//   F  base word  forms joined by "|"  forms that have only this base word
//   M  form  base words joined by "|"  forms with more base words, the most usual first
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'dict');
const LANGUAGES = { it: 'italian', fr: 'french' };

const require = createRequire(import.meta.url);
const root = (name) => dirname(require.resolve(`${name}/package.json`));
const read = (dir, file) => JSON.parse(readFileSync(join(dir, file), 'utf8'));
/** The large files are split into parts. The index names them. */
const readParts = (dir) => Object.assign({}, ...read(dir, 'index.json').shards.map((s) => read(dir, s.file)));

for (const [code, name] of Object.entries(LANGUAGES)) {
  const outFile = join(outDir, `${name}.txt`);
  if (process.argv.includes('--if-missing') && existsSync(outFile)) continue;

  const words = root(`@langle/${code}`);
  const meanings = readParts(root(`@langle/${code}-en`));
  const forms = readParts(join(words, 'lemmas'));
  const ipa = read(words, 'ipa.json');
  const genders = new Map();
  for (const [gender, list] of Object.entries(read(words, 'gender.json'))) {
    for (const word of list) genders.set(word, gender);
  }

  const clean = (text) => text.replace(/[\t\n\r\u001f]+/g, ' ').trim();
  const lines = [];
  for (const [word, senses] of Object.entries(meanings)) {
    const list = senses.map(([part, meaning]) => clean(`${part}: ${meaning}`));
    lines.push(['W', word, ipa[word] ?? '', genders.get(word) ?? '', list.join('\u001f')].join('\t'));
  }
  const byBase = new Map();
  for (const [form, value] of Object.entries(forms)) {
    const bases = [value].flat().filter((base) => Object.hasOwn(meanings, base));
    if (bases.length > 1) lines.push(['M', form, bases.join('|')].join('\t'));
    else if (bases.length === 1 && bases[0] !== form) {
      if (!byBase.has(bases[0])) byBase.set(bases[0], []);
      byBase.get(bases[0]).push(form);
    }
  }
  for (const [base, list] of byBase) lines.push(['F', base, list.join('|')].join('\t'));

  mkdirSync(outDir, { recursive: true });
  writeFileSync(outFile, lines.join('\n'));
  copyFileSync(join(words, 'README.md'), join(outDir, `LICENSE-${name}.txt`));
  console.log(`Wrote ${Object.keys(meanings).length} ${name} entries to ${outFile}`);
}
