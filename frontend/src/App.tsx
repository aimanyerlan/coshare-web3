import {
  Routes,
  Route,
  NavLink,
  Link,
} from 'react-router-dom'

import { WalletMultiButton } from '@solana/wallet-adapter-react-ui'

import { Plus } from 'lucide-react'

import Marketplace from './pages/Marketplace'
import CreateGroup from './pages/CreateGroup'
import Profile from './pages/Profile'

import './App.css'

export default function App() {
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
          University MVP · Devnet · Test SOL only
        </span>
      </footer>
    </>
  )
}