import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

function assets(html) {
  const paths = Array.from(
    html.matchAll(/\b(?:src|href)=["'](\/assets\/[\w.-]+\.(?:css|js))["']/g),
    (match) => match[1],
  );
  return [...new Set(paths)].sort();
}

const readBuild = (path) => readFile(new URL('../dist/client' + path, import.meta.url));

export async function verifyBrowserBuild(html, get, read = readBuild) {
  const expected = assets((await read('/index.html')).toString('utf8'));
  assert.ok(
    expected.some((path) => /^\/assets\/main-[\w-]+\.js$/.test(path)),
    'Build has no main script',
  );
  assert.ok(
    expected.some((path) => path.endsWith('.css')),
    'Build has no stylesheets',
  );
  assert.deepEqual(assets(html), expected, 'Live HTML references a different browser build');

  // Fetch only paths in the local artifact. The offline worker also fingerprints
  // the names of the lazy chunks, without downloading every page of the journal.
  await Promise.all(
    [...expected, '/offline/sw.js'].map(async (path) => {
      const [response, local] = await Promise.all([get(path), read(path)]);
      assert.equal(response.status, 200, path);
      const type = path.endsWith('.css') ? /^text\/css\b/i : /^(?:text|application)\/javascript\b/i;
      assert.match(response.headers.get('content-type') ?? '', type, 'Unexpected content type for ' + path);
      assert.ok(
        local.equals(Buffer.from(await response.arrayBuffer())),
        'Live file differs from build: ' + path,
      );
    }),
  );
}
