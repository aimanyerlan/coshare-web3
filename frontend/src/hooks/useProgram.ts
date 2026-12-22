import { useMemo } from 'react'
import { AnchorProvider, Program } from '@coral-xyz/anchor'
import {
  useAnchorWallet,
  useConnection,
} from '@solana/wallet-adapter-react'

import idl from '../idl/coshare_web3.json'
import type { CoshareWeb3 } from '../idl/coshare_web3'

export function useProgram() {
  const { connection } = useConnection()
  const wallet = useAnchorWallet()

  return useMemo(() => {
    if (!wallet) return null

    const provider = new AnchorProvider(
      connection,
      wallet,
      {
        commitment: 'confirmed',
        preflightCommitment: 'confirmed',
      }
    )

    return new Program<CoshareWeb3>(
      idl as CoshareWeb3,
      provider
    )
  }, [connection, wallet])
}