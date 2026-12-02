export function setConfigValue(config, key, value) {
  config[key] = value
}
export function createStylesheetLink(href) {
  const link = document.createElement('link')
  link.id = 'krglue-theme-css'
  link.href = href
  link.rel = 'stylesheet'
  link.type = 'text/css'
  return link
}
export function createThemeScript(src) {
  const script = document.createElement('script')
  script.id = 'krglue-theme-js'
  script.src = src
  script.type = 'text/javascript'
  return script
}
export function createClientScript(src) {
  const script = document.createElement('script')
  script.id = 'krglue-js'
  script.src = src
  script.type = 'text/javascript'
  script.setAttribute('kr-spa-mode', 'true')
  return script
}
export function getThemeElements(domain, theme, integrity) {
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
export function getClientScriptElement(domain, integrity) {
  const target = new URL(
    '/static/js/krypton-client/V4.0/stable/kr-payment-form.min.js',
    domain
  ).toString()
  const script = createClientScript(target)
  if (integrity) setIntegrity(script, integrity)
  return script
}
function setIntegrity(element, hash) {
  element.integrity = hash
  element.crossOrigin = 'anonymous'
}
function assetUrl(element) {
  return element instanceof HTMLLinkElement ? element.href : element.src
}
const themeLoads = new WeakMap()
export function loadThemeElement(element) {
  const tag = element instanceof HTMLLinkElement ? 'link' : 'script'
  const current = document.querySelector(`${tag}#${element.id}`)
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
export function onceLoaded(element) {
  return new Promise((resolve, reject) => {
    element.onload = () => resolve()
    element.onerror = () =>
      reject(new Error(`Could not load asset: ${assetUrl(element)}`))
  })
}
