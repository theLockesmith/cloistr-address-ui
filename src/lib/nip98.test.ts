import { afterEach, describe, expect, it, vi } from 'vitest';

import { AddressAPI } from './api';
import { createNip98Header } from './nip98';
import type { Signer, UnsignedEvent } from './types';

const signer: Signer = {
  getPublicKey: () => Promise.resolve('pk'),
  signEvent: (event: UnsignedEvent) => Promise.resolve({ ...event, id: 'id', sig: 'sig', pubkey: 'pk' }),
} as unknown as Signer;

const decode = (header: string): UnsignedEvent =>
  JSON.parse(atob(header.replace('Nostr ', ''))) as UnsignedEvent;
const tag = (event: UnsignedEvent, name: string) => event.tags.find((t) => t[0] === name)?.[1];

async function sha256hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

describe('createNip98Header', () => {
  it('makes two identical requests two different events', async () => {
    const build = () => createNip98Header('https://me.test/api/v1/credits', 'get', signer);
    const [a, b] = [decode(await build()), decode(await build())];
    expect(tag(a, 'nonce')).toMatch(/^[0-9a-f]{32}$/);
    expect(tag(a, 'nonce')).not.toBe(tag(b, 'nonce'));
    expect(tag(a, 'u')).toBe('https://me.test/api/v1/credits');
    expect(tag(a, 'method')).toBe('GET');
    expect(tag(a, 'payload')).toBeUndefined();
  });

  it('binds the body', async () => {
    const event = decode(await createNip98Header('https://me.test/x', 'POST', signer, 'abc'));
    expect(tag(event, 'payload')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('AddressAPI', () => {
  afterEach(() => vi.unstubAllGlobals());

  // Every request with a body signs the body it sends.
  it.each([
    ['getPurchaseQuote', (api: AddressAPI) => api.getPurchaseQuote('alice')],
    ['createPurchaseInvoice', (api: AddressAPI) => api.createPurchaseInvoice('alice', true)],
    ['updateLightningConfig', (api: AddressAPI) => api.updateLightningConfig({ mode: 'proxy' } as never)],
    ['transferAddress', (api: AddressAPI) => api.transferAddress('ab'.repeat(32))],
    ['purchaseProduct', (api: AddressAPI) => api.purchaseProduct('topup_1')],
    ['withdrawCredits', (api: AddressAPI) => api.withdrawCredits(100, 'a@b.c')],
  ])('%s signs its body', async (_name, call) => {
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(new Response('{"products":[]}', { status: 200 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const api = new AddressAPI('https://me.test/api/v1');
    api.setSigner(signer);
    await call(api);
    const init = fetchMock.mock.calls[0][1]!;
    const event = decode((init.headers as Record<string, string>)['Authorization']);
    expect(typeof init.body).toBe('string');
    expect(tag(event, 'payload')).toBe(await sha256hex(init.body as string));
    expect(tag(event, 'nonce')).toMatch(/^[0-9a-f]{32}$/);
  });
});
