import { expect, test as base } from '@playwright/test'
import type { Page } from '@playwright/test'

const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`)
    })
    await use(errors)
    expect(errors, 'browser page and console errors').toEqual([])
  },
})

async function expectHydrated(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('button, a')
    if (!el) return false
    return Object.keys(el).some(
      (key) => key.startsWith('__reactProps') || key.startsWith('__reactFiber'),
    )
  })
}

test.describe('public and app surfaces hydrate cleanly', () => {
  for (const path of [
    '/',
    '/sponsor',
    '/pricing',
    '/docs',
    '/sign-in',
    '/login',
    '/ideas',
    '/goals',
    '/feed',
    '/article/does-not-exist',
    '/settings',
  ]) {
    test(`${path} hydrates without page errors`, async ({ page, pageErrors }) => {
      void pageErrors
      await page.goto(path)
      await expectHydrated(page)
      await expect(page.locator('main, h1').first()).toBeVisible()
    })
  }

  test('/app renders the app shell without getting stuck loading', async ({
    page,
    pageErrors,
  }) => {
    void pageErrors
    await page.goto('/app')
    await expectHydrated(page)
    await expect(page.getByTestId('sidebar')).toBeVisible()
    await expect(page.locator('main').first()).toBeVisible()
    expect((await page.locator('main').first().innerText()).trim().length).toBeGreaterThan(0)
  })
})

test('topbar Sync opens the login right sidebar', async ({ page, pageErrors }) => {
  void pageErrors
  await page.goto('/sponsor')
  await expectHydrated(page)
  await page.getByRole('button', { name: 'Sync', exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'Sign in' })
  await expect(panel).toBeVisible()
  await expect(panel).toHaveClass(/md:w-\[480px\]/)
  await expect(panel).toHaveClass(/lg:w-\[520px\]/)
  await expect(page.getByText('Continue with Passkey')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
})

test('sponsor amount selection updates state', async ({ page, pageErrors }) => {
  void pageErrors
  await page.goto('/sponsor')
  await expectHydrated(page)
  const hundred = page.getByRole('button', { name: /^\$100/ })
  await hundred.click()
  await expect(hundred).toHaveClass(/ob-primary/)
  await expect(page.getByText('Sponsor with crypto · $100')).toBeVisible()
  const five = page.getByRole('button', { name: /^\$5\s/ })
  await five.click()
  await expect(five).toHaveClass(/ob-primary/)
  await expect(page.getByText('Sponsor with crypto · $5')).toBeVisible()
})

test('login page renders the inline sign-in panel', async ({ page, pageErrors }) => {
  void pageErrors
  await page.goto('/login')
  await expectHydrated(page)
  await expect(page.getByText('Continue to Kylrix')).toBeVisible()
  await page.getByRole('button', { name: 'Continue with Email' }).click()
  await expect(page.getByPlaceholder('Enter your email')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Email me a code' })).toBeVisible()
})

test('client-side navigation switches routes', async ({ page, pageErrors }) => {
  void pageErrors
  await page.goto('/sponsor')
  await expectHydrated(page)
  await page.getByRole('link', { name: 'Pricing' }).first().click()
  await expect(page).toHaveURL(/\/pricing$/)
  await expectHydrated(page)
  await expect(page.getByText(/plan|pricing/i).first()).toBeVisible()
})
