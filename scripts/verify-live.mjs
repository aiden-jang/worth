import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { verifyBrowserBuild } from './release-assets.mjs';
const built = process.argv.includes('--built');
const base = process.env.WORTH_LIVE_URL || 'https://worth.aidenjang.com';
const get = (path) => fetch(new URL(path, base), { signal: AbortSignal.timeout(15000) });
const health = await get('/api/health');
assert.equal(health.status, 200);
assert.equal((await health.json()).status, 'ok');
const me = await get('/api/me');
assert.equal(me.status, 200);
assert.equal((await me.json()).user, null);
const privateData = await get('/api/export/records');
assert.equal(privateData.status, 401);
assert.match(privateData.headers.get('cache-control') || '', /no-store/);
async function checkHome() {
  const home = await get('/');
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /favicon.svg/);
  assert.match(html, /site.webmanifest/);
  assert.match(home.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  if (built) await verifyBrowserBuild(html, get);
}

// Allow a short propagation window for edge caches after a release.
for (let attempt = 1; ; attempt++) {
  try {
    await checkHome();
    break;
  } catch (error) {
    if (!built || attempt >= 4) throw error;
    console.log('Waiting for the deployed browser build (attempt ' + attempt + ' of 4).');
    await delay(5000);
  }
}
if (built)
  console.log(
    'Browser build verified: live entry points, scripts, styles and offline worker match the tested artifact.',
  );
for (const path of ['/privacy', '/terms', '/help', '/favicon.svg', '/site.webmanifest', '/social-card.png']) {
  const response = await get(path);
  assert.equal(response.status, 200, path);
}
const share = await get('/s/check-unavailable');
assert.match(share.headers.get('x-robots-tag') || '', /noindex/);
console.log(
  'Live checks passed: health, signed-out identity, private export boundary, browser assets, policy routes, HTML security headers and share indexing.',
);
