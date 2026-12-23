import { useCallback, useEffect, useRef, useState } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'

import {
  Users,
  Music,
  Play,
  Layers,
  ShieldCheck,
  Clock,
  ExternalLink,
  Lock,
} from 'lucide-react'

import type {
  SubscriptionGroup,
  MemberAccount,
  UsdcMemberAccount,
} from '../hooks/useGroups'

import { useProgram } from '../hooks/useProgram'
import { getMemberPda } from '../lib/pda'

import {
  formatCurrency,
  formatDate,
  shortAddress,
  getStatus,
  statusLabels,
} from '../lib/format'

import {
  joinGroup,
  markActivated,
  confirmAccess,
  releaseFunds,
  cancelGroup,
  refund,
  closeUsdcVault,
} from '../lib/transactions'

import {
  getAccountUrl,
  getTransactionUrl,
} from '../lib/solana'

interface Props {
  group: SubscriptionGroup
  onRefresh: () => Promise<void>
}

export default function GroupCard({
  group,
  onRefresh,
}: Props) {
  const program = useProgram()
  const { publicKey } = useWallet()

  const data = group.account
  const address = group.publicKey
  const currency = group.currency

  const usdcData =
    group.currency === 'USDC' ? group.account : null

  const [member, setMember] =
    useState<MemberAccount | UsdcMemberAccount | null>(null)

  const [memberLoading, setMemberLoading] = useState(true)
  const [memberError, setMemberError] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [signature, setSignature] = useState('')

  const requestId = useRef(0)

  const [now, setNow] = useState(
    Math.floor(Date.now() / 1000)
  )

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Math.floor(Date.now() / 1000))
    }, 1000)

    return () => window.clearInterval(timer)
  }, [])

  const loadMember = useCallback(async () => {
    const currentRequest = ++requestId.current

    setMemberLoading(true)
    setMember(null)
    setMemberError('')

    try {
      if (!program || !publicKey) return

      const memberPda = getMemberPda(
        address,
        publicKey,
        currency
      )

      const result = currency === 'USDC'
        ? await program.account.usdcMember.fetchNullable(memberPda)
        : await program.account.member.fetchNullable(memberPda)

      if (currentRequest === requestId.current) {
        setMember(result)
      }
    } catch (err) {
      console.error(err)

      if (currentRequest === requestId.current) {
        setMemberError('Could not load membership')
      }
    } finally {
      if (currentRequest === requestId.current) {
        setMemberLoading(false)
      }
    }
  }, [program, publicKey, address, currency])

  useEffect(() => {
    void loadMember()

    return () => {
      requestId.current++
    }
  }, [loadMember])

  const status = getStatus(data.status)

  const isOrganizer =
    publicKey?.equals(data.organizer) ?? false

  const fundingExpired =
    now >= data.deadline.toNumber()

  const activationExpired =
    now >= data.activationDeadline.toNumber()

  const allConfirmed =
    data.confirmedMembers === data.maxMembers

  const canJoin =
    status === 'open' &&
    !member &&
    !fundingExpired &&
    data.paidMembers < data.maxMembers

  const canActivate =
    isOrganizer &&
    status === 'funded' &&
    !activationExpired

  const canConfirm =
    status === 'awaitingConfirmation' &&
    member !== null &&
    !member.confirmed &&
    !member.refunded &&
    !activationExpired

  const canRelease =
    isOrganizer &&
    status === 'awaitingConfirmation' &&
    allConfirmed

  const canCancel =
    (status === 'open' && fundingExpired) ||
    (
      (status === 'funded' ||
        status === 'awaitingConfirmation') &&
      activationExpired &&
      !allConfirmed
    )

  const canRefund =
    status === 'cancelled' &&
    member !== null &&
    !member.refunded

  const outstanding = usdcData
    ? usdcData.totalDeposited
        .sub(usdcData.totalRefunded)
        .sub(usdcData.totalReleased)
    : null

  const canCloseVault =
    usdcData !== null &&
    !usdcData.vaultClosed &&
    outstanding !== null &&
    outstanding.isZero() &&
    (
      status === 'completed' ||
      (
        status === 'cancelled' &&
        usdcData.refundedMembers === data.paidMembers
      )
    )

  const progress =
    (data.paidMembers / data.maxMembers) * 100

  const lowerName = data.name.toLowerCase()

  const ServiceIcon =
    lowerName.includes('spotify')
      ? Music
      : lowerName.includes('netflix') ||
        lowerName.includes('youtube')
      ? Play
      : Layers

  async function execute(
    action: () => Promise<string>
  ) {
    if (loading) return

    setLoading(true)
    setError('')
    setSignature('')

    try {
      const tx = await action()

      setSignature(tx)

      await onRefresh()
      await loadMember()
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
    <article className="group-card">
      <div className="group-top">
        <div className="service-icon">
          <ServiceIcon size={26} />
        </div>

        <div className="group-title">
          <h3>{data.name}</h3>
          <span>
            By {shortAddress(data.organizer.toBase58())}
          </span>
        </div>

        <span className={`status-badge status-${status}`}>
          {statusLabels[status] ?? status}
        </span>
      </div>

      <div className="group-tags">
        <span className={`currency-tag currency-${currency.toLowerCase()}`}>
          {currency}
        </span>

        {isOrganizer && (
          <span className="role-tag">Organizer</span>
        )}

        {member && (
          <span className="role-tag">Member</span>
        )}

        {member?.confirmed && (
          <span className="role-tag">Access confirmed</span>
        )}

        {member?.refunded && (
          <span className="role-tag">Refunded</span>
        )}

        {usdcData?.vaultClosed && (
          <span className="role-tag">Vault closed</span>
        )}
      </div>

      <div className="group-price">
        <span>Price per member</span>
        <strong>
          {formatCurrency(data.pricePerMember, currency)}
        </strong>
      </div>

      <div className="progress-heading">
        <span>
          <Users size={16} /> Members
        </span>

        <strong>
          {data.paidMembers} / {data.maxMembers}
        </strong>
      </div>

      <div className="progress-track">
        <div
          className="progress-fill"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="group-detail">
        <ShieldCheck size={17} />
        Confirmed: {data.confirmedMembers} /
        {' '}{data.maxMembers}
      </div>

      <div className="group-detail">
        <Clock size={17} />
        Funding: {formatDate(data.deadline)}
      </div>

      <div className="group-detail">
        <Clock size={17} />
        Activation: {formatDate(data.activationDeadline)}
      </div>

      {usdcData && outstanding !== null && (
        <div className="escrow-details">
          <h4>
            <Lock size={16} />
            Escrow accounting
          </h4>

          <div>
            <span>Total deposited</span>
            <strong>
              {formatCurrency(usdcData.totalDeposited, 'USDC')}
            </strong>
          </div>

          <div>
            <span>Total released</span>
            <strong>
              {formatCurrency(usdcData.totalReleased, 'USDC')}
            </strong>
          </div>

          <div>
            <span>Total refunded</span>
            <strong>
              {formatCurrency(usdcData.totalRefunded, 'USDC')}
            </strong>
          </div>

          <div>
            <span>Outstanding liability</span>
            <strong>
              {formatCurrency(outstanding, 'USDC')}
            </strong>
          </div>

          <div>
            <span>Refunded members</span>
            <strong>
              {usdcData.refundedMembers} / {data.paidMembers}
            </strong>
          </div>

          <div>
            <span>Vault status</span>
            <strong>
              {usdcData.vaultClosed ? 'Closed' : 'Open'}
            </strong>
          </div>
        </div>
      )}

      {publicKey && program && !memberLoading && !memberError && (
        <div className="group-actions">
          {canJoin && (
            <button
              className="primary-button"
              disabled={loading}
              onClick={() => {
                if (!window.confirm(
                  `Deposit ${formatCurrency(
                    data.pricePerMember,
                    currency
                  )} into Devnet escrow? Only join if sharing is permitted by the service.`
                )) return

                void execute(() =>
                  joinGroup(program, address, publicKey, currency)
                )
              }}
            >
              Join group
            </button>
          )}

          {canActivate && (
            <button
              className="primary-button"
              disabled={loading}
              onClick={() => {
                if (!window.confirm(
                  'Have you provided subscription access to all members?'
                )) return

                void execute(() =>
                  markActivated(program, address, publicKey, currency)
                )
              }}
            >
              Mark as activated
            </button>
          )}

          {canConfirm && (
            <button
              className="primary-button"
              disabled={loading}
              onClick={() => {
                if (!window.confirm(
                  'Confirm only if you have received subscription access.'
                )) return

                void execute(() =>
                  confirmAccess(program, address, publicKey, currency)
                )
              }}
            >
              Confirm access
            </button>
          )}

          {canRelease && (
            <button
              className="primary-button"
              disabled={loading}
              onClick={() => void execute(() =>
                releaseFunds(program, address, publicKey, currency)
              )}
            >
              Release {currency} funds
            </button>
          )}

          {canCancel && (
            <button
              className="secondary-button"
              disabled={loading}
              onClick={() => void execute(() =>
                cancelGroup(program, address, publicKey, currency)
              )}
            >
              Cancel group
            </button>
          )}

          {canRefund && (
            <button
              className="primary-button"
              disabled={loading}
              onClick={() => void execute(() =>
                refund(program, address, publicKey, currency)
              )}
            >
              Claim {currency} refund
            </button>
          )}

          {canCloseVault && (
            <button
              className="secondary-button"
              disabled={loading}
              onClick={() => {
                if (!window.confirm(
                  'Close the empty USDC vault? The rent deposit will be returned to the organizer.'
                )) return

                void execute(() =>
                  closeUsdcVault(
                    program,
                    address,
                    data.organizer,
                    publicKey
                  )
                )
              }}
            >
              <Lock size={16} />
              Close vault
            </button>
          )}
        </div>
      )}

      {memberLoading && publicKey && (
        <p className="muted">Checking membership...</p>
      )}

      {memberError && (
        <div className="error-box">
          {memberError}

          <button
            className="secondary-button"
            onClick={() => void loadMember()}
          >
            Retry
          </button>
        </div>
      )}

      {loading && (
        <p className="muted">
          Processing transaction...
        </p>
      )}

      {error && (
        <div className="error-box">{error}</div>
      )}

      {signature && (
        <div className="success-box">
          Transaction successful!

          <a
            href={getTransactionUrl(signature)}
            target="_blank"
            rel="noreferrer"
          >
            View transaction
          </a>
        </div>
      )}

      <a
        className="explorer-link"
        href={getAccountUrl(address.toBase58())}
        target="_blank"
        rel="noreferrer"
      >
        View on blockchain
        <ExternalLink size={13} />
      </a>
    </article>
  )
}