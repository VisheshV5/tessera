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

    for (const label of ["Training sessions", "Merchant datasets", "Model performance", "Contribution analytics", "Earnings", "Privacy and security"]) {
      await page.getByRole("complementary").getByRole("link", { name: label, exact: true }).click();
    }
    await page.getByRole("navigation", { name: "Demo walkthrough" }).getByRole("link", { name: "Inspect merchant data" }).click();
    await page.waitForURL("**/demo#datasets");
    for (const name of ["Parcel Studio", "Common Thread", "Fieldwork"]) {
      await page.getByRole("button", { name: new RegExp(name) }).click();
    }
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByText("Rows 6–10 of 768").waitFor();
    await page.getByRole("button", { name: "Previous" }).click();
    await page.getByText("Rows 1–5 of 768").waitFor();
    await page.getByRole("link", { name: "Continue to training" }).click();
    await page.waitForURL("**/demo#training");
    await page.getByRole("button", { name: "Train individual models" }).click();
    await page.getByText("Individual models ready").waitFor();
    await page.getByRole("link", { name: "Review individual results" }).click();
    await page.waitForURL("**/demo#performance");
    await page.getByRole("link", { name: "Continue to federated training" }).click();
    await page.waitForURL("**/demo#training");
    await page.getByRole("button", { name: "Run federated training" }).click();
    await page.getByText("Federated session complete").waitFor();
    await page.getByRole("link", { name: "Compare trained models" }).click();
    await page.waitForURL("**/demo#performance");
    await page.getByRole("combobox").selectOption("1");
    await page.getByRole("combobox").selectOption("shared");
    await page.getByRole("link", { name: "See what each merchant contributed" }).click();
    await page.waitForURL("**/demo#contributions");
    await page.getByText("Inspect all eight coalition scores").click();
    await page.getByText("Fieldwork + Parcel Studio + Common Thread", { exact: true }).waitFor();
    await page.getByText("Session history · 2 complete").click();
    await page.getByRole("link", { name: "See simulated payouts" }).click();
    await page.waitForURL("**/demo#earnings");
    const payouts = await page.getByRole("region", { name: "Simulated transaction history" }).locator("tbody tr").all();
    assert.equal(payouts.length, 5);
    const amounts = await Promise.all(payouts.slice(2).map((row) => row.locator("td").nth(1).innerText()));
    assert.equal(amounts.reduce((sum, value) => sum + Math.round(100 * Number(value.replace(/[$,]/g, ""))), 0), 102000);
    await fit();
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
