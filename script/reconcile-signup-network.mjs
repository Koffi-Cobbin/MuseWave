import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const stamp = Date.now().toString().slice(-6);
const displayName = `GA Net ${stamp}`;
const email = `ga.net.${stamp}@musewave.local`;
const password = "MuseWaveTest!2026";

const browser = await chromium.launch({ channel: "chromium" });
const context = await browser.newContext({ locale: "en-US" });
const page = await context.newPage();
const google = [];
const errors = [];

page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(error.message));
page.on("request", (request) => {
  if (/google-analytics\.com|googletagmanager\.com/.test(request.url())) {
    google.push({
      method: request.method(),
      url: request.url(),
      postData: request.postData(),
    });
  }
});

await page.goto("http://127.0.0.1:5000/?test=1&ga_debug=1", {
  waitUntil: "domcontentloaded",
});
await page.getByTestId("button-consent-accept").click();
await page.waitForFunction(() => window.__mwAnalytics?.getState().gtagLoaded === true);
await page.getByTestId("button-open-login").first().click();
await page.getByTestId("button-switch-to-signup").click();
await page.getByTestId("input-username").fill(displayName);
await page.getByTestId("input-email").fill(email);
await page.getByTestId("input-signup-password").fill(password);
await page.getByTestId("input-confirm-password").fill(password);
await page.getByTestId("button-signup-submit").click();
await page.waitForFunction(() => !!localStorage.getItem("accessToken"), null, {
  timeout: 25_000,
});
await page.waitForTimeout(5000);

const state = await page.evaluate(() => window.__mwAnalytics?.getState());
const result = { displayName, email, state, google, errors };
writeFileSync("reconciliation-signup-network.json", `${JSON.stringify(result, null, 2)}\n`, "utf8");
console.log(JSON.stringify(result, null, 2));
await browser.close();
