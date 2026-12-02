import { useState, useEffect, useRef } from 'react'
import { useNostrAuth } from '@cloistr/ui/auth'
import { api } from '../lib/api'
import { hasDisallowedUsernameChars, isValidUsername, normalizeUsernameInput } from '../lib/validators'
import type { AvailabilityResponse } from '../lib/types'
import { formatPrice, hasPrice, formatTier } from '../lib/pricing'
import { nip05Suffix } from '../lib/config'

const INVALID_USERNAME = 'Invalid username. Use 2-50 lowercase letters, numbers, underscores, or hyphens.'

interface UsernameInputProps {
  onSelect?: (username: string, available: boolean, priceSats?: number) => void
  disabled?: boolean
}

export function UsernameInput({ onSelect, disabled }: UsernameInputProps) {
  // The availability price depends on WHO is asking — the first claimed name on
  // an account is free, later ones are not. Without a signer the check is
  // anonymous and a signed-in user with an existing address is quoted "Free"
  // for their second name, then charged at the purchase screen.
  const { signer } = useNostrAuth()
  const [username, setUsername] = useState('')
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState<AvailabilityResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // The value currently in the field, so a slow answer for an older value
  // cannot report that older name as selected.
  const latest = useRef('')

  const checkAvailability = async (name: string) => {
    // Best-effort: api.checkAvailability falls back to an anonymous check if
    // this is null or signing fails, which is right for a visitor mid-signup.
    api.setSigner(signer ?? null)
    if (!isValidUsername(name)) {
      setResult(null)
      setError(INVALID_USERNAME)
      onSelect?.(name, false)
      return
    }

    setChecking(true)
    setError(null)

    try {
      const response = await api.checkAvailability(name.toLowerCase())
      if (latest.current !== name) return
      setResult(response)
      onSelect?.(name.toLowerCase(), response.available, response.price_sats)
    } catch (err) {
      if (latest.current !== name) return
      setError('Failed to check availability')
      setResult(null)
    } finally {
      if (latest.current === name) setChecking(false)
    }
  }

  const handleInput = (value: string) => {
    // ME-7: this used to also strip every character outside [a-z0-9_-] here,
    // so typing "bad name!" silently checked (and often reported available
    // for) "badname" instead. normalizeUsernameInput only folds case, so the
    // invalid characters survive into checkAvailability's isValidUsername
    // check below and get reported as invalid, not silently dropped.
    const normalized = normalizeUsernameInput(value)
    setUsername(normalized)

    // Clear previous timer
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current)
    }

    // Reset state, and withdraw the last name reported to the parent: Register
    // offers to buy whatever onSelect last called available, so until this
    // value has its own answer, nothing is available.
    latest.current = normalized
    setResult(null)
    setError(null)
    setChecking(false)
    onSelect?.(normalized, false)

    if (hasDisallowedUsernameChars(normalized)) {
      setError(INVALID_USERNAME)
      return
    }

    // Debounce the API call
    if (normalized.length >= 2) {
      debounceTimer.current = setTimeout(() => {
        checkAvailability(normalized)
      }, 300)
    }
  }

  useEffect(() => {
    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current)
      }
    }
  }, [])

  const getStatusClass = () => {
    if (checking) return 'checking'
    if (error) return 'error'
    if (result?.available === true) return 'available'
    if (result?.available === false) return 'taken'
    return ''
  }

  return (
    <div className="username-input-container">
      <div className={`username-input-wrapper ${getStatusClass()}`}>
        <input
          type="text"
          className="username-input"
          placeholder="username"
          value={username}
          onChange={(e) => handleInput(e.target.value)}
          disabled={disabled}
          maxLength={50}
        />
        {nip05Suffix() && <span className="domain-suffix">{nip05Suffix()}</span>}
      </div>

      {!error && username.length > 0 && username.length < 2 && (
        <p className="input-hint">Username must be at least 2 characters</p>
      )}

      {checking && (
        <p className="input-status checking">Checking availability...</p>
      )}

      {error && (
        <p className="input-status error">{error}</p>
      )}

      {result && (
        result.available ? (
          <div className="input-status available">
            <span className="status-icon">&#10003;</span>
            <span className="status-text">Available!</span>
            {/* hasPrice, not truthiness: 0 is a real price (free names) and
                `{price && ...}` rendered a bare 0 next to "Available!". */}
            {hasPrice(result.price_sats) && (
              <span className="price-badge">
                {formatPrice(result.price_sats)}
                {result.tier && (
                  <span className="tier-label"> ({formatTier(result.tier)})</span>
                )}
              </span>
            )}
          </div>
        ) : (
          <div className="input-status taken">
            <span className="status-icon">&#10007;</span>
            {/* ME-7: show the backend's actual reason (reserved vs. taken)
                instead of a hardcoded "Already taken" for every unavailable
                name. */}
            <span className="status-text">{result.reason ?? 'Already taken'}</span>
          </div>
        )
      )}
    </div>
  )
}
