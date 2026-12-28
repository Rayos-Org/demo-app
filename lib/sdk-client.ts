import { WalletSdk, SdkError, parseSorobanError } from "@rayos/wallet-sdk";

export const RELAY_URL = (
  process.env.NEXT_PUBLIC_RELAY_URL || "https://rayos-relay-backend.onrender.com/api"
).replace(/\/$/, "");

export const FACTORY_CONTRACT_ID =
  process.env.NEXT_PUBLIC_FACTORY_CONTRACT_ID ||
  "CCO7K4BCHDU2U2VBTHA3WWICUAWWO76SNJMFSVFT2GDRWOZ2RRIMATH7";

export const POLICY_CONTRACT_ID =
  process.env.NEXT_PUBLIC_POLICY_CONTRACT_ID ||
  "CBF5XN5B6TZ4ZKWGOAZZMA3SZDE3BAY6Z35VZCMYG75XZ7DZ4XK36JYA";

/**
 * Initialize the @rayos/wallet-sdk v0.3.0 client with Stellar Testnet config.
 */
export const walletClient = new WalletSdk({
  networkPassphrase:
    process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE ||
    "Test SDF Network ; September 2015",
  rpcUrl:
    process.env.NEXT_PUBLIC_SOROBAN_RPC_URL || "https://soroban-testnet.stellar.org",
  relayUrl: RELAY_URL,
  factoryContractId: FACTORY_CONTRACT_ID,
  policyContractId: POLICY_CONTRACT_ID,
  rpId: typeof window !== "undefined" ? window.location.hostname : undefined,
});

export class WalletNotFoundError extends Error {
  constructor(credentialId: string) {
    super(
      `No Guardian Wallet found for passkey ${credentialId.slice(0, 10)}... Create a funded testnet wallet below to continue.`
    );
    this.name = "WalletNotFoundError";
  }
}

/**
 * Look up the Guardian Wallet contract address associated with a passkey credential ID.
 */
export async function lookupWalletByCredential(credentialId: string): Promise<string> {
  const res = await fetch(`${RELAY_URL}/wallets/${encodeURIComponent(credentialId)}`);
  if (!res.ok) {
    if (res.status === 404) {
      throw new WalletNotFoundError(credentialId);
    }
    throw new Error(`Relay lookup failed (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { walletAddress?: string };
  if (!data.walletAddress) {
    throw new Error("Relay returned an empty wallet address");
  }
  return data.walletAddress;
}

export interface ProvisionedDemoWallet {
  walletAddress: string;
  credentialId: string;
  deployTxHash: string;
  faucetTxHash: string;
}

/**
 * 1-click onboarding for first-time reviewers: registers a new WebAuthn passkey,
 * deploys a v2.1 smart wallet on Stellar Testnet via the relay, and funds it from faucet.
 */
export async function provisionAndFundDemoWallet(
  onProgress?: (stage: "registering" | "deploying" | "funding") => void
): Promise<ProvisionedDemoWallet> {
  const userHandle = crypto.randomUUID();
  const rpId = typeof window !== "undefined" ? window.location.hostname : "localhost";

  onProgress?.("registering");
  const optsRes = await fetch(`${RELAY_URL}/webauthn/register/options`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      userHandle,
      userName: `Rayos Demo (${userHandle.slice(0, 6)})`,
      rpId,
    }),
  });
  if (!optsRes.ok) {
    throw new Error(`Relay registration options failed (HTTP ${optsRes.status})`);
  }
  const regOptions = await optsRes.json();

  const credential = await walletClient.registerPasskey(regOptions);

  const verifyRes = await fetch(`${RELAY_URL}/webauthn/register/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userHandle, response: credential }),
  });
  if (!verifyRes.ok) {
    const err = await verifyRes.json().catch(() => ({}));
    throw new Error(err.message || "Relay could not verify passkey registration");
  }

  onProgress?.("deploying");
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const { address: walletAddress, txHash: deployTxHash } = await walletClient.deployWallet(
    credential,
    salt
  );

  onProgress?.("funding");
  const faucet = await walletClient.requestFaucet(walletAddress);

  return {
    walletAddress,
    credentialId: credential.id,
    deployTxHash,
    faucetTxHash: faucet.txHash,
  };
}

/**
 * Convert a USD demo price into testnet XLM stroops (1 USD = 1 XLM for demo checkout).
 */
export function demoPriceToStroops(priceUSD: number): bigint {
  return BigInt(Math.round(priceUSD * 10_000_000));
}

/**
 * Translate SDK, Soroban contract, and WebAuthn errors into clear checkout feedback.
 */
export function formatCheckoutError(err: unknown): string {
  if (!err) return "Transaction failed. Please try again.";
  const msg = err instanceof Error ? err.message : String(err);

  if (err instanceof SdkError) {
    return err.message;
  }
  if (/Error\((Contract,\s*#\d+|Auth,\s*InvalidAction)\)/.test(msg)) {
    return parseSorobanError(msg, "wallet").message;
  }
  return msg;
}
