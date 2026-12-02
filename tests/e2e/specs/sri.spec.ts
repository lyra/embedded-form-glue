import { createHash } from 'node:crypto'
import { test, expect } from '@playwright/test'

const domain = 'https://sdk.example.test'
const publicKey = '69876357:testpublickey_DEMO'
const assets = {
  'ext/classic-reset.min.css': {
    body: '#payment { color: rgb(1, 2, 3); }',
    contentType: 'text/css'
  },
  'ext/classic.js': {
    body: 'document.body.dataset.theme = "classic"',
    contentType: 'application/javascript'
  },
  'stable/kr-payment-form.min.js': {
    body: 'window.KR = { ready: true }',
    contentType: 'application/javascript'
  }
}
const hash = (body: string) =>
  `sha384-${createHash('sha384').update(body).digest('base64')}`
const integrity = {
  'classic-reset.min.css': hash(assets['ext/classic-reset.min.css'].body),
  'classic.js': hash(assets['ext/classic.js'].body),
  'kr-payment-form.min.js': hash(assets['stable/kr-payment-form.min.js'].body)
}

test.beforeEach(async ({ page }) => {
  const merchant = 'https://merchant.example.test/'
  await page.route(merchant, route =>
    route.fulfill({
      contentType: 'text/html',
      body: '<div id="payment"></div>'
    })
  )
  for (const [path, asset] of Object.entries(assets)) {
    await page.route(`${domain}/static/js/krypton-client/V4.0/${path}`, route =>
      route.fulfill({
        ...asset,
        headers: { 'Access-Control-Allow-Origin': '*' }
      })
    )
  }
  await page.goto(merchant)
  await page.addScriptTag({ path: 'dist/js/kr-payment-form-glue.min.js' })
})

test('SRI verifies and reuses the loaded theme and SDK', async ({ page }) => {
  const ready = await page.evaluate(
    async ({ domain, publicKey, integrity }) => {
      const options = {
        domain,
        publicKey,
        integrity,
        sri: true,
        theme: 'classic'
      } as const
      const [first, second] = await Promise.all([
        KRGlue.load(options),
        KRGlue.load(options)
      ])
      return first.KR === second.KR && first.KR === window.KR
    },
    { domain, publicKey, integrity }
  )

  expect(ready).toBe(true)
  await expect(page.locator('#payment')).toHaveCSS('color', 'rgb(1, 2, 3)')
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'classic')
  for (const [id, digest] of [
    ['krglue-theme-css', integrity['classic-reset.min.css']],
    ['krglue-theme-js', integrity['classic.js']],
    ['krglue-js', integrity['kr-payment-form.min.js']]
  ]) {
    const element = page.locator(`#${id}`)
    await expect(element).toHaveCount(1)
    await expect(element).toHaveAttribute('integrity', digest)
    await expect(element).toHaveAttribute('crossorigin', 'anonymous')
  }
})

test('SRI blocks a mismatched SDK and allows retrying with the correct hash', async ({
  page
}) => {
  const outcome = await page.evaluate(
    async ({ domain, publicKey, integrity, wrongHash }) => {
      const options = { domain, publicKey, sri: true, theme: null }
      let failure: string | undefined
      try {
        await KRGlue.load({
          ...options,
          integrity: { 'kr-payment-form.min.js': wrongHash }
        })
      } catch (error) {
        failure = (error as Error).message
      }

      const blocked = typeof window.KR === 'undefined'
      const { KR } = await KRGlue.load({ ...options, integrity })
      return { failure, blocked, recovered: KR === window.KR }
    },
    { domain, publicKey, integrity, wrongHash: hash('different SDK') }
  )

  expect(outcome).toEqual({
    failure: `Could not load asset: ${domain}/static/js/krypton-client/V4.0/stable/kr-payment-form.min.js`,
    blocked: true,
    recovered: true
  })
})

test('SRI blocks a mismatched stylesheet before loading the SDK', async ({
  page
}) => {
  const outcome = await page.evaluate(
    async ({ domain, publicKey, integrity }) => {
      try {
        await KRGlue.load({
          domain,
          publicKey,
          theme: 'classic',
          sri: true,
          integrity
        })
      } catch (error) {
        return (error as Error).message
      }
    },
    {
      domain,
      publicKey,
      integrity: {
        ...integrity,
        'classic-reset.min.css': hash('different CSS')
      }
    }
  )

  expect(outcome).toBe(
    `Could not load asset: ${domain}/static/js/krypton-client/V4.0/ext/classic-reset.min.css`
  )
  await expect(page.locator('#krglue-js')).toHaveCount(0)
})

test('SRI rejects an SDK previously loaded without verification', async ({
  page
}) => {
  const load = await page.evaluate(
    async ({ domain, publicKey, integrity }) => {
      const options = { domain, publicKey, theme: null }
      await KRGlue.load(options)
      try {
        await KRGlue.load({ ...options, sri: true, integrity })
      } catch (error) {
        return (error as Error).message
      }
    },
    { domain, publicKey, integrity }
  )

  expect(load).toBe(
    'Payment form SDK was already requested without matching SRI'
  )
  await expect(page.locator('#krglue-js[integrity]')).toHaveCount(0)
})
