// Writes web/static/licenses.txt: the licences and copyright notices of what the browser downloads (the Terms link to it).
// Run it again whenever a dependency changes, from web/ in a container with the app installed and built (see "Licences" in AGENTS.md):
//   npm ci && npx vite build && node ../tools/licenses.ts
// It reads the build's source maps to see which packages really are in the bundle, and fetches a few upstream texts
// (Hunspell, Typst's fonts) from their pinned releases.
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from 'node:fs';

const TYPST_ASSETS = 'v0.15.0'; // must match server/src/typst.ts (the fonts it serves)
const read = (p: string) => readFileSync(p, 'utf8');
const pkg = (name: string): Record<string, any> => JSON.parse(read(`node_modules/${name}/package.json`));
const fetchText = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.text();
};
const licenseFile = (name: string) => {
  const dir = `node_modules/${name}`;
  const f = readdirSync(dir).find((f: string) => /^(licen[sc]e|copying)([-.]|$)/i.test(f) && statSync(`${dir}/${f}`).isFile());
  return f ? read(`${dir}/${f}`).trim() : undefined;
};
const bar = '='.repeat(78);
const section = (title: string) => `\n${bar}\n${title}\n${bar}\n`;

// 1. Which packages are in the bundle
const walk = (d: string): string[] => readdirSync(d).flatMap((f: string) => (statSync(`${d}/${f}`).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]));
const bundled = new Set<string>();
for (const f of walk('build').filter((f) => f.endsWith('.map')))
  for (const s of JSON.parse(read(f)).sources ?? []) {
    const i = s.lastIndexOf('node_modules/');
    if (i >= 0) {
      const p = s.slice(i + 13).split('/');
      bundled.add(p[0].startsWith('@') ? `${p[0]}/${p[1]}` : p[0]);
    }
  }
// What loads without being in a source map: the fonts and the two WebAssembly engines
const extra = ['@fontsource/ibm-plex-sans', '@fontsource/ibm-plex-mono', 'katex', 'harper.js', '@farscrl/hunspell-wasm', 'dictionary-sv', 'dictionary-es', 'dictionary-fr', 'dictionary-de', '@myriaddreamin/typst.ts'];
for (const e of extra) bundled.add(e);
const names = [...bundled].sort();

// 2. Group the licence texts: one copy for all the packages that share it
const groups = new Map<string, string[]>();
const own = new Map<string, string>(); // a package without a licence file of its own
own.set('@myriaddreamin/typst-ts-web-compiler', '@myriaddreamin/typst.ts');
const rows: string[] = [];
for (const name of names) {
  const p = pkg(name);
  const text = licenseFile(name) ?? (own.has(name) ? licenseFile(own.get(name)!) : undefined);
  if (!text) throw new Error(`no licence text for ${name}`);
  const key = text.replace(/\s+/g, ' ');
  groups.set(key, [...(groups.get(key) ?? []), name]);
  rows.push(`  ${`${p.name}@${p.version}`.padEnd(46)} ${typeof p.license === 'string' ? p.license : p.license?.type}`);
}
const texts = new Map<string, string>();
for (const name of names) {
  const text = licenseFile(name) ?? licenseFile(own.get(name) ?? '');
  texts.set(text!.replace(/\s+/g, ' '), text!);
}

