import { expect, test } from '@playwright/test';
import { zipSync } from 'fflate';

function syntheticZip(): Buffer {
  const json = JSON.stringify([
    { id: 'm1', timestamp: 1700000000000, sender: 'p1', content: 'Memory only message' },
  ]);
  const zip = zipSync({ 'messages.json': new TextEncoder().encode(json) });
  return Buffer.from(zip);
}

test('imported conversations stay in memory only and can be cleared or refreshed away', async ({
  page,
}) => {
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

  // A fresh page load starts with an empty store.
  await expect(page.getByRole('button', { name: 'Clear imported data' })).toHaveCount(0);
  await expect(page.getByText(/stored in this browser tab/)).toHaveCount(0);

  const importOnce = async () => {
    await page.setInputFiles('#import-files', {
      name: 'synthetic-export.zip',
      mimeType: 'application/zip',
      buffer: syntheticZip(),
    });
    await page.getByRole('button', { name: 'Parse locally' }).click();
    await expect(page.getByText('Import complete. Nothing was uploaded.')).toBeVisible();
    await expect(page.getByText(/stored in this browser tab/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Clear imported data' })).toBeVisible();
  };

  await importOnce();

  // Explicit clear removes the stored data and its controls.
  await page.getByRole('button', { name: 'Clear imported data' }).click();
  await expect(page.getByRole('button', { name: 'Clear imported data' })).toHaveCount(0);
  await expect(page.getByText(/stored in this browser tab/)).toHaveCount(0);

  // A new import after a clear works again (nothing was poisoned by the reset).
  await importOnce();

  // Refresh starts with an empty store again — no persistence of any kind.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Import a conversation' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear imported data' })).toHaveCount(0);
  await expect(page.getByText(/stored in this browser tab/)).toHaveCount(0);

  expect(nonGetRequests).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('a failed import never removes previously stored conversations', async ({ page }) => {
  const nonGetRequests: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') {
      nonGetRequests.push(`${request.method()} ${request.url()}`);
    }
  });

  await page.goto('/import');

  await page.setInputFiles('#import-files', {
    name: 'synthetic-export.zip',
    mimeType: 'application/zip',
    buffer: syntheticZip(),
  });
  await page.getByRole('button', { name: 'Parse locally' }).click();
  await expect(page.getByText(/stored in this browser tab/)).toBeVisible();

  // A malformed file fails locally; the stored conversation must survive.
  await page.setInputFiles('#import-files', {
    name: 'malformed.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"broken":'),
  });
  await page.getByRole('button', { name: 'Parse locally' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText(/stored in this browser tab/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear imported data' })).toBeVisible();

  expect(nonGetRequests).toEqual([]);
});
