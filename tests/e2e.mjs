/**
 * End-to-end test: runs the production build in headless Chromium.
 *   node tests/e2e.mjs            (expects a server at http://localhost:4173)
 *   E2E_URL=https://… node tests/e2e.mjs
 */
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.E2E_URL || "http://localhost:4173";
const SHOTS = new URL("../screenshots/", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

function makeTestWav(path) {
  // 3-second 440 Hz sine, 16-bit mono WAV
  const sr = 44100;
  const n = sr * 3;
  const data = Buffer.alloc(44 + n * 2);
  const s = (o, t) => data.write(t, o, "ascii");
  s(0, "RIFF");
  data.writeUInt32LE(36 + n * 2, 4);
  s(8, "WAVE");
  s(12, "fmt ");
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(sr, 24);
  data.writeUInt32LE(sr * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  s(36, "data");
  data.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.sin((2 * Math.PI * 440 * i) / sr) * 0.6 * 32767;
    data.writeInt16LE(v | 0, 44 + i * 2);
  }
  writeFileSync(path, data);
}

const watchdog = setTimeout(() => {
  console.error("WATCHDOG: e2e exceeded 240s");
  process.exit(2);
}, 240000);

const browser = await puppeteer.launch({
  args: [...chromium.args, "--autoplay-policy=no-user-gesture-required", "--mute-audio"],
  executablePath: await chromium.executablePath(),
  headless: "shell",
  defaultViewport: { width: 1440, height: 900 },
});

const page = await browser.newPage();
const pageErrors = [];
const consoleErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});

// Screenshots in headless-shell degrade later frame timing (and occasionally
// hang), so they're timeout-guarded and the FPS check runs before the first one.
const shot = async (name) => {
  try {
    // Pausing the render stage makes captures fast and reliable in headless-shell.
    await page.evaluate(() => window.__verci.pauseRender?.());
    await Promise.race([
      page.screenshot({ path: `${SHOTS}${name}.png` }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("screenshot timeout")), 15000)),
    ]);
    console.log(`shot: ${name}`);
  } catch (e) {
    console.log(`shot skipped: ${name} (${e.message})`);
  } finally {
    await page.evaluate(() => window.__verci.resumeRender?.()).catch(() => {});
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 8000, every = 150) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > timeout) return null;
    await sleep(every);
  }
}