// 3. Upstream texts
const hunspellVersion = /HUNSPELL_VERSION = "([\d.]+)"/.exec(read('node_modules/@farscrl/hunspell-wasm/dist/index.mjs'))![1];
const raw = (repo: string, ref: string, path: string) => fetchText(`https://raw.githubusercontent.com/${repo}/${ref}/${path}`);
const [mpl, hunspellSource, notice] = await Promise.all([
  raw('hunspell/hunspell', `v${hunspellVersion}`, 'COPYING.MPL'),
  raw('hunspell/hunspell', `v${hunspellVersion}`, 'src/hunspell/hunspell.cxx'),
  raw('typst/typst-assets', TYPST_ASSETS, 'NOTICE'),
]);
const hunspellNotice = /\/\* \*{5} BEGIN LICENSE BLOCK[\s\S]*?END LICENSE BLOCK \*{5} \*\//.exec(hunspellSource)![0].replace(/^\/\* |^ \* ?| \*\/$/gm, '').trim();
const noticeSections = notice.split(/^={80}$/m).map((s) => s.trim());
const noticeFor = (needle: string) => {
  const s = noticeSections.find((s) => s.includes(needle));
  if (!s) throw new Error(`Typst assets NOTICE has no section for ${needle}`);
  return s;
};
const gpl = read('/usr/share/common-licenses/GPL-3').trim();
const lgpl = read('/usr/share/common-licenses/LGPL-3').trim();
const mpl2 = read('/usr/share/common-licenses/MPL-2.0').trim();

const harper = pkg('harper.js'), dict = pkg('dictionary-sv'), dictEs = pkg('dictionary-es'), dictFr = pkg('dictionary-fr'), dictDe = pkg('dictionary-de'), typst = pkg('@myriaddreamin/typst.ts');
const out: string[] = [];
out.push(`typewrit: open-source licences and notices

typewrit is built on open-source software. This file lists what your browser downloads from typewrit.app, with the
licence and the copyright notices each part asks us to pass on, and where its source code is. It is generated from
the app's build and was last updated on ${new Date().toISOString().slice(0, 10)}.`);

out.push(section('1. Spell checking (runs in your browser; your text is never sent anywhere)'));
out.push(`Harper ${harper.version}: English spelling and grammar
  Licence: Apache License 2.0 (text in section 4, under harper.js). Source: https://github.com/Automattic/harper
  Copyright: Harper contributors. It is loaded as WebAssembly together with the word list Harper ships.

Hunspell ${hunspellVersion}: the spelling engine for Swedish, Spanish, French and German, compiled to WebAssembly with @farscrl/hunspell-wasm (MIT, section 4)
  Hunspell is tri-licensed (MPL 1.1, GPL 2.0 or later, LGPL 2.1 or later). typewrit uses it under the Mozilla Public
  License 1.1 (text in section 6). Source code of this version: https://github.com/hunspell/hunspell/tree/v${hunspellVersion}
  Source of the WebAssembly build: https://github.com/farscrl/hunspell-wasm
  Hunspell's notice, from its source:

${hunspellNotice.replace(/^/gm, '    ')}

Word lists for the Hunspell spell checker (served unchanged from the npm packages, as index.aff and index.dic;
the files are plain text and are themselves the source). All four are packaged by Titus Wormer from
https://github.com/wooorm/dictionaries (source of each: that repository, folder dictionaries/<code>).

  Swedish (dictionary-sv ${dict.version})
    Maintained by Göran Andersson <goran@init.se>. Copyright © 2003-19 Göran Andersson <goran@init.se>.
    Licence: GNU Lesser General Public License version 3 (text in section 7, which builds on the GNU GPL version 3).
    Source: https://github.com/wooorm/dictionaries/tree/main/dictionaries/sv

  Spanish (dictionary-es ${dictEs.version})
    "Diccionario para corrección ortográfica en español" for LibreOffice / Apache OpenOffice (es_ES), by its authors
    (see the notice in section 4). Offered under the GNU GPL 3, the GNU LGPL 3 or the Mozilla Public License 1.1;
    typewrit uses it under the Mozilla Public License 1.1 (section 6).
    Source: https://github.com/wooorm/dictionaries/tree/main/dictionaries/es

  French (dictionary-fr ${dictFr.version})
    "Dictionnaires orthographiques français" by Olivier R. and contributors, from Grammalecte (https://grammalecte.net/).
    Licence: Mozilla Public License 2.0 (text in section 9).
    Source: https://github.com/wooorm/dictionaries/tree/main/dictionaries/fr

  German (dictionary-de ${dictDe.version})
    igerman98, Copyright (C) 1999-2016 Björn Jacke <bjoern@j3e.de>. Licence: GNU General Public License version 2 or
    3, used here under version 3 (text in section 8). The word list is data that Hunspell reads; it is not linked into
    typewrit's code. Source: https://github.com/wooorm/dictionaries/tree/main/dictionaries/de
    and https://www.j3e.de/ispell/igerman98/`);

