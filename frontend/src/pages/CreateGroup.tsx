import { useState } from 'react'
import type { FormEvent } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import { BN } from '@coral-xyz/anchor'

import { useProgram } from '../hooks/useProgram'
import {
  createGroup,
  toBaseUnits,
  calculatePlatformFee,
} from '../lib/transactions'

import { formatCurrency } from '../lib/format'
import { getTransactionUrl } from '../lib/solana'
import type { Currency } from '../lib/solana'

export default function CreateGroup() {
  const { publicKey } = useWallet()
  const program = useProgram()

  const [name, setName] = useState('')
  const [currency, setCurrency] = useState<Currency>('SOL')
  const [price, setPrice] = useState('0.01')
  const [members, setMembers] = useState(2)
  const [fundingHours, setFundingHours] = useState(24)
  const [activationHours, setActivationHours] = useState(24)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [signature, setSignature] = useState('')

  function changeCurrency(value: Currency) {
    setCurrency(value)
    setPrice(value === 'SOL' ? '0.01' : '5')
    setError('')
    setSignature('')
  }

  function getPaymentSummary() {
    try {
      if (
        !Number.isInteger(members) ||
        members < 2 ||
        members > 10
      ) {
        return null
      }

      const amount = toBaseUnits(price, currency)
      const total = amount.mul(new BN(members))

      if (total.gt(new BN('18446744073709551615'))) {
        return null
      }

      return calculatePlatformFee(total)
    } catch {
      return null
    }
  }

  const summary = getPaymentSummary()

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!program || !publicKey) {
      setError('Connect your wallet first')
      return
    }

    setLoading(true)
    setError('')
    setSignature('')

    try {
      if (!name.trim()) {
        throw new Error('Enter subscription name')
      }

      if (new TextEncoder().encode(name.trim()).length > 64) {
        throw new Error('Name is too long')
      }

      if (
        !Number.isInteger(members) ||
        members < 2 ||
        members > 10
      ) {
        throw new Error('Group must have 2–10 members')
      }

      toBaseUnits(price, currency)

      if (
        !Number.isFinite(fundingHours) ||
        !Number.isFinite(activationHours) ||
        fundingHours < 0.01 ||
        activationHours < 0.01 ||
        fundingHours > 720 ||
        activationHours > 720
      ) {
        throw new Error('Enter valid deadlines')
      }

      const now = Math.floor(Date.now() / 1000)

      const deadline =
        now + Math.round(fundingHours * 3600)

      const activationDeadline =
        deadline + Math.round(activationHours * 3600)

      const result = await createGroup(
        program,
        publicKey,
        name,
        price,
        members,
        deadline,
        activationDeadline,
        currency
      )

      setSignature(result.signature)
      setName('')
    } catch (err) {
      console.error(err)
      setError(
        err instanceof Error ? err.message : String(err)
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="create-section">
      <div className="create-heading">
        <span className="eyebrow">START SHARING</span>

        <h1>Create a subscription</h1>

        <p>
          Create a group and securely collect SOL or USDC
          payments through Solana escrow.
        </p>
      </div>

      <form className="create-form" onSubmit={handleSubmit}>
        <label>
          Subscription name

          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Spotify Family"
            disabled={loading}
            required
          />
        </label>

        <div className="currency-field">
          <span>Payment currency</span>

          <div className="currency-options">
            <button
              type="button"
              className={`currency-option ${
                currency === 'SOL' ? 'selected' : ''
              }`}
              aria-pressed={currency === 'SOL'}
              disabled={loading}
              onClick={() => changeCurrency('SOL')}
            >
              <span className="currency-symbol sol-symbol">
                ◎
              </span>

              <div>
                <strong>SOL</strong>
                <small>Solana</small>
              </div>
            </button>

            <button
              type="button"
              className={`currency-option ${
                currency === 'USDC' ? 'selected' : ''
              }`}
              aria-pressed={currency === 'USDC'}
              disabled={loading}
              onClick={() => changeCurrency('USDC')}
            >
              <span className="currency-symbol usdc-symbol">
                $
              </span>

              <div>
                <strong>USDC</strong>
                <small>USD Coin</small>
              </div>
            </button>
          </div>
        </div>

        <label>
          Price per member ({currency})

          <input
            type="text"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={currency === 'SOL' ? '0.01' : '5'}
            disabled={loading}
            required
          />
        </label>

        <label>
          Number of members

          <input
            type="number"
            min="2"
            max="10"
            value={members}
            onChange={(e) => setMembers(Number(e.target.value))}
            disabled={loading}
            required
          />
        </label>

        <label>
          Funding period (hours)

          <input
            type="number"
            min="0.01"
            step="0.01"
            max="720"
            value={fundingHours}
            onChange={(e) =>
              setFundingHours(Number(e.target.value))
            }
            disabled={loading}
            required
          />
        </label>

        <label>
          Additional activation period (hours)

          <input
            type="number"
            min="0.01"
            step="0.01"
            max="720"
            value={activationHours}
            onChange={(e) =>
              setActivationHours(Number(e.target.value))
            }
            disabled={loading}
            required
          />
        </label>

        <div className="fee-summary">
          <h3>Payment breakdown</h3>

          <div className="fee-row">
            <span>Total funding target</span>
            <strong>
              {summary
                ? formatCurrency(summary.total, currency)
                : '—'}
            </strong>
          </div>

          <div className="fee-row">
            <span>CoShare platform fee (5%)</span>
            <strong>
              {summary
                ? formatCurrency(summary.fee, currency)
                : '—'}
            </strong>
          </div>

          <div className="fee-progress">
            <div className="organizer-share" />
            <div className="platform-share" />
          </div>

          <div className="fee-row organizer-income">
            <span>Organizer receives</span>
            <strong>
              {summary
                ? formatCurrency(summary.organizerAmount, currency)
                : '—'}
            </strong>
          </div>

          <p>
            The platform fee is deducted only after
            successful completion. Cancelled groups
            receive full deposit refunds.
            Network fees and account rent are separate.
          </p>
        </div>

        <div className="info-box">
          Funds are held in escrow until all members
          confirm subscription access.

          {currency === 'USDC' && (
            <p>
              USDC payments use the SPL Token Program.
              You still need SOL for network fees and
              account creation.
            </p>
          )}

          <p>
            Creating a group does not automatically
            register you as a paying member.
          </p>

          Only share subscriptions where the service
          permits sharing. Devnet test assets only.
        </div>

        {error && (
          <div className="error-box">{error}</div>
        )}

        {signature && (
          <div className="success-box">
            <strong>Subscription created successfully!</strong>

            <a
              href={getTransactionUrl(signature)}
              target="_blank"
              rel="noreferrer"
            >
              View transaction in Solana Explorer
            </a>
          </div>
        )}

        <button
          className="primary-button"
          type="submit"
          disabled={loading || !publicKey || !program}
        >
          {loading
            ? 'Creating subscription...'
            : `Create ${currency} subscription`}
        </button>
      </form>
    </section>
  )
}