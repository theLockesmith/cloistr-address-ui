import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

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

describe('NIP-05 display helpers', () => {
  it('show the configured domain', async () => {
    withRuntimeConfig({ nip05Domain: 'names.example.test' })
    const { nip05Address, nip05Suffix } = await loadConfig()
    expect(nip05Address('alice')).toBe('alice@names.example.test')
    expect(nip05Suffix()).toBe('@names.example.test')
  })

  // A self-hosted or misconfigured deployment must never tell users their
  // address is @cloistr.xyz: unset shows the bare name.
  it('show the bare name, with no suffix, when the domain is unset', async () => {
    withRuntimeConfig({ environment: 'production' })
    const { nip05Address, nip05Suffix } = await loadConfig()
    expect(nip05Address('alice')).toBe('alice')
    expect(nip05Suffix()).toBe('')
  })
})

// Guard: no source file may hardcode the production NIP-05 domain in what it
// renders. Comments are allowed (they explain history); code and JSX are not.
describe('no hardcoded production NIP-05 domain in the UI source', () => {
  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) return sourceFiles(p)
      return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : []
    })
  }

  function stripComments(src: string): string {
    return src
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1')
  }

  it('finds no cloistr.xyz outside comments', () => {
    const offenders = sourceFiles(join(__dirname, '..'))
      .flatMap((f) =>
        stripComments(readFileSync(f, 'utf8'))
          .split('\n')
          .filter((line) => line.includes('cloistr.xyz'))
          .map((line) => `${f}: ${line.trim()}`),
      )
    expect(offenders).toEqual([])
  })
})
