import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { lgraphParts, models } from './src/models.js';

const archive = models.lgraph.archive;
const partPaths = lgraphParts.map(part => resolve('public', part));

function serveModel(root) {
  const paths = lgraphParts.map(part => resolve(root, part));
  return (request, response, next) => {
    if (request.url?.split('?')[0] !== '/' + archive) return next();
    if (!paths.every(existsSync)) {
      response.writeHead(404).end('Model files are missing.');
      return;
    }
    response.writeHead(200, {
      'Content-Type': 'application/gzip',
      'Content-Length': paths.reduce((sum, part) => sum + statSync(part).size, 0)
    });
    if (request.method === 'HEAD') return response.end();
    const stream = Readable.from((async function* () {
      for (const path of paths) yield* createReadStream(path);
    })());
    pipeline(stream, response).catch(() => response.destroy());
  };
}

export default defineConfig({
  plugins: [{
    name: 'capitalspark-dev-model',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(serveModel('public'));
    }
  }, {
    name: 'capitalspark-offline-assets',
    apply: 'build',
    async closeBundle() {
      if (!partPaths.every(existsSync)) throw new Error('The bundled large model is incomplete.');
      // A previous local installation may still contain the unsplit archive. The deployed
      // build serves the smaller pieces, and the original public file is kept intact.
      await rm(resolve('dist', archive), { force: true });
      const assets = (await readdir('dist', { recursive: true, withFileTypes: true }))
        .filter(entry => entry.isFile())
        .map(entry => resolve(entry.parentPath, entry.name).slice(resolve('dist').length + 1).replaceAll('\\', '/'))
        .filter(path => path !== 'sw.js')
        .sort();
      const hash = createHash('sha256');
      for (const asset of assets) hash.update(await readFile(resolve('dist', asset)));
      const worker = await readFile('src/sw.js', 'utf8');
      hash.update(worker);
      const configuration = { revision: hash.digest('hex').slice(0, 16), assets, archive, parts: lgraphParts };
      await writeFile('dist/sw.js', 'const config = ' + JSON.stringify(configuration) + ';\n' + worker);
    }
  }]
});
