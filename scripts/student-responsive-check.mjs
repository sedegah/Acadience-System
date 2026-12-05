import { chromium } from "playwright-core";
import fs from "node:fs";

const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const base = "http://127.0.0.1:4317";
const out = ".review";
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: edge, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const logs = [];
page.on("console", (msg) => {
  if (msg.type() === "error" && !msg.text().includes("401")) logs.push(msg.text());
});
page.on("pageerror", (error) => logs.push(`PAGEERROR: ${error.message}`));
await page.goto(base, { waitUntil: "networkidle" });
await page.locator(".auth-demo__account", { hasText: "Kwame Boateng" }).click();
await page.waitForURL("**/student", { timeout: 15000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/student-home-desktop.png`, fullPage: true });
console.log("desktop body:", (await page.locator("body").innerText()).slice(0, 1000).replace(/\n+/g, " | "));

await page.setViewportSize({ width: 900, height: 1000 });
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/student-home-tablet.png`, fullPage: true });
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/student-home-mobile.png`, fullPage: true });

for (const [path, name] of [
  ["/student/scan", "student-scan-desktop"],
  ["/student/history", "student-history-desktop"],
  ["/student/profile", "student-profile-desktop"],
]) {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  console.log(name, "h1:", await page.locator("h1").first().innerText().catch(() => "?"));
}
console.log("ERRORS:", logs.length ? logs.join("\n") : "none");
await browser.close();
