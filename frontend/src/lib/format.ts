import type { BN } from '@coral-xyz/anchor'

export function formatSol(lamports: BN): string {
  const value = lamports.toString().padStart(10, '0')

  const whole = value.slice(0, -9)
  const fraction = value.slice(-9).replace(/0+$/, '')

  return fraction ? `${whole}.${fraction}` : whole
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