import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import type { IdlAccounts } from '@coral-xyz/anchor'
import type { PublicKey } from '@solana/web3.js'

import type { CoshareWeb3 } from '../idl/coshare_web3'
import { useProgram } from './useProgram'

export type GroupAccount =
  IdlAccounts<CoshareWeb3>['group']

export type UsdcGroupAccount =
  IdlAccounts<CoshareWeb3>['usdcGroup']

export type MemberAccount =
  IdlAccounts<CoshareWeb3>['member']

export type UsdcMemberAccount =
  IdlAccounts<CoshareWeb3>['usdcMember']

export type SubscriptionGroup =
  | {
      publicKey: PublicKey
      currency: 'SOL'
      account: GroupAccount
    }
  | {
      publicKey: PublicKey
      currency: 'USDC'
      account: UsdcGroupAccount
    }

export function useGroups() {
  const program = useProgram()

  const [groups, setGroups] =
    useState<SubscriptionGroup[]>([])

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    if (!program) {
      setGroups([])
      return
    }

    setLoading(true)
    setError('')

    try {
      const [solGroups, usdcGroups] =
        await Promise.all([
          program.account.group.all(),
          program.account.usdcGroup.all(),
        ])

      const combined: SubscriptionGroup[] = [
        ...solGroups.map((group) => ({
          ...group,
          currency: 'SOL' as const,
        })),

        ...usdcGroups.map((group) => ({
          ...group,
          currency: 'USDC' as const,
        })),
      ]

      combined.sort((a, b) =>
        b.account.groupId.cmp(a.account.groupId)
      )

      setGroups(combined)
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
  }, [program])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return {
    groups,
    loading,
    error,
    refresh,
  }
}