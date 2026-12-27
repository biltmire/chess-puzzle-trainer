import { mkdir, copyFile, readFile, writeFile, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';

const at = path => new URL(path, import.meta.url);
await mkdir(at('./dist/engine/'), { recursive: true });
await cp(at('./public/'), at('./dist/'), { recursive: true });
for (const ext of ['js', 'wasm']) {
  await copyFile(at(`./node_modules/stockfish/bin/stockfish-19-lite-single.${ext}`), at(`./dist/engine/stockfish-19-lite-single.${ext}`));
}
await build({ entryPoints: ['src/main.js'], bundle: true, format: 'esm', outfile: 'dist/app.js', minify: true });
await build({ entryPoints: ['src/styles.css'], bundle: true, outfile: 'dist/styles.css', minify: true, loader: { '.svg': 'dataurl' } });

// The offline cache is named after its contents, so each deploy replaces it.
const hash = createHash('sha256');
for (const f of ['app.js', 'styles.css', 'index.html']) hash.update(await readFile(at(`./dist/${f}`)));
const sw = await readFile(at('./public/sw.js'), 'utf8');
await writeFile(at('./dist/sw.js'), sw.replace('__VERSION__', hash.digest('hex').slice(0, 12)));
