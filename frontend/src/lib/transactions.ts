import { BN, Program } from '@coral-xyz/anchor'
import { PublicKey, SystemProgram } from '@solana/web3.js'

import type { CoshareWeb3 } from '../idl/coshare_web3'

import {
  getGroupPda,
  getVaultPda,
  getMemberPda,
} from './pda'

export function solToLamports(value: string): BN {
  const amount = value.trim()

  if (!/^\d+(\.\d{1,9})?$/.test(amount)) {
    throw new Error('Enter a valid SOL amount')
  }

  const [whole, fraction = ''] = amount.split('.')

  const lamports = new BN(whole)
    .mul(new BN(1_000_000_000))
    .add(new BN(fraction.padEnd(9, '0')))

  if (lamports.lte(new BN(0))) {
    throw new Error('Price must be greater than zero')
  }

  return lamports
}

export async function createGroup(
  program: Program<CoshareWeb3>,
  organizer: PublicKey,
  name: string,
  price: string,
  maxMembers: number,
  deadline: number,
  activationDeadline: number
) {
  const groupId = new BN(Date.now())

  const group = getGroupPda(organizer, groupId)
  const vault = getVaultPda(group)

  const signature = await program.methods
    .createGroup(
      groupId,
      name.trim(),
      solToLamports(price),
      maxMembers,
      new BN(deadline),
      new BN(activationDeadline)
    )
    .accountsStrict({
      group,
      vault,
      organizer,
      systemProgram: SystemProgram.programId,
    })
    .rpc()

  return { signature, group }
}

export async function joinGroup(
  program: Program<CoshareWeb3>,
  group: PublicKey,
  user: PublicKey
) {
  return program.methods
    .joinGroup()
    .accountsStrict({
      group,
      vault: getVaultPda(group),
      member: getMemberPda(group, user),
      user,
      systemProgram: SystemProgram.programId,
    })
    .rpc()
}

export async function markActivated(
  program: Program<CoshareWeb3>,
  group: PublicKey,
  organizer: PublicKey
) {
  return program.methods
    .markActivated()
    .accountsStrict({
      group,
      organizer,
    })
    .rpc()
}

export async function confirmAccess(
  program: Program<CoshareWeb3>,
  group: PublicKey,
  user: PublicKey
) {
  return program.methods
    .confirmAccess()
    .accountsStrict({
      group,
      member: getMemberPda(group, user),
      user,
    })
    .rpc()
}

export async function releaseFunds(
  program: Program<CoshareWeb3>,
  group: PublicKey,
  organizer: PublicKey
) {
  return program.methods
    .releaseFunds()
    .accountsStrict({
      group,
      vault: getVaultPda(group),
      organizer,
    })
    .rpc()
}

export async function cancelGroup(
  program: Program<CoshareWeb3>,
  group: PublicKey,
  user: PublicKey
) {
  return program.methods
    .cancelGroup()
    .accountsStrict({
      group,
      user,
    })
    .rpc()
}

export async function refund(
  program: Program<CoshareWeb3>,
  group: PublicKey,
  user: PublicKey
) {
  return program.methods
    .refund()
    .accountsStrict({
      group,
      vault: getVaultPda(group),
      member: getMemberPda(group, user),
      user,
    })
    .rpc()
}