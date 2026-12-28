"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Product } from "@/data/mock-catalog";
import {
  walletClient,
  lookupWalletByCredential,
  provisionAndFundDemoWallet,
  demoPriceToStroops,
  formatCheckoutError,
  WalletNotFoundError,
  type ProvisionedDemoWallet,
} from "@/lib/sdk-client";

interface CheckoutFlowProps {
  product: Product;
}

type Step = "idle" | "signing" | "submitting" | "creating" | "error";

function randomBase64UrlChallenge(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function CheckoutFlow({ product }: CheckoutFlowProps) {
  const [step, setStep] = useState<Step>("idle");
  const [createStage, setCreateStage] = useState<"registering" | "deploying" | "funding" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [needsWallet, setNeedsWallet] = useState(false);
  const [provisionedWallet, setProvisionedWallet] = useState<ProvisionedDemoWallet | null>(null);
  const router = useRouter();

  const submitPayment = async (walletAddress: string, credentialId: string) => {
    const relayInfo = await walletClient.relayInfo();
    setStep("submitting");
    const response = await walletClient.transfer({
      walletAddress,
      to: relayInfo.publicKey,
      amount: demoPriceToStroops(product.priceUSD),
      credentialId,
    });

    const status = response.status.toLowerCase();
    if (status === "success" || status === "pending") {
      router.push(`/receipt/${response.txHash}`);
    } else {
      setError("Transaction failed. Please try again.");
      setStep("error");
    }
  };

  const handleCheckout = async () => {
    setStep("signing");
    setError(null);
    setNeedsWallet(false);

    try {
      if (provisionedWallet) {
        await submitPayment(provisionedWallet.walletAddress, provisionedWallet.credentialId);
        return;
      }

      // 1. Prompt WebAuthn passkey assertion so user selects their Guardian Wallet passkey
      const assertion = await walletClient.getAssertion({
        challenge: randomBase64UrlChallenge(),
      });

      // 2. Resolve wallet address from the relay indexer
      const walletAddress = await lookupWalletByCredential(assertion.id);

      // 3. Build, passkey-sign, and submit gasless transfer on Stellar Testnet
      await submitPayment(walletAddress, assertion.id);
    } catch (err: unknown) {
      console.error("Checkout error:", err);
      if (err instanceof WalletNotFoundError) {
        setNeedsWallet(true);
      }
      setError(formatCheckoutError(err));
      setStep("error");
    }
  };

  const handleOneClickProvision = async () => {
    setStep("creating");
    setError(null);
    setNeedsWallet(false);

    try {
      const wallet = await provisionAndFundDemoWallet((stage) => setCreateStage(stage));
      setProvisionedWallet(wallet);
      setCreateStage(null);
      setStep("idle");
    } catch (err: unknown) {
      console.error("One-click wallet provisioning error:", err);
      setCreateStage(null);
      setError(formatCheckoutError(err));
      setStep("error");
    }
  };

  const busy = step === "signing" || step === "submitting" || step === "creating";

  const provisionStageLabel =
    createStage === "registering"
      ? "Creating passkey..."
      : createStage === "deploying"
        ? "Deploying smart wallet..."
        : createStage === "funding"
          ? "Funding with Testnet XLM..."
          : "Setting up wallet...";

  return (
    <div className="bg-[#111] border border-white/10 rounded-2xl p-6 space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white mb-1">Order Summary</h2>
        <p className="text-gray-500 text-sm">Testnet USDC / XLM — no real funds</p>
      </div>

      {/* Product row */}
      <div className="flex items-center justify-between py-4 border-y border-white/8">
        <div>
          <p className="text-white font-medium text-sm">{product.name}</p>
          <p className="text-gray-500 text-xs mt-0.5">Qty: 1</p>
        </div>
        <p className="text-white font-semibold">${product.priceUSD.toFixed(2)}</p>
      </div>

      {/* Total */}
      <div className="flex items-center justify-between">
        <p className="text-gray-400 text-sm">Total (Testnet)</p>
        <p className="text-2xl font-bold text-white">${product.priceUSD.toFixed(2)}</p>
      </div>

      {/* Newly provisioned testnet wallet banner */}
      {provisionedWallet && (
        <div className="text-emerald-300 text-xs bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-4 py-3 space-y-1">
          <p className="font-semibold text-emerald-200">Testnet Wallet Ready</p>
          <p className="font-mono break-all text-emerald-300/90">
            {provisionedWallet.walletAddress}
          </p>
          <p className="text-emerald-400/80">
            Funded with Testnet XLM. Click Pay with Passkey below to complete checkout.
          </p>
        </div>
      )}

      {/* Error */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            role="alert"
            className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Primary CTA */}
      <div className="space-y-3">
        <button
          onClick={handleCheckout}
          disabled={busy}
          className="w-full h-12 flex items-center justify-center gap-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition-all duration-200 shadow-lg shadow-blue-900/30 hover:shadow-blue-800/50"
        >
          {(step === "idle" || (step === "error" && !busy)) && (
            <>
              <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 0 1 21.75 8.25Z"/></svg>
              {step === "error" ? "Retry Pay with Passkey" : "Pay with Passkey"}
            </>
          )}
          {step === "signing" && (
            <>
              <svg className="animate-spin" width="18" height="18" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
              Awaiting passkey...
            </>
          )}
          {step === "submitting" && (
            <>
              <svg className="animate-spin" width="18" height="18" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
              Submitting to Stellar...
            </>
          )}
          {step === "creating" && (
            <>
              <svg className="animate-spin" width="18" height="18" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
              {provisionStageLabel}
            </>
          )}
        </button>

        {!provisionedWallet && (
          <button
            type="button"
            onClick={handleOneClickProvision}
            disabled={busy}
            className={`w-full h-11 flex items-center justify-center gap-2 rounded-xl border text-sm font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
              needsWallet
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                : "border-white/15 bg-white/5 text-gray-200 hover:bg-white/10"
            }`}
          >
            Create & Fund Testnet Passkey Wallet
          </button>
        )}
      </div>

      {/* Info */}
      <div className="text-xs text-gray-600 space-y-1.5">
        <div className="flex items-start gap-2">
          <svg className="shrink-0 mt-0.5" width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5"/></svg>
          One biometric prompt — keys never leave your device
        </div>
        <div className="flex items-start gap-2">
          <svg className="shrink-0 mt-0.5" width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5"/></svg>
          Gasless — relay backend sponsors XLM fees
        </div>
        <div className="flex items-start gap-2">
          <svg className="shrink-0 mt-0.5" width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5"/></svg>
          Verifiable — receipt links to Stellar Expert Explorer
        </div>
      </div>
    </div>
  );
}
