import { clusterApiUrl, PublicKey } from '@solana/web3.js'

export const NETWORK = 'devnet'

export const RPC_ENDPOINT = clusterApiUrl(NETWORK)

export const PROGRAM_ID = new PublicKey(
  'GyATe8zmnSQ54Dc4HhLRZrZLJUbWf4av1rUJYiNcPHJt'
)

export const EXPLORER_URL = 'https://explorer.solana.com'

export const LAMPORTS_PER_SOL = 1_000_000_000

export function getTransactionUrl(signature: string) {
  return `${EXPLORER_URL}/tx/${signature}?cluster=${NETWORK}`
}

export function getAccountUrl(address: string) {
  return `${EXPLORER_URL}/address/${address}?cluster=${NETWORK}`
}