import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useWallet } from '@solana/wallet-adapter-react'

import {
  Search,
  Plus,
  ShieldCheck,
  Users,
  Wallet,
  RefreshCw,
  ArrowRight,
} from 'lucide-react'

import { useGroups } from '../hooks/useGroups'
import { getStatus } from '../lib/format'
import GroupCard from '../components/GroupCard'

export default function Marketplace() {
  const { connected } = useWallet()

  const {
    groups,
    loading,
    error,
    refresh,
  } = useGroups()

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [currencyFilter, setCurrencyFilter] = useState('all')

  const filtered = groups.filter(({ account, currency }) => {
    const matchesSearch = account.name
      .toLowerCase()
      .includes(search.toLowerCase())

    const matchesStatus =
      filter === 'all' ||
      getStatus(account.status) === filter

    const matchesCurrency =
      currencyFilter === 'all' ||
      currency === currencyFilter

    return matchesSearch &&
      matchesStatus &&
      matchesCurrency
  })

  return (
    <>
      <section className="hero">
        <div className="hero-content">
          <span className="eyebrow">
            THE FUTURE OF SHARING
          </span>

          <h1>
            Share more.
            <br />
            <span>Spend less.</span>
          </h1>

          <p>
            Discover shared subscriptions, join groups
            and make transparent SOL and USDC payments
            through Solana escrow.
          </p>

          <div className="hero-buttons">
            <a
              className="primary-button"
              href="#subscriptions"
            >
              Explore subscriptions
              <ArrowRight size={18} />
            </a>

            <Link
              className="secondary-button"
              to="/create"
            >
              <Plus size={18} />
              Create group
            </Link>
          </div>
        </div>

        <div className="hero-visual">
          <div className="hero-orbit orbit-one" />
          <div className="hero-orbit orbit-two" />

          <div className="hero-wallet">
            <Wallet size={52} />
            <h3>CoShare Escrow</h3>
            <span>SOL + USDC</span>
          </div>

          <div className="floating-card floating-top">
            <ShieldCheck size={22} />
            Transparent payments
          </div>

          <div className="floating-card floating-bottom">
            <Users size={22} />
            Share together
          </div>
        </div>
      </section>

      <section className="features-strip">
        <div>
          <ShieldCheck />
          <span>On-chain escrow</span>
        </div>

        <div>
          <Users />
          <span>Community sharing</span>
        </div>

        <div>
          <Wallet />
          <span>SOL & USDC payments</span>
        </div>
      </section>

      <section
        className="marketplace"
        id="subscriptions"
      >
        <div className="section-heading">
          <div>
            <span className="eyebrow">MARKETPLACE</span>
            <h2>Explore subscriptions</h2>
            <p>Find a group and start sharing.</p>
          </div>

          <Link
            className="primary-button"
            to="/create"
          >
            <Plus size={18} />
            Create group
          </Link>
        </div>

        <div className="market-toolbar">
          <div className="search-box">
            <Search size={20} />

            <input
              placeholder="Search subscriptions..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            aria-label="Filter by currency"
            value={currencyFilter}
            onChange={(e) =>
              setCurrencyFilter(e.target.value)
            }
          >
            <option value="all">All currencies</option>
            <option value="SOL">SOL</option>
            <option value="USDC">USDC</option>
          </select>

          <select
            aria-label="Filter by status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="funded">Funded</option>

            <option value="awaitingConfirmation">
              Awaiting confirmation
            </option>

            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <button
            className="secondary-button"
            onClick={() => void refresh()}
            disabled={loading}
          >
            <RefreshCw size={18} />
            Refresh
          </button>
        </div>

        {!connected ? (
          <div className="empty-state">
            <Wallet size={42} />
            <h3>Connect your wallet</h3>
            <p>Connect Phantom to explore subscriptions.</p>
          </div>
        ) : loading ? (
          <div className="empty-state">
            Loading subscriptions from Solana...
          </div>
        ) : error ? (
          <div className="error-box">{error}</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <Users size={42} />
            <h3>No subscriptions found</h3>
            <p>Create a group or change your filters.</p>

            <Link
              className="primary-button"
              to="/create"
            >
              Create subscription
            </Link>
          </div>
        ) : (
          <div className="groups-grid">
            {filtered.map((group) => (
              <GroupCard
                key={group.publicKey.toBase58()}
                group={group}
                onRefresh={refresh}
              />
            ))}
          </div>
        )}
      </section>
    </>
  )
}