// @vitest-environment node
import { expect, test, vi } from 'vitest';
import { verifyBrowserBuild } from '../scripts/release-assets.mjs';

const home =
  '<script src="/assets/main-A_02-x.js"></script><link rel="stylesheet" href="/assets/main-1.css">';
const files = new Map([
  ['/index.html', home],
  ['/assets/main-A_02-x.js', 'export const boot = 1'],
  ['/assets/main-1.css', 'body { margin: 0 }'],
  ['/offline/sw.js', 'const version = "new"'],
]);
const read = async (path) => Buffer.from(files.get(path));

function serve(patch = {}) {
  return vi.fn(
    async (path) =>
      new Response(patch[path] ?? files.get(path), {
        headers: { 'Content-Type': path.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript' },
      }),
  );
}

test('release verification compares built code and styles while allowing unrelated page metadata', async () => {
  const get = serve();
  await verifyBrowserBuild('<meta charset="utf-8">' + home, get, read);
  expect(get.mock.calls.map(([path]) => path).sort()).toEqual([
    '/assets/main-1.css',
    '/assets/main-A_02-x.js',
    '/offline/sw.js',
  ]);
});

test('a stale entry point or an empty build cannot pass as the current release', async () => {
  const get = serve();
  await expect(verifyBrowserBuild(home.replace('A_02-x', 'previous'), get, read)).rejects.toThrow(
    'different browser build',
  );
  await expect(verifyBrowserBuild('', get, async () => Buffer.from(''))).rejects.toThrow('no main script');
  expect(get).not.toHaveBeenCalled();
});

test.each(['/assets/main-A_02-x.js', '/assets/main-1.css', '/offline/sw.js'])(
  'detects stale bytes served under the expected name %s',
  async (path) => {
    await expect(verifyBrowserBuild(home, serve({ [path]: 'old' }), read)).rejects.toThrow(
      'Live file differs from build: ' + path,
    );
  },
);

test('an HTML fallback cannot stand in for a browser asset', async () => {
  const get = async () => new Response(home, { headers: { 'Content-Type': 'text/html' } });
  await expect(verifyBrowserBuild(home, get, read)).rejects.toThrow('Unexpected content type');
});
