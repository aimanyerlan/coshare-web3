import { PublicKey } from '@solana/web3.js'
import { BN } from '@coral-xyz/anchor'
import { Buffer } from 'buffer'

import {
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from '@solana/spl-token'

import {
  PROGRAM_ID,
  USDC_MINT,
} from './solana'

import type { Currency } from './solana'

export function getGroupPda(
  organizer: PublicKey,
  groupId: BN,
  currency: Currency = 'SOL'
) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from(
        currency === 'USDC' ? 'usdc_group' : 'group'
      ),
      organizer.toBuffer(),
      groupId.toArrayLike(Buffer, 'le', 8),
    ],
    PROGRAM_ID
  )[0]
}

export function getVaultPda(
  group: PublicKey,
  currency: Currency = 'SOL'
) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from(
        currency === 'USDC' ? 'usdc_vault' : 'vault'
      ),
      group.toBuffer(),
    ],
    PROGRAM_ID
  )[0]
}

export function getMemberPda(
  group: PublicKey,
  user: PublicKey,
  currency: Currency = 'SOL'
) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from(
        currency === 'USDC' ? 'usdc_member' : 'member'
      ),
      group.toBuffer(),
      user.toBuffer(),
    ],
    PROGRAM_ID
  )[0]
}

export function getUsdcGroupPda(
  organizer: PublicKey,
  groupId: BN
) {
  return getGroupPda(organizer, groupId, 'USDC')
}

export function getUsdcVaultPda(group: PublicKey) {
  return getVaultPda(group, 'USDC')
}

export function getUsdcMemberPda(
  group: PublicKey,
  user: PublicKey
) {
  return getMemberPda(group, user, 'USDC')
}

export function getUsdcAta(owner: PublicKey) {
  return getAssociatedTokenAddressSync(
    USDC_MINT,
    owner,
    false,
    TOKEN_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  )
}

export function getFeeConfigPda(group: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from('fee'),
      group.toBuffer(),
    ],
    PROGRAM_ID
  )[0]
}
