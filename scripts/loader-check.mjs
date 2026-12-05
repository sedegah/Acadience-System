import { chromium } from "playwright-core";

const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: edge, headless: true });
for (const [width, height, name] of [[390, 844, "loader-mobile"], [1440, 960, "loader-desktop"]]) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  await page.route("**/api/auth/refresh", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await route.continue();
  });
  await page.goto("http://127.0.0.1:4317", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `.review/${name}.png`, fullPage: false });
  console.log(name, "loader visible:", await page.locator(".loading-brand").count());
  await context.close();
}
await browser.close();
