import { useEffect, useState } from 'react'

import {
  useWallet,
  useConnection,
} from '@solana/wallet-adapter-react'

import { WalletMultiButton } from '@solana/wallet-adapter-react-ui'

import { Wallet, Users, Layers } from 'lucide-react'

import { useGroups } from '../hooks/useGroups'
import { useProgram } from '../hooks/useProgram'
import { getMemberPda } from '../lib/pda'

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

  const [balance, setBalance] = useState(0)

  const [joined, setJoined] =
    useState<string[]>([])

  const [profileLoading, setProfileLoading] =
    useState(false)

  const [profileError, setProfileError] = useState('')

  useEffect(() => {
    setJoined([])
    setBalance(0)
    setProfileError('')

    if (!publicKey || !program) return

    let cancelled = false

    async function loadProfile() {
      if (!publicKey || !program) return

      setProfileLoading(true)

      try {
        const lamports =
          await connection.getBalance(publicKey, 'confirmed')

        const addresses = groups.map((group) =>
          getMemberPda(group.publicKey, publicKey)
        )

        const members = addresses.length
          ? await program.account.member.fetchMultiple(addresses)
          : []

        if (cancelled) return

        setBalance(lamports / 1_000_000_000)

        setJoined(
          groups
            .filter((_, index) => members[index] !== null)
            .map((group) => group.publicKey.toBase58())
        )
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
          onClick={() => void refresh()}
          disabled={loading}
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
          <span>Wallet balance</span>
          <strong>{balance.toFixed(4)} SOL</strong>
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

      {(error || profileError) && (
        <div className="error-box">
          {error || profileError}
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
                  onRefresh={refresh}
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
                  onRefresh={refresh}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}