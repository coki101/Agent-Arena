import { expect, test } from '@playwright/test';

const systemStatus = {
  ok: true,
  data: {
    status: 'healthy',
    api: { status: 'healthy', message: 'The API Worker is responding.' },
    database: { status: 'healthy', message: 'D1 query completed successfully.' },
    workersAI: { configured: false, inferenceChecked: false },
    environment: 'test',
    lastCheckedAt: '2026-12-30T12:00:00.000Z',
  },
  meta: {
    timestamp: '2026-12-30T12:00:00.000Z',
    version: '0.1.0',
    environment: 'test',
  },
};

test('renders the dashboard and displays API/D1 status from the backend', async ({ page }) => {
  await page.route('**/api/system/status', (route) =>
    route.fulfill({ json: systemStatus }),
  );

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('API Worker')).toBeVisible();
  await expect(page.getByText('D1 Database')).toBeVisible();
  await expect(page.getByText('Configured', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Pending', { exact: true })).toHaveCount(5);
});

test('renders the infrastructure error state when the status API fails', async ({ page }) => {
  await page.route('**/api/system/status', (route) =>
    route.fulfill({
      status: 503,
      json: {
        ok: false,
        error: { code: 'DATABASE_UNAVAILABLE', message: 'D1 unavailable' },
        meta: {
          timestamp: '2026-12-30T12:00:00.000Z',
          version: '0.1.0',
          environment: 'test',
        },
      },
    }),
  );

  await page.goto('/');
  await expect(page.getByText('Infrastructure status is unavailable.')).toBeVisible();
});

test('navigates to the agents catalogue', async ({ page }) => {
  await page.route('**/api/system/status', (route) =>
    route.fulfill({ json: systemStatus }),
  );

  await page.goto('/');
  await page.getByRole('link', { name: /Agents/ }).click();
  await expect(page.getByRole('heading', { name: 'Agents' })).toBeVisible();
  await expect(page.getByText('SCOUT')).toBeVisible();
});

test('shows an explicit empty state for unimplemented discovery', async ({ page }) => {
  await page.goto('/discover');
  await expect(page.getByRole('heading', { name: 'Discover' })).toBeVisible();
  await expect(page.getByText('No token candidates yet')).toBeVisible();
});

test('handles an unknown route', async ({ page }) => {
  await page.goto('/route-that-does-not-exist');
  await expect(page.getByText('404')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Return to Dashboard' })).toBeVisible();
});
