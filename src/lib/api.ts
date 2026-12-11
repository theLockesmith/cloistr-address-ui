import type {
  AvailabilityResponse,
  PurchaseQuoteResponse,
  PurchaseInvoiceResponse,
  AddressResponse,
  LightningConfig,
  CreditBalanceResponse,
  PricingTiersResponse,
  CreditWithdrawResponse,
  Signer,
  StorageTopup,
  ProductInvoiceResponse,
} from './types';
import { createNip98Header } from './nip98';

const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

export class AddressAPI {
  private baseUrl: string;
  private signer: Signer | null = null;

  constructor(baseUrl: string = API_BASE) {
    this.baseUrl = baseUrl;
  }

  setSigner(signer: Signer | null) {
    this.signer = signer;
  }

  // body: the exact string the request sends, so the signature covers it.
  private async authHeaders(url: string, method: string, body?: string): Promise<HeadersInit> {
    if (!this.signer) {
      throw new Error('Not authenticated');
    }
    const fullUrl = url.startsWith('http') ? url : `${window.location.origin}${url}`;
    const authHeader = await createNip98Header(fullUrl, method, this.signer, body);
    return {
      'Content-Type': 'application/json',
      'Authorization': authHeader,
    };
  }

  // Public endpoint, but AUTH-AWARE when we can be.
  //
  // The price of a 6+ character name depends on WHO is asking: the first claimed
  // name on an account is free, later ones are not. The endpoint applies that
  // rule only when it can identify the caller, and this call used to send no
  // credentials at all — so a signed-in user with an existing address was shown
  // "Free (standard)" for their second name and only met the real price at the
  // quote, a screen later.
  //
  // Signing is best-effort on purpose: the endpoint is genuinely public and must
  // keep working for a visitor who has not signed in yet, which is the whole
  // signup funnel. A signing failure falls back to the anonymous price rather
  // than blocking the check.
  async checkAvailability(username: string): Promise<AvailabilityResponse> {
    const url = `${this.baseUrl}/addresses/check/${encodeURIComponent(username)}`;
    let headers: HeadersInit | undefined;
    if (this.signer) {
      try {
        headers = await this.authHeaders(url, 'GET');
      } catch {
        // Not signed in, or the signer is unreachable. Anonymous is correct here.
      }
    }
    const response = await fetch(url, headers ? { headers } : undefined);
    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }
    return response.json();
  }

  // Public price list, read from the products/username_tiers catalog.
  //
  // The signup page used to hardcode this table in JSX and claimed a 6+ name
  // costs 1,000 sats, when the catalog prices the FIRST one at 0 and charges
  // 1,000 only for a second. A literal in a component cannot be kept in sync
  // with a database by anything except someone remembering.
  //
  // Unauthenticated on purpose: these are list prices and the page renders
  // before anyone has signed in. The caller-SPECIFIC price still comes from
  // checkAvailability, which is auth-aware.
  async getPricingTiers(): Promise<PricingTiersResponse> {
    const response = await fetch(`${this.baseUrl}/pricing/tiers`);
    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }
    return response.json();
  }

  // Authenticated - get purchase quote
  async getPurchaseQuote(username: string): Promise<PurchaseQuoteResponse> {
    const url = `${this.baseUrl}/purchase/quote`;
    const body = JSON.stringify({ username });
    const headers = await this.authHeaders(url, 'POST', body);
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || `API error: ${response.status}`);
    }
    return response.json();
  }

  // Authenticated - create purchase invoice
  async createPurchaseInvoice(username: string, useCredits = false): Promise<PurchaseInvoiceResponse> {
    const url = `${this.baseUrl}/purchase/invoice`;
    const body = JSON.stringify({ username, use_credits: useCredits });
    const headers = await this.authHeaders(url, 'POST', body);
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || `API error: ${response.status}`);
    }
    return response.json();
  }

  // Authenticated - get payment status
  async getPaymentStatus(invoiceId: string): Promise<{ status: string; username?: string }> {
    const url = `${this.baseUrl}/purchase/status/${invoiceId}`;
    const headers = await this.authHeaders(url, 'GET');
    const response = await fetch(url, { headers });
    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }
    return response.json();
  }

  // Authenticated - get my address
  async getMyAddress(): Promise<AddressResponse | null> {
    const url = `${this.baseUrl}/addresses/me`;
    const headers = await this.authHeaders(url, 'GET');
    const response = await fetch(url, { headers });
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }
    return response.json();
  }

  // Authenticated - update Lightning config
  async updateLightningConfig(config: Partial<LightningConfig>): Promise<LightningConfig> {
    const url = `${this.baseUrl}/addresses/lightning`;
    const body = JSON.stringify(config);
    const headers = await this.authHeaders(url, 'PUT', body);
    const response = await fetch(url, {
      method: 'PUT',
      headers,
      body,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || `API error: ${response.status}`);
    }
    return response.json();
  }

  // Authenticated - get credits
  async getCredits(): Promise<CreditBalanceResponse> {
    const url = `${this.baseUrl}/credits`;
    const headers = await this.authHeaders(url, 'GET');
    const response = await fetch(url, { headers });
    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }
    return response.json();
  }

  // Authenticated - transfer the caller's primary address to another pubkey.
  // 425 means the 7-day cooldown is running; the server says until when.
  async transferAddress(newPubkey: string): Promise<void> {
    const url = `${this.baseUrl}/addresses/transfer`;
    const body = JSON.stringify({ new_pubkey: newPubkey });
    const headers = await this.authHeaders(url, 'POST', body);
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      if (response.status === 425 && error.cooldown_ends) {
        throw new Error(`You can transfer this address again after ${String(error.cooldown_ends).slice(0, 10)}.`);
      }
      throw new Error(error.error || `API error: ${response.status}`);
    }
  }

  // Public - storage top-ups on sale, from the catalog
  async getStorageTopups(): Promise<StorageTopup[]> {
    const response = await fetch(`${this.baseUrl}/products/storage`);
    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }
    const body = await response.json();
    return body.products;
  }

  // Authenticated - invoice a catalog product for the caller
  async purchaseProduct(productId: string): Promise<ProductInvoiceResponse> {
    const url = `${this.baseUrl}/purchase/product`;
    const body = JSON.stringify({ product_id: productId });
    const headers = await this.authHeaders(url, 'POST', body);
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || `API error: ${response.status}`);
    }
    return response.json();
  }

  // Authenticated - withdraw credits
  async withdrawCredits(amountSats: number, lightningAddress: string): Promise<CreditWithdrawResponse> {
    const url = `${this.baseUrl}/credits/withdraw`;
    const body = JSON.stringify({
      amount_sats: amountSats,
      lightning_address: lightningAddress,
    });
    const headers = await this.authHeaders(url, 'POST', body);
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || `API error: ${response.status}`);
    }
    return response.json();
  }
}

// Default instance
export const api = new AddressAPI();
