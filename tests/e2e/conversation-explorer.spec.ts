import { expect, test } from '@playwright/test';

const richConversation = {
  conversationId: 'explorer-fixture-a',
  title: 'Weekend plans',
  participants: [
    { id: 'p1', name: 'Alice', username: 'alice' },
    { id: 'p2', name: 'Bob', username: 'bob' },
  ],
  messages: [
    {
      id: 'm1',
      sender: 'p1',
      content: 'The vault combination is 8675309',
      timestamp: 1700000000000,
    },
    { id: 'm2', sender: 'p2', content: 'See you Saturday', timestamp: 1700000060000 },
  ],
};

const bareConversation = {
  conversationId: 'explorer-fixture-b',
  messages: [{ id: 'n1', sender: 'x1', content: 'Bare message without metadata' }],
};

function fixtureFiles() {
  return [
    {
      name: 'conversation-a.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(richConversation)),
    },
    {
      name: 'conversation-b.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(bareConversation)),
    },
  ];
}

test('explorer shows real imported conversations and search never leaks content', async ({
  page,
}) => {
  const nonGetRequests: string[] = [];
  const externalRequests: string[] = [];
  const consoleMessages: string[] = [];

  page.on('request', (request) => {
    if (request.method() !== 'GET') {
      nonGetRequests.push(`${request.method()} ${request.url()}`);
    }
    if (new URL(request.url()).origin !== 'http://localhost:3000') {
      externalRequests.push(request.url());
    }
  });
  page.on('console', (message) => consoleMessages.push(message.text()));

  await page.goto('/import');
  await page.setInputFiles('#import-files', fixtureFiles());
  await page.getByRole('button', { name: 'Parse locally' }).click();
  await expect(page.getByText('Import complete. Nothing was uploaded.')).toBeVisible();

  // Client-side navigation keeps the in-memory store alive across routes.
  // The first hit on /conversations compiles the route in dev, so allow extra time.
  await page.getByRole('link', { name: 'Conversations', exact: true }).click();
  await expect(page).toHaveURL(/\/conversations$/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible();

  // Multiple conversations display separately with honest metadata.
  await expect(page.getByRole('heading', { name: 'Weekend plans' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Untitled conversation' })).toBeVisible();
  await expect(page.getByText('Alice, Bob')).toBeVisible();
  // Senders without a name or username are shown honestly, never invented.
  await expect(page.getByText('Unknown participant')).toBeVisible();
  await expect(page.getByText('2 messages')).toBeVisible();
  await expect(page.getByText('14 Nov 2023')).toBeVisible();
  await expect(page.getByText('No timestamps available')).toBeVisible();

  // No message previews: message contents never render in the list.
  await expect(page.getByText('8675309')).toHaveCount(0);
  await expect(page.getByText('See you Saturday')).toHaveCount(0);
  await expect(page.getByText('Bare message without metadata')).toHaveCount(0);

  // Search matches titles.
  await page.getByLabel('Search conversations').fill('weekend');
  await expect(page.getByRole('heading', { name: 'Weekend plans' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Untitled conversation' })).toHaveCount(0);

  // Search matches participant usernames and names.
  await page.getByLabel('Search conversations').fill('alice');
  await expect(page.getByRole('heading', { name: 'Weekend plans' })).toBeVisible();
  await page.getByLabel('Search conversations').fill('bob');
  await expect(page.getByRole('heading', { name: 'Weekend plans' })).toBeVisible();

  // Search never matches message contents.
  await page.getByLabel('Search conversations').fill('8675309');
  await expect(page.getByText('No conversations match your search')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Weekend plans' })).toHaveCount(0);

  // Clearing the search restores the full list.
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByRole('heading', { name: 'Weekend plans' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Untitled conversation' })).toBeVisible();

  // The URL stays opaque: no query parameters, titles, participants or content.
  expect(page.url()).toBe('http://localhost:3000/conversations');
  expect(page.url()).not.toContain('Weekend');
  expect(page.url()).not.toContain('8675309');
  expect(page.url()).not.toContain('Alice');

  // No console output carries imported data.
  for (const text of consoleMessages) {
    expect(text).not.toContain('8675309');
    expect(text).not.toContain('Weekend plans');
    expect(text).not.toContain('See you Saturday');
  }

  // No network transmission of any kind.
  expect(nonGetRequests).toEqual([]);
  expect(externalRequests).toEqual([]);

  // A refresh starts empty and the rendered page carries no imported data.
  await page.reload();
  await expect(page.getByText('No conversations yet')).toBeVisible();
  const html = await page.content();
  expect(html).not.toContain('8675309');
  expect(html).not.toContain('Weekend plans');
  expect(html).not.toContain('See you Saturday');
});

test('clear imported data updates the explorer immediately', async ({ page }) => {
  await page.goto('/import');
  await page.setInputFiles('#import-files', fixtureFiles());
  await page.getByRole('button', { name: 'Parse locally' }).click();
  await expect(page.getByText('Import complete. Nothing was uploaded.')).toBeVisible();

  // This marker survives only if navigation stays client-side (no full reload).
  await page.evaluate(() => {
    (window as unknown as { __dmVaultSpa?: number }).__dmVaultSpa = 42;
  });

  await page.getByRole('link', { name: 'Conversations', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Weekend plans' })).toBeVisible();

  await page.getByRole('link', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Clear imported data' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear imported data' }).click();
  await expect(page.getByRole('button', { name: 'Clear imported data' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Conversations', exact: true }).click();
  await expect(page.getByText('No conversations yet')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Weekend plans' })).toHaveCount(0);

  const marker = await page.evaluate(
    () => (window as unknown as { __dmVaultSpa?: number }).__dmVaultSpa
  );
  expect(marker).toBe(42);
});

test('a fresh visit to the explorer shows the import guidance', async ({ page }) => {
  await page.goto('/conversations');
  await expect(page.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible();
  await expect(page.getByText('No conversations yet')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to import' })).toBeVisible();
});
