// Writes the list of the game's files, with a fingerprint of their content, into sw.js.
// Netlify runs it at every deployment (see netlify.toml); run it by hand to test offline play locally:
//   node tools/offline.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const walk = (d) => readdirSync(join(root, d)).flatMap((n) => { const p = d ? `${d}/${n}` : n; return statSync(join(root, p)).isDirectory() ? walk(p) : [p]; });
const skip = (p) => /(^|\/)(LICEN[CS]E|\.)/.test(p) || /\.(md|txt)$/.test(p) || p.startsWith('assets/store/'); // store: pictures shown only by the installer
const files = [...['index.html', 'style.css', 'ultra.css', 'fonts.css', 'manifest.webmanifest', 'icon.svg'], ...walk('icons'), ...walk('lib'), ...walk('src'), ...walk('assets')].filter((p) => !skip(p)).sort();
// "core" is what a version needs to start: it is fetched whole before the version is used
const isCore = (p) => !p.startsWith('assets/') || p.startsWith('assets/fonts/');
const list = {};
for (const p of files) { const b = readFileSync(join(root, p)); list[p] = [createHash('sha256').update(b).digest('hex').slice(0, 12), b.length, isCore(p) ? 1 : 0]; }
const version = createHash('sha256').update(JSON.stringify(list)).digest('hex').slice(0, 10);
const sw = join(root, 'sw.js'), a = '/* files:start */', z = '/* files:end */', s = readFileSync(sw, 'utf8'), i = s.indexOf(a), j = s.indexOf(z);
if (i < 0 || j < 0) throw new Error('sw.js: markers not found');
writeFileSync(sw, `${s.slice(0, i + a.length)}\nconst VERSION = '${version}';\nconst FILES = {\n${files.map((p) => `  '${p}': ${JSON.stringify(list[p])},`).join('\n')}\n};\n${s.slice(j)}`);
const sum = (k) => (files.filter((p) => list[p][2] === k).reduce((t, p) => t + list[p][1], 0) / 1048576).toFixed(1);
console.log(`${files.length} fichiers, version ${version} : ${sum(1)} Mo pour démarrer, ${sum(0)} Mo de décors et personnages`);
