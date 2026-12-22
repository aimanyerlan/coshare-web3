import { PublicKey } from '@solana/web3.js'
import { BN } from '@coral-xyz/anchor'
import { Buffer } from 'buffer'
import { PROGRAM_ID } from './solana'

export function getGroupPda(
  organizer: PublicKey,
  groupId: BN
) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from('group'),
      organizer.toBuffer(),
      groupId.toArrayLike(Buffer, 'le', 8),
    ],
    PROGRAM_ID
  )[0]
}

export function getVaultPda(group: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from('vault'),
      group.toBuffer(),
    ],
    PROGRAM_ID
  )[0]
}

export function getMemberPda(
  group: PublicKey,
  user: PublicKey
) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from('member'),
      group.toBuffer(),
      user.toBuffer(),
    ],
    PROGRAM_ID
  )[0]
}