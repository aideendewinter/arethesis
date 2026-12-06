import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';

// A sample of the generated documentation pages, at every depth.
const pages = ['docs/index.html', 'docs/installation/', 'docs/http/', 'docs/kit/data-table/', 'docs/kit/theming/'];

for (const path of pages) {
  test(`${path} loads without errors, with working navigation`, async ({ page, errors }) => {
    await page.goto(`/${path}`);
    await expect(page.locator('.site-nav')).toBeVisible();
    await expect(page.locator('.docs-content h1')).toBeVisible();
    // Every link in the sidebar points at a page that exists.
    for (const href of await page.locator('.docs-sidebar a').evaluateAll(as => as.map(a => (a as HTMLAnchorElement).href))) {
      if (!href.startsWith(new URL(page.url()).origin) || href.includes('/api/')) continue;
      const response = await page.request.get(href);
      expect(response.status(), href).toBe(200);
    }
    void errors;
  });
}

for (const path of ['docs/installation/', 'docs/kit/data-table/']) {
  for (const [theme, contrast] of [['light', 'no-preference'], ['dark', 'no-preference'], ['light', 'more'], ['dark', 'more']] as const) {
    const label = contrast === 'more' ? `${theme} high-contrast` : theme;
    test(`a11y ${path} ${label}: no serious violations`, async ({ page, errors }) => {
      await page.emulateMedia({ colorScheme: theme, contrast, reducedMotion: 'reduce' });
      await page.goto(`/${path}`);
      await page.waitForTimeout(800);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const serious = results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(', ')}`)).toEqual([]);
      void errors;
    });
  }
}

test('the command palette searches the documentation', async ({ page, errors }) => {
  await page.goto('/docs/http/');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('RetryConfig');
  const option = page.getByRole('option', { name: /RetryConfig/ }).first();
  await expect(option).toBeVisible();
  await option.click();
  await expect(page).toHaveURL(/docs\/http\/#retryconfig$/);
  void errors;
});

test('code blocks have a copy button, and the contents button opens the sidebar on a phone', async ({ page, errors }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/docs/installation/');
  await expect(page.locator('.docs-copy').first()).toBeAttached();
  const sidebar = page.locator('#docs-sidebar');
  await expect(sidebar).toBeHidden();
  await page.getByRole('button', { name: 'Contents' }).click();
  await expect(sidebar).toBeVisible();
  void errors;
});
