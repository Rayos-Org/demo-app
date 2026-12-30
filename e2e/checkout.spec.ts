import { test, expect } from "@playwright/test";

const TESTNET_E2E = process.env.E2E_TESTNET === "1";

test.describe("Checkout Flow", () => {
  test("shows error when passkey is rejected/unsupported", async ({ page }) => {
    // Mock WebAuthn to immediately reject, simulating user cancellation or CI environments
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "credentials", {
        value: {
          get: () => Promise.reject(new Error("WebAuthn not supported in E2E")),
          create: () => Promise.reject(new Error("WebAuthn not supported in E2E")),
        },
        configurable: true,
      });
    });

    await page.goto("/shop");
    await expect(page.locator("text=TESTNET DEMO")).toBeVisible();

    const buyButton = page.getByRole("link", { name: /buy now/i }).first();
    await expect(buyButton).toBeVisible();
    await buyButton.click();

    await expect(page).toHaveURL(/\/checkout\/prod_\d/, { timeout: 15_000 });
    await expect(page.getByText("Order Summary")).toBeVisible();

    // Click Pay with Passkey
    await page.getByRole("button", { name: /pay with passkey/i }).click();

    // Should show error state since passkey was rejected, and button should say Retry
    await expect(page.getByText("WebAuthn not supported in E2E")).toBeVisible();
    await expect(page.getByRole("button", { name: /retry pay with passkey/i })).toBeVisible();
  });

  test("1-click passkey wallet creation works via CDP virtual authenticator (mocked relay)", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "CDP WebAuthn virtual authenticator is Chromium-only");

    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });

    const mockWallet = "C" + "D".repeat(55);
    const challengeB64Url = Buffer.from("rayos-demo-e2e-challenge-32bytes!").toString("base64url");

    await page.route("**/webauthn/register/options", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          challenge: challengeB64Url,
          rp: { name: "Rayos Demo", id: "localhost" },
          user: { id: "demo-user-id", name: "demo@rayos.dev", displayName: "Rayos Demo" },
          pubKeyCredParams: [{ alg: -7, type: "public-key" }],
          authenticatorSelection: { residentKey: "required", userVerification: "required" },
          timeout: 60000,
        }),
      });
    });

    await page.route("**/webauthn/register/verify", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ verified: true }),
      });
    });

    await page.route("**/relay/deploy", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          walletAddress: mockWallet,
          txHash: "a".repeat(64),
        }),
      });
    });

    await page.route("**/relay/faucet", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          txHash: "b".repeat(64),
          amount: "10000000000",
        }),
      });
    });

    await page.goto("/checkout/prod_1");
    await page.getByRole("button", { name: /create & fund testnet passkey wallet/i }).click();

    await expect(page.getByText("Testnet Wallet Ready")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(mockWallet)).toBeVisible();

    const { credentials } = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
    expect(credentials).toHaveLength(1);
  });

  test("live testnet 1-click create, fund, and checkout to receipt", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(!TESTNET_E2E, "set E2E_TESTNET=1 with live relay & RPC to run");
    test.skip(browserName !== "chromium", "CDP WebAuthn virtual authenticator is Chromium-only");
    test.setTimeout(5 * 60 * 1000);

    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });

    await page.goto("/checkout/prod_1");
    await page.getByRole("button", { name: /create & fund testnet passkey wallet/i }).click();
    await expect(page.getByText("Testnet Wallet Ready")).toBeVisible({ timeout: 90_000 });

    await page.getByRole("button", { name: /pay with passkey/i }).click();
    await page.waitForURL(/\/receipt\/[0-9a-f]{64}/, { timeout: 120_000 });
    await expect(page.getByText("Payment Confirmed")).toBeVisible();
  });

  test("renders receipt page correctly", async ({ page }) => {
    const testHash = "demo_test_hash_890123";
    await page.goto(`/receipt/${testHash}`);

    await expect(page.getByText("Payment Confirmed")).toBeVisible();
    await expect(page.getByText("Transaction Hash")).toBeVisible();
    await expect(page.getByText("How this works")).toBeVisible();
    await expect(page.getByText(testHash)).toBeVisible();

    await expect(
      page.getByRole("link", { name: /view on stellar expert testnet/i })
    ).toBeVisible();
  });

  test("renders 404 page for unknown product", async ({ page }) => {
    await page.goto("/checkout/nonexistent_product_id");
    await expect(page.getByText("Page not found")).toBeVisible();
    await expect(page.getByRole("link", { name: /browse demo shop/i })).toBeVisible();
  });
});
