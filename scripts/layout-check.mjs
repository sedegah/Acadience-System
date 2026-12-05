import { chromium } from "playwright-core";

const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const base = "http://127.0.0.1:4317";
const browser = await chromium.launch({ executablePath: edge, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

async function login(email) {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.locator(".auth-demo__account", { hasText: email }).click();
  await page.waitForURL(/\/(lecturer|student|admin)/, { timeout: 15000 });
  await page.waitForTimeout(900);
}

async function measure(label) {
  const result = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const overflowing = [...document.querySelectorAll("*")]
      .filter((el) => el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX !== "hidden")
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        cls: typeof el.className === "string" ? el.className.slice(0, 80) : "",
        sw: el.scrollWidth,
        cw: el.clientWidth,
        overflowX: getComputedStyle(el).overflowX,
      }))
      .slice(0, 15);
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      docSW: doc.scrollWidth,
      docSH: doc.scrollHeight,
      bodySW: body.scrollWidth,
      bodySH: body.scrollHeight,
      hasHorizontal: doc.scrollWidth > window.innerWidth + 1,
      overflowing,
    };
  });
  console.log(label, JSON.stringify(result, null, 2));
}

await login("Dr. Amara Mensah");
await measure("lecturer 1440x900");
await page.goto(base + "/admin", { waitUntil: "networkidle" });
await page.waitForTimeout(400);
// session is lecturer, cannot access admin; login separately next
const admin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const ap = await admin.newPage();
await ap.goto(base, { waitUntil: "networkidle" });
await ap.locator(".auth-demo__account", { hasText: "Nana Adjei" }).click();
await ap.waitForURL("**/admin", { timeout: 15000 });
await ap.waitForTimeout(900);
console.log("admin", await ap.evaluate(() => ({ docSW: document.documentElement.scrollWidth, docSH: document.documentElement.scrollHeight, innerW: innerWidth, innerH: innerHeight })));

const student = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const sp = await student.newPage();
await sp.goto(base, { waitUntil: "networkidle" });
await sp.locator(".auth-demo__account", { hasText: "Kwame Boateng" }).click();
await sp.waitForURL("**/student", { timeout: 15000 });
await sp.waitForTimeout(900);
console.log("student", await sp.evaluate(() => ({ docSW: document.documentElement.scrollWidth, docSH: document.documentElement.scrollHeight, innerW: innerWidth, innerH: innerHeight })));

await browser.close();
