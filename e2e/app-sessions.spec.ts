import { test, expect } from './fixtures';

const accounts = 'https://accounts.aidenjang.com';
const handle = 'q'.repeat(43);
const identity = {
  id: 'browser-preview',
  email: 'preview@example.test',
  displayName: 'Preview',
  emailVerified: true,
};

test('isolated sign-in keeps capture local across an outage, cancellation and retry', async ({
  page,
  archive,
}) => {
  archive.signedIn = false;
  let outage = true;
  const starts: unknown[] = [];
  const requests: string[] = [];
  await page.route('**/api/me', (route) =>
    route.fulfill({ json: { sessionMode: 'isolated', user: archive.signedIn ? identity : null } }),
  );
  await page.route('**/auth/start', async (route) => {
    starts.push(route.request().postDataJSON());
    return route.fulfill(
      outage ? { status: 503, json: { error: 'UNAVAILABLE' } } : { json: { request: handle } },
    );
  });
  await page.route(accounts + '/**', (route) => {
    requests.push(route.request().url());
    return route.fulfill({ body: 'Choose an account', contentType: 'text/html' });
  });
  await page.goto(
    '/capture#' +
      new URLSearchParams({
        title: 'Private draft',
        text: 'draft marker',
        url: 'https://example.test/private',
      }),
  );
  await expect(page.getByText('Private draft', { exact: true })).toBeVisible();
  const start = page.getByRole('button', { name: 'Sign in to review' });
  await start.click();
  await expect(page.getByRole('alert')).toContainText('Couldn’t open Accounts');
  outage = false;
  const local = page.url();
  await start.click();
  await expect(page).toHaveURL(accounts + '/authorize?request=' + handle);
  await page.goto(local);
  await expect(page.getByText('Private draft', { exact: true })).toBeVisible();
  await page.goto('/?signin=expired');
  await expect(page.getByRole('alert')).toContainText('Sign-in expired.');
  await page.getByRole('link', { name: 'return to capture' }).click();
  await expect(page.getByText('Private draft', { exact: true })).toBeVisible();
  await start.click();
  await expect(page).toHaveURL(accounts + '/authorize?request=' + handle);
  archive.signedIn = true;
  await page.goto(local);
  await expect(page.getByRole('region', { name: 'Incoming share' })).toContainText('Private draft');
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('');
  expect(starts).toEqual(Array(3).fill({ returnTo: '/capture' }));
  expect(requests).toEqual(Array(2).fill(accounts + '/authorize?request=' + handle));
  expect(archive.writes).toHaveLength(0);
});

test('keeps the archive available on failed logout and stays signed out on success', async ({
  page,
  archive,
}) => {
  let outage = true;
  await page.route('**/api/me', (route) =>
    route.fulfill({ json: { sessionMode: 'isolated', user: archive.signedIn ? identity : null } }),
  );
  await page.route('**/auth/logout', (route) => {
    if (!outage) archive.signedIn = false;
    return route.fulfill({ status: outage ? 503 : 200, json: { ok: !outage } });
  });
  await page.goto('/');
  const leave = page.getByRole('button', { name: 'Sign out of Worth' });
  await expect(page.getByRole('link', { name: 'Sign out of Accounts and apps' })).toHaveAttribute(
    'href',
    /^https:\/\/accounts\.aidenjang\.com\/logout\?/,
  );
  await expect(page.getByRole('heading', { name: 'Your journal.' })).toBeVisible();
  const shots = process.env.WORTH_SESSION_QA;
  if (shots) {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: shots + '/home-' + page.viewportSize()?.width + '.png' });
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    await page.getByRole('link', { name: 'Sign out of Accounts and apps' }).click({ trial: true });
    await page.screenshot({ path: shots + '/logout-' + page.viewportSize()?.width + '.png' });
  }
  await leave.click();
  await expect(page.getByRole('alert')).toContainText('Couldn’t confirm sign-out');
  outage = false;
  await leave.click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start your archive' })).toBeVisible();
  await expect(leave).toHaveCount(0);
  if (shots) {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: shots + '/landing-' + page.viewportSize()?.width + '.png' });
  }
});
