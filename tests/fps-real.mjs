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
await new Promise((r) => setTimeout(r, 600));
await page.evaluate(() => window.__verci.store.set({ welcome: false, panel: "playlist" }));
await new Promise((r) => setTimeout(r, 250));
await page.evaluate(() => document.querySelectorAll(".panel .pill").forEach((b) => b.textContent.includes("Demo") && b.click()));
await new Promise((r) => setTimeout(r, 1200));
await page.evaluate(() => {
  window.__verci.localPlayer.audio.currentTime = 6.5; // mid-line: words animating
  window.__verci.store.set({ panel: null });
});
const sample = (ms) =>
  page.evaluate(
    (dur) =>
      new Promise((resolve) => {
        let frames = 0;
        const t0 = performance.now();
        const tick = () => {
          frames++;
          if (performance.now() - t0 < dur) requestAnimationFrame(tick);
          else resolve(Math.round((frames / ((performance.now() - t0) / 1000)) * 10) / 10);
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
console.log("mid-line fps sample 1:", await sample(3000));
console.log("mid-line fps sample 2:", await sample(3000));
await browser.close();
