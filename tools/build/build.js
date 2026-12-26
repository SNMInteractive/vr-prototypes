// Makes the copy of the game that players get: the code in one bundle with short names, no comments and no source
// maps, plus the assets. The repo is the readable source; only dist/ should ever be put online.
//   npm install --prefix tools/build && npm run build --prefix tools/build      (writes dist/)
// Only 03-ape-gore-playground and the start page go in: not 01, 02, tools/ or .claude/.
import * as esbuild from 'esbuild';
import * as acorn from 'acorn';
import JsObf from '/tmp/w/node_modules/javascript-obfuscator/dist/index.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const GAME = '03-ape-gore-playground';
const SRC = path.join(REPO, GAME), DIST = path.join(REPO, 'dist'), OUT = path.join(DIST, GAME);
const ENTRY = path.join(SRC, 'index.html');

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const html = fs.readFileSync(ENTRY, 'utf8');
const script = html.match(/<script type="module">\n([\s\S]*?)<\/script>/);
if (!script) throw new Error('no module script in ' + ENTRY);

// Files are found from the module that asks for them (new URL('../assets/x', import.meta.url)). In the bundle every
// module lives in code/, so each one gets its own old address back.
const ownAddress = {
  name: 'own-address',
  setup(build) {
    build.onLoad({ filter: /\.js$/ }, (a) => {
      const code = fs.readFileSync(a.path, 'utf8');
      if (!code.includes('import.meta.url')) return;
      const at = path.relative(SRC, a.path).split(path.sep).join('/');
      return { contents: code.replaceAll('import.meta.url', `new URL(${JSON.stringify('../' + at)}, import.meta.url).href`), loader: 'js' };
    });
  },
};

const result = await esbuild.build({
  stdin: { contents: script[1], resolveDir: SRC, sourcefile: 'main.js', loader: 'js' },
  bundle: true, splitting: true, format: 'esm', target: 'es2022', minify: true, legalComments: 'none', charset: 'utf8',
  external: ['three', 'three/*'],   // (from the CDN, as in the source)
  outdir: path.join(OUT, 'code'), entryNames: '[hash]', chunkNames: '[hash]',
  plugins: [ownAddress], metafile: true, logLevel: 'warning',
});
const main = Object.entries(result.metafile.outputs).find(([, o]) => o.entryPoint)[0];

// The shaders are text to esbuild, so their comments are still there.
const SHADER = /\bvec[234]\b|\bfloat\b|gl_/;
for (const f of Object.keys(result.metafile.outputs)) {
  let code = fs.readFileSync(f, 'utf8'), out = '', at = 0;
  const parts = [];
  (function walk(n) {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'TemplateLiteral' && SHADER.test(n.quasis.map((q) => q.value.raw).join(''))) parts.push(...n.quasis);
    for (const k in n) if (n[k] && typeof n[k] === 'object') walk(n[k]);
  })(acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' }));
  for (const q of parts.sort((a, b) => a.start - b.start)) {
    // (a comment that runs on into a ${...} stays: without its // the rest would become code)
    const line = q.tail ? /[ \t]*\/\/[^\n]*/g : /[ \t]*\/\/[^\n]*(?=\n)/g;
    out += code.slice(at, q.start) + code.slice(q.start, q.end).replace(line, '').replace(/\n\s*(?=\n)/g, '');
    at = q.end;
  }
  fs.writeFileSync(f, out + code.slice(at));
}

for (const f of Object.keys(result.metafile.outputs)) {
  const r = JsObf.obfuscate(fs.readFileSync(f, 'utf8'), {
    compact: true, target: 'browser',
    identifierNamesGenerator: 'mangled-shuffled',
    renameGlobals: false, renameProperties: false,
    // light: identifiers are already hashed by esbuild; string-array hides literals (event/uniform names, URLs).
    // The per-call transforms (control flow, dead code, number/key rewriting, string splitting) are OFF so the
    // Quest's frame rate is not hit; string decoding is a one-time cost at load.
    stringArray: true, stringArrayThreshold: 0.8, stringArrayEncoding: ['base64'],
    stringArrayRotate: true, stringArrayShuffle: true, splitStrings: false,
    stringArrayWrappersCount: 0, stringArrayIndexShift: false,
    numbersToExpressions: false, transformObjectKeys: false, simplify: true,
    controlFlowFlattening: false, deadCodeInjection: false, selfDefending: false,
    debugProtection: false, disableConsoleOutput: false, unicodeEscapeSequence: false,
  });
  fs.writeFileSync(f, r.getObfuscatedCode());
}

// The page: the same, with the bundle in place of the script, and without comments.
const page = html.replace(script[0], () => `<script type="module" src="code/${path.basename(main)}"></script>`)
  .replace(/<!--[\s\S]*?-->\n?/g, '')
  .replace(/<style>([\s\S]*?)<\/style>/g, (_, css) => `<style>${esbuild.transformSync(css, { loader: 'css', minify: true }).code.trim()}</style>`)
  .replace(/<script>\n([\s\S]*?)<\/script>/g, (_, js) => `<script>${esbuild.transformSync(js, { loader: 'js', minify: true }).code.trim()}</script>`);
fs.writeFileSync(path.join(OUT, 'index.html'), page);
fs.copyFileSync(path.join(REPO, 'index.html'), path.join(DIST, 'index.html'));
fs.copyFileSync(path.join(REPO, '.nojekyll'), path.join(DIST, '.nojekyll'));

// Everything that is not code, at its old address (licences too: they have to come along).
const bundled = new Set(Object.keys(result.metafile.inputs).map((f) => path.resolve(f)));
(function copy(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const from = path.join(dir, e.name), to = path.join(OUT, path.relative(SRC, from));
    if (e.isDirectory()) { copy(from); continue; }
    if (from === ENTRY || bundled.has(from) || e.name.endsWith('.js')) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
})(SRC);

// Classic scripts, loaded by address and not by import: Photon's SDK.
for (const f of ['net/photon-realtime.js']) {
  fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true });
  fs.copyFileSync(path.join(SRC, f), path.join(OUT, f));
}
// The bundle has no comments, so the notices of the libraries inside it go in a file beside it.
const notice = (f, lines) => fs.readFileSync(path.join(SRC, f), 'utf8').split('\n').slice(0, lines).join('\n');
fs.writeFileSync(path.join(OUT, 'THIRD-PARTY.txt'), `${notice('look/meshopt_simplifier.js', 2)}

${MIT}

${notice('phys/rapier.js', 2)}
(phys/LICENSE-rapier.txt)
`);
const kb = Object.values(result.metafile.outputs).reduce((n, o) => n + o.bytes, 0) / 1024;
console.log(`dist/ is ready: ${bundled.size} code files in ${Object.keys(result.metafile.outputs).length} bundles, ${Math.round(kb)} KB`);
