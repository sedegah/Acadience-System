import { chromium } from "playwright-core";
import fs from "node:fs";

const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const out = ".review";
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: edge, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const messages = [];
page.on("console", (message) => {
  if (["error", "warning"].includes(message.type())) messages.push(`${message.type()}: ${message.text()}`);
});
page.on("pageerror", (error) => messages.push(`pageerror: ${error.message}`));

await page.goto("http://127.0.0.1:4317", { waitUntil: "networkidle" });
await page.locator(".auth-demo__account", { hasText: "Dr. Amara Mensah" }).click();
await page.waitForURL("**/lecturer", { timeout: 15000 });
await page.waitForTimeout(1600);
await page.screenshot({ path: `${out}/lecturer-dashboard.png`, fullPage: true });
console.log("URL:", page.url());
console.log("H1:", await page.locator("h1").first().innerText());
console.log("CARDS:", await page.locator(".stat").count());
console.log("TEXT:", (await page.locator("body").innerText()).slice(0, 2400).replace(/\n+/g, " | "));
console.log("CONSOLE:", messages.length ? messages.join("\n") : "none");
await browser.close();
