/// <reference path="../../../index.d.ts" />

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  KryptonGlueConfiguration,
  KryptonGlueLoadLibraryParameter,
  KryptonTheme
} from '../../../app/types'
import KryptonGlue from '../../../app'

const options = {
  domain: 'https://test.com',
  publicKey: '69876357:testpublickey_DEMOPUBLICKEY95me92597fd28tGD4r5'
}
const result = { KR: {} as KR }
const sdkHash = `sha384-${'A'.repeat(64)}`
const version = '4.1.2'
const manifestUrl = `${options.domain}/static/js/krypton-client/V4.0/version.json`

type GlueInternals = {
  configuration: KryptonGlueConfiguration
  loadTheme: (
    domain: string,
    theme: KryptonTheme,
    version: string,
    integrity?: { css: string; js: string }
  ) => Promise<void>
  loadLibrary: (
    version: string,
    opts?: KryptonGlueLoadLibraryParameter,
    integrity?: string
  ) => Promise<{ KR: KR }>
}

describe('KRGlue.load', () => {
  let glue: GlueInternals
  const fetchManifest = vi.fn()

  beforeEach(() => {
    fetchManifest
      .mockReset()
      .mockResolvedValue(new Response(JSON.stringify({ version })))
    vi.stubGlobal('fetch', fetchManifest)
    glue = KryptonGlue as unknown as GlueInternals
    glue.configuration = { domain: null, publicKey: null, formToken: null }
    vi.spyOn(glue, 'loadTheme').mockResolvedValue()
    vi.spyOn(glue, 'loadLibrary').mockResolvedValue(result)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('updates configuration, defaults to neon, and loads the library', async () => {
    const loadOptions = { ...options, formToken: 'FORM-TOKEN' }

    await expect(KryptonGlue.load(loadOptions)).resolves.toBe(result)

    expect(glue.configuration).toEqual({
      ...options,
      formToken: 'FORM-TOKEN'
    })
    expect(fetchManifest).toHaveBeenCalledOnce()
    expect(fetchManifest).toHaveBeenCalledWith(new URL(manifestUrl), {
      cache: 'no-store'
    })
    expect(glue.loadTheme).toHaveBeenCalledWith(
      options.domain,
      'neon',
      version,
      undefined
    )
    expect(glue.loadLibrary).toHaveBeenCalledWith(
      version,
      loadOptions,
      undefined
    )
  })

  it('loads the selected theme', async () => {
    await KryptonGlue.load({ ...options, theme: 'classic' })

    expect(glue.loadTheme).toHaveBeenCalledWith(
      options.domain,
      'classic',
      version,
      undefined
    )
    expect(glue.loadLibrary).toHaveBeenCalledOnce()
  })

  it('skips theme loading when theme is null', async () => {
    await KryptonGlue.load({ ...options, theme: null })

    expect(glue.loadTheme).not.toHaveBeenCalled()
    expect(glue.loadLibrary).toHaveBeenCalledWith(
      version,
      { ...options, formToken: null },
      undefined
    )
  })

  it('only requires the SDK hash when theme loading is disabled', async () => {
    await expect(
      KryptonGlue.load({
        ...options,
        theme: null,
        sri: true,
        integrity: { 'kr-payment-form.min.js': sdkHash }
      })
    ).resolves.toBe(result)

    expect(glue.loadTheme).not.toHaveBeenCalled()
    expect(glue.loadLibrary).toHaveBeenCalledWith(
      version,
      { ...options, formToken: null },
      sdkHash
    )
  })

  it('rejects missing or malformed hashes before loading any assets', async () => {
    await expect(KryptonGlue.load({ ...options, sri: true })).rejects.toThrow(
      'Missing or invalid SRI hash for kr-payment-form.min.js'
    )
    await expect(
      KryptonGlue.load({
        ...options,
        sri: true,
        integrity: {
          'kr-payment-form.min.js': sdkHash,
          'neon-reset.min.css': sdkHash,
          'neon.js': 'not-an-sri-hash'
        }
      })
    ).rejects.toThrow('Missing or invalid SRI hash for neon.js')

    expect(glue.loadTheme).not.toHaveBeenCalled()
    expect(glue.loadLibrary).not.toHaveBeenCalled()
    expect(fetchManifest).not.toHaveBeenCalled()
  })

  it('ignores the integrity object when SRI is disabled', async () => {
    await KryptonGlue.load({
      ...options,
      sri: false,
      integrity: { 'kr-payment-form.min.js': sdkHash }
    })

    expect(glue.loadTheme).toHaveBeenCalledWith(
      options.domain,
      'neon',
      version,
      undefined
    )
    expect(glue.loadLibrary).toHaveBeenCalledWith(
      version,
      { ...options, formToken: null },
      undefined
    )
  })

  it('rejects invalid domain or public key before configuring or loading', async () => {
    await expect(KryptonGlue.load({ ...options, domain: '' })).rejects.toThrow(
      'Domain undefined'
    )
    await expect(
      KryptonGlue.load({ ...options, publicKey: 'invalid' })
    ).rejects.toThrow(/is not a valid public key$/)

    expect(glue.configuration).toEqual({
      domain: null,
      publicKey: null,
      formToken: null
    })
    expect(glue.loadTheme).not.toHaveBeenCalled()
    expect(glue.loadLibrary).not.toHaveBeenCalled()
    expect(fetchManifest).not.toHaveBeenCalled()
  })

  it('rejects an unsupported theme before fetching the manifest', async () => {
    await expect(
      KryptonGlue.load({ ...options, theme: 'unsupported' as KryptonTheme })
    ).rejects.toThrow('Invalid theme "unsupported"')

    expect(fetchManifest).not.toHaveBeenCalled()
  })

  it.each([
    {
      body: JSON.stringify({ version }),
      status: 503,
      message: `Could not load asset manifest: ${manifestUrl} (503)`
    },
    {
      body: JSON.stringify({}),
      status: 200,
      message: `Missing or invalid asset version in ${manifestUrl}`
    }
  ])(
    'does not load assets when the manifest is unusable ($status)',
    async ({ body, status, message }) => {
      fetchManifest.mockResolvedValue(new Response(body, { status }))

      await expect(KryptonGlue.load(options)).rejects.toThrow(message)

      expect(glue.loadTheme).not.toHaveBeenCalled()
      expect(glue.loadLibrary).not.toHaveBeenCalled()
    }
  )

  it('does not load the library when theme loading fails', async () => {
    vi.spyOn(glue, 'loadTheme').mockRejectedValue(new Error('theme failed'))

    await expect(KryptonGlue.load(options)).rejects.toThrow('theme failed')

    expect(glue.loadLibrary).not.toHaveBeenCalled()
  })
})
