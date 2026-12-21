#!/usr/bin/env node
/**
 * Tier 2 Real-Chrome Visual, Layout, Computed-CSS, Interaction & Print E2E Suite
 *
 * Zero npm dependencies: uses Node 22+ built-in WebSocket + http + Chrome DevTools Protocol
 * against a locally built `exampleSite/public` static bundle.
 *
 * Usage:
 *   node scripts/test_chrome_e2e.mjs [--public <dir>] [--screenshots <dir>]
 */

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const args = process.argv.slice(2);
function getArg(flag, fallback = null) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PUBLIC_DIR = path.resolve(getArg("--public", path.join(REPO_ROOT, "exampleSite", "public")));
const SCREENSHOT_DIR = getArg("--screenshots", null) ? path.resolve(getArg("--screenshots")) : null;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".vtt": "text/vtt; charset=utf-8",
  ".mp4": "video/mp4",
  ".woff2": "font/woff2",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
  ].filter(Boolean);

  for (const bin of candidates) {
    if (bin.startsWith("/") && fs.existsSync(bin)) return bin;
    const which = spawnSync("which", [bin], { encoding: "utf8" });
    if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  }
  throw new Error("Google Chrome / Chromium binary not found. Set CHROME_BIN.");
}

function startStaticServer(rootDir, basePath) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url, "http://127.0.0.1");
      let pathname = decodeURIComponent(reqUrl.pathname);
      if (basePath && pathname.startsWith(basePath)) {
        pathname = pathname.slice(basePath.length) || "/";
      }
      let filePath = path.join(rootDir, pathname);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, "index.html");
      }
      if (!fs.existsSync(filePath)) {
        const notFound = path.join(rootDir, "404.html");
        res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fs.existsSync(notFound) ? fs.readFileSync(notFound) : "Not found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || "application/octet-stream";
      const stat = fs.statSync(filePath);
      const range = req.headers.range;
      if (range && range.startsWith("bytes=")) {
        const [startStr, endStr] = range.slice(6).split("-");
        const start = parseInt(startStr, 10) || 0;
        const end = endStr ? Math.min(parseInt(endStr, 10), stat.size - 1) : stat.size - 1;
        res.writeHead(206, {
          "Content-Type": contentType,
          "Accept-Ranges": "bytes",
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Content-Length": end - start + 1,
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          "Content-Type": contentType,
          "Accept-Ranges": "bytes",
          "Content-Length": stat.size,
        });
        fs.createReadStream(filePath).pipe(res);
      }
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.pageErrors = [];
    this.externalRequests = [];
    this.failedRequests = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Runtime.exceptionThrown") {
        const detail = msg.params?.exceptionDetails;
        this.pageErrors.push(detail?.exception?.description || detail?.text || "Unknown JS exception");
      }
      if (msg.method === "Network.requestWillBeSent") {
        const reqUrl = msg.params?.request?.url || "";
        if ((reqUrl.startsWith("http://") || reqUrl.startsWith("https://")) && !reqUrl.startsWith("http://127.0.0.1:")) {
          this.externalRequests.push(reqUrl);
        }
      }
      if (msg.method === "Network.responseReceived") {
        const resp = msg.params?.response;
        if (resp && resp.status >= 400 && !resp.url.endsWith("/favicon.ico")) {
          this.failedRequests.push(`${resp.status} ${resp.url}`);
        }
      }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.code}: ${msg.error.message}`));
        else resolve(msg.result);
      }
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function rgbLuminance(rgbStr) {
  const m = rgbStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) throw new Error(`Cannot parse RGB color: ${rgbStr}`);
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function stopChrome(proc, userDataDir) {
  if (proc && proc.exitCode === null && !proc.killed) {
    try { proc.kill("SIGTERM"); } catch {}
    await sleep(300);
    if (proc.exitCode === null) {
      try { proc.kill("SIGKILL"); } catch {}
      await sleep(100);
    }
  }
  if (userDataDir) {
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

async function launchChrome(chromeBin, timeoutMs = 45000, maxAttempts = 2) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "monograph-e2e-"));
    const chromeArgs = [
      "--headless=new",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-default-apps",
      "--disable-extensions",
      "--disable-sync",
      "--metrics-recording-only",
      "--mute-audio",
      "--no-first-run",
      "--no-default-browser-check",
      "--password-store=basic",
      "--use-mock-keychain",
      "--disable-features=MediaRouter,OptimizationHints,Translate",
      `--user-data-dir=${userDataDir}`,
      "--remote-debugging-port=0",
      "about:blank",
    ];
    if (process.platform === "linux") chromeArgs.push("--no-sandbox");

    const proc = spawn(chromeBin, chromeArgs, { stdio: ["ignore", "pipe", "pipe"] });
    try {
      const wsBrowserUrl = await new Promise((resolve, reject) => {
        let buf = "";
        let settled = false;
        const finish = (fn, val) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          fn(val);
        };
        const timer = setTimeout(() => finish(reject, new Error(`Chrome startup timeout after ${timeoutMs}ms: ${buf}`)), timeoutMs);
        proc.once("error", (err) => finish(reject, new Error(`Chrome spawn error: ${err.message}`)));
        proc.once("exit", (code, signal) => finish(reject, new Error(`Chrome exited early (code=${code}, signal=${signal}): ${buf}`)));
        proc.stderr.on("data", (d) => {
          buf += d.toString();
          const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
          if (m) finish(resolve, m[1]);
        });
      });
      return { proc, userDataDir, wsBrowserUrl };
    } catch (err) {
      lastErr = err;
      await stopChrome(proc, userDataDir);
      if (attempt < maxAttempts) {
        console.warn(`Chrome launch attempt ${attempt}/${maxAttempts} failed (${err.message.split("\n")[0]}); retrying...`);
      }
    }
  }
  throw lastErr;
}

async function main() {
  assert(fs.existsSync(path.join(PUBLIC_DIR, "index.html")), `Build output missing at ${PUBLIC_DIR}. Run task build first.`);
  if (SCREENSHOT_DIR) fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  // Detect subpath base from index.html canonical link if present
  const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, "index.html"), "utf8");
  const canonMatch = indexHtml.match(/rel=canonical href=([^\s>]+)/) || indexHtml.match(/rel="canonical" href="([^"]+)"/);
  let basePath = "";
  if (canonMatch) {
    const u = new URL(canonMatch[1]);
    basePath = u.pathname.replace(/\/$/, "");
  }

  const { server, port } = await startStaticServer(PUBLIC_DIR, basePath);
  const BASE = `http://127.0.0.1:${port}${basePath}`;
  const chromeBin = findChrome();
  const startupTimeoutMs = Number(process.env.CHROME_STARTUP_TIMEOUT_MS) || 45000;

  let proc;
  let userDataDir;
  let ws;
  try {
    const launched = await launchChrome(chromeBin, startupTimeoutMs, 2);
    proc = launched.proc;
    userDataDir = launched.userDataDir;
    const wsBrowserUrl = launched.wsBrowserUrl;

    const httpBase = wsBrowserUrl.replace(/^ws:/, "http:").replace(/\/devtools\/browser\/.*/, "");
    const targets = await (await fetch(`${httpBase}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === "page");
    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.onopen = res;
      ws.onerror = rej;
    });
    const cdp = new CDP(ws);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");
    await cdp.send("Emulation.setScrollbarsHidden", { hidden: true });

    async function evalJS(expression) {
      const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) {
        throw new Error(`Eval error: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
      }
      return r.result.value;
    }

    async function visit(urlPath, width, height, mobile, waitMs = 1500) {
      cdp.pageErrors = [];
      cdp.failedRequests = [];
      await cdp.send("Emulation.setEmulatedMedia", { media: "screen" });
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: mobile ? 2 : 1,
        mobile,
      });
      await cdp.send("Page.navigate", { url: BASE + urlPath });
      await sleep(waitMs);
      assert(cdp.pageErrors.length === 0, `Uncaught JS errors on ${urlPath}: ${cdp.pageErrors.join("; ")}`);
      assert(cdp.failedRequests.length === 0, `HTTP >=400 local asset errors on ${urlPath}: ${cdp.failedRequests.join("; ")}`);
    }

    async function maybeSnap(filename) {
      if (!SCREENSHOT_DIR) return;
      const shot = await cdp.send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: true,
        fromSurface: true,
      });
      fs.writeFileSync(path.join(SCREENSHOT_DIR, filename), Buffer.from(shot.data, "base64"));
    }

    // 1. Matrix overflow & image integrity across Desktop (1440), Tablet (768), and Mobile (390)
    const routes = [
      { slug: "home", path: "/", hasMermaid: false },
      { slug: "tags", path: "/tags/", hasMermaid: false },
      { slug: "typography", path: "/posts/editorial-typography-and-callouts/", hasMermaid: false },
      { slug: "tables-math", path: "/posts/tables-and-quantitative-math/", hasMermaid: false },
      { slug: "code-mermaid", path: "/posts/systems-code-and-diagrams/", hasMermaid: true },
      { slug: "media", path: "/posts/figures-visuals-and-media/", hasMermaid: false },
      { slug: "slides", path: "/posts/editorial-slide-decks/", hasMermaid: false },
    ];

    const viewports = [
      { label: "desktop", w: 1440, h: 900, mobile: false },
      { label: "tablet", w: 768, h: 1024, mobile: false },
      { label: "mobile", w: 390, h: 844, mobile: true },
    ];

    for (const route of routes) {
      for (const vp of viewports) {
        const theme = vp.label === "tablet" ? "dark" : "light";
        await visit(`${route.path}?theme=${theme}`, vp.w, vp.h, vp.mobile, route.hasMermaid ? 2200 : 900);
        const m = await evalJS(`(async () => {
          const doc = document.documentElement;
          const bodyCs = getComputedStyle(document.body);
          const imgs = Array.from(document.querySelectorAll("img"));
          for (const img of imgs) {
            if (!img.complete) {
              img.loading = "eager";
              await new Promise(res => { img.onload = res; img.onerror = res; setTimeout(res, 1500); });
            }
          }
          const brokenImgs = imgs.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src);
          const mermaids = Array.from(document.querySelectorAll(".mermaid-frame")).map(f => {
            const svg = f.querySelector("svg");
            const r = svg ? svg.getBoundingClientRect() : null;
            return { ok: !!svg && !f.innerText.includes("Syntax error") && r.width > 100 && r.height > 50, w: r ? Math.round(r.width) : 0 };
          });
          return {
            innerWidth: window.innerWidth,
            scrollWidth: doc.scrollWidth,
            bg: bodyCs.backgroundColor,
            brokenImgs,
            mermaids,
          };
        })()`);

        assert(m.innerWidth === vp.w, `${route.slug}@${vp.label}: expected innerWidth ${vp.w}, got ${m.innerWidth}`);
        assert(m.scrollWidth <= m.innerWidth, `${route.slug}@${vp.label}: horizontal overflow ${m.scrollWidth} > ${m.innerWidth}`);
        assert(m.brokenImgs.length === 0, `${route.slug}@${vp.label}: broken images ${m.brokenImgs.join(", ")}`);
        if (route.hasMermaid) {
          assert(m.mermaids.length >= 2 && m.mermaids.every((x) => x.ok), `${route.slug}@${vp.label}: Mermaid failed ${JSON.stringify(m.mermaids)}`);
        }
        const lum = rgbLuminance(m.bg);
        if (theme === "light") assert(lum > 0.85, `${route.slug}@${vp.label} light bg too dark: ${m.bg}`);
        else assert(lum < 0.15, `${route.slug}@${vp.label} dark bg too bright: ${m.bg}`);

        if (vp.label === "desktop" || vp.label === "mobile") {
          await maybeSnap(`${route.slug}-${vp.label}-${theme}.png`);
        }
      }
    }
    console.log("✓ Layout overflow, image integrity, Mermaid SVGs, and light/dark luminance passed across 18 route/viewport combinations.");

    // 2. Desktop breakout geometry + table wrapping + tabular-nums assertions
    await visit("/posts/tables-and-quantitative-math/?theme=light", 1440, 900, false, 1400);
    const tableMetrics = await evalJS(`(() => {
      const p = document.querySelector(".prose > p");
      const outers = Array.from(document.querySelectorAll(".prose > .table-outer"));
      const numericTd = document.querySelector('.table-outer td[style*="text-align:right"], .table-outer td[style*="text-align: right"]');
      const proseOuter = outers[1];
      const proseTable = proseOuter.querySelector("table");
      const pr = p.getBoundingClientRect();
      const or = outers[0].getBoundingClientRect();
      return {
        proseW: Math.round(pr.width),
        breakoutW: Math.round(or.width),
        symDiff: Math.abs(Math.round(or.left) - Math.round(1440 - or.right)),
        proseTableOverflows: proseTable.scrollWidth > proseOuter.clientWidth,
        numericWhiteSpace: getComputedStyle(numericTd).whiteSpace,
        tabularNums: getComputedStyle(numericTd).fontVariantNumeric,
      };
    })()`);
    assert(tableMetrics.breakoutW >= tableMetrics.proseW + 150, `Breakout not wider than prose: ${JSON.stringify(tableMetrics)}`);
    assert(tableMetrics.symDiff <= 2, `Breakout not centered symmetrically: diff=${tableMetrics.symDiff}px`);
    assert(!tableMetrics.proseTableOverflows, "Prose comparison table overflowed horizontally on 1440px desktop!");
    assert(tableMetrics.numericWhiteSpace === "nowrap", `Numeric cells should nowrap, got ${tableMetrics.numericWhiteSpace}`);
    assert(tableMetrics.tabularNums.includes("tabular-nums"), `Missing tabular-nums: ${tableMetrics.tabularNums}`);
    console.log(`✓ Desktop breakout geometry (${tableMetrics.proseW}px prose / ${tableMetrics.breakoutW}px breakout) and table CSS rules verified.`);

    // 3. Syntax highlighting color proof + task list layout + interactive JS E2E
    await visit("/posts/systems-code-and-diagrams/?theme=dark", 1440, 900, false, 2000);
    await maybeSnap("code-mermaid-desktop-dark.png");
    const syntaxAndJs = await evalJS(`(async () => {
      const bodyColor = getComputedStyle(document.body).color;
      const kw = document.querySelector(".chroma .k");
      const str = document.querySelector(".chroma .s2, .chroma .s");
      const kwColor = kw ? getComputedStyle(kw).color : bodyColor;
      const strColor = str ? getComputedStyle(str).color : bodyColor;

      // Test theme toggle cycling cleanly even after opening with ?theme=dark
      const toggle = document.getElementById("theme-toggle");
      const states = [toggle.textContent.trim()];
      toggle.click(); states.push(toggle.textContent.trim());
      toggle.click(); states.push(toggle.textContent.trim());
      toggle.click(); states.push(toggle.textContent.trim());
      const urlHasTheme = new URL(window.location.href).searchParams.has("theme");

      return { bodyColor, kwColor, strColor, states, urlHasTheme };
    })()`);
    assert(syntaxAndJs.kwColor !== syntaxAndJs.bodyColor, `Keywords appear monochrome (${syntaxAndJs.kwColor} === ${syntaxAndJs.bodyColor})`);
    assert(syntaxAndJs.strColor !== syntaxAndJs.bodyColor, `Strings appear monochrome (${syntaxAndJs.strColor} === ${syntaxAndJs.bodyColor})`);
    assert(
      JSON.stringify(syntaxAndJs.states) === JSON.stringify(["☾ Dark", "◐ Auto", "☀ Light", "☾ Dark"]),
      `Theme toggle failed to cycle from ?theme=dark: ${JSON.stringify(syntaxAndJs.states)}`
    );
    assert(!syntaxAndJs.urlHasTheme, "Theme toggle did not clear ?theme query param after manual override.");
    console.log("✓ Color syntax highlighting (dark + light) and interactive theme toggle E2E verified.");

    // 4. Task list non-flex check + researched typography readability floors (desktop & mobile)
    await visit("/posts/editorial-typography-and-callouts/?theme=light", 1440, 900, false, 900);
    const desktopType = await evalJS(`(() => {
      const bodyCs = getComputedStyle(document.body);
      const metaCs = getComputedStyle(document.querySelector(".article-meta"));
      const calloutCs = getComputedStyle(document.querySelector(".callout p"));
      const footnoteCs = getComputedStyle(document.querySelector(".footnotes"));
      const ps = document.querySelectorAll(".prose > p");
      const paraGap = ps.length >= 2 ? Math.round(ps[1].getBoundingClientRect().top - ps[0].getBoundingClientRect().bottom) : 0;
      const bodyPx = parseFloat(bodyCs.fontSize);
      const lineRatio = parseFloat(bodyCs.lineHeight) / bodyPx;
      // Measure actual rendered characters on the first wrapped line of paragraph 1
      let firstLineChars = 0;
      if (ps.length > 0 && ps[0].firstChild && ps[0].firstChild.nodeType === 3) {
        const txt = ps[0].firstChild.textContent;
        const range = document.createRange();
        range.setStart(ps[0].firstChild, 0);
        range.setEnd(ps[0].firstChild, 1);
        const top0 = range.getBoundingClientRect().top;
        for (let i = 1; i <= txt.length; i++) {
          range.setEnd(ps[0].firstChild, i);
          if (range.getBoundingClientRect().height > parseFloat(bodyCs.lineHeight) * 1.45 || range.getClientRects().length > 1) {
            firstLineChars = i - 1;
            break;
          }
          firstLineChars = i;
        }
      }
      return {
        bodyPx,
        lineRatio,
        firstLineChars,
        paraGap,
        metaPx: parseFloat(metaCs.fontSize),
        calloutPx: parseFloat(calloutCs.fontSize),
        footnotePx: parseFloat(footnoteCs.fontSize),
      };
    })()`);
    assert(desktopType.bodyPx >= 18.5, `Desktop body text too small: ${desktopType.bodyPx}px`);
    assert(desktopType.lineRatio >= 1.5 && desktopType.lineRatio <= 1.8, `Desktop line-height ratio out of range: ${desktopType.lineRatio}`);
    assert(desktopType.firstLineChars >= 55 && desktopType.firstLineChars <= 80, `Desktop rendered line measure out of ergonomic 55-80 CPL range: ${desktopType.firstLineChars} chars`);
    assert(desktopType.paraGap >= 14, `Consecutive prose paragraphs lack vertical spacing (${desktopType.paraGap}px)`);
    assert(desktopType.metaPx >= 13.5, `Secondary metadata below 14px floor: ${desktopType.metaPx}px`);
    assert(desktopType.calloutPx >= 16.5, `Callout body too small: ${desktopType.calloutPx}px`);
    assert(desktopType.footnotePx >= 15.5, `Footnotes too small: ${desktopType.footnotePx}px`);

    await visit("/posts/editorial-typography-and-callouts/?theme=light", 390, 844, true, 900);
    const mobileType = await evalJS(`(() => ({
      taskDisplay: getComputedStyle(document.querySelector('.prose li:has(> input[type="checkbox"])')).display,
      bodyPx: parseFloat(getComputedStyle(document.body).fontSize),
      lineRatio: parseFloat(getComputedStyle(document.body).lineHeight) / parseFloat(getComputedStyle(document.body).fontSize),
      metaPx: parseFloat(getComputedStyle(document.querySelector(".article-meta")).fontSize),
    }))()`);
    assert(mobileType.taskDisplay !== "flex", `Task list <li> must not use display:flex (breaks inline <code>), got ${mobileType.taskDisplay}`);
    assert(mobileType.bodyPx >= 17.5, `Mobile body text too small: ${mobileType.bodyPx}px`);
    assert(mobileType.lineRatio >= 1.5 && mobileType.lineRatio <= 1.62, `Mobile line-height ratio out of 1.50-1.62 target: ${mobileType.lineRatio}`);
    assert(mobileType.metaPx >= 13.5, `Mobile metadata below 14px floor: ${mobileType.metaPx}px`);
    console.log(`✓ Readability floors verified (desktop ${desktopType.bodyPx}px / ${desktopType.lineRatio.toFixed(2)}lh / ${desktopType.firstLineChars} CPL, mobile ${mobileType.bodyPx}px / ${mobileType.lineRatio.toFixed(2)}lh, meta ${desktopType.metaPx}px).`);

    // 5. Full-site Print Stylesheet & PDF E2E across EVERY demo page, template & dark-mode print path
    const printRoutes = [
      { slug: "home", path: "/?theme=light", waitMs: 900 },
      { slug: "posts", path: "/posts/?theme=light", waitMs: 900 },
      { slug: "tags", path: "/tags/?theme=light", waitMs: 900 },
      { slug: "about", path: "/about/?theme=light", waitMs: 900 },
      { slug: "editorial-typography-and-callouts", path: "/posts/editorial-typography-and-callouts/?theme=light", waitMs: 1000, checkDetails: true, checkTypographyPrint: true },
      { slug: "tables-and-quantitative-math-from-dark", path: "/posts/tables-and-quantitative-math/?theme=dark", waitMs: 1400 },
      { slug: "systems-code-and-diagrams", path: "/posts/systems-code-and-diagrams/?theme=light", waitMs: 2200 },
      { slug: "systems-code-and-diagrams-from-dark", path: "/posts/systems-code-and-diagrams/?theme=dark", waitMs: 2200 },
      { slug: "figures-visuals-and-media", path: "/posts/figures-visuals-and-media/?theme=light", waitMs: 1200, checkMediaPrint: true },
      { slug: "ai-native-and-print-ready-publishing", path: "/posts/ai-native-and-print-ready-publishing/?theme=light", waitMs: 900 },
    ];

    const printDir = SCREENSHOT_DIR ? path.join(SCREENSHOT_DIR, "print") : null;
    if (printDir) fs.mkdirSync(printDir, { recursive: true });

    let totalPdfKb = 0;
    for (const pr of printRoutes) {
      await visit(pr.path, 1440, 900, false, pr.waitMs);

      let detailsClosed = null;
      if (pr.checkDetails) {
        detailsClosed = await evalJS(`(() => {
          const d = document.querySelector(".prose details:not(.toc-box)");
          return { open: d.hasAttribute("open"), h: Math.round(d.getBoundingClientRect().height) };
        })()`);
        assert(!detailsClosed.open, `Expected <details> to start closed on screen`);
      }

      // Eagerly load any lazy images before printing
      await evalJS(`(async () => {
        for (const img of document.querySelectorAll("img")) {
          if (!img.complete) {
            img.loading = "eager";
            await new Promise(res => { img.onload = res; img.onerror = res; setTimeout(res, 1500); });
          }
        }
      })()`);

      await cdp.send("Emulation.setEmulatedMedia", { media: "print" });
      await evalJS(`window.dispatchEvent(new Event("beforeprint"))`);
      await sleep(180);

      const printCheck = await evalJS(`(() => {
        const hdr = document.querySelector(".site-header");
        const ftr = document.querySelector(".site-footer");
        const toc = document.querySelector(".toc-box");
        const pre = document.querySelector(".code-frame pre");
        return {
          bg: getComputedStyle(document.body).backgroundColor,
          headerDisplay: hdr ? getComputedStyle(hdr).display : "none",
          footerDisplay: ftr ? getComputedStyle(ftr).display : "none",
          tocDisplay: toc ? getComputedStyle(toc).display : "none",
          preWhiteSpace: pre ? getComputedStyle(pre).whiteSpace : "pre-wrap",
          scrollW: document.documentElement.scrollWidth,
          innerW: window.innerWidth,
        };
      })()`);
      assert(rgbLuminance(printCheck.bg) > 0.95, `Print (${pr.slug}) failed to force white paper bg: ${printCheck.bg}`);
      assert(printCheck.headerDisplay === "none", `Print (${pr.slug}) failed to hide header`);
      assert(printCheck.footerDisplay === "none", `Print (${pr.slug}) failed to hide footer`);
      assert(printCheck.tocDisplay === "none", `Print (${pr.slug}) failed to hide TOC`);
      assert(printCheck.preWhiteSpace === "pre-wrap", `Print (${pr.slug}) code pre must wrap (got ${printCheck.preWhiteSpace})`);
      assert(printCheck.scrollW <= printCheck.innerW, `Print (${pr.slug}) horizontal overflow: ${printCheck.scrollW} > ${printCheck.innerW}`);

      if (pr.checkDetails) {
        const detailsPrint = await evalJS(`(() => {
          const d = document.querySelector(".prose details:not(.toc-box)");
          return { open: d.hasAttribute("open"), h: Math.round(d.getBoundingClientRect().height) };
        })()`);
        assert(
          detailsPrint.open && detailsPrint.h > detailsClosed.h + 15,
          `Folded <details> failed to expand for print: closed=${JSON.stringify(detailsClosed)} print=${JSON.stringify(detailsPrint)}`
        );
      }

      if (pr.checkTypographyPrint) {
        const typoPrint = await evalJS(`(() => {
          const ps = document.querySelectorAll(".prose > p");
          const dt = document.querySelector(".prose dt");
          const backref = document.querySelector(".footnote-backref");
          return {
            paraGap: ps.length >= 2 ? Math.round(ps[1].getBoundingClientRect().top - ps[0].getBoundingClientRect().bottom) : 0,
            dtBreakAfter: dt ? getComputedStyle(dt).breakAfter : "",
            backrefDisplay: backref ? getComputedStyle(backref).display : "none",
          };
        })()`);
        assert(typoPrint.paraGap >= 6, `Print paragraphs collapsed (${typoPrint.paraGap}px)`);
        assert(typoPrint.dtBreakAfter === "avoid", `Print <dt> must avoid page break after, got ${typoPrint.dtBreakAfter}`);
        assert(typoPrint.backrefDisplay === "none", `Print .footnote-backref should be hidden, got ${typoPrint.backrefDisplay}`);
      }

      if (pr.checkMediaPrint) {
        const mediaPrint = await evalJS(`(() => {
          const audio = document.querySelector(".media-frame audio");
          const stage = document.querySelector(".audio-subtitle-stage");
          const transcript = document.querySelector("details.audio-transcript");
          const video = document.querySelector(".media-frame video");
          const vidCap = video ? video.closest(".media-frame").querySelector("figcaption") : null;
          return {
            audioDisplay: audio ? getComputedStyle(audio).display : "none",
            stageDisplay: stage ? getComputedStyle(stage).display : "none",
            transcriptOpen: transcript ? transcript.hasAttribute("open") : false,
            transcriptH: transcript ? Math.round(transcript.getBoundingClientRect().height) : 0,
            capAlignDiff: video && vidCap ? Math.abs(Math.round(vidCap.getBoundingClientRect().left - video.getBoundingClientRect().left)) : 0,
          };
        })()`);
        assert(mediaPrint.audioDisplay === "none", `Print <audio> control should be hidden in favor of print note, got ${mediaPrint.audioDisplay}`);
        assert(mediaPrint.stageDisplay === "none", `Print live subtitle stage should be hidden in favor of expanded transcript, got ${mediaPrint.stageDisplay}`);
        assert(mediaPrint.transcriptOpen && mediaPrint.transcriptH > 80, `Print audio transcript failed to expand: ${JSON.stringify(mediaPrint)}`);
        assert(mediaPrint.capAlignDiff <= 2, `Media caption not flush-left with video frame: diff=${mediaPrint.capAlignDiff}px`);
      }

      const pdf = await cdp.send("Page.printToPDF", { printBackground: true, preferCSSPageSize: true });
      const pdfBuf = Buffer.from(pdf.data, "base64");
      assert(pdfBuf.length > 15000 && pdfBuf.subarray(0, 5).toString() === "%PDF-", `Invalid PDF for ${pr.slug} (${pdfBuf.length} bytes)`);
      totalPdfKb += Math.round(pdfBuf.length / 1024);

      if (printDir) {
        fs.writeFileSync(path.join(printDir, `${pr.slug}.pdf`), pdfBuf);
      }

      await evalJS(`window.dispatchEvent(new Event("afterprint"))`);
      if (pr.checkDetails) {
        const restored = await evalJS(`document.querySelector(".prose details:not(.toc-box)").hasAttribute("open")`);
        assert(!restored, `Expected <details> to restore to closed after afterprint`);
      }
    }
    console.log(`✓ Full-site Print & PDF E2E verified across all ${printRoutes.length} pages (${totalPdfKb} KB total, including dark-mode print & <details> auto-expansion).`);

    // 6. Real mouse hover E2E tests (inline link, heading anchor reveal, nav, buttons, contrast)
    await visit("/posts/editorial-typography-and-callouts/?theme=light", 1440, 900, false, 1000);

    async function moveMouseTo(selector) {
      const box = await evalJS(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        el.scrollIntoView({ block: "center" });
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      })()`);
      assert(box !== null, `Hover target not found: ${selector}`);
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
      await sleep(220);
      return box;
    }

    // Move mouse away first to guarantee resting baseline
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
    await sleep(200);

    const linkBefore = await evalJS(`(() => {
      const a = document.querySelector(".prose p a:not(.footnote-ref)");
      const cs = getComputedStyle(a);
      return { color: cs.color, decColor: cs.textDecorationColor, bg: cs.backgroundColor };
    })()`);
    await moveMouseTo(".prose p a:not(.footnote-ref)");
    const linkHover = await evalJS(`(() => {
      const a = document.querySelector(".prose p a:not(.footnote-ref)");
      const cs = getComputedStyle(a);
      return { color: cs.color, decColor: cs.textDecorationColor, bg: cs.backgroundColor, pageBg: getComputedStyle(document.body).backgroundColor };
    })()`);
    assert(
      linkBefore.color !== linkHover.color || linkBefore.decColor !== linkHover.decColor || linkBefore.bg !== linkHover.bg,
      `Inline link had no visible hover state change: before=${JSON.stringify(linkBefore)} hover=${JSON.stringify(linkHover)}`
    );
    const linkHoverContrast = (Math.max(rgbLuminance(linkHover.pageBg), rgbLuminance(linkHover.color)) + 0.05) /
      (Math.min(rgbLuminance(linkHover.pageBg), rgbLuminance(linkHover.color)) + 0.05);
    assert(linkHoverContrast >= 4.5, `Hovered link contrast below WCAG AA 4.5:1 (${linkHoverContrast.toFixed(2)}:1)`);

    // Heading anchor reveal on h2:hover
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
    await sleep(200);
    const anchorBefore = await evalJS(`parseFloat(getComputedStyle(document.querySelector(".prose h2 .heading-anchor")).opacity)`);
    await moveMouseTo(".prose h2");
    const anchorHover = await evalJS(`parseFloat(getComputedStyle(document.querySelector(".prose h2 .heading-anchor")).opacity)`);
    assert(anchorBefore === 0 && anchorHover > 0.9, `Heading anchor failed hover reveal: before=${anchorBefore} hover=${anchorHover}`);
    await maybeSnap("hover-heading-anchor-desktop-light.png");

    // Theme toggle hover border/color shift
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
    await sleep(200);
    const btnBefore = await evalJS(`(() => { const cs = getComputedStyle(document.getElementById("theme-toggle")); return { c: cs.color, b: cs.borderColor }; })()`);
    await moveMouseTo("#theme-toggle");
    const btnHover = await evalJS(`(() => { const cs = getComputedStyle(document.getElementById("theme-toggle")); return { c: cs.color, b: cs.borderColor }; })()`);
    assert(btnBefore.c !== btnHover.c || btnBefore.b !== btnHover.b, `Theme toggle had no hover change: ${JSON.stringify(btnBefore)} -> ${JSON.stringify(btnHover)}`);
    console.log(`✓ Real mouse-hover E2E verified (link hover contrast ${linkHoverContrast.toFixed(1)}:1, heading anchor 0→${anchorHover}, button hover state).`);

    // 7. Interactive HTML5 audio + synchronized WebVTT subtitles & clickable transcript E2E
    await visit("/posts/figures-visuals-and-media/?theme=light", 1440, 900, false, 1200);
    const audioE2E = await evalJS(`(async () => {
      const audios = Array.from(document.querySelectorAll(".media-frame audio"));
      for (const a of audios) {
        if (a.readyState < 1) {
          a.preload = "auto";
          a.load();
          await new Promise(res => { a.onloadedmetadata = res; a.onerror = res; setTimeout(res, 2500); });
        }
      }
      const meta = audios.map(a => ({ src: a.currentSrc, duration: Number.isFinite(a.duration) ? +a.duration.toFixed(2) : 0, error: a.error ? a.error.code : null }));

      const frame = document.querySelector('.media-frame[data-audio-subtitles="true"]');
      const subAudio = frame.querySelector("audio");
      const details = frame.querySelector("details.audio-transcript");
      details.setAttribute("open", "");
      const cues = Array.from(frame.querySelectorAll(".audio-cue-btn"));
      // Click cue #3 (index 2) to verify click-to-seek + live subtitle sync + active highlight
      cues[2].click();
      await new Promise(res => setTimeout(res, 250));
      subAudio.pause();
      const stageText = frame.querySelector(".audio-subtitle-text").textContent.trim();
      const stageTime = frame.querySelector(".audio-subtitle-time").textContent.trim();
      const cue3Active = cues[2].classList.contains("is-active");
      const seekTime = +subAudio.currentTime.toFixed(2);

      // Verify CC toggle hides and restores live subtitle stage
      const ccBtn = frame.querySelector(".audio-cc-toggle");
      const stage = frame.querySelector(".audio-subtitle-stage");
      ccBtn.click();
      const hiddenAfterOff = stage.hidden && ccBtn.getAttribute("aria-pressed") === "false";
      ccBtn.click();
      const visibleAfterOn = !stage.hidden && ccBtn.getAttribute("aria-pressed") === "true";

      frame.scrollIntoView({ block: "center" });
      return { meta, cueCount: cues.length, stageText, stageTime, cue3Active, seekTime, hiddenAfterOff, visibleAfterOn };
    })()`);
    assert(audioE2E.meta.length >= 2 && audioE2E.meta.every((m) => m.duration > 1 && m.error === null), `Audio metadata failed to load: ${JSON.stringify(audioE2E.meta)}`);
    assert(audioE2E.cueCount === 4, `Expected 4 WebVTT transcript cues, got ${audioE2E.cueCount}`);
    assert(audioE2E.cue3Active && audioE2E.stageText.includes("Synchronized WebVTT subtitles"), `Subtitle cue #3 failed to sync on click: ${JSON.stringify(audioE2E)}`);
    assert(audioE2E.seekTime >= 8.5, `Audio failed to seek to cue #3 timestamp: ${audioE2E.seekTime}s`);
    assert(audioE2E.hiddenAfterOff && audioE2E.visibleAfterOn, `CC toggle failed: ${JSON.stringify(audioE2E)}`);
    await maybeSnap("audio-subtitles-desktop-light.png");
    console.log(`✓ Audio playback (${audioE2E.meta.map((m) => `${m.duration}s`).join(", ")}) & synced WebVTT subtitles (${audioE2E.cueCount} cues, seek ${audioE2E.seekTime}s, CC toggle) verified.`);

    // 8. Real Chrome CSSOM & WebFont materialization verification
    await visit("/posts/tables-and-quantitative-math/?theme=light", 1440, 900, false, 1200);
    const cssom = await evalJS(`(async () => {
      await document.fonts.ready;
      const sheets = Array.from(document.styleSheets).map(s => {
        const rules = Array.from(s.cssRules || []);
        const layerOrder = rules.find(r => r.nameList)?.nameList || [];
        const layerBlocks = rules.filter(r => r.name && !r.nameList).map(r => r.name);
        return { href: s.href || "inline", ruleCount: rules.length, layerOrder, layerBlocks };
      });
      const loadedFamilies = Array.from(new Set(
        Array.from(document.fonts).filter(f => f.status === "loaded").map(f => f.family.replace(/^['"]|['"]$/g, "").toLowerCase())
      )).sort();
      const failedFonts = Array.from(document.fonts).filter(f => f.status === "error").map(f => f.family);
      return { sheets, loadedFamilies, failedFonts };
    })()`);
    const monoSheet = cssom.sheets.find((s) => s.href.includes("/css/monograph."));
    const katexSheet = cssom.sheets.find((s) => s.href.includes("/vendor/katex/katex."));
    assert(monoSheet && monoSheet.ruleCount > 5, `Monograph CSSOM failed to materialize: ${JSON.stringify(cssom.sheets)}`);
    assert(katexSheet && katexSheet.ruleCount > 50, `KaTeX CSSOM failed to materialize: ${JSON.stringify(cssom.sheets)}`);
    assert(
      JSON.stringify(monoSheet.layerOrder) === JSON.stringify(["reset", "tokens", "base", "layout", "prose", "components", "syntax", "print"]),
      `Unexpected materialized @layer order: ${JSON.stringify(monoSheet.layerOrder)}`
    );
    assert(cssom.failedFonts.length === 0, `Failed @font-face loads: ${cssom.failedFonts.join(", ")}`);
    for (const fam of ["literata", "source sans 3", "jetbrains mono", "katex_main"]) {
      assert(cssom.loadedFamilies.includes(fam), `Expected vendored font ${fam} to load, loaded=${JSON.stringify(cssom.loadedFamilies)}`);
    }
    console.log(`✓ Real Chrome CSSOM (${monoSheet.ruleCount} monograph + ${katexSheet.ruleCount} KaTeX rules, 8 @layers) & vendored fonts (${cssom.loadedFamilies.length} families) materialized cleanly.`);

    // 9. Yearly archive & instant client filter E2E (/posts/)
    await visit("/posts/?theme=light", 1440, 900, false, 800);
    const archiveE2E = await evalJS(`(() => {
      const input = document.getElementById("archive-filter-input");
      const status = document.getElementById("archive-filter-status");
      const empty = document.getElementById("archive-empty");
      const kbd = document.querySelector(".archive-filter-kbd");
      const cards = Array.from(document.querySelectorAll(".archive-year-group .post-card"));
      const years = document.querySelectorAll(".archive-year-group").length;
      if (!input || !status || years === 0) return { ok: false };

      const isRenderedVisible = (el) => {
        if (!el || el.hidden) return false;
        const cs = getComputedStyle(el);
        return cs.display !== "none" && cs.visibility !== "hidden" && el.getBoundingClientRect().height > 0;
      };

      const rawEntityLeak = cards.some(el => /&(?:rsquo|lsquo|ldquo|rdquo|mdash|ndash|amp|#\d+);/i.test(el.getAttribute("data-search") || ""));

      // Filter to a single matching essay and verify real computed CSS visibility (not just .hidden attr)
      input.focus();
      input.value = "katex";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      const visibleAfterMatch = cards.filter(isRenderedVisible).length;
      const hiddenCardsStillRendered = cards.filter(el => el.hidden && (getComputedStyle(el).display !== "none" || el.getBoundingClientRect().height > 0)).length;
      const singleVisibleCard = cards.find(isRenderedVisible);
      const singleCardBorderBottom = singleVisibleCard ? getComputedStyle(singleVisibleCard).borderBottomStyle : null;
      const kbdOpacityWhileTyping = kbd ? parseFloat(getComputedStyle(kbd).opacity) : null;
      const statusMatch = status.textContent.trim();

      // Filter to zero matches
      input.value = "zzznomatch999";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      const visibleAfterNone = cards.filter(isRenderedVisible).length;
      const emptyVisible = isRenderedVisible(empty);

      // Press Escape to reset
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      const visibleAfterReset = cards.filter(isRenderedVisible).length;
      return {
        ok: true,
        years,
        rawEntityLeak,
        visibleAfterMatch,
        hiddenCardsStillRendered,
        singleCardBorderBottom,
        kbdOpacityWhileTyping,
        statusMatch,
        visibleAfterNone,
        emptyVisible,
        visibleAfterReset
      };
    })()`);
    assert(
      archiveE2E.ok &&
        !archiveE2E.rawEntityLeak &&
        archiveE2E.visibleAfterMatch === 1 &&
        archiveE2E.hiddenCardsStillRendered === 0 &&
        archiveE2E.singleCardBorderBottom === "none" &&
        archiveE2E.kbdOpacityWhileTyping === 0 &&
        archiveE2E.visibleAfterNone === 0 &&
        archiveE2E.emptyVisible &&
        archiveE2E.visibleAfterReset >= 5,
      `Yearly archive filter E2E failed: ${JSON.stringify(archiveE2E)}`
    );
    console.log(`✓ Yearly archive & instant client filter E2E verified (${archiveE2E.years} year group, computed-visible ${archiveE2E.visibleAfterReset}→${archiveE2E.visibleAfterMatch}→0→${archiveE2E.visibleAfterReset}, 0 CSS hidden leaks).`);

    // 10. Native <dialog> click-to-zoom lightbox E2E (image + Mermaid SVG)
    await visit("/posts/figures-visuals-and-media/?theme=light", 1440, 900, false, 1000);
    const imgZoom = await evalJS(`(async () => {
      const img = document.querySelector('.prose figure:not(.media-frame) img[data-zoomable="true"]');
      if (!img) return { ok: false, reason: "no zoomable img" };
      img.click();
      const dlg = document.querySelector("dialog.monograph-lightbox");
      const open = !!(dlg && dlg.open);
      const hasImg = !!(dlg && dlg.querySelector(".lightbox-stage img"));
      if (dlg) dlg.close();
      await new Promise(res => setTimeout(res, 50));
      const closed = !!(dlg && !dlg.open);
      const restoredFocus = document.activeElement === img;
      return { ok: open && hasImg && closed && restoredFocus, open, hasImg, closed, restoredFocus };
    })()`);
    assert(imgZoom.ok, `Image lightbox E2E failed: ${JSON.stringify(imgZoom)}`);

    await visit("/posts/systems-code-and-diagrams/?theme=dark", 1440, 900, false, 1400);
    const mmdZoom = await evalJS(`(() => {
      const svg = document.querySelector('.prose .mermaid-frame svg[data-zoomable="true"]');
      if (!svg) return { ok: false, reason: "no zoomable mermaid svg" };
      svg.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      const dlg = document.querySelector("dialog.monograph-lightbox");
      const open = !!(dlg && dlg.open);
      const hasSvg = !!(dlg && dlg.querySelector(".lightbox-stage svg"));
      if (dlg) dlg.close();
      return { ok: open && hasSvg && !dlg.open, open, hasSvg };
    })()`);
    assert(mmdZoom.ok, `Mermaid lightbox E2E failed: ${JSON.stringify(mmdZoom)}`);
    console.log("✓ Native <dialog> click-to-zoom lightbox E2E verified (figure image + Mermaid SVG + focus restore).");

    // 11. Keyboard-only accessibility Tab traversal E2E (light + dark)
    async function pressTab() {
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
      await sleep(40);
    }

    for (const mode of ["light", "dark"]) {
      await visit(`/posts/editorial-typography-and-callouts/?theme=${mode}`, 1440, 900, false, 900);
      const visited = [];
      for (let i = 0; i < 10; i++) {
        await pressTab();
        const info = await evalJS(`(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return null;
          const cs = getComputedStyle(el);
          return {
            tag: el.tagName.toLowerCase(),
            cls: el.className || "",
            id: el.id || "",
            outlineW: parseFloat(cs.outlineWidth) || 0,
            outlineStyle: cs.outlineStyle,
          };
        })()`);
        assert(info !== null, `Keyboard Tab #${i + 1} (${mode}) landed on body/null`);
        assert(
          info.outlineStyle !== "none" && info.outlineW >= 1,
          `Keyboard focus missing visible outline in ${mode} on ${JSON.stringify(info)}`
        );
        visited.push(info.id || info.cls || info.tag);
      }
      const uniqueTargets = new Set(visited);
      assert(uniqueTargets.size >= 6, `Keyboard Tab trapped or skipped targets in ${mode}: ${JSON.stringify(visited)}`);
      assert(visited[0] === "skip-link", `First Tab stop in ${mode} was not .skip-link: ${visited[0]}`);
      assert(visited.includes("theme-toggle"), `Tab walk in ${mode} did not reach #theme-toggle: ${JSON.stringify(visited)}`);
    }
    console.log("✓ Keyboard-only accessibility E2E verified (10-stop Tab walk, visible focus rings, zero traps in light & dark).");

    // 12. Monograph Slides interactive Present mode, keyboard navigation & 16:9 PDF export E2E
    await visit("/posts/editorial-slide-decks/?theme=light", 1440, 900, false, 1000);
    const slidesE2E = await evalJS(`(async () => {
      const deck = document.querySelector('[data-slides-deck="true"]');
      const frames = Array.from(document.querySelectorAll(".slide-frame"));
      const counter = document.querySelector("[data-slide-counter]");
      const nextBtn = document.querySelector("[data-slide-next]");
      const presentBtn = document.querySelector("[data-slide-present]");
      if (!deck || frames.length < 4 || !counter || !nextBtn || !presentBtn) {
        return { ok: false, reason: "missing slide controls" };
      }
      const initialCounter = counter.textContent.trim();
      const firstRect = frames[0].getBoundingClientRect();
      const aspectRatio = +(firstRect.width / firstRect.height).toFixed(2);

      // Click Next -> slide 2
      nextBtn.click();
      const afterNext = counter.textContent.trim();

      // Enter Present mode -> header hidden, only active slide visible
      presentBtn.click();
      const presenting = deck.classList.contains("is-presenting");
      const headerDisplay = getComputedStyle(document.querySelector(".site-header")).display;
      const visibleFramesInPresent = frames.filter(f => getComputedStyle(f).display !== "none").length;

      // Press ArrowRight -> slide 3, then Escape -> exit Present mode
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      const afterKeyRight = counter.textContent.trim();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      const exited = !deck.classList.contains("is-presenting");

      // Regression checks: container-query scaling, balanced title wrap, and zero vertical table clipping.
      const frameContainerType = getComputedStyle(frames[0]).containerType;
      const titleTextWrap = getComputedStyle(document.querySelector(".slide-title")).textWrap;
      const slideTableOuter = document.querySelector(".slide-body .table-outer");
      const slideTable = slideTableOuter ? slideTableOuter.querySelector("table") : null;
      const tableClippedVertically = !!(slideTableOuter && slideTable && slideTable.getBoundingClientRect().height > slideTableOuter.getBoundingClientRect().height + 2);
      return {
        ok: initialCounter.startsWith("1 / ") && afterNext.startsWith("2 / ") && afterKeyRight.startsWith("3 / ") && presenting && headerDisplay === "none" && visibleFramesInPresent === 1 && exited && aspectRatio >= 1.75 && aspectRatio <= 1.80 && frameContainerType === "inline-size" && titleTextWrap === "balance" && !tableClippedVertically,
        slideCount: frames.length,
        aspectRatio,
        initialCounter,
        afterNext,
        afterKeyRight,
        presenting,
        headerDisplay,
        visibleFramesInPresent,
        exited,
        frameContainerType,
        titleTextWrap,
        tableClippedVertically,
      };
    })()`);
    assert(slidesE2E.ok, `Monograph Slides E2E failed: ${JSON.stringify(slidesE2E)}`);

    // Print CSS layout + 16:9 PDF check for slide deck (guards against print media-query collapse & prose h2 shrink)
    await cdp.send("Emulation.setEmulatedMedia", { media: "print" });
    const slidesPrintCSS = await evalJS(`(() => {
      const coverGrid = document.querySelector(".slide-cover-grid");
      const cols = document.querySelector(".slide-cols");
      const stmtH2 = document.querySelector(".slide-statement h2");
      const coverCols = coverGrid ? getComputedStyle(coverGrid).gridTemplateColumns.trim().split(/\\s+/).length : 0;
      const twoCols = cols ? getComputedStyle(cols).gridTemplateColumns.trim().split(/\\s+/).length : 0;
      const stmtFontPx = stmtH2 ? parseFloat(getComputedStyle(stmtH2).fontSize) : 0;
      return { coverCols, twoCols, stmtFontPx };
    })()`);
    assert(
      slidesPrintCSS.coverCols === 3 && slidesPrintCSS.twoCols === 2 && slidesPrintCSS.stmtFontPx >= 28,
      `Monograph Slides print CSS regression (collapsed columns or shrunk statement heading): ${JSON.stringify(slidesPrintCSS)}`
    );
    const slidesPdf = await cdp.send("Page.printToPDF", {
      printBackground: true,
      preferCSSPageSize: true,
    });
    const slidesPdfBuf = Buffer.from(slidesPdf.data, "base64");
    const slidesPdfText = slidesPdfBuf.toString("latin1");
    assert(slidesPdfBuf.length > 10000, `Slide deck PDF unexpectedly small: ${slidesPdfBuf.length}`);
    assert(slidesPdfText.includes("/MediaBox [0 0 960") || slidesPdfText.includes("/MediaBox [0 0 959"), "Slide deck PDF did not honor 13.333in x 7.5in (960x540pt) CSS @page size");
    if (SCREENSHOT_DIR) {
      fs.mkdirSync(path.join(SCREENSHOT_DIR, "print"), { recursive: true });
      fs.writeFileSync(path.join(SCREENSHOT_DIR, "print", "slides.pdf"), slidesPdfBuf);
    }
    await cdp.send("Emulation.setEmulatedMedia", { media: "screen" });
    console.log(`✓ Monograph Slides E2E verified (${slidesE2E.slideCount} slides, aspect ${slidesE2E.aspectRatio}, keyboard nav + Present mode + 960x540pt 16:9 PDF).`);

    assert(cdp.externalRequests.length === 0, `Third-party network requests detected (must be 100% vendored): ${cdp.externalRequests.join(", ")}`);
    console.log("✓ Zero third-party network requests verified across entire E2E session (100% self-hosted).");

    console.log("ALL TIER 2 CHROME VISUAL & E2E TESTS PASSED.");
  } finally {
    try { ws?.close(); } catch {}
    await stopChrome(proc, userDataDir);
    server.close();
  }
}

main().catch((err) => {
  console.error("E2E TEST FAILED:", err.message || err);
  process.exit(1);
});
