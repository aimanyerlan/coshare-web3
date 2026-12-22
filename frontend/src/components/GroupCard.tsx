import { useCallback, useEffect, useState } from 'react'
import type { IdlAccounts } from '@coral-xyz/anchor'
import { useWallet } from '@solana/wallet-adapter-react'

import {
  Users,
  Music,
  Play,
  Layers,
  ShieldCheck,
  Clock,
  ExternalLink,
} from 'lucide-react'

import type { CoshareWeb3 } from '../idl/coshare_web3'
import type { SubscriptionGroup } from '../hooks/useGroups'

import { useProgram } from '../hooks/useProgram'
import { getMemberPda } from '../lib/pda'

import {
  formatSol,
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
} from '../lib/transactions'

import {
  getAccountUrl,
  getTransactionUrl,
} from '../lib/solana'

type MemberAccount =
  IdlAccounts<CoshareWeb3>['member']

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

  const [member, setMember] =
    useState<MemberAccount | null>(null)

  const [memberLoading, setMemberLoading] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [signature, setSignature] = useState('')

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
    setMemberLoading(true)
    setMember(null)

    try {
      if (!program || !publicKey) return

      const memberPda = getMemberPda(address, publicKey)

      const result =
        await program.account.member.fetchNullable(memberPda)

      setMember(result)
    } catch (err) {
      console.error(err)
      setError('Could not load membership')
    } finally {
      setMemberLoading(false)
    }
  }, [program, publicKey, address])

  useEffect(() => {
    void loadMember()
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
      </div>

      <div className="group-price">
        <span>Price per member</span>
        <strong>
          {formatSol(data.pricePerMember)} SOL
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

      {publicKey && program && !memberLoading && (
        <div className="group-actions">
          {canJoin && (
            <button
              className="primary-button"
              disabled={loading}
              onClick={() => {
                if (!window.confirm(
                  `Deposit ${formatSol(data.pricePerMember)} test SOL into escrow? Only join if sharing is permitted by the service.`
                )) return

                void execute(() =>
                  joinGroup(program, address, publicKey)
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
                  markActivated(program, address, publicKey)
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
                  confirmAccess(program, address, publicKey)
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
                releaseFunds(program, address, publicKey)
              )}
            >
              Release funds
            </button>
          )}

          {canCancel && (
            <button
              className="secondary-button"
              disabled={loading}
              onClick={() => void execute(() =>
                cancelGroup(program, address, publicKey)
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
                refund(program, address, publicKey)
              )}
            >
              Claim refund
            </button>
          )}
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