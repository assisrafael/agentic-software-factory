import { strict as assert } from 'node:assert';
import { test } from 'node:test';
// @ts-expect-error plain .mjs module without types
import { REPO_URL, rewriteLinks } from '../scripts/links.mjs';

test('a relative file link becomes the absolute blob/main URL', () => {
  assert.equal(
    rewriteLinks('See [`meta`](packages/meta/README.md).', ''),
    `See [\`meta\`](${REPO_URL}packages/meta/README.md).`,
  );
  assert.equal(
    rewriteLinks('[c](config.example.yml#x)', 'packages/foo'),
    `[c](${REPO_URL}packages/foo/config.example.yml#x)`,
  );
  assert.equal(rewriteLinks('[up](../core/README.md)', 'packages/sf'), `[up](${REPO_URL}packages/core/README.md)`);
});

test('a link to a generated page becomes the site path', () => {
  assert.equal(rewriteLinks('[c](config.example.yml)', 'packages/sf'), '[c](/config)');
  assert.equal(rewriteLinks('[r](packages/sf/README.md#rules)', ''), '[r](/concepts/rules#rules)');
});

test('absolute URLs, anchors, mailto and code stay unchanged', () => {
  for (const s of [
    '[a](https://example.com/x.md)',
    '[a](#anchor)',
    '[a](mailto:me@example.com)',
    'inline `[a](foo/bar.md)` code',
    '```md\n[a](foo/bar.md)\n```',
  ])
    assert.equal(rewriteLinks(s, ''), s);
});
