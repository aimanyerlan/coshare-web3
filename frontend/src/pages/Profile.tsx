import { useEffect, useState } from 'react'

import {
  useWallet,
  useConnection,
} from '@solana/wallet-adapter-react'

import { WalletMultiButton } from '@solana/wallet-adapter-react-ui'

import {
  Wallet,
  Users,
  Layers,
  CircleDollarSign,
} from 'lucide-react'

import { useGroups } from '../hooks/useGroups'
import { useProgram } from '../hooks/useProgram'
import { useUsdcBalance } from '../hooks/useUsdcBalance'
import { getMemberPda } from '../lib/pda'
import { formatAmount } from '../lib/format'

import GroupCard from '../components/GroupCard'

export default function Profile() {
  const { publicKey } = useWallet()
  const { connection } = useConnection()
  const program = useProgram()

  const {
    groups,
    loading,
    error,
    refresh,
  } = useGroups()

  const {
    formattedBalance: usdcBalance,
    loading: usdcLoading,
    error: usdcError,
    refresh: refreshUsdc,
  } = useUsdcBalance()

  const [balance, setBalance] = useState('0')

  const [joined, setJoined] =
    useState<string[]>([])

  const [profileLoading, setProfileLoading] =
    useState(false)

  const [profileError, setProfileError] = useState('')

  async function refreshAll() {
    await Promise.all([
      refresh(),
      refreshUsdc(),
    ])
  }

  useEffect(() => {
    setJoined([])
    setBalance('0')
    setProfileError('')
    setProfileLoading(false)

    if (!publicKey || !program) return

    let cancelled = false

    async function loadProfile() {
      if (!publicKey || !program) return

      setProfileLoading(true)

      try {
        const solGroups = groups.filter(
          (group) => group.currency === 'SOL'
        )

        const usdcGroups = groups.filter(
          (group) => group.currency === 'USDC'
        )

        const solAddresses = solGroups.map((group) =>
          getMemberPda(group.publicKey, publicKey, 'SOL')
        )

        const usdcAddresses = usdcGroups.map((group) =>
          getMemberPda(group.publicKey, publicKey, 'USDC')
        )

        const [
          lamports,
          solMembers,
          usdcMembers,
        ] = await Promise.all([
          connection.getBalance(publicKey, 'confirmed'),

          solAddresses.length
            ? program.account.member.fetchMultiple(solAddresses)
            : Promise.resolve([]),

          usdcAddresses.length
            ? program.account.usdcMember.fetchMultiple(usdcAddresses)
            : Promise.resolve([]),
        ])

        if (cancelled) return

        if (!Number.isSafeInteger(lamports)) {
          throw new Error('SOL balance exceeds safe integer range')
        }

        setBalance(formatAmount(String(lamports), 'SOL'))

        const joinedSol = solGroups
          .filter((_, index) => solMembers[index] != null)
          .map((group) => group.publicKey.toBase58())

        const joinedUsdc = usdcGroups
          .filter((_, index) => usdcMembers[index] != null)
          .map((group) => group.publicKey.toBase58())

        setJoined([
          ...joinedSol,
          ...joinedUsdc,
        ])
      } catch (err) {
        if (!cancelled) {
          setProfileError(String(err))
        }
      } finally {
        if (!cancelled) {
          setProfileLoading(false)
        }
      }
    }

    void loadProfile()

    return () => {
      cancelled = true
    }
  }, [publicKey, program, connection, groups])

  const myGroups = groups.filter(
    ({ account }) =>
      publicKey?.equals(account.organizer)
  )

  const mySubscriptions = groups.filter(
    (group) =>
      joined.includes(group.publicKey.toBase58())
  )

  if (!publicKey) {
    return (
      <section className="empty-state">
        <Wallet size={48} />
        <h2>Connect your wallet</h2>
        <WalletMultiButton />
      </section>
    )
  }

  return (
    <section className="profile-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">MY ACCOUNT</span>
          <h2>My profile</h2>
          <p>Manage your subscriptions and groups.</p>
        </div>

        <button
          className="secondary-button"
          onClick={() => void refreshAll()}
          disabled={loading || profileLoading || usdcLoading}
        >
          Refresh
        </button>
      </div>

      <div className="profile-address">
        {publicKey.toBase58()}
      </div>

      <div className="profile-stats">
        <div className="stat-card">
          <Wallet />
          <span>SOL balance</span>
          <strong>
            {profileLoading
              ? '...'
              : profileError
              ? 'Unavailable'
              : `${balance} SOL`}
          </strong>
        </div>

        <div className="stat-card usdc-stat">
          <CircleDollarSign />
          <span>USDC balance</span>
          <strong>
            {usdcLoading
              ? '...'
              : usdcError
              ? 'Unavailable'
              : `${usdcBalance} USDC`}
          </strong>
        </div>

        <div className="stat-card">
          <Layers />
          <span>Created groups</span>
          <strong>{myGroups.length}</strong>
        </div>

        <div className="stat-card">
          <Users />
          <span>My subscriptions</span>
          <strong>{mySubscriptions.length}</strong>
        </div>
      </div>

      {(error || profileError || usdcError) && (
        <div className="error-box">
          {error || profileError || usdcError}
        </div>
      )}

      {loading || profileLoading ? (
        <p>Loading profile...</p>
      ) : (
        <>
          <h2>My created groups</h2>

          {myGroups.length === 0 ? (
            <div className="empty-state">
              You have not created any groups yet.
            </div>
          ) : (
            <div className="groups-grid">
              {myGroups.map((group) => (
                <GroupCard
                  key={group.publicKey.toBase58()}
                  group={group}
                  onRefresh={refreshAll}
                />
              ))}
            </div>
          )}

          <h2>My subscriptions</h2>

          {mySubscriptions.length === 0 ? (
            <div className="empty-state">
              You have not joined any subscriptions yet.
            </div>
          ) : (
            <div className="groups-grid">
              {mySubscriptions.map((group) => (
                <GroupCard
                  key={group.publicKey.toBase58()}
                  group={group}
                  onRefresh={refreshAll}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}