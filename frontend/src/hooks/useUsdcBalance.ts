import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import {
  useConnection,
  useWallet,
} from '@solana/wallet-adapter-react'

import { getAccount } from '@solana/spl-token'

import { getUsdcAta } from '../lib/pda'
import { formatUsdc } from '../lib/format'

export function useUsdcBalance() {
  const { connection } = useConnection()
  const { publicKey } = useWallet()

  const [balance, setBalance] = useState<bigint>(
    BigInt(0)
  )

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    if (!publicKey) {
      setBalance(BigInt(0))
      setError('')
      return
    }

    setLoading(true)
    setError('')

    try {
      const address = getUsdcAta(publicKey)

      const info = await connection.getAccountInfo(
        address,
        'confirmed'
      )

      if (!info) {
        setBalance(BigInt(0))
        return
      }

      const account = await getAccount(
        connection,
        address,
        'confirmed'
      )

      setBalance(account.amount)
    } catch (err) {
      console.error(err)

      setError(
        err instanceof Error
          ? err.message
          : String(err)
      )
    } finally {
      setLoading(false)
    }
  }, [connection, publicKey])

  useEffect(() => {
    void refresh()

    if (!publicKey) return

    const subscriptionId =
      connection.onAccountChange(
        getUsdcAta(publicKey),
        () => {
          void refresh()
        },
        'confirmed'
      )

    return () => {
      void connection.removeAccountChangeListener(
        subscriptionId
      )
    }
  }, [connection, publicKey, refresh])

  return {
    balance,
    formattedBalance: formatUsdc(balance),
    loading,
    error,
    refresh,
  }
}