import '@testing-library/jest-dom/vitest'

class ResizeObserverStub {
  observe(): void { return }
  unobserve(): void { return }
  disconnect(): void { return }
}

if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = ResizeObserverStub
}
