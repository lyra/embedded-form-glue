import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import KryptonGlue from 'app'

const domain = 'https://test.com'
const version = '4.1.2+build'

class FakeLink {
  id = ''
  href = ''
  rel = ''
  type = ''
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  remove = vi.fn()
}

class FakeScript {
  id = ''
  src = ''
  type = ''
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
}

let appendedElements: Array<FakeLink | FakeScript>

describe('KRGlue.loadTheme', () => {
  beforeEach(() => {
    appendedElements = []

    vi.stubGlobal('HTMLLinkElement', FakeLink)
    vi.stubGlobal('HTMLScriptElement', FakeScript)
    vi.stubGlobal('document', {
      createElement: vi.fn((tagName: string) =>
        tagName === 'link' ? new FakeLink() : new FakeScript()
      ),
      querySelector: vi.fn(() => null),
      head: {
        appendChild: vi.fn((element: FakeLink | FakeScript) => {
          appendedElements.push(element)
          return element
        }),
        removeChild: vi.fn()
      }
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loads and appends the selected theme assets', async () => {
    const loading = KryptonGlue.loadTheme(domain, 'neon', version)
    const link = appendedElements[0] as FakeLink
    const script = appendedElements[1] as FakeScript

    expect(link.href).toBe(
      'https://test.com/static/js/krypton-client/V4.0/ext/neon-reset.min.css?version=4.1.2%2Bbuild'
    )
    expect(script.src).toBe(
      'https://test.com/static/js/krypton-client/V4.0/ext/neon.js?version=4.1.2%2Bbuild'
    )
    expect(appendedElements).toHaveLength(2)

    link.onload?.()
    script.onload?.()
    await expect(loading).resolves.toBeUndefined()
  })

  it('rejects when a theme asset fails to load', async () => {
    const loading = KryptonGlue.loadTheme(domain, 'neon', version)
    const link = appendedElements[0] as FakeLink

    link.onerror?.()

    await expect(loading).rejects.toThrow(
      'Could not load asset: https://test.com/static/js/krypton-client/V4.0/ext/neon-reset.min.css?version=4.1.2%2Bbuild'
    )
  })
})
