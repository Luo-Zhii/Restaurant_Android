// Sinh ảnh SVG + PNG cho từng sơ đồ trong docs/DIAGRAMS.md (dùng cho báo cáo Word).
// Cần playwright-core + Chromium: `npx playwright install chromium` (một lần).
// Chạy: node docs/render-diagrams.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");

const md = fs.readFileSync(path.join(here, "DIAGRAMS.md"), "utf8");
const blocks = [];
const re = /^## (\d+[a-z]?)\. (.+)\n+```mermaid\n([\s\S]*?)```/gm;
for (let m; (m = re.exec(md)); ) blocks.push({ no: m[1].replace(/^(\d)(?!\d)/, "0$1"), title: m[2], code: m[3] });

const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const out = path.join(here, "diagrams");
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1400, height: 900 } });
await page.setContent(`<!doctype html><html><head><meta charset="utf-8">
  <style>body{margin:0;background:#fff;font-family:"DejaVu Sans",Arial,sans-serif}#c{display:inline-block;padding:16px}</style>
  <script src="https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js"></script></head><body><div id="c"></div></body></html>`);
await page.waitForFunction(() => window.mermaid);
await page.evaluate(() => window.mermaid.initialize({ startOnLoad: false, theme: "default", securityLevel: "loose",
  fontFamily: '"DejaVu Sans", Arial, sans-serif', er: { useMaxWidth: false }, flowchart: { useMaxWidth: false },
  sequence: { useMaxWidth: false }, state: { useMaxWidth: false } }));

for (const b of blocks) {
  const name = `${b.no}-${slug(b.title)}`;
  const svg = await page.evaluate(async ({ id, code }) => {
    const { svg } = await window.mermaid.render(id, code);
    document.getElementById("c").innerHTML = svg;
    return svg;
  }, { id: `d${b.no}`, code: b.code });
  fs.writeFileSync(path.join(out, `${name}.svg`), svg);
  await page.locator("#c").screenshot({ path: path.join(out, `${name}.png`) });
  console.log("✓", name);
}
await browser.close();
