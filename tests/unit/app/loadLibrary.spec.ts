/// <reference path="../../../index.d.ts" />

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import KryptonGlue from '../../../app'
import type {
  KryptonGlueConfiguration,
  KryptonGlueLoadLibraryParameter
} from '../../../app/types'

type GlueInternals = {
  configure: (opts: Partial<KryptonGlueConfiguration>) => void
  loaded: boolean
  loadedPublicKey: string | null
  loadKryptonClient: () => Promise<{ KR: KR }>
  loadLibrary: (
    version: string,
    opts?: KryptonGlueLoadLibraryParameter
  ) => Promise<{ KR: KR }>
}

const pubkey = '69876357:testpublickey_DEMOPUBLICKEY95me92597fd28tGD4r5'
const rotatedPubkey = '69876357:testpublickey_ANOTHERDEMO'
const version = '4.1.2'
const result = { KR: {} as KR }
const testCases = [
  {
    params: {
      domain: '',
      pubkey
    },
    expected: { valid: false }
  },
  {
    params: {
      domain: 'http',
      pubkey
    },
    expected: { valid: false }
  },
  {
    params: {
      domain: 'http://',
      pubkey
    },
    expected: { valid: false }
  },
  {
    params: {
      domain: 'http://test',
      pubkey
    },
    expected: { valid: true }
  },
  {
    params: {
      domain: 'http://test.com',
      pubkey
    },
    expected: { valid: true }
  },
  {
    params: {
      domain: 'http://test.com/',
      pubkey
    },
    expected: { valid: true }
  },
  {
    params: {
      domain: 'http://test.com/test',
      pubkey
    },
    expected: { valid: false }
  },
  {
    params: {
      domain: 'http://test.com?',
      pubkey
    },
    expected: { valid: true }
  },
  {
    params: {
      domain: 'http://test.com?a=b',
      pubkey
    },
    expected: { valid: false }
  },
  {
    params: {
      domain: 'http://test.com/test?a=b',
      pubkey
    },
    expected: { valid: false }
  },
  {
    params: {
      domain: 'ftp://test.com',
      pubkey
    },
    expected: { valid: false }
  },
  {
    params: {
      domain: 'https://test.com',
      pubkey
    },
    expected: { valid: true }
  },
  {
    params: {
      domain: 'https://test.com/#fragment',
      pubkey
    },
    expected: { valid: false }
  }
]

describe('KRGlue.loadLibrary', () => {
  const KRGlue = KryptonGlue as unknown as GlueInternals

  beforeEach(() => {
    KRGlue.configure({
      domain: null,
      formToken: null,
      publicKey: null
    })
    KRGlue.loaded = false
    KRGlue.loadedPublicKey = null
    vi.spyOn(KRGlue, 'loadKryptonClient').mockResolvedValue(result)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  testCases.forEach(({ params: { domain, pubkey }, expected: { valid } }) => {
    it(`domain validation for ${domain}`, async () => {
      KRGlue.configure({ domain, publicKey: pubkey })

      if (valid) {
        const res = await KRGlue.loadLibrary(version)
        expect(res).toBe(result)
      } else {
        await expect(KRGlue.loadLibrary(version)).rejects.toThrowError()
      }
    })
  })

  it('accepts the same valid public key repeatedly', async () => {
    KRGlue.configure({ domain: 'https://test.com', publicKey: pubkey })

    await expect(KRGlue.loadLibrary(version)).resolves.toBe(result)
    await expect(KRGlue.loadLibrary(version)).resolves.toBe(result)
  })

  it('updates the public key for an already loaded SDK', async () => {
    const setFormConfig = vi.fn().mockResolvedValue({ KR: {} })
    vi.stubGlobal('window', { KR: { setFormConfig } })
    KRGlue.configure({ domain: 'https://test.com', publicKey: pubkey })
    KRGlue.loaded = true
    KRGlue.loadedPublicKey = pubkey

    KRGlue.configure({ publicKey: rotatedPubkey })
    await KRGlue.loadLibrary(version)

    expect(setFormConfig).toHaveBeenCalledWith({ publicKey: rotatedPubkey })
    expect(KRGlue.loadedPublicKey).toBe(rotatedPubkey)
  })

  it('does not replace the active key when the SDK update fails', async () => {
    const setFormConfig = vi.fn().mockRejectedValue(new Error('update failed'))
    vi.stubGlobal('window', { KR: { setFormConfig } })
    KRGlue.configure({ domain: 'https://test.com', publicKey: pubkey })
    KRGlue.loaded = true
    KRGlue.loadedPublicKey = pubkey

    KRGlue.configure({ publicKey: rotatedPubkey })
    await expect(KRGlue.loadLibrary(version)).rejects.toThrow('update failed')
    expect(KRGlue.loadedPublicKey).toBe(pubkey)
  })

  it('rejects an invalid key before updating an already loaded SDK', async () => {
    const setFormConfig = vi.fn()
    vi.stubGlobal('window', { KR: { setFormConfig } })
    KRGlue.configure({ domain: 'https://test.com', publicKey: pubkey })
    KRGlue.loaded = true
    KRGlue.loadedPublicKey = pubkey

    KRGlue.configure({ publicKey: 'INVALID_PUBLIC_KEY' })
    await expect(KRGlue.loadLibrary(version)).rejects.toThrow(
      /is not a valid public key$/
    )
    expect(setFormConfig).not.toHaveBeenCalled()
  })
})
