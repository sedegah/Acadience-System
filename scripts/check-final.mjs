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
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("401")) errors.push(m.text()); });

await page.goto(base, { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/check-login.png`, fullPage: true });
console.log("legal present:", await page.getByText("Protected by signed JWT sessions").count());
console.log("toggle present:", await page.locator(".theme-toggle").count());

await page.locator(".auth-demo__account", { hasText: "Dr. Amara Mensah" }).click();
await page.waitForURL("**/lecturer", { timeout: 15000 });
await page.waitForTimeout(1000);
await page.screenshot({ path: `${out}/check-dashboard.png`, fullPage: false });
console.log("active nav color:", await page.locator(".side-nav__item.is-active").evaluate((el) => getComputedStyle(el).color));
console.log("review button colors:", await page.locator("a.btn--dark").first().evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color })).catch(() => null));
console.log("doc height:", await page.evaluate(() => ({ h: document.documentElement.scrollHeight, ih: innerHeight })));
console.log("errors:", errors.join(" | ") || "none");
await browser.close();
