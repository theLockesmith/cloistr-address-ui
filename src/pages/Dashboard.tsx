import { useState, useEffect } from 'react'
import { useNostrAuth } from '@cloistr/ui/auth'
import { LoginPrompt } from '@cloistr/ui/components'
import { api } from '../lib/api'
import { LightningConfig, CreditBalance, RelayHints, AddressTransfer, StorageTopups } from '../components'
import type { AddressResponse, CreditBalanceResponse } from '../lib/types'
import { nip05Suffix } from '../lib/config'

export function Dashboard() {
  const { authState, signer } = useNostrAuth()

  const [address, setAddress] = useState<AddressResponse | null>(null)
  const [credits, setCredits] = useState<CreditBalanceResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = async () => {
    if (!authState.pubkey || !signer) {
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    try {
      api.setSigner(signer)

      const [addressRes, creditsRes] = await Promise.all([
        api.getMyAddress(),
        api.getCredits(),
      ])

      setAddress(addressRes)
      setCredits(creditsRes)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data')
    } finally {
      setLoading(false)
    }
  }

  const handleSaveLightning = async (config: any) => {
    if (!signer) return
    api.setSigner(signer)
    const updated = await api.updateLightningConfig(config)
    setAddress((prev) => prev ? { ...prev, lightning: updated } : null)
  }

  const handleWithdraw = async (amount: number, lightningAddress: string) => {
    if (!signer) return
    api.setSigner(signer)
    await api.withdrawCredits(amount, lightningAddress)
    // Reload credits after withdrawal
    const creditsRes = await api.getCredits()
    setCredits(creditsRes)
  }

  // After a transfer the signed-in key no longer owns this address, so reload
  // rather than patching state: the server decides what is left.
  const handleTransfer = async (newPubkey: string) => {
    if (!signer) return
    api.setSigner(signer)
    await api.transferAddress(newPubkey)
    await loadData()
  }

  const buyProduct = async (productId: string) => {
    if (!signer) throw new Error('Not signed in')
    api.setSigner(signer)
    return api.purchaseProduct(productId)
  }

  const checkPurchase = async (invoiceId: string) => {
    if (signer) api.setSigner(signer)
    return api.getPaymentStatus(invoiceId)
  }

  useEffect(() => {
    loadData()
  }, [authState.pubkey])

  return (
    <div className="page dashboard-page">
      <div className="dashboard-container">
        <h1>Dashboard</h1>

        {!authState.pubkey && (
          <LoginPrompt
            title="Dashboard"
            callToAction="Please sign in to view your dashboard."
          />
        )}

        {authState.pubkey && loading && (
            <div className="loading">Loading...</div>
          )}

          {authState.pubkey && error && (
            <>
              <div className="error-message">{error}</div>
              <button className="btn btn-secondary" onClick={loadData}>
                Retry
              </button>
            </>
          )}

          {authState.pubkey && !loading && !error && (
            address ? (
              <div className="dashboard-content">
                <section className="address-section">
                  <h2>Your Address</h2>
                  <div className="address-card">
                    <span className="address-value">
                      {address.username}@{address.domain}
                    </span>
                    <span className="address-badges">
                      <span className={`address-status ${address.active ? 'active' : 'inactive'}`}>
                        {address.active ? 'Active' : 'Inactive'}
                      </span>
                      {/* No lifetime/expiry badge here, deliberately.
                          One was rendered UNCONDITIONALLY on every address
                          card, telling every user their address is "Lifetime"
                          regardless of plan or expiry. AddressResponse carries
                          no expiry field at all, so the frontend cannot know
                          this — while the addresses table does have expires_at
                          and grace_period_ends, which makes the claim actively
                          wrong for anyone whose address DOES expire. On a paid
                          product that is a promise we might not keep.
                          Restore only when the API returns the expiry and the
                          badge can be rendered from real data. */}
                    </span>
                  </div>
                  <div className="address-pubkey">
                    <span className="pubkey-label">Linked to:</span>
                    <code className="pubkey-value">
                      {address.pubkey.slice(0, 16)}...{address.pubkey.slice(-16)}
                    </code>
                  </div>
                </section>

                <section className="lightning-section">
                  <LightningConfig
                    config={address.lightning}
                    onSave={handleSaveLightning}
                  />
                </section>

                {credits && (
                  <section className="credits-section">
                    <CreditBalance
                      balance={credits.balance_sats}
                      onWithdraw={handleWithdraw}
                    />
                  </section>
                )}

                {/*
                  RelayHints always renders the section (ME-14: it used to be
                  omitted entirely for an address with none, which read as a
                  bug rather than "you have none yet"). It applies the same
                  hasRelays() guard from validators.ts that this used to
                  inline -- Lookup.tsx mirrors the same check separately.
                */}
                <RelayHints relays={address.relays} />

                <section className="transfer-section">
                  <AddressTransfer
                    address={`${address.username}@${address.domain}`}
                    currentPubkey={address.pubkey}
                    onTransfer={handleTransfer}
                  />
                </section>

                <section className="storage-section">
                  <StorageTopups
                    loadProducts={() => api.getStorageTopups()}
                    buy={buyProduct}
                    checkStatus={checkPurchase}
                  />
                </section>
              </div>
            ) : (
              <div className="no-address">
                <h2>No Address Found</h2>
                <p>You don&apos;t own {nip05Suffix() ? `a ${nip05Suffix()}` : 'an'} address yet.</p>
                <a href="/" className="btn btn-primary">
                  Get Your Address
                </a>
              </div>
            )
        )}
      </div>
    </div>
  )
}
