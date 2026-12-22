import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { lgraphParts, models } from '../src/models.js';

const name = 'vosk-model-en-us-0.22-lgraph';
const source = 'https://alphacephei.com/vosk/models/' + name + '.zip';
const zipHash = 'd9838b4aaa82a75c4a17f5aca300eaca129aaab2a7cbf951bafbb500eb9c4334';
const alreadyVerifiedArchive = 'cd89cd1c64b8b34af2cdd8c99c0e3e637af52f30df54d6384e6c8b8609b60f7d';
const cache = resolve('test-results/model-downloads');
const manifestPath = resolve(cache, 'lgraph-parts.json');
const partPaths = lgraphParts.map(part => resolve('public', part));
const localArchive = resolve('public', models.lgraph.archive);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function validParts() {
  if (!partPaths.every(existsSync)) return false;
  const bytes = Buffer.concat(await Promise.all(partPaths.map(path => readFile(path))));
  const digest = hash(bytes);
  if (digest === alreadyVerifiedArchive) {
    await writeFile(manifestPath, JSON.stringify({ sourceSha256: zipHash, archiveSha256: digest, size: bytes.length }));
    return true;
  }
  if (!existsSync(manifestPath)) return false;
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  return manifest.sourceSha256 === zipHash && manifest.archiveSha256 === digest && manifest.size === bytes.length;
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(command + ' failed with exit code ' + result.status);
}

async function downloadZip() {
  const path = resolve(cache, name + '.zip');
  if (existsSync(path) && hash(await readFile(path)) === zipHash) return path;
  const partial = path + '.part';
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      console.log('Downloading the official Vosk 0.22 model (125 MiB), attempt ' + attempt);
      const response = await fetch(source, { signal: AbortSignal.timeout(30 * 60 * 1000) });
      if (!response.ok) throw new Error('Download returned HTTP ' + response.status);
      await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
      if (hash(await readFile(partial)) !== zipHash) throw new Error('Official model checksum mismatch');
      await rename(partial, path);
      return path;
    } catch (error) {
      if (attempt === 3) throw error;
      console.warn(error.message);
    }
  }
}

async function getArchive() {
  if (existsSync(localArchive)) {
    const bytes = await readFile(localArchive);
    if (hash(bytes) === alreadyVerifiedArchive) return bytes;
  }
  const zip = await downloadZip();
  const folder = await mkdtemp(resolve(cache, 'extract-'));
  if (process.platform === 'win32') run('tar.exe', ['-xf', zip, '-C', folder]);
  else run('unzip', ['-q', zip, '-d', folder]);
  const archive = resolve(folder, name + '.tar.gz');
  run(process.platform === 'win32' ? 'tar.exe' : 'tar', ['-czf', archive, '-C', folder, name]);
  return readFile(archive);
}

await mkdir(cache, { recursive: true });
if (!(await validParts())) {
  const archive = await getArchive();
  const size = Math.ceil(archive.length / partPaths.length);
  for (let index = 0; index < partPaths.length; index++) {
    await writeFile(partPaths[index], archive.subarray(index * size, (index + 1) * size));
  }
  await writeFile(manifestPath, JSON.stringify({ sourceSha256: zipHash, archiveSha256: hash(archive), size: archive.length }));
}
console.log('Verified Vosk dynamic-graph model ready.');