out.push(section('2. Typst (the compiler that makes the preview of Typst projects, in WebAssembly)'));
out.push(`Typst: Apache License 2.0. Source: https://github.com/typst/typst
typst.ts ${typst.version}: Apache License 2.0. Source: https://github.com/Myriad-Dreamin/typst.ts
Both WebAssembly engines above (Typst, Harper) also contain Rust libraries, mostly under the MIT and Apache 2.0 licences;
their lists are in the Cargo.lock files of the two source repositories.`);

out.push(section('3. Fonts'));
out.push(`IBM Plex Sans and IBM Plex Mono (the app's text), packaged by Fontsource. SIL Open Font License 1.1.
  Copyright 2019 IBM Corp. All rights reserved. Source: https://github.com/IBM/plex
KaTeX fonts (maths in Markdown). SIL Open Font License 1.1.
  Copyright (c) 2009-2010 Design Science, Inc. (www.mathjax.org); Copyright (c) 2014-2018 Khan Academy (www.khanacademy.org),
  with Reserved Font Names KaTeX_AMS, KaTeX_Caligraphic, KaTeX_Fraktur, KaTeX_Main, KaTeX_Math, KaTeX_SansSerif,
  KaTeX_Script, KaTeX_Size1 to 4, KaTeX_Typewriter. Source: https://github.com/KaTeX/KaTeX
  (The licence text is below, in the notice for Libertinus Serif. The IBM Plex licence text is in section 4.)
The fonts that Typst projects are drawn with, served unchanged from typst-assets ${TYPST_ASSETS}
(https://github.com/typst/typst-assets): Libertinus Serif (SIL Open Font License 1.1), New Computer Modern (GUST Font
License; NewCM10-Regular under the GNU GPL version 3 or later with the Font Exception and Distribution Exception) and
DejaVu Sans Mono (Bitstream Vera and DejaVu licence). Their notices, as published by typst-assets:`);
out.push('\n' + noticeFor('Libertinus Serif'));
out.push('\n' + noticeFor('GUST Font License'));
out.push('\n' + noticeFor('DejaVu fonts'));
const cm = noticeFor('NewCM10-Regular font');
out.push('\n' + cm.slice(0, cm.indexOf('GNU GENERAL PUBLIC LICENSE')).trim() + '\n(The GNU GPL version 3 is in section 8.)');

out.push(section('4. JavaScript libraries and the other software in the app'));
out.push(rows.join('\n') + '\n\nThe licence texts of these packages, one copy for each group that shares one:');
for (const [key, who] of groups) out.push(`\n--- ${who.join(', ')}\n\n${texts.get(key)}`);

const monaco = read('node_modules/monaco-editor/ThirdPartyNotices.txt').trim();
out.push(section('5. Notices that come with Monaco Editor (the code editor), for what it includes'));
out.push(monaco);

out.push(section('6. Mozilla Public License 1.1 (Hunspell, and the Spanish word list)'));
out.push(mpl.trim());
out.push(section('7. GNU Lesser General Public License, version 3 (Swedish word list)'));
out.push(lgpl);
out.push(section('8. GNU General Public License, version 3 (what the LGPL builds on; also New Computer Modern and the German word list)'));
out.push(gpl);
out.push(section('9. Mozilla Public License 2.0 (French word list)'));
out.push(mpl2);
writeFileSync('static/licenses.txt', out.join('\n') + '\n');
console.log(`static/licenses.txt: ${names.length} packages, ${Math.round(out.join('\n').length / 1024)} KB`);
