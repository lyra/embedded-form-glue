import type { KryptonTheme } from '../types'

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
  integrity?: { css: string; js: string }
) {
  const css = new URL(
    `/static/js/krypton-client/V4.0/ext/${theme}-reset.min.css`,
    domain
  ).toString()
  const js = new URL(
    `/static/js/krypton-client/V4.0/ext/${theme}.js`,
    domain
  ).toString()

  const link = createStylesheetLink(css)
  const script = createThemeScript(js)
  if (integrity) {
    setIntegrity(link, integrity.css)
    setIntegrity(script, integrity.js)
  }

  return { link, script }
}

export function getClientScriptElement(domain: string, integrity?: string) {
  const target = new URL(
    '/static/js/krypton-client/V4.0/stable/kr-payment-form.min.js',
    domain
  ).toString()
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
