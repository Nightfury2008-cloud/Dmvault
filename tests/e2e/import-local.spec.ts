import { expect, test } from '@playwright/test';
import { zipSync } from 'fflate';

test('imports a synthetic ZIP locally in a Web Worker without uploading it', async ({ page }) => {
  const nonGetRequests: string[] = [];
  const externalRequests: string[] = [];

  page.on('request', (request) => {
    if (request.method() !== 'GET') {
      nonGetRequests.push(`${request.method()} ${request.url()}`);
    }
    if (new URL(request.url()).origin !== 'http://localhost:3000') {
      externalRequests.push(request.url());
    }
  });

  await page.goto('/import');
  await expect(page.getByRole('heading', { name: 'Import a conversation' })).toBeVisible();

  const json = JSON.stringify([
    { id: 'm1', timestamp: 1700000000000, sender: 'p1', content: 'Hello local worker' },
  ]);
  const zip = zipSync({ 'messages.json': new TextEncoder().encode(json) });

  await page.setInputFiles('#import-files', {
    name: 'synthetic-export.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zip),
  });
  await page.getByRole('button', { name: 'Parse locally' }).click();

  await expect(page.getByText('Import complete. Nothing was uploaded.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Imported conversation' })).toBeVisible();

  await page.getByRole('button', { name: 'Review snapshot before sharing' }).click();
  await expect(page.getByText(/Snapshot preview/)).toBeVisible();
  await page.getByRole('checkbox', { name: 'Select message m1' }).check();
  await expect(page.locator('pre')).toContainText('Hello local worker');

  expect(nonGetRequests).toEqual([]);
  expect(externalRequests).toEqual([]);
});
