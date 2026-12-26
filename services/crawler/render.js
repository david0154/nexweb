import { isPublicHostname, UA } from '../../packages/shared/index.js';

// Optional Playwright rendering for thin JavaScript pages. Playwright is not a
// hard dependency: install it with "npm install playwright" and set
// PLAYWRIGHT_ENABLED=true. Every request is checked against the public-address
// rule so the browser cannot reach internal hosts either.
export async function renderIfNeeded(url) {
  if (process.env.PLAYWRIGHT_ENABLED !== 'true') return null;
  try {
    if (!(await isPublicHostname(new URL(url).hostname))) return null;
  } catch {
    return null;
  }
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    return null;
  }
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const context = await browser.newContext({ userAgent: UA, javaScriptEnabled: true });
    const page = await context.newPage();
    await page.route('**/*', async route => {
      try {
        const u = new URL(route.request().url());
        if (!['http:', 'https:'].includes(u.protocol) || !(await isPublicHostname(u.hostname))) return await route.abort();
        return await route.continue();
      } catch {
        return await route.abort();
      }
    });
    await page.goto(url, { timeout: 20_000, waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    return await page.content();
  } catch {
    return null;
  } finally {
    await browser?.close().catch(() => {});
  }
}
