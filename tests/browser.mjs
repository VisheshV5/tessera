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
    // Fails with the elements that stick out past the right edge, if any.
    const fit = async () => assert.deepEqual(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth ? [] :
      [...document.querySelectorAll("body *")].filter((el) => el.getBoundingClientRect().right > innerWidth + 1 && !el.parentElement.closest(".table-scroll"))
        .map((el) => `${el.tagName.toLowerCase()}.${el.className}`).slice(0, 6)), [], page.url());
    const step = (n, label) => page.getByRole("button", { name: `Step ${n}: ${label}` });
    const isStep = async (n, label) => assert.equal(await step(n, label).getAttribute("aria-current"), "step");

    // Landing page
    await go("/");
    await page.getByRole("heading", { name: "Catch the refund abusers your store can’t see alone." }).waitFor();
    await fit();
    await page.getByRole("link", { name: "How it works", exact: true }).last().click();
    await page.waitForURL("**/#how");
    await page.getByRole("link", { name: "See the 2-minute demo" }).click();
    await page.waitForURL("**/demo");

    // Step 1: the stores and the deal
    await isStep(1, "The stores");
    assert.equal(await step(3, "Results").isDisabled(), true);
    await page.getByText("Northline Apparel").first().waitFor();
    await page.getByText("$350").first().waitFor();
    await page.getByText("Peek at a store’s private claims").click();
    await page.getByRole("button", { name: "Halden", exact: true }).click();
    assert.equal(await page.getByRole("region", { name: "Halden Audio claims" }).locator("tbody tr").count(), 6);
    await fit();

    // Step 2: train for real in workers
    await page.getByRole("button", { name: "Next: train the model" }).click();
    await isStep(2, "Train");
    await page.getByRole("button", { name: "Train the shared model" }).click();
    await page.getByRole("heading", { name: "The network catches what no store can alone" }).waitFor({ timeout: 60000 });

    // Step 3: results
    await isStep(3, "Results");
    const headline = await page.locator(".stat-main strong").innerText();
    assert.ok(Number.parseInt(headline) >= 60, headline);
    await page.getByText("Full test metrics").click();
    await fit();

    // Step 4: payouts add up, the cheater gets $0 and honest stores gain
    await page.getByRole("button", { name: "Next: see the payouts" }).click();
    await isStep(4, "Payouts");
    const total = async () => (await page.locator(".payout-back strong").allInnerTexts())
      .reduce((sum, text) => sum + Math.round(100 * Number(text.replace(/[$,]/g, ""))), 0);
    assert.equal(await total(), 35000);
    await page.getByRole("button", { name: "Make Trailhead cheat and retrain" }).click();
    await page.getByRole("heading", { name: "Trailhead Supply gets $0." }).waitFor({ timeout: 60000 });
    await page.getByText("made money").first().waitFor();
    assert.equal(await total(), 35000);
    await page.getByText("How contribution is measured").click();
    assert.equal(await page.getByRole("region", { name: "Every combination of stores" }).locator("tbody tr").count(), 32);
    await fit();
    await page.getByRole("button", { name: "Make it honest again" }).click();
    await page.getByRole("button", { name: "Make Trailhead cheat and retrain" }).waitFor({ timeout: 60000 });

    // Step 5: check a claim
    await page.getByRole("button", { name: "Next: check a claim" }).click();
    await isStep(5, "Check a claim");
    await page.getByText("Hold for review").waitFor();
    await page.getByRole("button", { name: "Load a genuine claim" }).click();
    await page.getByText("Approve the refund").waitFor();
    await page.getByRole("button", { name: "Load a suspicious claim" }).click();
    await fit();
    await step(1, "The stores").click();
    await isStep(1, "The stores");

    // Live page renders
    await go("/live");
    await page.getByRole("heading", { name: "Train across real phones" }).waitFor();
    await fit();
    await go("/nowhere");
    await page.getByRole("heading", { name: "Page not found" }).waitFor();

    assert.deepEqual(errors, []);
    console.log(`Passed Chrome production preview at ${viewport.width} × ${viewport.height}`);
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
