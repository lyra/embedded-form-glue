import type {
  KryptonWindow,
  KryptonTheme,
  KryptonGlueConfiguration,
  KryptonGlueLoadParameter,
  KryptonGlueLoadLibraryParameter,
  KryptonGlueConfigureParameter
} from './types'
import whenDefined from './tools/whenDefined'
import {
  assertDomain,
  assertPublicKey,
  assertTheme,
  getIntegrityHash
} from './tools/guards'
import {
  getClientScriptElement,
  getThemeElements,
  loadThemeElement,
  onceLoaded,
  setConfigValue
} from './tools/utils'

export type KRGlue = Glue

class Glue {
  readonly _name = 'Krypton Glue'
  private static instance: Glue | undefined
  private configuration: KryptonGlueConfiguration = {
    domain: null,
    formToken: null,
    publicKey: null
  }

  private loaded = false
  private clientLoad?: {
    origin: string
    integrity?: string
    ready: Promise<{ KR: KR }>
  }
  private loadedPublicKey: string | null = null

  constructor() {
    if (Glue.instance) return Glue.instance

    Glue.instance = this
  }

  /**
   * Load the payment form SDK and selected theme. Set `sri: true` and supply the
   * asset hashes from the endpoint's `version.json` to verify these resources.
   *
   * @param opts - Configuration values to update.
   *
   * @example
   *    await KRGlue.load({
   *      domain: 'https://domain.name',
   *      publicKey: '12345678:publickey_abcdefghi...',
   *      formToken: 'FORM-TOKEN',
   *      theme: 'neon'
   *    })
   */
  async load(opts: KryptonGlueLoadParameter): Promise<{ KR: KR }> {
    assertDomain(opts.domain)
    assertPublicKey(opts.publicKey)

    const theme = opts.theme === null ? null : opts.theme ?? 'neon'
    if (theme !== null) assertTheme(theme)

    const clientHash =
      opts.sri === true
        ? getIntegrityHash(opts.integrity, 'kr-payment-form.min.js')
        : undefined
    const themeHashes =
      opts.sri === true && theme !== null
        ? {
            css: getIntegrityHash(opts.integrity, `${theme}-reset.min.css`),
            js: getIntegrityHash(opts.integrity, `${theme}.js`)
          }
        : undefined

    const { domain, publicKey, formToken } = opts
    this.configure({ domain, publicKey, formToken })

    const libraryOptions = {
      domain,
      publicKey,
      formToken: this.configuration.formToken
    }
    if (theme !== null) await this.loadTheme(theme, themeHashes)
    return await this.loadLibrary(libraryOptions, clientHash)
  }

  /**
   * Set or update configuration used by subsequent glue calls. Omitted values remain unchanged;
   * explicitly passing `null` clears a value.
   *
   * @param opts - Configuration values to update.
   *
   * @example
   *    KRGlue.configure({
   *      domain: 'https://domain.name',
   *      publicKey: '12345678:publickey_abcdefghi...',
   *      formToken: 'FORM-TOKEN'
   *    })
   */
  private configure(opts: KryptonGlueConfigureParameter): void {
    for (const key of Object.keys(opts) as (keyof KryptonGlueConfiguration)[]) {
      const value = opts[key]

      if (value !== undefined) {
        setConfigValue(
          this.configuration,
          key,
          value as KryptonGlueConfiguration[typeof key]
        )
      }
    }
  }

  /**
   * Load the CSS and JavaScript assets for the selected theme from the configured domain.
   * Resolves after both assets load, or rejects if the domain is missing or invalid, or an asset
   * fails to load.
   *
   * @param theme - Theme whose assets should be loaded.
   * @returns A promise that resolves when both assets have loaded.
   *
   * @example
   *    await KRGlue.loadTheme('neon')
   */
  private async loadTheme(
    theme: KryptonTheme,
    integrity?: { css: string; js: string }
  ): Promise<void> {
    assertTheme(theme)

    const { domain } = this.configuration
    if (!domain) throw new Error('Could not load theme: domain is undefined')

    assertDomain(domain)
    const { link, script } = getThemeElements(domain, theme, integrity)
    await Promise.all([loadThemeElement(link), loadThemeElement(script)])
  }

