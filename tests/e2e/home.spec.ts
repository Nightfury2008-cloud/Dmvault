import { expect, test } from '@playwright/test';

test('landing page shows the DMVault tagline', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Your conversations. Your control. Your privacy.'
  );
});

test('workflow section is present', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Import' })).toBeVisible();
});
