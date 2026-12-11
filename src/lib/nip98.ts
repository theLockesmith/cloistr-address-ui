import type { Signer } from './types';

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Create a NIP-98 HTTP Auth header: a signed kind:27235 event over the URL
 * and method, with a `payload` tag (SHA-256 of the body) when there is a body.
 *
 * A random `nonce` tag makes every header a different event. Without it, two
 * identical requests in the same second sign the same event, and a server
 * that accepts each event once would refuse the second.
 */
export async function createNip98Header(
  url: string,
  method: string,
  signer: Signer,
  body?: string
): Promise<string> {
  const tags = [
    ['u', url],
    ['method', method.toUpperCase()],
    ['nonce', hex(crypto.getRandomValues(new Uint8Array(16)))],
  ];
  if (body) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
    tags.push(['payload', hex(new Uint8Array(digest))]);
  }
  const event = {
    kind: 27235,
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content: '',
  };

  const signed = await signer.signEvent(event);
  const json = JSON.stringify(signed);
  const base64 = btoa(json);
  return `Nostr ${base64}`;
}
