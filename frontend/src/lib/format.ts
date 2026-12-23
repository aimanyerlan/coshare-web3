import type { BN } from '@coral-xyz/anchor'

import { CURRENCY_DECIMALS } from './solana'
import type { Currency } from './solana'

export function formatAmount(
  amount: BN | bigint | string,
  currency: Currency = 'SOL'
): string {
  const decimals = CURRENCY_DECIMALS[currency]

  const value = amount
    .toString()
    .padStart(decimals + 1, '0')

  const whole = value.slice(0, -decimals)

  const fraction = value
    .slice(-decimals)
    .replace(/0+$/, '')

  return fraction ? `${whole}.${fraction}` : whole
}

export function formatSol(lamports: BN): string {
  return formatAmount(lamports, 'SOL')
}

export function formatUsdc(
  amount: BN | bigint | string
): string {
  return formatAmount(amount, 'USDC')
}

export function formatCurrency(
  amount: BN | bigint | string,
  currency: Currency
): string {
  return `${formatAmount(amount, currency)} ${currency}`
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 4)}...${address.slice(-4)}`
}

export function formatDate(timestamp: BN): string {
  return new Date(
    timestamp.toNumber() * 1000
  ).toLocaleString()
}

export function getStatus(status: object): string {
  return Object.keys(status)[0] ?? 'unknown'
}

export const statusLabels: Record<string, string> = {
  open: 'Open',
  funded: 'Funded',
  awaitingConfirmation: 'Awaiting confirmation',
  completed: 'Completed',
  cancelled: 'Cancelled',
}