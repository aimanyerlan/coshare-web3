import { useCallback, useEffect, useState } from 'react'
import type { IdlAccounts } from '@coral-xyz/anchor'
import type { PublicKey } from '@solana/web3.js'

import type { CoshareWeb3 } from '../idl/coshare_web3'
import { useProgram } from './useProgram'

export type GroupAccount =
  IdlAccounts<CoshareWeb3>['group']

export interface SubscriptionGroup {
  publicKey: PublicKey
  account: GroupAccount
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
      const data = await program.account.group.all()

      setGroups(
        data.sort((a, b) =>
          b.account.groupId.cmp(a.account.groupId)
        )
      )
    } catch (err) {
      console.error(err)
      setError(
        err instanceof Error ? err.message : String(err)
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