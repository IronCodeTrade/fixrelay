// Captures one 1920x1080 frame per scene: dashboard states and slides, with a caption bar.
import puppeteer from "puppeteer-core";
import { readFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const scenes = JSON.parse(readFileSync(join(here, "scenes.json"), "utf8"));
const DASH = process.env.DASH_URL ?? "http://127.0.0.1:8091/";
const out = join(here, "build", "frames"); mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--hide-scrollbars"], headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
for (const s of scenes) {
  if (s.kind === "dash") {
    await page.goto(DASH + "?v=" + s.id + "#" + s.hash, { waitUntil: "networkidle0" });
    await page.evaluate(() => document.body.style.zoom = "1.25");
    await page.evaluate((f) => { document.getElementById(f).scrollIntoView({ block: "start" }); window.scrollBy(0, -20); }, s.focus);
    if (s.focus === "traceSec") await page.evaluate(() => { const t = document.getElementById("traceSec"); t.style.outline = "3px solid #5eead4"; });
  } else {
    await page.goto("file://" + join(here, "slides.html") + "?s=" + (s.kind === "terminal" ? "05-run" : s.id), { waitUntil: "load" });
  }
  await page.evaluate((cap) => {
    const d = document.createElement("div");
    d.textContent = cap;
    Object.assign(d.style, { position: "fixed", left: "0", right: "0", bottom: "0", padding: "22px 60px", background: "rgba(5,8,18,.88)", color: "#fff",
      font: "600 34px Inter,system-ui,sans-serif", borderTop: "3px solid #5eead4", zIndex: 99999, zoom: "1" });
    document.body.appendChild(d);
  }, s.caption);
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: join(out, s.id + ".png") });
  console.log("frame", s.id);
}
await browser.close();
