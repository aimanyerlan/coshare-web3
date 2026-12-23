import { BN, Program } from '@coral-xyz/anchor'

import {
  PublicKey,
  SystemProgram,
} from '@solana/web3.js'

import {
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from '@solana/spl-token'

import type { CoshareWeb3 } from '../idl/coshare_web3'

import {
  getGroupPda,
  getVaultPda,
  getMemberPda,
  getUsdcAta,
  getFeeConfigPda,
} from './pda'

import {
  USDC_MINT,
  CURRENCY_DECIMALS,
  TREASURY,
  FEE_BPS,
  BPS_DENOMINATOR,
} from './solana'

import type { Currency } from './solana'

const U64_MAX = new BN('18446744073709551615')

export function toBaseUnits(
  value: string,
  currency: Currency
): BN {
  const amount = value.trim()
  const decimals = CURRENCY_DECIMALS[currency]

  const pattern = new RegExp(
    `^\\d+(\\.\\d{1,${decimals}})?$`
  )

  if (!pattern.test(amount)) {
    throw new Error(
      `Enter a valid ${currency} amount`
    )
  }

  const [whole, fraction = ''] = amount.split('.')

  const result = new BN(whole)
    .mul(new BN(10).pow(new BN(decimals)))
    .add(
      new BN(fraction.padEnd(decimals, '0'))
    )

  if (result.lte(new BN(0))) {
    throw new Error('Price must be greater than zero')
  }

  if (result.gt(U64_MAX)) {
    throw new Error('Amount exceeds maximum allowed value')
  }

  return result
}

export function solToLamports(value: string): BN {
  return toBaseUnits(value, 'SOL')
}

export function usdcToBaseUnits(value: string): BN {
  return toBaseUnits(value, 'USDC')
}

export async function createGroup(
  program: Program<CoshareWeb3>,
  organizer: PublicKey,
  name: string,
  price: string,
  maxMembers: number,
  deadline: number,
  activationDeadline: number,
  currency: Currency = 'SOL'
) {
  const groupId = new BN(Date.now())

  const group = getGroupPda(
    organizer,
    groupId,
    currency
  )

  const vault = getVaultPda(group, currency)

  const amount = toBaseUnits(price, currency)

  if (
    !Number.isInteger(maxMembers) ||
    maxMembers < 2 ||
    maxMembers > 10
  ) {
    throw new Error('Group must contain 2–10 members')
  }

  if (amount.mul(new BN(maxMembers)).gt(U64_MAX)) {
    throw new Error('Total group amount is too large')
  }

  if (currency === 'USDC') {
    const signature = await program.methods
      .createUsdcGroup(
        groupId,
        name.trim(),
        amount,
        maxMembers,
        new BN(deadline),
        new BN(activationDeadline)
      )
      .accountsStrict({
        group,
        mint: USDC_MINT,
        vault,
        feeConfig: getFeeConfigPda(group),
        organizer,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram:
          ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc()

    return { signature, group }
  }

  const signature = await program.methods
    .createGroup(
      groupId,
      name.trim(),
      amount,
      maxMembers,
      new BN(deadline),
      new BN(activationDeadline)
    )
    .accountsStrict({
      group,
      vault,
      feeConfig: getFeeConfigPda(group),
      organizer,
      systemProgram: SystemProgram.programId,
    })
    .rpc()

  return { signature, group }
}

export async function joinGroup(
  program: Program<CoshareWeb3>,
  group: PublicKey,
  user: PublicKey,
  currency: Currency = 'SOL'
) {
  if (currency === 'USDC') {
    return program.methods
      .joinUsdcGroup()
      .accountsStrict({
        group,
        mint: USDC_MINT,
        vault: getVaultPda(group, 'USDC'),
        userTokenAccount: getUsdcAta(user),
        member: getMemberPda(group, user, 'USDC'),
        user,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc()
  }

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
  organizer: PublicKey,
  currency: Currency = 'SOL'
) {
  if (currency === 'USDC') {
    return program.methods
      .markUsdcActivated()
      .accountsStrict({
        group,
        organizer,
      })
      .rpc()
  }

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
  user: PublicKey,
  currency: Currency = 'SOL'
) {
  if (currency === 'USDC') {
    return program.methods
      .confirmUsdcAccess()
      .accountsStrict({
        group,
        member: getMemberPda(group, user, 'USDC'),
        user,
      })
      .rpc()
  }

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
  organizer: PublicKey,
  currency: Currency = 'SOL'
) {
  if (currency === 'USDC') {
    return program.methods
      .releaseUsdcFunds()
      .accountsStrict({
        group,
        mint: USDC_MINT,
        vault: getVaultPda(group, 'USDC'),
        feeConfig: getFeeConfigPda(group),
        treasury: TREASURY,
        treasuryTokenAccount: getUsdcAta(TREASURY),
        organizerTokenAccount: getUsdcAta(organizer),
        organizer,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram:
          ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc()
  }

  return program.methods
    .releaseFunds()
    .accountsStrict({
      group,
      vault: getVaultPda(group),
      feeConfig: getFeeConfigPda(group),
      treasury: TREASURY,
      organizer,
    })
    .rpc()
}

export async function cancelGroup(
  program: Program<CoshareWeb3>,
  group: PublicKey,
  user: PublicKey,
  currency: Currency = 'SOL'
) {
  if (currency === 'USDC') {
    return program.methods
      .cancelUsdcGroup()
      .accountsStrict({
        group,
        user,
      })
      .rpc()
  }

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
  user: PublicKey,
  currency: Currency = 'SOL'
) {
  if (currency === 'USDC') {
    return program.methods
      .refundUsdc()
      .accountsStrict({
        group,
        mint: USDC_MINT,
        vault: getVaultPda(group, 'USDC'),
        member: getMemberPda(group, user, 'USDC'),
        userTokenAccount: getUsdcAta(user),
        user,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram:
          ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc()
  }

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

export async function closeUsdcVault(
  program: Program<CoshareWeb3>,
  group: PublicKey,
  organizer: PublicKey,
  caller: PublicKey
) {
  return program.methods
    .closeUsdcVault()
    .accountsStrict({
      group,
      mint: USDC_MINT,
      vault: getVaultPda(group, 'USDC'),
      organizer,
      caller,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc()
}

export function calculatePlatformFee(total: BN) {
  const fee = total
    .mul(new BN(FEE_BPS))
    .div(new BN(BPS_DENOMINATOR))

  return {
    total,
    fee,
    organizerAmount: total.sub(fee),
  }
}
