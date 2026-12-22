import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lgraphParts } from '../src/models.js';

test('bundled model parts reproduce the verified dynamic-graph archive', () => {
  const manifest = JSON.parse(readFileSync(new URL('../test-results/model-downloads/lgraph-parts.json', import.meta.url)));
  const digest = createHash('sha256');
  let total = 0;
  for (const part of lgraphParts) {
    const bytes = readFileSync(new URL('../public/' + part, import.meta.url));
    assert.ok(bytes.length < 50_000_000, part);
    digest.update(bytes);
    total += bytes.length;
  }
  assert.equal(manifest.sourceSha256, 'd9838b4aaa82a75c4a17f5aca300eaca129aaab2a7cbf951bafbb500eb9c4334');
  assert.equal(total, manifest.size);
  assert.equal(digest.digest('hex'), manifest.archiveSha256);
});
