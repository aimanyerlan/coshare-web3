import { useState } from 'react'
import type { FormEvent } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'

import { useProgram } from '../hooks/useProgram'
import { createGroup } from '../lib/transactions'
import { getTransactionUrl } from '../lib/solana'

export default function CreateGroup() {
  const { publicKey } = useWallet()
  const program = useProgram()

  const [name, setName] = useState('')
  const [price, setPrice] = useState('0.01')
  const [members, setMembers] = useState(2)
  const [fundingHours, setFundingHours] = useState(24)
  const [activationHours, setActivationHours] = useState(24)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [signature, setSignature] = useState('')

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
        activationDeadline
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
          Create a group and securely collect payments
          through Solana escrow.
        </p>
      </div>

      <form className="create-form" onSubmit={handleSubmit}>
        <label>
          Subscription name

          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Spotify Family"
            required
          />
        </label>

        <label>
          Price per member (SOL)

          <input
            type="number"
            min="0.000000001"
            step="0.000000001"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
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
            required
          />
        </label>

        <div className="total-box">
          <span>Total funding target</span>

          <strong>
            {(Number(price) * members).toFixed(9)
              .replace(/0+$/, '')
              .replace(/\.$/, '')} SOL
          </strong>
        </div>

        <div className="info-box">
          Funds are held in escrow until all members
          confirm subscription access.
          Only share subscriptions where the service
          permits sharing.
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
            : 'Create subscription'}
        </button>
      </form>
    </section>
  )
}