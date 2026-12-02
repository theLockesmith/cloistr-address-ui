import { RuntimeConfigError } from '@cloistr/collab-common/config'
import { afterEach, describe, expect, it, vi } from 'vitest'

// config.ts reads window.__CLOISTR_CONFIG__, which the container's /config.js
// sets. The test environment is node, so stand up a minimal window.
// Every value @cloistr/collab-common 0.9 requires (it fails closed): config.ts
// reads the service config when it is imported, so a test that only sets the
// value it is about would throw at import. The test's own values go on top.
const REQUIRED = {
  relayUrl: 'wss://relay.example.test',
  blossomUrl: 'https://files.example.test',
  discoveryUrl: 'https://discover.example.test',
  signerUrl: 'https://signer.example.test',
  environment: 'test',
}

function withRuntimeConfig(cfg: Record<string, unknown> | undefined) {
  vi.stubGlobal('window', {
    __CLOISTR_CONFIG__: cfg === undefined ? undefined : { ...REQUIRED, ...cfg },
    location: { hostname: 'me.example.test' },
  })
}

async function loadConfig() {
  vi.resetModules()
  return import('./config')
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('cloistrNip05Host', () => {
  it('uses the configured NIP-05 domain', async () => {
    withRuntimeConfig({ nip05Domain: 'names.example.test', environment: 'staging' })
    const { cloistrNip05Host } = await loadConfig()
    expect(cloistrNip05Host()).toBe('names.example.test')
  })

  it('uses the configured domain in production too', async () => {
    withRuntimeConfig({ nip05Domain: 'names.example.test', environment: 'production' })
    const { cloistrNip05Host } = await loadConfig()
    expect(cloistrNip05Host()).toBe('names.example.test')
  })

  // Fail closed: a missing setting must never fall back to the production host.
  it('returns no host, and reports it, when the domain is not configured', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    withRuntimeConfig({ environment: 'production', appUrl: 'https://me.example.test' })
    const { cloistrNip05Host } = await loadConfig()
    expect(cloistrNip05Host()).toBe('')
    expect(err).toHaveBeenCalled()
  })

  // With no /config.js at all the app refuses to start (collab-common 0.9
  // fails closed): importing config throws, naming what is missing, and no
  // production host is ever used.
  it('refuses to load at all when there is no runtime config', async () => {
    withRuntimeConfig(undefined)
    await expect(loadConfig()).rejects.toThrow(RuntimeConfigError)
    await expect(loadConfig()).rejects.toThrow(/relayUrl, blossomUrl, discoveryUrl, signerUrl/)
  })
})
