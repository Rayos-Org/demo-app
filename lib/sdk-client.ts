import { WalletSdk } from "@rayos/wallet-sdk";

export const RELAY_URL = (
  process.env.NEXT_PUBLIC_RELAY_URL || "https://rayos-relay-backend.onrender.com/api"
).replace(/\/$/, "");

export const FACTORY_CONTRACT_ID =
  process.env.NEXT_PUBLIC_FACTORY_CONTRACT_ID ||
  "CDTQ3BPIMOPED4MFARAR3KM4IVEHSA4M4NRNUHXU3HW6E3NG4KCC7ESO";

export const POLICY_CONTRACT_ID =
  process.env.NEXT_PUBLIC_POLICY_CONTRACT_ID ||
  "CBIVUPL6T6GF4UFOVFOUVVORTQC5QB3LPXF27FHZWPLSMTZXLWHB7HZP";

/**
 * Initialize the @rayos/wallet-sdk v0.2.0 client with Stellar Testnet config.
 */
export const walletClient = new WalletSdk({
  networkPassphrase:
    process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE ||
    "Test SDF Network ; September 2015",
  rpcUrl:
    process.env.NEXT_PUBLIC_STELLAR_RPC_URL || "https://soroban-testnet.stellar.org",
  relayUrl: RELAY_URL,
  factoryContractId: FACTORY_CONTRACT_ID,
  policyContractId: POLICY_CONTRACT_ID,
  rpId: typeof window !== "undefined" ? window.location.hostname : undefined,
});

/**
 * Look up the Guardian Wallet contract address associated with a passkey credential ID.
 */
export async function lookupWalletByCredential(credentialId: string): Promise<string> {
  const res = await fetch(`${RELAY_URL}/wallets/${encodeURIComponent(credentialId)}`);
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(
        "No Guardian Wallet found for this passkey. Create & fund one on https://rayos-web.vercel.app first."
      );
    }
    throw new Error(`Relay lookup failed (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { walletAddress?: string };
  if (!data.walletAddress) {
    throw new Error("Relay returned an empty wallet address");
  }
  return data.walletAddress;
}

/**
 * Convert a USD demo price into testnet XLM stroops (1 USD = 1 XLM for demo checkout).
 */
export function demoPriceToStroops(priceUSD: number): bigint {
  return BigInt(Math.round(priceUSD * 10_000_000));
}
