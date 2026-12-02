/**
 * Service addresses for this app, read once at startup.
 *
 * Values come from /config.js, which the container writes from its CLOISTR_*
 * environment when it starts (see nginx.conf.template). The image carries no
 * production defaults: an unconfigured container serves empty values, and a
 * missing setting is reported rather than replaced by a production host.
 */
import { getServiceConfig } from '@cloistr/collab-common/config'

export const serviceConfig = getServiceConfig()

/**
 * Host whose /.well-known/nostr.json the Lookup page queries for Cloistr names,
 * from /config.js (CLOISTR_NIP05_DOMAIN): cloistr.xyz in production, the
 * environment's own identity host elsewhere.
 *
 * Returns '' when it is not configured. Callers must then leave the Cloistr
 * provider out and say so; there is deliberately no fallback, so a staging or
 * misconfigured deployment can never query production.
 */
export function cloistrNip05Host(): string {
  const domain = nip05Domain()
  if (domain) {
    return domain
  }
  console.error('[config] nip05Domain is not set in /config.js (CLOISTR_NIP05_DOMAIN); Cloistr name lookup is disabled')
  return ''
}

/** The configured NIP-05 domain from /config.js, or '' when unset. Silent. */
export function nip05Domain(): string {
  const raw = typeof window === 'undefined' ? undefined : window.__CLOISTR_CONFIG__
  const domain = raw && typeof raw === 'object' ? (raw as { nip05Domain?: unknown }).nip05Domain : undefined
  return typeof domain === 'string' ? domain.trim() : ''
}

/**
 * '@domain' for display after a username, or '' when the domain is unset, so
 * a self-hosted or misconfigured deployment never tells users their address
 * is on a domain it is not.
 */
export function nip05Suffix(): string {
  const domain = nip05Domain()
  return domain ? `@${domain}` : ''
}

/** A user's NIP-05 address for display: name@domain, or the bare name when unset. */
export function nip05Address(username: string): string {
  return `${username}${nip05Suffix()}`
}
