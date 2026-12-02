import type { KryptonTheme } from '../types'

const assetPath = '/static/js/krypton-client/V4.0'

export async function getAssetVersion(domain: string): Promise<string> {
  const url = new URL(`${assetPath}/version.json`, domain)
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) {
    throw new Error(
      `Could not load asset manifest: ${url} (${response.status})`
    )
  }

  const manifest: unknown = await response.json()
  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    !('version' in manifest) ||
    typeof manifest.version !== 'string' ||
    !manifest.version.trim()
  ) {
    throw new Error(`Missing or invalid asset version in ${url}`)
  }

  return manifest.version
}

function versionedAssetUrl(domain: string, path: string, version: string) {
  const url = new URL(`${assetPath}/${path}`, domain)
  url.searchParams.set('version', version)
  return url.href
}

export function setConfigValue<T, K extends keyof T>(
  config: T,
  key: K,
  value: T[K]
) {
  config[key] = value
}

export function createStylesheetLink(href: string): HTMLLinkElement {
  const link = document.createElement('link')

  link.id = 'krglue-theme-css'
  link.href = href
  link.rel = 'stylesheet'
  link.type = 'text/css'
  return link
}

export function createThemeScript(src: string): HTMLScriptElement {
  const script = document.createElement('script')

  script.id = 'krglue-theme-js'
  script.src = src
  script.type = 'text/javascript'
  return script
}

export function createClientScript(src: string): HTMLScriptElement {
  const script = document.createElement('script')

  script.id = 'krglue-js'
  script.src = src
  script.type = 'text/javascript'
  script.setAttribute('kr-spa-mode', 'true')
  return script
}

export function getThemeElements(
  domain: string,
  theme: KryptonTheme,
  version: string,
  integrity?: { css: string; js: string }
) {
  const css = versionedAssetUrl(domain, `ext/${theme}-reset.min.css`, version)
  const js = versionedAssetUrl(domain, `ext/${theme}.js`, version)

  const link = createStylesheetLink(css)
  const script = createThemeScript(js)
  if (integrity) {
    setIntegrity(link, integrity.css)
    setIntegrity(script, integrity.js)
  }

  return { link, script }
}

export function getClientScriptElement(
  domain: string,
  version: string,
  integrity?: string
) {
  const target = versionedAssetUrl(
    domain,
    'stable/kr-payment-form.min.js',
    version
  )
  const script = createClientScript(target)
  if (integrity) setIntegrity(script, integrity)
  return script
}

function setIntegrity(
  element: HTMLLinkElement | HTMLScriptElement,
  hash: string
) {
  element.integrity = hash
  element.crossOrigin = 'anonymous'
}

function assetUrl(element: HTMLLinkElement | HTMLScriptElement): string {
  return element instanceof HTMLLinkElement ? element.href : element.src
}

const themeLoads = new WeakMap<
  Element,
  { integrity: string; ready: Promise<void> }
>()

export function loadThemeElement(
  element: HTMLLinkElement | HTMLScriptElement
): Promise<void> {
  const tag = element instanceof HTMLLinkElement ? 'link' : 'script'
  const current = document.querySelector<HTMLLinkElement | HTMLScriptElement>(
    `${tag}#${element.id}`
  )

  if (current) {
    if (assetUrl(current) === assetUrl(element)) {
      const loaded = themeLoads.get(current)
      if (!element.integrity) return loaded?.ready ?? Promise.resolve()
      if (loaded?.integrity === element.integrity) return loaded.ready
    }
    current.remove()
  }

  const loading = onceLoaded(element).catch(error => {
    element.remove()
    throw error
  })
  themeLoads.set(element, { integrity: element.integrity, ready: loading })
  document.head.appendChild(element)
  return loading
}

export function onceLoaded(
  element: HTMLLinkElement | HTMLScriptElement
): Promise<void> {
  return new Promise((resolve, reject) => {
    element.onload = () => resolve()
    element.onerror = () =>
      reject(new Error(`Could not load asset: ${assetUrl(element)}`))
  })
}
