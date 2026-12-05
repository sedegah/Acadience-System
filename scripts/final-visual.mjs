import { chromium } from "playwright-core";
import fs from "node:fs";

const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const base = "http://127.0.0.1:4317";
const out = ".review";
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: edge, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (msg) => {
  if (msg.type() === "error" && !msg.text().includes("401")) errors.push(msg.text());
});

await page.goto(base, { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/final-signin-light.png`, fullPage: true });
console.log("login text:", (await page.locator("body").innerText()).slice(0, 300).replace(/\n+/g, " | "));
console.log("theme:", await page.evaluate(() => document.documentElement.dataset.theme));
console.log("body bg:", await page.evaluate(() => getComputedStyle(document.body).backgroundColor));

await page.locator(".auth-demo__account", { hasText: "Dr. Amara Mensah" }).click();
await page.waitForURL("**/lecturer", { timeout: 15000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/final-dashboard-light.png`, fullPage: false });
console.log("lecturer h1:", await page.locator("h1").first().innerText());
console.log("doc height:", await page.evaluate(() => ({ h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth, ih: innerHeight })));

await page.locator(".theme-toggle").first().click();
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/final-dashboard-dark.png`, fullPage: false });
console.log("dark theme:", await page.evaluate(() => document.documentElement.dataset.theme));
console.log("dark height:", await page.evaluate(() => ({ h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth, ih: innerHeight })));

console.log("errors:", errors.length ? errors.join("\n") : "none");
await browser.close();
