import {
  Routes,
  Route,
  NavLink,
  Link,
} from 'react-router-dom'

import { useWallet } from '@solana/wallet-adapter-react'
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui'

import { Plus, CircleDollarSign } from 'lucide-react'

import Marketplace from './pages/Marketplace'
import CreateGroup from './pages/CreateGroup'
import Profile from './pages/Profile'

import { useUsdcBalance } from './hooks/useUsdcBalance'

import './App.css'

export default function App() {
  const { connected } = useWallet()

  const {
    formattedBalance,
    loading,
    error,
  } = useUsdcBalance()

  return (
    <>
      <header className="header">
        <Link className="logo" to="/">
          CoShare<span>.</span>
        </Link>

        <nav className="navigation">
          <NavLink to="/" end>
            Marketplace
          </NavLink>

          <NavLink to="/profile">
            My subscriptions
          </NavLink>

          <NavLink to="/create">
            <Plus size={17} />
            Create
          </NavLink>
        </nav>

        <div className="header-right">
          <span className="network-badge">
            Devnet
          </span>

          {connected && (
            <Link
              className="header-usdc-balance"
              to="/profile"
              title={error || 'Devnet USDC balance'}
            >
              <CircleDollarSign size={18} />

              <span>
                {loading
                  ? '...'
                  : error
                  ? 'Unavailable'
                  : `${formattedBalance} USDC`}
              </span>
            </Link>
          )}

          <WalletMultiButton />
        </div>
      </header>

      <main>
        <Routes>
          <Route path="/" element={<Marketplace />} />

          <Route
            path="/create"
            element={<CreateGroup />}
          />

          <Route
            path="/profile"
            element={<Profile />}
          />

          <Route
            path="*"
            element={<Marketplace />}
          />
        </Routes>
      </main>

      <footer className="footer">
        <Link className="logo" to="/">
          CoShare<span>.</span>
        </Link>

        <p>Share more. Spend less.</p>

        <p>
          CoShare Web3 · Powered by Solana
        </p>

        <span>
          Devnet · SOL & USDC · Test assets only
        </span>
      </footer>
    </>
  )
}