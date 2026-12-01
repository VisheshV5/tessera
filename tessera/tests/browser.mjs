/* global console, document, innerWidth, process */

import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1", port: 4173, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({
    ...(process.env.TESSERA_CHROME ? { executablePath: process.env.TESSERA_CHROME } : {}),
  });
  const base = "http://127.0.0.1:4173";
  for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text() + " " + message.location().url); });
    page.on("requestfailed", (request) => errors.push(request.url()));
    page.on("response", (response) => { if (response.status() >= 400) errors.push(response.url()); });
    const go = async (path) => assert.equal((await page.goto(base + path)).status(), 200);
    const fit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url());

    await go("/marketplace/");
    await page.getByRole("heading", { name: "Training networks" }).waitFor();
    await go("/demo/");
    await page.getByRole("heading", { name: "E-commerce fraud detection" }).waitFor();
    await go("/");
    await page.getByRole("heading", { name: "Train together. Keep your data private." }).waitFor();
    await fit();
    await page.getByRole("link", { name: "How It Works", exact: true }).last().click();
    await page.waitForURL("**/#how-it-works");
    for (const label of ["Train locally", "Exchange updates", "Value participation", "Allocate revenue"]) {
      const step = page.getByRole("button", { name: label });
      await step.click();
      assert.equal(await step.getAttribute("aria-pressed"), "true");
    }
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "About" }).click();
    await page.waitForURL("**/#about");
    await page.getByRole("link", { name: "Explore the marketplace" }).click();
    await page.waitForURL("**/marketplace");
    assert.equal((await page.reload()).status(), 200);
    await fit();
    await page.getByRole("link", { name: "Open fraud network demo" }).click();
    await page.waitForURL("**/demo");
    assert.equal((await page.reload()).status(), 200);

    const currentStep = (label) => page.getByRole("button", { name: label, exact: true });
    const assertStep = async (label) => assert.equal(await currentStep(label).getAttribute("aria-current"), "step");
    await assertStep("Inspect data");
    assert.equal(await currentStep("Compare").isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Run federated training" }).isVisible(), false);
    for (const name of ["Parcel Studio", "Common Thread", "Fieldwork"]) {
      await page.getByRole("button", { name: new RegExp(name) }).click();
    }
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByText("Rows 6–10 of 768").waitFor();
    await page.getByRole("button", { name: "Previous" }).click();
    await page.getByText("Rows 1–5 of 768").waitFor();
    await page.getByRole("button", { name: "Continue to training" }).click();
    await assertStep("Train");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await assertStep("Inspect data");
    await currentStep("Train").click();
    await page.getByRole("button", { name: "Run federated training" }).click();
    await page.getByRole("heading", { name: "Compare the shared model" }).waitFor();
    await assertStep("Compare");
    assert.equal(await page.getByRole("button", { name: "Run federated training" }).isVisible(), false);
    await page.getByRole("combobox").selectOption("1");
    await page.getByRole("combobox").selectOption("shared");
    await page.getByRole("button", { name: "See contributions" }).click();
    await assertStep("Value");
    await page.getByText("Inspect all 16 coalition scores").click();
    await page.getByText("Fieldwork + Parcel Studio + Common Thread + Quickship Outlet", { exact: true }).waitFor();
    await page.getByRole("button", { name: "See payouts" }).click();
    await assertStep("Payouts");
    await page.getByText("Simulated transaction history").click();
    const payouts = await page.getByRole("region", { name: "Simulated transaction history" }).locator("tbody tr").all();
    assert.equal(payouts.length, 6);
    const amounts = await Promise.all(payouts.slice(2).map((row) => row.locator("td").nth(1).innerText()));
    assert.equal(amounts.reduce((sum, value) => sum + Math.round(100 * Number(value.replace(/[$,]/g, ""))), 0), 102000);
    await fit();
    await page.getByRole("button", { name: "Poison Quickship’s data and retrain" }).click();
    await page.getByRole("heading", { name: "The cheater earns nothing." }).waitFor({ timeout: 60000 });
    await page.getByRole("button", { name: "Restore clean data and retrain" }).click();
    await page.getByRole("button", { name: "Poison Quickship’s data and retrain" }).waitFor({ timeout: 60000 });
    await page.getByRole("button", { name: "Screen an order", exact: true }).click();
    await assertStep("Screen");
    await page.getByRole("button", { name: "Load a fraudulent test order" }).click();
    await page.getByText("Hold for review: the shared model flags this order.").waitFor();
    await fit();
    await page.getByRole("button", { name: "Finish and open dashboard" }).click();
    await page.getByText("Federated session complete").waitFor();
    for (const label of ["Training sessions", "Merchant datasets", "Model performance", "Value in dollars", "Contribution analytics", "Earnings", "Screen an order", "Privacy and security"]) {
      await page.getByRole("complementary").getByRole("link", { name: label, exact: true }).click();
    }
    await page.getByRole("button", { name: "Train individual models" }).click();
    await page.getByText("Individual models ready").waitFor();
    await page.getByText("Session history · 4 complete").click();
    await page.getByRole("button", { name: "Open guided demo" }).click();
    await assertStep("Screen");
    await page.getByRole("button", { name: "Open full dashboard" }).click();
    await page.getByRole("link", { name: "Tessera", exact: true }).first().click();
    await page.getByRole("link", { name: "Launch Interactive Demo" }).click();
    await page.waitForURL("**/demo");
    await page.getByRole("heading", { name: "E-commerce fraud detection" }).waitFor();
    await page.getByRole("link", { name: "About Tessera" }).click();
    await page.waitForURL("**/#about");
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Marketplace" }).click();
    await page.waitForURL("**/marketplace");
    await page.getByRole("link", { name: "Interactive demo", exact: true }).click();
    await page.waitForURL("**/demo");
    await page.getByRole("heading", { name: "E-commerce fraud detection" }).waitFor();
    assert.deepEqual(errors, []);
    console.log(`Passed Chrome production preview at ${viewport.width} × ${viewport.height}`);
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
