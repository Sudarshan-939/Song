import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
const exe = await chromium.executablePath();
const browser = await puppeteer.launch({
  args: [...chromium.args, "--autoplay-policy=no-user-gesture-required", "--mute-audio"],
  executablePath: exe,
  headless: "shell",
  defaultViewport: { width: 1440, height: 900 },
});
const page = await browser.newPage();
await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle2", timeout: 30000 });
await new Promise(r=>setTimeout(r,600));
await page.evaluate(() => window.__verci.store.set({ welcome: false }));
await new Promise(r=>setTimeout(r,400));
// recognizable DOM state: open the Look (settings) panel
await page.evaluate(() => window.__verci.store.set({ panel: "settings" }));
await new Promise(r=>setTimeout(r,600));
const truth = await page.evaluate(() => ({
  panel: window.__verci.store.get().panel,
  settingsVisible: !!document.querySelector('[data-panel="settings"]'),
}));
console.log("DOM truth:", JSON.stringify(truth));
// A: default screenshot (paused stage)
await page.evaluate(() => window.__verci.pauseRender?.());
await page.screenshot({ path: "screenshots/capA-default.png" });
await page.evaluate(() => window.__verci.resumeRender?.());
console.log("capA done");
// B: fromSurface false
await page.evaluate(() => window.__verci.pauseRender?.());
const cdp = await page.createCDPSession();
const b = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: false }).catch((e) => ({ err: e.message }));
if (b && !b.err) { const fs = await import("node:fs"); fs.writeFileSync("screenshots/capB-view.png", Buffer.from(b.data, "base64")); console.log("capB done"); }
else console.log("capB failed:", b?.err);
await page.evaluate(() => window.__verci.resumeRender?.());
// C: default WITHOUT pausing
await new Promise(r=>setTimeout(r,300));
await page.screenshot({ path: "screenshots/capC-live.png" });
console.log("capC done");
await browser.close();