  /**
   * Load the payment form library and return its `KR` instance. Options override configured
   * values; omitted values fall back to the configuration set with `configure`. When the library
   * is already loaded, only a changed public key is applied; a form token is passed to the SDK
   * script during an initial load.
   *
   * @param opts - Configuration values for this load.
   * @returns A promise that resolves with the `KR` instance.
   *
   * @example
   *    const {KR} = await KRGlue.loadLibrary({
   *      domain: 'https://domain.name',
   *      publicKey: '12345678:publickey_abcdefghi...'
   *    })
   */
  private loadLibrary(
    opts: KryptonGlueLoadLibraryParameter = {},
    integrity?: string
  ): Promise<{ KR: KR }> {
    const domain = opts.domain ?? this.configuration.domain
    const publicKey = opts.publicKey ?? this.configuration.publicKey
    const formToken =
      opts.formToken === undefined
        ? this.configuration.formToken
        : opts.formToken

    try {
      assertPublicKey(publicKey)

      if (integrity && this.clientLoad) {
        assertDomain(domain)
        const client = this.clientLoad
        if (
          client.origin !== new URL(domain).origin ||
          client.integrity !== integrity
        ) {
          throw new Error(
            'Payment form SDK was already requested without matching SRI'
          )
        }
      }

      if (this.loaded) return this.getKrypton(publicKey, formToken)
      if (this.clientLoad) return this.clientLoad.ready

      assertDomain(domain)
      return this.loadKryptonClient({ domain, publicKey, formToken, integrity })
    } catch (e) {
      return Promise.reject(e)
    }
  }

  private loadKryptonClient(opts: {
    domain: string
    publicKey: string
    formToken: string | null
    integrity?: string
  }): Promise<{ KR: KR }> {
    const { domain, publicKey, formToken, integrity } = opts
    const script = getClientScriptElement(domain, integrity)
    const existingScript = document.querySelector(`script[src="${script.src}"]`)
    const kryptonWindow = window as KryptonWindow
    if (integrity && (existingScript || kryptonWindow.KR)) {
      throw new Error('Cannot verify a pre-existing payment form SDK with SRI')
    }

    if (!document.body) throw new Error('document.body is undefined')

    script.setAttribute('kr-public-key', publicKey)
    if (formToken) script.setAttribute('kr-form-token', formToken)

    const loaded = existingScript ? Promise.resolve() : onceLoaded(script)
    const ready = loaded
      .then(
        () =>
          new Promise<{ KR: KR }>(resolve => {
            whenDefined(kryptonWindow, 'KR', () => {
              const krypton = kryptonWindow.KR!

              whenDefined(krypton, 'ready', () => {
                this.loadedPublicKey = publicKey
                this.loaded = true
                resolve({ KR: krypton })
              })
            })
          })
      )
      .catch(error => {
        this.clientLoad = undefined
        script.remove()
        throw error
      })

    this.clientLoad = { origin: new URL(domain).origin, integrity, ready }
    if (!existingScript) document.body.appendChild(script)
    return ready
  }

  private getKrypton(
    publicKey: string,
    formToken: string | null
  ): Promise<{ KR: KR }> {
    const krypton = (window as KryptonWindow).KR!

    if (publicKey !== this.loadedPublicKey) {
      // Update formToken
      const config: KRConfig = { publicKey }
      if (formToken) config.formToken = formToken
      return krypton.setFormConfig(config).then(result => {
        this.loadedPublicKey = publicKey
        return result
      })
    }

    return Promise.resolve({ KR: krypton })
  }
}

export default new Glue()
