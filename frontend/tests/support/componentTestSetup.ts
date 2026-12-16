import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

/**
 * Runs before every test file. Component tests opt into a browser-like DOM
 * with `// @vitest-environment jsdom`; the rest run in Node.
 */

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

if (typeof window !== 'undefined') {
  // APIs that Radix UI uses and jsdom does not implement.
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.releasePointerCapture ??= () => undefined
  Element.prototype.scrollIntoView ??= () => undefined
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}
