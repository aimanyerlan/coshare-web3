import { clusterApiUrl, PublicKey } from '@solana/web3.js'

export const NETWORK = 'devnet'

export const RPC_ENDPOINT = clusterApiUrl(NETWORK)

export const PROGRAM_ID = new PublicKey(
  'GyATe8zmnSQ54Dc4HhLRZrZLJUbWf4av1rUJYiNcPHJt'
)

export const USDC_MINT = new PublicKey(
  '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
)

export const EXPLORER_URL = 'https://explorer.solana.com'

export const LAMPORTS_PER_SOL = 1_000_000_000
export const USDC_BASE_UNITS = 1_000_000

export const SOL_DECIMALS = 9
export const USDC_DECIMALS = 6

export type Currency = 'SOL' | 'USDC'

export const CURRENCY_DECIMALS: Record<Currency, number> = {
  SOL: SOL_DECIMALS,
  USDC: USDC_DECIMALS,
}

export function getTransactionUrl(signature: string) {
  return `${EXPLORER_URL}/tx/${signature}?cluster=${NETWORK}`
}

export function getAccountUrl(address: string) {
  return `${EXPLORER_URL}/address/${address}?cluster=${NETWORK}`
}

export const TREASURY = new PublicKey(
  'CQCZKy1Z8NaY7xAkZuB9zh8QAwWjZW2qU58FyRRLNRTD'
)

export const FEE_BPS = 500
export const BPS_DENOMINATOR = 10_000