try {
  // ---- boot ------------------------------------------------------------
  await page.goto(BASE, { waitUntil: "networkidle2", timeout: 30000 });
  await sleep(600);

  check("page loads with a full-bleed canvas", await page.$eval("#stage", (c) => c.width > 100 && c.height > 100));
  check("welcome card appears on first run", !!(await page.$(".overlay-center .card")));

  // ---- demo playback ---------------------------------------------------
  await page.evaluate(() => {
    document.querySelectorAll(".overlay-center .pill").forEach((b) => {
      if (b.textContent.includes("demo")) b.click();
    });
  });
  const playing = await waitFor(() => page.evaluate(() => window.__verci.localPlayer.playing && window.__verci.localPlayer.audio.currentTime > 0.1));
  check("demo starts playing", !!playing, playing ? `t=${(await page.evaluate(() => window.__verci.localPlayer.audio.currentTime)).toFixed(2)}s` : "never started");

  const t1 = await page.evaluate(() => window.__verci.localPlayer.clock.now());
  await sleep(900);
  const t2 = await page.evaluate(() => window.__verci.localPlayer.clock.now());
  check("song clock advances in real time", t2 - t1 > 0.6 && t2 - t1 < 1.4, `Δ=${(t2 - t1).toFixed(3)}s`);

  const lyricState = await page.evaluate(() => ({
    lines: window.__verci.session.lyrics.lines.length,
    synced: window.__verci.session.lyrics.synced,
    title: window.__verci.session.lyrics.title,
  }));
  check("demo lyrics attached (word-level)", lyricState.lines === 8 && lyricState.synced === "word", `${lyricState.lines} lines, ${lyricState.synced}, “${lyricState.title}”`);

  // ---- fps -------------------------------------------------------------
  console.log("step: fps");
  const fps = await page.evaluate(
    () =>
      new Promise((res) => {
        let frames = 0;
        const t0 = performance.now();
        const loop = () => {
          frames++;
          const dt = performance.now() - t0;
          if (dt < 2000) requestAnimationFrame(loop);
          else res(frames / (dt / 1000));
        };
        requestAnimationFrame(loop);
      }),
  );
  check("renders at ≥ 50 fps", fps >= 50, `${fps.toFixed(1)} fps over 2s`);
  const badge = await page.$eval(".fps-badge", (el) => el.textContent).catch(() => null);
  check("fps badge visible", !!badge && /FPS/.test(badge), badge ?? "missing");

  // first screenshot happens only after the FPS sample
  await shot("01-welcome-gone");
  await shot("02-demo-visual");

  // ---- every style renders ---------------------------------------------
  console.log("step: styles");
  const styleNames = ["Visual", "Fisheye", "Ship", "Codestyle", "Branches", "Constellation", "Web", "Thread", "Money"];
  let stylesOk = true;
  let stylesDetail = "";
  for (let i = 1; i <= 9; i++) {
    await page.keyboard.press(`Digit${i}`);
    await sleep(220);
    const name = await page.$eval(".style-info .name", (el) => el.textContent);
    if (name !== styleNames[i - 1]) {
      stylesOk = false;
      stylesDetail += `key${i}→${name} `;
    }
    if (i === 4) await shot("03-style-codestyle");
    if (i === 8) await shot("04-style-thread");
  }
  check("all 9 styles selectable by keys 1–9", stylesOk, stylesDetail || "ok");
  const noErr = pageErrors.length === 0;
  check("no page errors during style tour", noErr, pageErrors.slice(0, 3).join(" | ") || "clean");

  // stage chrome: arrows step styles; info block has description + 9 dots
  const infoBefore = await page.$eval(".style-info .name", (el) => el.textContent);
  await page.click(".stage-arrow.next");
  await sleep(250);
  const infoAfter = await page.$eval(".style-info .name", (el) => el.textContent);
  const infoDesc = await page.$eval(".style-info .desc", (el) => (el.textContent || "").trim().length);
  const dotCount = (await page.$$(".style-info .dot-btn")).length;
  check(
    "stage arrows step styles; info block has desc + 9 dots",
    infoBefore !== infoAfter && infoDesc > 10 && dotCount === 9,
    `${infoBefore} → ${infoAfter}`,
  );

  // ---- panels ----------------------------------------------------------
  console.log("step: panels");
  await page.evaluate(() => document.querySelectorAll(".bottom-actions .pill").forEach((b) => b.textContent.includes("All styles") && b.click()));
  await sleep(300);
  check("styles panel lists 9 tiles", (await page.$$(".style-tile")).length === 9);
  await shot("05-styles-panel");
  await page.keyboard.press("Escape");

  // Player status checklist (reference: dot → checklist + nudge)
  await page.evaluate(() => document.querySelectorAll(".top-right .pill").forEach((b) => b.getAttribute("title") === "Player status" && b.click()));
  await sleep(300);
  const statusOk =
    (await page.$('[data-panel="status"]')) &&
    (await page.$$(".panel .check")).length >= 3 &&
    (await page.$$('.panel .btn-row .pill')).length >= 3;
  check("player status opens checklist + nudge controls", statusOk);
  await page.keyboard.press("Escape");

  // Size tab → popover with the size slider
  await page.evaluate(() => document.querySelectorAll(".settings-tabs .tab").forEach((b) => b.textContent.trim() === "Size" && b.click()));
  await sleep(250);
  const sizeOk = (await page.$('[data-panel="size"]')) && (await page.$$('.panel input[type="range"]')).length >= 1;
  await page.keyboard.press("Escape");
  // Timing tab → nudge slider
  await page.evaluate(() => document.querySelectorAll(".settings-tabs .tab").forEach((b) => b.textContent.trim() === "Timing" && b.click()));
  await sleep(250);
  const timingOk = (await page.$('[data-panel="timing"]')) && (await page.$$('.panel input[type="range"]')).length >= 1;
  await page.keyboard.press("Escape");
  // Aesthetics tab → themes, color wells, background, FPS
  await page.evaluate(() => document.querySelectorAll(".settings-tabs .tab").forEach((b) => b.textContent.trim() === "Aesthetics" && b.click()));
  await sleep(250);
  const aesOk =
    (await page.$('[data-panel="aesthetics"]')) &&
    (await page.$$(".panel input[type=color]")).length === 4 &&
    (await page.$$(".panel .seg button")).length >= 6;
  check("top Size/Timing tabs open their popovers with sliders", sizeOk && timingOk);
  check("Aesthetics tab has theme seg + 4 color wells", aesOk);
  await shot("06-settings-panel");
  await page.keyboard.press("Escape");

  // ---- local file + LRC lyrics ----------------------------------------
  console.log("step: localfile");
  makeTestWav("/tmp/e2e-test-song.wav");
  const input = await page.$("#song-input");
  await input.uploadFile("/tmp/e2e-test-song.wav");
  const fileOk = await waitFor(() => page.evaluate(() => window.__verci.localPlayer.current?.source === "file" && window.__verci.localPlayer.playing));
  check("uploaded local file plays", !!fileOk);

  // attach word-synced lyrics via the paste box
  await page.evaluate(() => document.querySelectorAll(".source-tabs .tab").forEach((b) => b.textContent.includes("My songs") && b.click()));
  await sleep(300);
  await page.evaluate(() => document.querySelectorAll(".panel .pill").forEach((b) => b.textContent.includes("Paste lyrics") && b.click()));
  await sleep(200);
  await page.type(".panel textarea", "[00:00.20]<00:00.20>Hello<00:00.80>there<00:01.40>little<00:02.00>world");
  await page.evaluate(() => document.querySelectorAll(".panel .pill").forEach((b) => b.textContent.includes("Attach") && b.click()));
  const pasted = await waitFor(() => page.evaluate(() => window.__verci.session.lyrics.synced === "word" && window.__verci.session.lyrics.lines.length === 1));
  check("pasted word-timed lyrics attach to the song", !!pasted);
  await shot("07-playlist");

  // ---- Amazon follow mode ---------------------------------------------
  console.log("step: follow");
  await page.evaluate(() => document.querySelectorAll(".source-tabs .tab").forEach((b) => b.textContent.includes("Amazon") && b.click()));
  await sleep(300);
  await page.type(".panel input.input", "https://music.amazon.com/albums/B09XYZ123?trackAsin=B09ABC456");
  await page.evaluate(() => document.querySelectorAll(".panel .pill").forEach((b) => b.textContent.trim() === "Open" && b.click()));
  const followOk = await waitFor(() => page.$(".follow-card"));
  check("Amazon link opens the embed + follow card", !!followOk);
  const iframeOk = !!(await page.$(".embed-wrap iframe"));
  check("embed iframe present", iframeOk);
  await page.keyboard.press("KeyS");
  await sleep(300);
  const pickerCount = (await page.$$(".line-picker .lp-line")).length;
  check("S opens the line picker with nearby lines", pickerCount >= 3, `${pickerCount} rows`);
  if (pickerCount > 0) {
    await page.evaluate(() => document.querySelectorAll(".line-picker .lp-line")[0].click());
    await sleep(200);
    const anchored = await page.evaluate(() => window.__verci.session.follow.isAnchored());
    check("picking a line anchors the follow clock", anchored);
  }
  await shot("08-follow-mode");
  await page.keyboard.press("Escape");

  // ---- install button + modal -----------------------------------------
  console.log("step: install");
  const installLabel = await page.$eval(".topbar .pill.primary", (el) => el.textContent.trim());
  check("download/install button in the top bar", /Install|Download|Installed/.test(installLabel), installLabel);
  await page.evaluate(() => document.querySelector(".topbar .pill.primary").click());
  await sleep(300);
  const modal = await page.$(".overlay-center .card");
  check("install modal opens with platform steps", !!modal);
  await shot("09-install-modal");
  await page.keyboard.press("Escape");


  // ---- deterministic style gallery (fixed clock + style, metadata logged) ----
  console.log("step: gallery");
  await page.evaluate(() => {
    const v = window.__verci;
    v.localPlayer.pause();
    v.localPlayer.audio.currentTime = 6.6; // mid line 1: "City lights are waking up the rain"
    v.store.set({ source: "local", panel: null });
    v.session.setEmbed(null);
  });
  const galleryStyles = ["visual", "fisheye", "ship", "codestyle", "branches", "constellation", "web", "thread", "money"];
  let galleryOk = true;
  for (const id of galleryStyles) {
    await page.evaluate((sid) => window.__verci.store.set({ styleId: sid }), id);
    await new Promise((r) => setTimeout(r, 320));
    const meta = await page.evaluate(() => ({
      style: window.__verci.store.get().styleId,
      t: +window.__verci.localPlayer.audio.currentTime.toFixed(2),
      lines: window.__verci.session.lyrics.lines.length,
      playing: window.__verci.localPlayer.playing,
    }));
    console.log(`gallery ${id}: ${JSON.stringify(meta)}`);
    if (meta.style !== id || meta.t < 6 || meta.t > 7.5 || meta.lines !== 8 || meta.playing) galleryOk = false;
    await shot(`gallery-${id}`);
  }
  check("deterministic gallery state (paused at 6.6s, 8 lyric lines)", galleryOk);

  // late-line pass: same styles near the end of the line (last words lit)
  await page.evaluate(() => {
    window.__verci.localPlayer.audio.currentTime = 8.4;
  });
  for (const id of ["visual", "ship", "thread", "money"]) {
    await page.evaluate((sid) => window.__verci.store.set({ styleId: sid }), id);
    await new Promise((r) => setTimeout(r, 320));
    const t = await page.evaluate(() => +window.__verci.localPlayer.audio.currentTime.toFixed(2));
    if (t < 8.2 || t > 8.7) galleryOk = false;
    await shot(`gallery2-${id}`);
  }
  check("late-line gallery holds at 8.4s", galleryOk);

  // ---- PWA -------------------------------------------------------------
  console.log("step: pwa");
  const timed = (p, ms = 6000) => Promise.race([p, new Promise((r) => setTimeout(() => r("__timeout__"), ms))]);
  const manifest = await timed(page.$eval('link[rel="manifest"]', (el) => el.getAttribute("href")));
  const sw = await timed(page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)));
  const icon = await timed(page.evaluate(() => fetch("/icon.svg").then((r) => r.status).catch(() => 0)));
  check("manifest linked", manifest === "/manifest.webmanifest", String(manifest));
  check("service worker registered", sw >= 1, sw === "__timeout__" ? "timed out" : `${sw} worker(s)`);
  check("icon served", icon === 200, `status ${icon}`);
  const touchIcon = await timed(page.$eval("#apple-touch-icon", (el) => el.getAttribute("href")));
  check("apple-touch-icon is a runtime PNG data URL", !!touchIcon && touchIcon.startsWith("data:image/png"), (touchIcon || "").slice(0, 30));

  // ---- mobile viewport -------------------------------------------------
  console.log("step: mobile");
  // plain resize: full mobile emulation (isMobile/hasTouch) hangs headless-shell
  await page.setViewport({ width: 390, height: 844 });
  await sleep(500);
  await shot("10-mobile");
  check("mobile viewport has no page errors", pageErrors.length === 0, pageErrors.slice(0, 2).join(" | ") || "clean");

  // ---- console hygiene -------------------------------------------------
  console.log("step: console");
  const realConsoleErrors = consoleErrors.filter(
    (e) => !/net::|Failed to load resource|ERR_/i.test(e),
  );
  check("no unexpected console errors", realConsoleErrors.length === 0, realConsoleErrors.slice(0, 3).join(" | ") || "clean");
} catch (e) {
  check("e2e run completed", false, e.message);
} finally {
  await browser.close();
}

clearTimeout(watchdog);
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log("FAILED:", failed.map((f) => f.name).join(", "));
  process.exit(1);
}
