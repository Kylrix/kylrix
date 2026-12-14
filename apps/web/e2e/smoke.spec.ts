import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

function collectPageErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  return errors
}

async function expectHydrated(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('button, a')
    if (!el) return false
    return Object.keys(el).some((key) => key.startsWith('__reactProps') || key.startsWith('__reactFiber'))
  })
}

test.describe('public surfaces hydrate cleanly', () => {
  for (const path of ['/', '/sponsor', '/pricing', '/docs', '/sign-in']) {
    test(`${path} hydrates without page errors`, async ({ page }) => {
      const errors = collectPageErrors(page)
      await page.goto(path)
      await expectHydrated(page)
      expect(errors).toEqual([])
    })
  }
})

test('topbar Sync opens the login right sidebar', async ({ page }) => {
  await page.goto('/sponsor')
  await expectHydrated(page)
  await page.getByRole('button', { name: 'Sync', exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'Sign in' })
  await expect(panel).toBeVisible()
  await expect(panel).toHaveClass(/sm:w-\[480px\]/)
  await expect(page.getByText('Continue with Passkey')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
})

test('sponsor amount selection updates state', async ({ page }) => {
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

test('login page renders the inline sign-in panel', async ({ page }) => {
  await page.goto('/login')
  await expectHydrated(page)
  await expect(page.getByText('Continue to Kylrix')).toBeVisible()
  await page.getByRole('button', { name: 'Continue with Email' }).click()
  await expect(page.getByPlaceholder('Enter your email')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in with password' })).toBeVisible()
})

test('client-side navigation switches routes', async ({ page }) => {
  await page.goto('/sponsor')
  await expectHydrated(page)
  await page.getByRole('link', { name: 'Pricing' }).first().click()
  await expect(page).toHaveURL(/\/pricing$/)
  await expectHydrated(page)
  await expect(page.getByText(/plan|pricing/i).first()).toBeVisible()
})
