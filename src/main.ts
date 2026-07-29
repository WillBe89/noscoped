import { app, BrowserWindow, ipcMain, shell, safeStorage, clipboard, Notification, dialog } from "electron";
import { spawn, spawnSync, ChildProcessWithoutNullStreams } from "child_process";
import * as https from "https";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import * as crypto from "crypto";
import * as nodemailer from "nodemailer";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
interface NoScopedConfig {
  sherlock: string;
  maigret: string;
  holehe: string;
  ignorant: string;
  theharvester: string;
  defaultCountryCode: string;
  spiderfootDir: string;
  spiderfootPython: string;
  apiKeys: { hibp: string; [k: string]: string };
  acceptedTerms: boolean;
  premium: boolean;
  licenseKey: string;
  licenseInstanceId: string;
  aiCommand: string;
  lsProductId: string;
  lsCheckoutUrl: string;
  lsPriceLabel: string;
  smtpHost: string;
  smtpPort: string;
  smtpSecure: boolean;
  smtpUser: string;
  smtpFrom: string;
  reportEnabled: boolean;
  reportIntervalHours: string;
  reportLastRun: number;
}

// Resolve where the wrapped OSINT tools live. Checks, in order:
//   1. a repo-local ./tools (dev / cloned repo, created by scripts/setup.sh)
//   2. ~/.noscoped/tools (recommended location for an installed/packaged app)
//   3. the original dev-machine layout under ~/Documents (legacy fallback)
// The first base dir that actually contains the tools wins. Users can override
// any path in Settings regardless.
// Path layout of the wrapped tools under a given base directory. Windows uses
// Scripts/*.exe inside venvs; POSIX uses bin/*.
const WIN = process.platform === "win32";
function venvBin(venv: string, tool: string): string {
  return WIN ? path.join(venv, "Scripts", tool + ".exe") : path.join(venv, "bin", tool);
}
type ToolPaths = Pick<NoScopedConfig, "sherlock" | "maigret" | "holehe" | "ignorant" | "theharvester" | "spiderfootDir" | "spiderfootPython">;
function toolLayout(base: string): ToolPaths {
  return {
    sherlock: venvBin(path.join(base, "sherlock/.venv"), "sherlock"),
    maigret: venvBin(path.join(base, "maigret-venv"), "maigret"),
    holehe: venvBin(path.join(base, "holehe-venv"), "holehe"),
    ignorant: venvBin(path.join(base, "ignorant-venv"), "ignorant"),
    theharvester: venvBin(path.join(base, "theHarvester/.venv"), "theHarvester"),
    spiderfootDir: path.join(base, "spiderfoot"),
    spiderfootPython: venvBin(path.join(base, "spiderfoot-venv"), "python"),
  };
}
function noscopedToolsDir(): string {
  const home = process.env.HOME || process.env.USERPROFILE || "";
  return path.join(home, ".noscoped", "tools");
}
function resolveToolDefaults(): ToolPaths {
  const home = process.env.HOME || process.env.USERPROFILE || "";
  const candidates = [
    path.join(__dirname, "..", "tools"),
    noscopedToolsDir(),
    path.join(home, "Documents"), // legacy dev machine
  ];
  for (const base of candidates) {
    if (fs.existsSync(path.join(base, "sherlock")) || fs.existsSync(path.join(base, "holehe-venv"))) {
      return toolLayout(base);
    }
  }
  // Nothing found yet — default to ~/.noscoped/tools so first-run setup has a home.
  return toolLayout(noscopedToolsDir());
}

const DEFAULT_CONFIG: NoScopedConfig = {
  ...resolveToolDefaults(),
  defaultCountryCode: "",
  apiKeys: { hibp: "" },
  acceptedTerms: false,
  premium: false,
  licenseKey: "",
  licenseInstanceId: "",
  aiCommand: "",
  lsProductId: "",
  lsCheckoutUrl: "",
  lsPriceLabel: "A$29.99",
  smtpHost: "",
  smtpPort: "465",
  smtpSecure: true,
  smtpUser: "",
  smtpFrom: "",
  reportEnabled: false,
  reportIntervalHours: "168",
  reportLastRun: 0,
};

function configPath(): string {
  return path.join(app.getPath("userData"), "noscoped.config.json");
}
function vaultPath(): string {
  return path.join(app.getPath("userData"), "noscoped.vault.enc");
}

// Whether OS-level encryption (Keychain/DPAPI/libsecret) is usable on this machine.
function vaultAvailable(): boolean {
  try { return safeStorage.isEncryptionAvailable(); } catch { return false; }
}

// Non-secret settings live in plain JSON. API keys never touch this file.
function loadNonSecret(): Omit<NoScopedConfig, "apiKeys"> {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(), "utf-8"));
    delete raw.apiKeys; // defensive: never trust keys from the plain file
    return { ...DEFAULT_CONFIG, ...raw };
  } catch {
    const { apiKeys, ...rest } = DEFAULT_CONFIG;
    return rest;
  }
}

// API keys live encrypted in the vault, decrypted only in-memory in the main process.
function loadSecrets(): { hibp: string; [k: string]: string } {
  try {
    const blob = fs.readFileSync(vaultPath());
    if (vaultAvailable()) {
      const json = safeStorage.decryptString(blob);
      return { hibp: "", ...JSON.parse(json) };
    }
    // Fallback (no OS keychain): file was stored as plain JSON with a marker.
    const txt = blob.toString("utf-8");
    if (txt.startsWith("PLAINTEXT:")) return { hibp: "", ...JSON.parse(txt.slice(10)) };
    return { hibp: "" };
  } catch {
    return { hibp: "" };
  }
}

function saveNonSecret(cfg: NoScopedConfig): void {
  const { apiKeys, ...rest } = cfg;
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(rest, null, 2), "utf-8");
}

function saveSecrets(apiKeys: Record<string, string>): void {
  fs.mkdirSync(path.dirname(vaultPath()), { recursive: true });
  const json = JSON.stringify(apiKeys);
  if (vaultAvailable()) {
    const enc = safeStorage.encryptString(json); // Buffer, OS-keychain backed
    fs.writeFileSync(vaultPath(), enc);
    try { fs.chmodSync(vaultPath(), 0o600); } catch { /* best effort */ }
  } else {
    // No keychain available — store with an explicit marker so the UI can warn.
    fs.writeFileSync(vaultPath(), "PLAINTEXT:" + json, "utf-8");
    try { fs.chmodSync(vaultPath(), 0o600); } catch { /* best effort */ }
  }
}

// Baked-in Lemon Squeezy store for the official willbe.dev build. Neither the
// developer nor users configure this — it ships ready. Still overridable in
// Settings (empty config fields fall back to these).
const STORE = {
  productId: "1253700",
  checkoutUrl: "https://willbedev.lemonsqueezy.com",
  priceLabel: "A$29.99",
};

// Loaded fully in app.whenReady() (safeStorage needs the app ready).
let config: NoScopedConfig = { ...DEFAULT_CONFIG, ...loadNonSecret(), apiKeys: { hibp: "" } };
// Seed store config so the app already knows which product/licenses to check.
if (!config.lsProductId) config.lsProductId = STORE.productId;
if (!config.lsCheckoutUrl) config.lsCheckoutUrl = STORE.checkoutUrl;
if (!config.lsPriceLabel) config.lsPriceLabel = STORE.priceLabel;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
function stripAnsi(s: string): string {
  return s.replace(ANSI, "");
}

// Resolve a venv's certifi CA bundle from a bin path so aiohttp/ssl-based tools
// (theHarvester, socialscan-style) verify TLS on macOS python.org installs.
const certCache: Record<string, string | null> = {};
function toolEnv(binPath: string): NodeJS.ProcessEnv {
  if (!(binPath in certCache)) {
    certCache[binPath] = null;
    try {
      const venvRoot = path.dirname(path.dirname(binPath)); // <venv>/bin/x -> <venv>
      const libDir = path.join(venvRoot, "lib");
      for (const py of fs.existsSync(libDir) ? fs.readdirSync(libDir) : []) {
        const cacert = path.join(libDir, py, "site-packages", "certifi", "cacert.pem");
        if (fs.existsSync(cacert)) { certCache[binPath] = cacert; break; }
      }
    } catch { /* ignore */ }
  }
  const cacert = certCache[binPath];
  return cacert
    ? { ...process.env, SSL_CERT_FILE: cacert, REQUESTS_CA_BUNDLE: cacert }
    : { ...process.env };
}

// Parse a "[+] Site: https://..." style line (used by both Sherlock and Maigret)
function parseFoundLine(line: string): { site: string; url: string } | null {
  const clean = stripAnsi(line).trim();
  const m = clean.match(/^\[\+\]\s+(.+?):\s+(https?:\/\/\S+)/);
  if (!m) return null;
  return { site: m[1].trim(), url: m[2].trim() };
}

let mainWindow: BrowserWindow | null = null;
const running: Record<string, ChildProcessWithoutNullStreams> = {};
let spiderfootServer: ChildProcessWithoutNullStreams | null = null;

function send(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

// ---------------------------------------------------------------------------
// Username search: Sherlock + Maigret, streaming hits back to the renderer
// ---------------------------------------------------------------------------
function runUsernameTool(
  runId: string,
  tool: "sherlock" | "maigret",
  bin: string,
  args: string[],
  cwd?: string
): Promise<{ site: string; url: string }[]> {
  return new Promise((resolve) => {
    const hits: { site: string; url: string }[] = [];
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(bin, args, { cwd, env: toolEnv(bin) });
    } catch (e) {
      send("search:log", { runId, tool, line: `Failed to launch ${tool}: ${String(e)}` });
      resolve(hits);
      return;
    }
    running[`${runId}:${tool}`] = child;

    let buf = "";
    const onChunk = (data: Buffer) => {
      buf += data.toString();
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const hit = parseFoundLine(line);
        if (hit) {
          hits.push(hit);
          send("search:hit", { runId, tool, ...hit });
        }
        const clean = stripAnsi(line).trim();
        if (clean && !clean.startsWith("Searching |")) {
          send("search:log", { runId, tool, line: clean });
        }
      }
    };
    child.stdout.on("data", onChunk);
    child.stderr.on("data", onChunk);
    child.on("close", (code) => {
      delete running[`${runId}:${tool}`];
      send("search:tooldone", { runId, tool, code, count: hits.length });
      resolve(hits);
    });
    child.on("error", (err) => {
      send("search:log", { runId, tool, line: `Error: ${err.message}` });
      resolve(hits);
    });
  });
}

ipcMain.handle("search:username", async (_e, args: { runId: string; username: string; tools: string[] }) => {
  const { runId, username, tools } = args;
  const jobs: Promise<{ site: string; url: string }[]>[] = [];

  if (tools.includes("sherlock")) {
    jobs.push(
      runUsernameTool(runId, "sherlock", config.sherlock, [
        username,
        "--print-found",
        "--timeout",
        "20",
      ])
    );
  }
  if (tools.includes("maigret")) {
    jobs.push(
      runUsernameTool(
        runId,
        "maigret",
        config.maigret,
        [username, "--timeout", "15", "--no-recursion"],
        config.spiderfootDir // any writable cwd; maigret writes nothing here
      )
    );
  }

  const results = await Promise.all(jobs);
  // Unified de-duplicated map: url -> {site, tools[]}
  const merged: Record<string, { site: string; url: string; tools: string[] }> = {};
  const toolNames = tools.filter((t) => t === "sherlock" || t === "maigret");
  results.forEach((hits, i) => {
    const toolName = toolNames[i];
    for (const h of hits) {
      const key = h.url.replace(/\/$/, "").toLowerCase();
      if (!merged[key]) merged[key] = { site: h.site, url: h.url, tools: [] };
      if (!merged[key].tools.includes(toolName)) merged[key].tools.push(toolName);
    }
  });
  send("search:done", { runId });
  return Object.values(merged).sort((a, b) => b.tools.length - a.tools.length);
});

// ---------------------------------------------------------------------------
// Email exposure: HIBP (native) + SpiderFoot passive CLI (JSON)
// ---------------------------------------------------------------------------
function hibpLookup(email: string, key: string): Promise<{ status: number; breaches: any[]; error?: string }> {
  return new Promise((resolve) => {
    if (!key) {
      resolve({ status: 0, breaches: [], error: "No HIBP API key set (Settings tab)." });
      return;
    }
    const opts: https.RequestOptions = {
      hostname: "haveibeenpwned.com",
      path: `/api/v3/breachedaccount/${encodeURIComponent(email)}?truncateResponse=false`,
      method: "GET",
      headers: { "hibp-api-key": key, "user-agent": "NoScoped-SelfAudit" },
    };
    const req = https.request(opts, (res) => {
      let body = "";
      res.on("data", (d) => (body += d));
      res.on("end", () => {
        const status = res.statusCode ?? 0;
        if (status === 200) {
          try {
            resolve({ status, breaches: JSON.parse(body) });
          } catch {
            resolve({ status, breaches: [], error: "Bad JSON from HIBP." });
          }
        } else if (status === 404) {
          resolve({ status, breaches: [] }); // not found = clean
        } else if (status === 401) {
          resolve({ status, breaches: [], error: "HIBP rejected the API key (401)." });
        } else if (status === 429) {
          resolve({ status, breaches: [], error: "HIBP rate limit hit (429) — wait and retry." });
        } else {
          resolve({ status, breaches: [], error: `HIBP returned HTTP ${status}.` });
        }
      });
    });
    req.on("error", (e) => resolve({ status: 0, breaches: [], error: e.message }));
    req.end();
  });
}

ipcMain.handle("email:hibp", async (_e, args: { email: string }) => {
  return hibpLookup(args.email, config.apiKeys.hibp);
});

// holehe: which sites an email is registered on (no API key required)
function runHolehe(runId: string, email: string): Promise<string[]> {
  return new Promise<string[]>((resolve) => {
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(config.holehe, ["--only-used", "--no-color", "--no-clear", email], {
        env: toolEnv(config.holehe),
      });
    } catch (e) {
      send("email:log", { runId, line: `holehe failed to launch: ${String(e)}` });
      resolve([]);
      return;
    }
    running[`${runId}:holehe`] = child;
    const sites: string[] = [];
    let buf = "";
    const onChunk = (data: Buffer) => {
      buf += data.toString();
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const clean = stripAnsi(line).trim();
        const m = clean.match(/^\[\+\]\s+(\S+)/);
        if (m && m[1].includes(".")) sites.push(m[1]);
      }
    };
    child.stdout.on("data", onChunk);
    child.stderr.on("data", (d) => send("email:log", { runId, line: stripAnsi(d.toString()).trim() }));
    child.on("close", () => {
      delete running[`${runId}:holehe`];
      resolve(Array.from(new Set(sites)));
    });
    child.on("error", () => resolve([]));
  });
}
ipcMain.handle("email:holehe", async (_e, args: { runId: string; email: string }) => runHolehe(args.runId, args.email));

// ignorant: which sites a phone number is registered on (no API key required)
function runIgnorant(runId: string, cc: string, number: string): Promise<string[]> {
  return new Promise<string[]>((resolve) => {
    if (!cc || !number) { resolve([]); return; }
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(config.ignorant, [cc, number, "--only-used", "--no-color", "--no-clear"], {
        env: toolEnv(config.ignorant),
      });
    } catch { resolve([]); return; }
    running[`${runId}:ignorant`] = child;
    const sites: string[] = [];
    let buf = "";
    const onChunk = (data: Buffer) => {
      buf += data.toString();
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const m = stripAnsi(line).trim().match(/^\[\+\]\s+(\S+)/);
        if (m && m[1].includes(".")) sites.push(m[1]);
      }
    };
    child.stdout.on("data", onChunk);
    child.stderr.on("data", (d) => send("email:log", { runId, line: stripAnsi(d.toString()).trim() }));
    child.on("close", () => { delete running[`${runId}:ignorant`]; resolve(Array.from(new Set(sites))); });
    child.on("error", () => resolve([]));
  });
}
ipcMain.handle("phone:ignorant", async (_e, args: { runId: string; cc: string; number: string }) => runIgnorant(args.runId, args.cc, args.number));

// theHarvester: subdomains / hosts / emails for a domain (free sources)
ipcMain.handle("domain:theharvester", async (_e, args: { runId: string; domain: string }) => {
  const { runId, domain } = args;
  const outStub = path.join(app.getPath("temp"), `noscoped_th_${runId}`);
  const sources = "crtsh,hackertarget,rapiddns,certspotter,anubis,otx,duckduckgo";
  return new Promise<{ hosts: string[]; emails: string[]; ips: string[] }>((resolve) => {
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(config.theharvester, ["-d", domain, "-b", sources, "-f", outStub], {
        env: toolEnv(config.theharvester),
      });
    } catch { resolve({ hosts: [], emails: [], ips: [] }); return; }
    running[`${runId}:theharvester`] = child;
    child.stdout.on("data", (d) => {
      const clean = stripAnsi(d.toString()).trim();
      if (clean) send("email:log", { runId, line: clean.split("\n").slice(-1)[0] });
    });
    child.stderr.on("data", (d) => send("email:log", { runId, line: stripAnsi(d.toString()).trim() }));
    child.on("close", () => {
      delete running[`${runId}:theharvester`];
      let parsed = { hosts: [] as string[], emails: [] as string[], ips: [] as string[] };
      try {
        const j = JSON.parse(fs.readFileSync(outStub + ".json", "utf-8"));
        parsed = {
          hosts: Array.from(new Set(j.hosts || [])) as string[],
          emails: Array.from(new Set(j.emails || [])) as string[],
          ips: Array.from(new Set(j.ips || [])) as string[],
        };
      } catch { /* leave empty */ }
      try { fs.unlinkSync(outStub + ".json"); fs.unlinkSync(outStub + ".xml"); } catch { /* ignore */ }
      resolve(parsed);
    });
    child.on("error", () => resolve({ hosts: [], emails: [], ips: [] }));
  });
});

ipcMain.handle("email:spiderfoot", async (_e, args: { runId: string; email: string }) => {
  const { runId, email } = args;
  return new Promise((resolve) => {
    const child = spawn(
      config.spiderfootPython,
      [
        "sf.py",
        "-s",
        email,
        "-u",
        "passive",
        "-o",
        "json",
        "-q",
        "-F",
        "EMAILADDR_COMPROMISED,SOCIAL_MEDIA,HUMAN_NAME,USERNAME,AFFILIATE_EMAILADDR",
      ],
      { cwd: config.spiderfootDir, env: toolEnv(config.spiderfootPython) }
    );
    running[`${runId}:spiderfoot`] = child;
    let out = "";
    child.stdout.on("data", (d) => (out += d.toString()));
    child.stderr.on("data", (d) =>
      send("email:log", { runId, line: stripAnsi(d.toString()).trim() })
    );
    child.on("close", () => {
      delete running[`${runId}:spiderfoot`];
      let parsed: any[] = [];
      try {
        const start = out.indexOf("[");
        if (start >= 0) parsed = JSON.parse(out.slice(start));
      } catch {
        /* leave empty */
      }
      resolve(parsed);
    });
    child.on("error", (err) => resolve([{ error: err.message }]));
  });
});

// ---------------------------------------------------------------------------
// SpiderFoot web server launcher
// ---------------------------------------------------------------------------
ipcMain.handle("spiderfoot:start", async () => {
  if (spiderfootServer) return { ok: true, url: "http://127.0.0.1:5001", already: true };
  spiderfootServer = spawn(config.spiderfootPython, ["sf.py", "-l", "127.0.0.1:5001"], {
    cwd: config.spiderfootDir,
    env: toolEnv(config.spiderfootPython),
  });
  spiderfootServer.on("close", () => (spiderfootServer = null));
  // give it a moment to bind
  await new Promise((r) => setTimeout(r, 2500));
  return { ok: true, url: "http://127.0.0.1:5001" };
});

ipcMain.handle("spiderfoot:stop", async () => {
  if (spiderfootServer) {
    spiderfootServer.kill();
    spiderfootServer = null;
  }
  return { ok: true };
});

ipcMain.handle("spiderfoot:open", async () => {
  await shell.openExternal("http://127.0.0.1:5001");
  return { ok: true };
});

// ---------------------------------------------------------------------------
// Config / settings IPC
// ---------------------------------------------------------------------------
ipcMain.handle("config:get", async () => config);
ipcMain.handle("config:set", async (_e, patch: Partial<NoScopedConfig>) => {
  const keysChanged = patch.apiKeys !== undefined;
  config = { ...config, ...patch, apiKeys: { ...config.apiKeys, ...(patch.apiKeys ?? {}) } };
  saveNonSecret(config);
  if (keysChanged) saveSecrets(config.apiKeys);
  return config;
});
// ---------------------------------------------------------------------------
// Settings export / import — for moving to a 2nd machine (2 activations).
// The export carries your keys, so it's written where you choose and flagged
// as sensitive. Import re-activates the license on the new machine (respecting
// the activation limit) rather than trusting a copied "premium" flag.
// ---------------------------------------------------------------------------
// Passphrase-encrypted export envelope (AES-256-GCM + scrypt). Portable across
// machines (unlike the OS-keychain vault), so keys can travel — but only with
// the passphrase.
function encryptExport(obj: unknown, passphrase: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(obj), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    noscoped: "settings-export-enc", v: 1,
    salt: salt.toString("base64"), iv: iv.toString("base64"),
    tag: tag.toString("base64"), data: data.toString("base64"),
  }, null, 2);
}
function decryptExport(fileStr: string, passphrase: string): any {
  const j = JSON.parse(fileStr);
  if (j.noscoped === "settings-export") return j; // legacy plaintext file
  if (j.noscoped !== "settings-export-enc") throw new Error("Not a NoScoped settings file.");
  const key = crypto.scryptSync(passphrase, Buffer.from(j.salt, "base64"), 32);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(j.iv, "base64"));
  decipher.setAuthTag(Buffer.from(j.tag, "base64"));
  const out = Buffer.concat([decipher.update(Buffer.from(j.data, "base64")), decipher.final()]);
  return JSON.parse(out.toString("utf8"));
}

ipcMain.handle("settings:export", async (_e, args: { passphrase: string }) => {
  const passphrase = (args?.passphrase || "").trim();
  if (passphrase.length < 6) return { ok: false, error: "Enter a passphrase of at least 6 characters to encrypt the export." };
  const payload = {
    noscoped: "settings-export",
    version: 1,
    config: {
      aiCommand: config.aiCommand,
      defaultCountryCode: config.defaultCountryCode,
      smtpHost: config.smtpHost, smtpPort: config.smtpPort, smtpSecure: config.smtpSecure,
      smtpUser: config.smtpUser, smtpFrom: config.smtpFrom,
      reportEnabled: config.reportEnabled, reportIntervalHours: config.reportIntervalHours,
    },
    apiKeys: config.apiKeys, // includes hibp + smtpPass (plaintext — user chooses save location)
    licenseKey: config.licenseKey,
    monitors,
    identities,
  };
  const res = await dialog.showSaveDialog({
    title: "Export NoScoped settings (encrypted)",
    defaultPath: "noscoped-settings.noscoped",
    filters: [{ name: "NoScoped export", extensions: ["noscoped"] }],
  });
  if (res.canceled || !res.filePath) return { ok: false, canceled: true };
  try {
    fs.writeFileSync(res.filePath, encryptExport(payload, passphrase), "utf-8");
    try { fs.chmodSync(res.filePath, 0o600); } catch { /* best effort */ }
    return { ok: true, path: res.filePath };
  } catch (e: any) { return { ok: false, error: e?.message || "Export failed." }; }
});

ipcMain.handle("settings:import", async (_e, args: { passphrase: string }) => {
  const passphrase = (args?.passphrase || "").trim();
  const res = await dialog.showOpenDialog({
    title: "Import NoScoped settings",
    filters: [{ name: "NoScoped export", extensions: ["noscoped", "json"] }],
    properties: ["openFile"],
  });
  if (res.canceled || !res.filePaths?.[0]) return { ok: false, canceled: true };
  let raw: string;
  try { raw = fs.readFileSync(res.filePaths[0], "utf-8"); }
  catch { return { ok: false, error: "Couldn't read that file." }; }
  const isEnc = raw.includes("settings-export-enc");
  if (isEnc && !passphrase) return { ok: false, error: "This file is encrypted — enter its passphrase first." };
  let data: any;
  try { data = decryptExport(raw, passphrase); }
  catch (e: any) { return { ok: false, error: isEnc ? "Wrong passphrase, or the file is corrupt." : (e?.message || "Not a NoScoped settings file.") }; }
  if (data.noscoped !== "settings-export") return { ok: false, error: "Not a NoScoped settings file." };

  const c = data.config || {};
  config = {
    ...config, // keep this machine's tool paths + baked store config
    aiCommand: c.aiCommand ?? config.aiCommand,
    defaultCountryCode: c.defaultCountryCode ?? config.defaultCountryCode,
    smtpHost: c.smtpHost ?? config.smtpHost, smtpPort: c.smtpPort ?? config.smtpPort,
    smtpSecure: c.smtpSecure ?? config.smtpSecure, smtpUser: c.smtpUser ?? config.smtpUser,
    smtpFrom: c.smtpFrom ?? config.smtpFrom,
    reportEnabled: c.reportEnabled ?? config.reportEnabled, reportIntervalHours: c.reportIntervalHours ?? config.reportIntervalHours,
    apiKeys: { ...config.apiKeys, ...(data.apiKeys || {}) },
  };
  saveNonSecret(config);
  saveSecrets(config.apiKeys);
  if (Array.isArray(data.monitors)) { monitors = data.monitors; saveMonitors(); }
  if (Array.isArray(data.identities)) { identities = data.identities.slice(0, 2); saveIdentities(); }

  // Establish premium on THIS machine by activating the imported key — this is
  // what consumes one of the 2 activations, so import can't grant unlimited seats.
  let premium = false, licenseError = "";
  if (data.licenseKey) {
    if (config.premium && config.licenseKey === data.licenseKey) {
      premium = true; // already activated here with the same key — don't burn another
    } else {
      const inst = `noscoped-${os.hostname()}`.slice(0, 60);
      const r = await lsPost("activate", { license_key: data.licenseKey, instance_name: inst });
      if (r.json?.activated && boundToProduct(r.json.meta)) {
        config = { ...config, premium: true, licenseKey: data.licenseKey, licenseInstanceId: r.json.instance?.id || "" };
        saveNonSecret(config);
        premium = true;
      } else {
        licenseError = r.json?.error || "Settings imported, but the license couldn't activate here (both activations may be in use).";
      }
    }
  }
  return { ok: true, premium, licenseError };
});

ipcMain.handle("vault:status", async () => ({
  available: vaultAvailable(),
  backend:
    process.platform === "darwin"
      ? "macOS Keychain"
      : process.platform === "win32"
      ? "Windows DPAPI"
      : "libsecret",
}));
ipcMain.handle("open:external", async (_e, url: string) => {
  await shell.openExternal(url);
  return { ok: true };
});
ipcMain.handle("clip:write", async (_e, text: string) => {
  clipboard.writeText(text);
  return { ok: true };
});
// Privacy-preserving location: OS region setting only — never an IP geolocation call.
ipcMain.handle("locale:country", async () => {
  let country = "";
  try { country = (app as any).getLocaleCountryCode ? (app as any).getLocaleCountryCode() : ""; } catch { /* older electron */ }
  return { country, locale: app.getLocale() };
});

// ---------------------------------------------------------------------------
// Premium "supporter" unlock via Lemon Squeezy license API (no backend).
// The validate/activate endpoints are unauthenticated (built for client apps),
// so the app can verify a paid key directly. This is an honesty gate, not DRM.
// ---------------------------------------------------------------------------
// Lemon Squeezy store config is set in the app (Settings → Supporter store),
// so no source editing is needed. Empty product id = accept any valid key.
const LS_API = "https://api.lemonsqueezy.com/v1/licenses";

function lsPost(endpoint: string, params: Record<string, string>): Promise<any> {
  return new Promise((resolve) => {
    const body = new URLSearchParams(params).toString();
    const req = https.request(
      `${LS_API}/${endpoint}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = "";
        res.on("data", (d) => (data += d));
        res.on("end", () => {
          try { resolve({ status: res.statusCode, json: JSON.parse(data || "{}") }); }
          catch { resolve({ status: res.statusCode, json: {} }); }
        });
      }
    );
    req.on("error", (e) => resolve({ status: 0, json: {}, error: e.message }));
    req.write(body);
    req.end();
  });
}

function boundToProduct(meta: any): boolean {
  const pid = (config.lsProductId || STORE.productId || "").trim();
  if (!pid) return true; // not configured → accept any valid key
  return String(meta?.product_id) === pid;
}

ipcMain.handle("license:status", async () => ({ premium: !!config.premium }));

// Diagnostic: validate a key WITHOUT activating it (doesn't consume an activation).
// Surfaces the product_id so the distributor can fill the "product ID" field.
ipcMain.handle("license:test", async (_e, args: { key: string }) => {
  const key = (args.key || "").trim();
  if (!key) return { ok: false, error: "Enter a key to test." };
  const r = await lsPost("validate", { license_key: key });
  if (r.error) return { ok: false, error: "Couldn't reach Lemon Squeezy (offline?)." };
  const j = r.json || {};
  return {
    ok: true,
    valid: !!j.valid,
    status: j.license_key?.status || "",
    productId: j.meta?.product_id != null ? String(j.meta.product_id) : "",
    productName: j.meta?.product_name || "",
    activationLimit: j.license_key?.activation_limit ?? null,
    activationUsage: j.license_key?.activation_usage ?? null,
    error: j.error || "",
  };
});

ipcMain.handle("license:activate", async (_e, args: { key: string }) => {
  const key = (args.key || "").trim();
  if (!key) return { ok: false, error: "Enter your supporter key." };
  const instanceName = `noscoped-${os.hostname()}`.slice(0, 60);
  const r = await lsPost("activate", { license_key: key, instance_name: instanceName });
  if (r.error) return { ok: false, error: "Couldn't reach Lemon Squeezy (offline?). Try again." };
  const j = r.json || {};
  if (!j.activated) {
    return { ok: false, error: j.error || "That key isn't valid or has no activations left." };
  }
  if (!boundToProduct(j.meta)) {
    return { ok: false, error: "That key is for a different product." };
  }
  config = { ...config, premium: true, licenseKey: key, licenseInstanceId: j.instance?.id || "" };
  saveNonSecret(config);
  return { ok: true };
});

// Re-check the cached entitlement online, but never revoke on network failure.
async function revalidateLicense(): Promise<void> {
  if (!config.premium || !config.licenseKey) return;
  const r = await lsPost("validate", {
    license_key: config.licenseKey,
    ...(config.licenseInstanceId ? { instance_id: config.licenseInstanceId } : {}),
  });
  if (r.error || !r.json) return; // offline → keep premium (grace)
  const j = r.json;
  const status = j.license_key?.status;
  // Only revoke on an explicit negative verdict (refunded / disabled / expired).
  if (j.valid === false && (status === "disabled" || status === "expired")) {
    config = { ...config, premium: false };
    saveNonSecret(config);
  }
}
ipcMain.handle("run:cancel", async (_e, runId: string) => {
  for (const k of Object.keys(running)) {
    if (k.startsWith(runId + ":")) {
      running[k].kill();
      delete running[k];
    }
  }
  return { ok: true };
});

// ---------------------------------------------------------------------------
// First-run engine installer — sets up the wrapped OSINT tools into
// ~/.noscoped/tools using the system Python. Streams progress to the renderer.
// ---------------------------------------------------------------------------
function venvPy(venv: string): string {
  return WIN ? path.join(venv, "Scripts", "python.exe") : path.join(venv, "bin", "python");
}
function venvPip(venv: string): string {
  return WIN ? path.join(venv, "Scripts", "pip.exe") : path.join(venv, "bin", "pip");
}
function findSystemPython(): string | null {
  const cands = WIN ? ["py", "python", "python3"] : ["python3", "python"];
  for (const c of cands) {
    try {
      const r = spawnSync(c, ["--version"], { encoding: "utf8" });
      if (!r.error && r.status === 0) return c;
    } catch { /* next */ }
  }
  return null;
}
function findGit(): boolean {
  try {
    const r = spawnSync("git", ["--version"], { encoding: "utf8" });
    return !r.error && r.status === 0;
  } catch { return false; }
}

function toolsStatus() {
  const checks: [string, string][] = [
    ["maigret", config.maigret], ["holehe", config.holehe], ["ignorant", config.ignorant],
    ["sherlock", config.sherlock], ["theHarvester", config.theharvester], ["spiderfoot", config.spiderfootPython],
  ];
  const missing = checks.filter(([, p]) => !fs.existsSync(p)).map(([n]) => n);
  return { installed: missing.length === 0, missing };
}
ipcMain.handle("install:status", async () => ({ ...toolsStatus(), python: findSystemPython() }));

function ilog(line: string): void {
  const clean = stripAnsi(line).replace(/\r/g, "").trimEnd();
  if (clean) send("install:log", { line: clean });
}
function runStep(bin: string, args: string[], cwd?: string): Promise<number> {
  return new Promise((resolve) => {
    ilog(`$ ${path.basename(bin)} ${args.join(" ")}`);
    let ch: ChildProcessWithoutNullStreams;
    try {
      ch = spawn(bin, args, { cwd, env: toolEnv(bin) });
    } catch (e) { ilog("launch failed: " + String(e)); resolve(1); return; }
    ch.stdout.on("data", (d) => ilog(d.toString()));
    ch.stderr.on("data", (d) => ilog(d.toString()));
    ch.on("close", (c) => resolve(c ?? 1));
    ch.on("error", (e) => { ilog("error: " + e.message); resolve(1); });
  });
}
function download(url: string, dest: string): Promise<boolean> {
  return new Promise((resolve) => {
    const go = (u: string, n: number) => {
      https.get(u, { headers: { "user-agent": "NoScoped" } }, (res) => {
        const sc = res.statusCode ?? 0;
        if (sc >= 300 && sc < 400 && res.headers.location && n < 5) { res.resume(); go(res.headers.location, n + 1); return; }
        if (sc !== 200) { ilog(`download HTTP ${sc}`); res.resume(); resolve(false); return; }
        const f = fs.createWriteStream(dest);
        res.pipe(f);
        f.on("finish", () => f.close(() => resolve(true)));
        f.on("error", () => resolve(false));
      }).on("error", (e) => { ilog("download error: " + e.message); resolve(false); });
    };
    go(url, 0);
  });
}

// Fetch a GitHub repo either via git clone or (no git) a codeload zip + tar.
async function fetchRepo(py: string, hasGit: boolean, dest: string, gitUrl: string, zipUrl: string, zipInnerDir: string, base: string): Promise<boolean> {
  if (fs.existsSync(dest)) return true;
  if (hasGit) {
    const code = await runStep("git", ["clone", "--depth", "1", gitUrl, dest]);
    return code === 0;
  }
  const zip = path.join(base, "_dl.zip");
  if (!(await download(zipUrl, zip))) return false;
  const code = await runStep("tar", ["-xf", zip, "-C", base]); // bsdtar (macOS/Windows) extracts zip
  try { fs.unlinkSync(zip); } catch { /* ignore */ }
  if (code !== 0) return false;
  try { fs.renameSync(path.join(base, zipInnerDir), dest); return true; } catch { return false; }
}

let installing = false;
ipcMain.handle("install:run", async () => {
  if (installing) return { ok: false, busy: true };
  installing = true;
  try {
    const py = findSystemPython();
    if (!py) { send("install:done", { ok: false, needPython: true }); return { ok: false, needPython: true }; }
    const hasGit = findGit();
    const base = noscopedToolsDir();
    fs.mkdirSync(base, { recursive: true });
    const total = 6; let done = 0;
    const tick = (label: string) => { done++; send("install:progress", { done, total, label }); };

    // pip-only tools (no git needed)
    for (const t of ["maigret", "holehe", "ignorant"]) {
      const venv = path.join(base, `${t}-venv`);
      if (!fs.existsSync(venvBin(venv, t))) {
        ilog(`\n=== Installing ${t} ===`);
        await runStep(py, ["-m", "venv", venv]);
        await runStep(venvPip(venv), ["install", "--upgrade", "pip"]);
        await runStep(venvPip(venv), ["install", t]);
      }
      tick(t);
    }

    // Sherlock (git/zip → pip install .)
    ilog(`\n=== Installing sherlock ===`);
    if (await fetchRepo(py, hasGit, path.join(base, "sherlock"), "https://github.com/sherlock-project/sherlock.git", "https://codeload.github.com/sherlock-project/sherlock/zip/refs/heads/master", "sherlock-master", base)) {
      const venv = path.join(base, "sherlock/.venv");
      if (!fs.existsSync(venvBin(venv, "sherlock"))) {
        await runStep(py, ["-m", "venv", venv]);
        await runStep(venvPip(venv), ["install", "--upgrade", "pip"]);
        await runStep(venvPip(venv), ["install", path.join(base, "sherlock")]);
      }
    }
    tick("sherlock");

    // theHarvester (git/zip → modern lxml + pip install .)
    ilog(`\n=== Installing theHarvester ===`);
    if (await fetchRepo(py, hasGit, path.join(base, "theHarvester"), "https://github.com/laramies/theHarvester.git", "https://codeload.github.com/laramies/theHarvester/zip/refs/heads/master", "theHarvester-master", base)) {
      const venv = path.join(base, "theHarvester/.venv");
      if (!fs.existsSync(venvBin(venv, "theHarvester"))) {
        await runStep(py, ["-m", "venv", venv]);
        await runStep(venvPip(venv), ["install", "--upgrade", "pip"]);
        await runStep(venvPip(venv), ["install", "lxml>=5.2"]);
        await runStep(venvPip(venv), ["install", path.join(base, "theHarvester")]);
      }
    }
    tick("theHarvester");

    // SpiderFoot (git/zip → sibling venv from requirements minus pinned lxml)
    ilog(`\n=== Installing spiderfoot ===`);
    if (await fetchRepo(py, hasGit, path.join(base, "spiderfoot"), "https://github.com/smicallef/spiderfoot.git", "https://codeload.github.com/smicallef/spiderfoot/zip/refs/heads/master", "spiderfoot-master", base)) {
      const venv = path.join(base, "spiderfoot-venv");
      if (!fs.existsSync(venvPy(venv))) {
        await runStep(py, ["-m", "venv", venv]);
        await runStep(venvPip(venv), ["install", "--upgrade", "pip"]);
        await runStep(venvPip(venv), ["install", "lxml>=5.2"]);
        try {
          const reqs = fs.readFileSync(path.join(base, "spiderfoot", "requirements.txt"), "utf8")
            .split("\n").filter((l) => l.trim() && !/^lxml/i.test(l.trim()));
          const tmp = path.join(base, "_sf-reqs.txt");
          fs.writeFileSync(tmp, reqs.join("\n"));
          await runStep(venvPip(venv), ["install", "-r", tmp]);
          fs.unlinkSync(tmp);
        } catch (e) { ilog("spiderfoot reqs: " + String(e)); }
      }
    }
    tick("spiderfoot");

    // Point config at the freshly installed tools and persist.
    config = { ...config, ...toolLayout(base) };
    saveNonSecret(config);
    const status = toolsStatus();
    send("install:done", { ok: status.installed, missing: status.missing });
    return { ok: status.installed, missing: status.missing };
  } finally {
    installing = false;
  }
});

// ---------------------------------------------------------------------------
// Monitoring + Exposure Score (premium). Saved searches re-run on a schedule;
// results are scored (0-100), history is kept, and changes raise an alert.
// ---------------------------------------------------------------------------
type MonitorType = "username" | "email" | "person";
interface HistoryPoint { ts: number; score: number; count: number }
interface Monitor {
  id: string;
  type: MonitorType;
  value: string;
  label: string;
  intervalHours: number;
  lastRun: number;
  history: HistoryPoint[];
}
let monitors: Monitor[] = [];
function monitorsPath(): string { return path.join(app.getPath("userData"), "noscoped.monitors.json"); }
function loadMonitors(): void {
  try { monitors = JSON.parse(fs.readFileSync(monitorsPath(), "utf-8")); } catch { monitors = []; }
}
function saveMonitors(): void {
  try { fs.writeFileSync(monitorsPath(), JSON.stringify(monitors, null, 2)); } catch { /* ignore */ }
}
function newId(): string { return "m" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }

// Exposure score: higher = more exposed. Breaches weigh heaviest.
function scoreFor(type: MonitorType, d: { accounts?: number; sites?: number; breaches?: number }): number {
  if (type === "email") return Math.min(100, (d.breaches || 0) * 12 + Math.min((d.sites || 0) * 3, 30));
  return Math.min(100, (d.accounts || 0) * 6); // username / person
}

async function countUsername(username: string): Promise<number> {
  const runId = "mon-" + Date.now();
  const jobs: Promise<{ site: string; url: string }[]>[] = [];
  if (config.sherlock) jobs.push(runUsernameTool(runId, "sherlock", config.sherlock, [username, "--print-found", "--timeout", "20"]));
  if (config.maigret) jobs.push(runUsernameTool(runId, "maigret", config.maigret, [username, "--timeout", "15", "--no-recursion"], config.spiderfootDir));
  const res = await Promise.all(jobs);
  const urls = new Set<string>();
  res.flat().forEach((h) => urls.add(h.url.replace(/\/$/, "").toLowerCase()));
  return urls.size;
}
function personHandles(value: string): string[] {
  const [first = "", last = ""] = value.trim().split(/\s+/);
  const f = first.toLowerCase().replace(/[^a-z0-9]/g, "");
  const l = last.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!f || !l) return [];
  return Array.from(new Set([`${f}${l}`, `${f}.${l}`, `${f}${l.charAt(0)}`])).filter((h) => h.length > 2);
}

async function runMonitorScan(m: Monitor): Promise<{ score: number; count: number }> {
  if (m.type === "email") {
    const [sites, hb] = await Promise.all([runHolehe("mon-" + Date.now(), m.value), hibpLookup(m.value, config.apiKeys.hibp)]);
    const count = sites.length + hb.breaches.length;
    return { score: scoreFor("email", { sites: sites.length, breaches: hb.breaches.length }), count };
  }
  if (m.type === "person") {
    let total = 0;
    for (const h of personHandles(m.value)) total += await countUsername(h);
    return { score: scoreFor("person", { accounts: total }), count: total };
  }
  const accounts = await countUsername(m.value);
  return { score: scoreFor("username", { accounts }), count: accounts };
}

let running_monitor = false;
async function runMonitor(id: string): Promise<Monitor | null> {
  const m = monitors.find((x) => x.id === id);
  if (!m) return null;
  const prev = m.history.length ? m.history[m.history.length - 1] : null;
  const { score, count } = await runMonitorScan(m);
  const point: HistoryPoint = { ts: Date.now(), score, count };
  m.history.push(point);
  if (m.history.length > 60) m.history = m.history.slice(-60);
  m.lastRun = point.ts;
  saveMonitors();
  // change alert
  if (prev && count !== prev.count) {
    const dir = count > prev.count ? "increased" : "decreased";
    try {
      if (Notification.isSupported()) {
        new Notification({
          title: "NoScoped — exposure changed",
          body: `${m.label}: exposure ${dir} (${prev.count} → ${count}).`,
        }).show();
      }
    } catch { /* ignore */ }
    send("monitors:alert", { id: m.id, label: m.label, prev: prev.count, now: count, dir });
  }
  send("monitors:updated", { monitor: m });
  return m;
}

async function runDueMonitors(): Promise<void> {
  if (!config.premium || running_monitor) return;
  running_monitor = true;
  try {
    const now = Date.now();
    for (const m of monitors) {
      if (now - (m.lastRun || 0) >= m.intervalHours * 3600_000) {
        await runMonitor(m.id);
      }
    }
  } finally { running_monitor = false; }
}

ipcMain.handle("monitors:list", async () => monitors);
ipcMain.handle("monitors:add", async (_e, m: { type: MonitorType; value: string; label: string; intervalHours: number }) => {
  if (!config.premium) return { ok: false, error: "Monitoring is a supporter feature." };
  const mon: Monitor = { id: newId(), type: m.type, value: m.value, label: m.label || m.value, intervalHours: m.intervalHours || 168, lastRun: 0, history: [] };
  monitors.push(mon);
  saveMonitors();
  runMonitor(mon.id).catch(() => { /* async first run */ });
  return { ok: true, monitor: mon };
});
ipcMain.handle("monitors:remove", async (_e, args: { id: string }) => {
  monitors = monitors.filter((m) => m.id !== args.id);
  saveMonitors();
  return { ok: true };
});
ipcMain.handle("monitors:run", async (_e, args: { id: string }) => {
  if (!config.premium) return { ok: false, error: "Monitoring is a supporter feature." };
  const m = await runMonitor(args.id);
  return { ok: !!m, monitor: m };
});
ipcMain.handle("monitors:autostart", async (_e, args: { enabled: boolean }) => {
  try { app.setLoginItemSettings({ openAtLogin: !!args.enabled }); } catch { /* linux/unsupported */ }
  return { ok: true, enabled: !!args.enabled };
});
ipcMain.handle("monitors:autostartStatus", async () => {
  try { return { enabled: app.getLoginItemSettings().openAtLogin }; } catch { return { enabled: false }; }
});

// ---------------------------------------------------------------------------
// AI assistant (premium). Bring-your-own AI CLI. A lightweight action-loop
// gives agentic behaviour with ANY CLI: the model emits "ACTION: scan <type>
// <value>", NoScoped runs it and feeds the result back, looping until it
// answers. No MCP required (though MCP-capable CLIs can be used the same way).
// ---------------------------------------------------------------------------
const AI_SYSTEM = `You are the assistant inside NoScoped, a privacy SELF-AUDIT tool. The user is checking THEIR OWN online exposure (or an identity they are authorized to assess). Help them understand what's exposed and how to reduce it: be concrete, prioritized, and brief. Never help locate, profile, or target other people.

You can run scans. To run one, output a line EXACTLY in this form and nothing else on that line:
ACTION: scan <type> <value>
where <type> is one of: username, email, person (person value is a full name).
You may emit several ACTION lines. After you emit actions, stop; I will run them and reply with "TOOL RESULTS", then you continue. When you have enough to answer, reply normally with your analysis and a short plan of attack. Do not invent results.`;

function parseAICommand(cmd: string): { file: string; args: string[] } | null {
  const parts = cmd.trim().match(/(?:[^\s"]+|"[^"]*")+/g);
  if (!parts || !parts.length) return null;
  const clean = parts.map((p) => p.replace(/^"|"$/g, ""));
  return { file: clean[0], args: clean.slice(1) };
}

function runAI(prompt: string, emit = true): Promise<string> {
  return new Promise((resolve) => {
    const parsed = parseAICommand(config.aiCommand);
    if (!parsed) { resolve(""); return; }
    const usesPlaceholder = parsed.args.includes("{prompt}");
    const args = parsed.args.map((a) => (a === "{prompt}" ? prompt : a));
    let ch: ChildProcessWithoutNullStreams;
    try { ch = spawn(parsed.file, args, { env: process.env }); }
    catch (e) { if (emit) send("ai:chunk", { text: `\n[assistant failed to launch: ${String(e)}]` }); resolve(""); return; }
    aiProc = ch;
    let out = "";
    ch.stdout.on("data", (d) => { const t = d.toString(); out += t; if (emit) send("ai:chunk", { text: t }); });
    ch.stderr.on("data", () => { /* many CLIs log progress to stderr; ignore */ });
    ch.on("close", () => { aiProc = null; resolve(out); });
    ch.on("error", (e) => { aiProc = null; if (emit) send("ai:chunk", { text: `\n[assistant error: ${e.message}]` }); resolve(""); });
    if (!usesPlaceholder) { try { ch.stdin.write(prompt); ch.stdin.end(); } catch { /* ignore */ } }
  });
}

async function scanSummary(type: string, value: string): Promise<string> {
  const runId = "ai-" + Date.now();
  if (type === "email") {
    const [sites, hb] = await Promise.all([runHolehe(runId, value), hibpLookup(value, config.apiKeys.hibp)]);
    const breaches = hb.breaches.map((b: any) => b.Title || b.Name).slice(0, 20);
    return `email ${value}: registered on ${sites.length} sites (${sites.slice(0, 15).join(", ") || "none"}); ${hb.breaches.length} breaches${breaches.length ? " (" + breaches.join(", ") + ")" : ""}.`;
  }
  const handles = type === "person"
    ? (() => { const [f = "", l = ""] = value.trim().split(/\s+/); const a = f.toLowerCase().replace(/[^a-z0-9]/g, ""); const b = l.toLowerCase().replace(/[^a-z0-9]/g, ""); return a && b ? [`${a}${b}`, `${a}.${b}`] : []; })()
    : [value];
  const found: string[] = [];
  for (const h of handles) {
    const hits = config.sherlock ? await runUsernameTool(runId, "sherlock", config.sherlock, [h, "--print-found", "--timeout", "20"]) : [];
    hits.forEach((x) => found.push(`${x.site} (${x.url})`));
  }
  const uniq = Array.from(new Set(found));
  return `${type} ${value}: ${uniq.length} accounts found${uniq.length ? ": " + uniq.slice(0, 25).join(", ") : ""}.`;
}

let aiProc: ChildProcessWithoutNullStreams | null = null;
let aiBusy = false;
ipcMain.handle("ai:status", async () => ({ premium: !!config.premium, configured: !!config.aiCommand.trim() }));
ipcMain.handle("ai:cancel", async () => { try { aiProc?.kill(); } catch { /* ignore */ } aiBusy = false; return { ok: true }; });
ipcMain.handle("ai:ask", async (_e, args: { message: string; context: string }) => {
  if (!config.premium) return { ok: false, error: "The assistant is a supporter feature." };
  if (!config.aiCommand.trim()) return { ok: false, error: "Set your AI CLI command in Settings first." };
  if (aiBusy) return { ok: false, error: "Assistant is busy." };
  aiBusy = true;
  try {
    let convo = `${AI_SYSTEM}\n\n=== CONTEXT (the user's current NoScoped findings) ===\n${args.context || "(none yet)"}\n\n=== USER ===\n${args.message}\n\n=== ASSISTANT ===\n`;
    for (let turn = 0; turn < 4; turn++) {
      const resp = await runAI(convo);
      if (!resp) break;
      const actions = Array.from(resp.matchAll(/^ACTION:\s*scan\s+(\w+)\s+(.+)$/gim)).map((m) => ({ type: m[1].toLowerCase(), value: m[2].trim() }));
      if (!actions.length) break;
      let toolBlock = "";
      for (const a of actions) {
        if (!["username", "email", "person"].includes(a.type)) { toolBlock += `\n[${a.type} not supported by the assistant yet]`; continue; }
        send("ai:action", { desc: `running ${a.type} scan: ${a.value}` });
        try { toolBlock += "\n" + (await scanSummary(a.type, a.value)); }
        catch (e) { toolBlock += `\n[scan failed: ${String(e)}]`; }
      }
      convo += resp + `\n\n=== TOOL RESULTS ===${toolBlock}\n\n=== ASSISTANT (continue) ===\n`;
    }
    send("ai:done", {});
    return { ok: true };
  } finally { aiBusy = false; }
});

// ---------------------------------------------------------------------------
// AI-drafted removal emails (premium). The assistant DRAFTS a request; the user
// reviews and explicitly approves each send. Nothing is ever sent autonomously.
// ---------------------------------------------------------------------------
ipcMain.handle("mail:draft", async (_e, args: { target: string; name: string; location: string; law: string; listingUrl: string; brokerCountry: string }) => {
  if (!config.premium) return { ok: false, error: "AI-drafted removals are a supporter feature." };
  if (!config.aiCommand.trim()) return { ok: false, error: "Set your AI CLI command in Settings first." };
  const prompt = `You are drafting a data-removal / erasure request email for a person auditing THEIR OWN exposure. Write a firm, polite, concise email.

Data broker / site: ${args.target}
The broker appears to be based in: ${args.brokerCountry || "unknown"}
Requester name: ${args.name || "[NAME]"}
Requester location: ${args.location || "[LOCATION]"}
Listing URL: ${args.listingUrl || "[LISTING URL]"}
Requester's legal basis: ${args.law || "general data-protection principles"}

Rules for choosing the legal footing:
- Cite the requester's legal basis above as the primary ground.
- If that law may not bind a broker based elsewhere, still assert it politely, but ALSO invoke the broker's OWN voluntary opt-out / privacy policy — that applies regardless of anyone's location and is the reliable fallback.
- Always explicitly request: confirmation of deletion, and that they do not sell/share the data.
- Do not fabricate URLs, statutes, or deadlines beyond what's standard for the cited law.

Return EXACTLY this format and nothing else:
SUBJECT: <one line>
BODY:
<the email body>`;
  const raw = await runAI(prompt, false);
  const subjM = raw.match(/SUBJECT:\s*(.+)/i);
  const bodyM = raw.match(/BODY:\s*([\s\S]+)/i);
  return {
    ok: true,
    subject: subjM ? subjM[1].trim() : `Data removal request — ${args.name || ""}`.trim(),
    body: bodyM ? bodyM[1].trim() : raw.trim(),
  };
});

ipcMain.handle("mail:send", async (_e, args: { to: string; subject: string; body: string }) => {
  if (!config.premium) return { ok: false, error: "Sending is a supporter feature." };
  if (!config.smtpHost || !config.smtpUser) return { ok: false, error: "Configure SMTP in Settings first." };
  if (!args.to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(args.to)) return { ok: false, error: "Enter a valid recipient email." };
  const pass = config.apiKeys.smtpPass || "";
  try {
    const transport = nodemailer.createTransport({
      host: config.smtpHost,
      port: parseInt(config.smtpPort || "465", 10),
      secure: !!config.smtpSecure,
      auth: pass ? { user: config.smtpUser, pass } : undefined,
    });
    const info = await transport.sendMail({
      from: config.smtpFrom || config.smtpUser,
      to: args.to,
      subject: args.subject,
      text: args.body,
    });
    return { ok: true, id: info.messageId };
  } catch (e: any) {
    return { ok: false, error: e?.message || "Send failed." };
  }
});

// ---------------------------------------------------------------------------
// Identities (premium, max 2 active) + exposure reports (HTML + PDF, optional
// scheduled email delivery). The 2-identity cap keeps one license from becoming
// an unlimited "audit anyone" service.
// ---------------------------------------------------------------------------
interface Identity { id: string; label: string; name: string; username: string; email: string; phone: string; domain: string; }
let identities: Identity[] = [];
function identitiesPath(): string { return path.join(app.getPath("userData"), "noscoped.identities.json"); }
function loadIdentities(): void { try { identities = JSON.parse(fs.readFileSync(identitiesPath(), "utf-8")); } catch { identities = []; } }
function saveIdentities(): void { try { fs.writeFileSync(identitiesPath(), JSON.stringify(identities, null, 2)); } catch { /* ignore */ } }

ipcMain.handle("identities:list", async () => identities);
ipcMain.handle("identities:add", async (_e, i: Partial<Identity>) => {
  if (!config.premium) return { ok: false, error: "Identities are a supporter feature." };
  if (identities.length >= 2) return { ok: false, error: "You can keep 2 active identities. Delete one to add another." };
  const idn: Identity = {
    id: newId(), label: String(i.label || i.name || i.username || i.email || "identity"),
    name: i.name || "", username: i.username || "", email: i.email || "", phone: i.phone || "", domain: i.domain || "",
  };
  identities.push(idn); saveIdentities();
  return { ok: true, identity: idn };
});
ipcMain.handle("identities:remove", async (_e, a: { id: string }) => {
  identities = identities.filter((x) => x.id !== a.id); saveIdentities(); return { ok: true };
});

function escH(s: string): string {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
}
function parsePhoneMain(raw: string, defaultCC: string): { cc: string; number: string } {
  const t = raw.trim(); const digits = t.replace(/\D/g, "");
  if (t.startsWith("+")) {
    const m = t.match(/^\+(\d{1,3})[\s.\-]+(.+)$/);
    if (m) return { cc: m[1], number: m[2].replace(/\D/g, "") };
    if (defaultCC && digits.startsWith(defaultCC)) return { cc: defaultCC, number: digits.slice(defaultCC.length) };
    return { cc: digits.slice(0, 2), number: digits.slice(2) };
  }
  if (defaultCC) return { cc: defaultCC, number: digits.replace(/^0+/, "") };
  return { cc: "", number: digits };
}

async function gatherExposure(idn: Identity): Promise<{ items: { type: string; value: string; rows: string[] }[]; score: number }> {
  const runId = "rep-" + Date.now();
  const items: { type: string; value: string; rows: string[] }[] = [];
  const scores: number[] = [];
  if (idn.username) {
    const a = config.sherlock ? await runUsernameTool(runId, "sherlock", config.sherlock, [idn.username, "--print-found", "--timeout", "20"]) : [];
    const b = config.maigret ? await runUsernameTool(runId, "maigret", config.maigret, [idn.username, "--timeout", "15", "--no-recursion"], config.spiderfootDir) : [];
    const urls = new Map<string, { site: string; url: string }>();
    [...a, ...b].forEach((h) => urls.set(h.url.replace(/\/$/, "").toLowerCase(), h));
    const list = Array.from(urls.values());
    scores.push(scoreFor("username", { accounts: list.length }));
    items.push({ type: "Username", value: idn.username, rows: list.length ? list.map((x) => `${x.site} — ${x.url}`) : ["No accounts confirmed."] });
  }
  if (idn.email) {
    const [sites, hb] = await Promise.all([runHolehe(runId, idn.email), hibpLookup(idn.email, config.apiKeys.hibp)]);
    scores.push(scoreFor("email", { sites: sites.length, breaches: hb.breaches.length }));
    items.push({ type: "Email", value: idn.email, rows: [
      `Registered on ${sites.length} sites: ${sites.join(", ") || "none detected"}`,
      `Breaches (${hb.breaches.length}): ${hb.breaches.map((x: any) => x.Title || x.Name).join(", ") || "none found"}`,
    ] });
  }
  if (idn.phone) {
    const { cc, number } = parsePhoneMain(idn.phone, config.defaultCountryCode || "");
    if (cc && number) {
      const sites = await runIgnorant(runId, cc, number);
      scores.push(scoreFor("username", { accounts: sites.length }));
      items.push({ type: "Phone", value: idn.phone, rows: [`Registered on ${sites.length} sites: ${sites.join(", ") || "none detected"}`] });
    }
  }
  return { items, score: scores.length ? Math.max(...scores) : 0 };
}

function buildReportHTML(idn: Identity, data: { items: { type: string; value: string; rows: string[] }[]; score: number }): string {
  const date = new Date().toISOString().slice(0, 16).replace("T", " ");
  const color = data.score >= 60 ? "#ff3b5c" : data.score >= 25 ? "#ffb300" : "#0a9d68";
  const sections = data.items.map((it) => `<section><h2>${escH(it.type)} &middot; ${escH(it.value)}</h2><ul>${it.rows.map((r) => `<li>${escH(r)}</li>`).join("")}</ul></section>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:-apple-system,Segoe UI,Roboto,Helvetica,sans-serif;color:#111;margin:40px;}
    .hdr{display:flex;align-items:center;gap:20px;border-bottom:2px solid #eee;padding-bottom:18px;}
    .ring{width:82px;height:82px;border-radius:50%;border:7px solid ${color};display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:700;color:${color};flex-shrink:0;}
    h1{margin:0;font-size:22px;} .sub{color:#666;font-size:12px;margin-top:4px;}
    h2{font-size:15px;margin:26px 0 8px;border-bottom:1px solid #eee;padding-bottom:6px;}
    ul{line-height:1.7;font-size:13px;color:#333;margin:0;padding-left:20px;} li{word-break:break-all;}
    .foot{margin-top:44px;color:#999;font-size:11px;border-top:1px solid #eee;padding-top:12px;line-height:1.5;}
  </style></head><body>
    <div class="hdr"><div class="ring">${data.score}</div><div><h1>Exposure Report</h1><div class="sub">${escH(idn.label)} &middot; generated ${date} &middot; NoScoped by willbe.dev</div></div></div>
    ${sections || "<p>No identifiers configured for this identity.</p>"}
    <div class="foot">A self-audit snapshot of publicly reachable data. Results may be incomplete or misattributed — verify before acting. Exposure score is 0–100; lower is better. NoScoped stores this locally only.</div>
  </body></html>`;
}

async function generateReport(idn: Identity): Promise<{ htmlPath: string; pdfPath: string; score: number }> {
  const data = await gatherExposure(idn);
  const html = buildReportHTML(idn, data);
  const dir = path.join(app.getPath("userData"), "reports");
  fs.mkdirSync(dir, { recursive: true });
  const safe = (idn.label || "identity").replace(/[^a-z0-9]+/gi, "_").slice(0, 40);
  const stamp = new Date().toISOString().slice(0, 10);
  const htmlPath = path.join(dir, `${safe}_${stamp}.html`);
  fs.writeFileSync(htmlPath, html, "utf-8");
  let pdfPath = "";
  try {
    const win = new BrowserWindow({ show: false, webPreferences: {} });
    await win.loadFile(htmlPath);
    const pdf = await win.webContents.printToPDF({ printBackground: true });
    pdfPath = path.join(dir, `${safe}_${stamp}.pdf`);
    fs.writeFileSync(pdfPath, pdf);
    win.destroy();
  } catch { /* PDF optional; HTML still produced */ }
  return { htmlPath, pdfPath, score: data.score };
}

let reportBusy = false;
ipcMain.handle("report:generate", async (_e, a: { id: string }) => {
  if (!config.premium) return { ok: false, error: "Reports are a supporter feature." };
  if (reportBusy) return { ok: false, error: "A report is already generating." };
  const idn = identities.find((x) => x.id === a.id);
  if (!idn) return { ok: false, error: "Identity not found." };
  reportBusy = true;
  try {
    const r = await generateReport(idn);
    await shell.openPath(r.pdfPath || r.htmlPath);
    return { ok: true, ...r };
  } finally { reportBusy = false; }
});
ipcMain.handle("report:schedule", async (_e, a: { enabled: boolean; intervalHours: string }) => {
  config = { ...config, reportEnabled: !!a.enabled, reportIntervalHours: a.intervalHours || "168" };
  saveNonSecret(config);
  return { ok: true, enabled: config.reportEnabled };
});
ipcMain.handle("report:status", async () => ({
  enabled: !!config.reportEnabled, intervalHours: config.reportIntervalHours,
  smtpReady: !!(config.smtpHost && config.smtpUser),
}));

async function runDueReport(): Promise<void> {
  if (!config.premium || !config.reportEnabled) return;
  if (!config.smtpHost || !config.smtpUser) return;
  if (reportBusy) return;
  const now = Date.now();
  const interval = parseInt(config.reportIntervalHours || "168", 10) * 3600_000;
  if (now - (config.reportLastRun || 0) < interval) return;
  reportBusy = true;
  try {
    const pass = config.apiKeys.smtpPass || "";
    const transport = nodemailer.createTransport({
      host: config.smtpHost, port: parseInt(config.smtpPort || "465", 10),
      secure: !!config.smtpSecure, auth: pass ? { user: config.smtpUser, pass } : undefined,
    });
    for (const idn of identities) {
      try {
        const r = await generateReport(idn);
        await transport.sendMail({
          from: config.smtpFrom || config.smtpUser,
          to: config.smtpFrom || config.smtpUser,
          subject: `NoScoped exposure report — ${idn.label}`,
          text: `Your scheduled exposure report for "${idn.label}" is attached. Exposure score: ${r.score}/100 (lower is better).\n\n— NoScoped`,
          attachments: r.pdfPath ? [{ path: r.pdfPath }] : [],
        });
        send("report:sent", { label: idn.label, score: r.score });
      } catch { /* per-identity failure is non-fatal */ }
    }
    config = { ...config, reportLastRun: now };
    saveNonSecret(config);
  } finally { reportBusy = false; }
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------
function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: "#050807",
    title: "NoScoped",
    icon: path.join(__dirname, "..", "assets", "noscope-logo-icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, "..", "public", "index.html"));
  mainWindow.on("closed", () => (mainWindow = null));
}

app.whenReady().then(() => {
  config.apiKeys = loadSecrets(); // decrypt vault now that the app is ready
  loadMonitors();
  loadIdentities();
  createWindow();
  revalidateLicense().catch(() => { /* offline grace */ });
  // Monitoring scheduler: check for due monitors shortly after launch, then hourly.
  setTimeout(() => runDueMonitors().catch(() => {}), 15_000);
  setInterval(() => runDueMonitors().catch(() => {}), 30 * 60_000);
  // Scheduled exposure-report email delivery (premium + SMTP).
  setTimeout(() => runDueReport().catch(() => {}), 45_000);
  setInterval(() => runDueReport().catch(() => {}), 60 * 60_000);
});
app.on("window-all-closed", () => {
  if (spiderfootServer) spiderfootServer.kill();
  if (process.platform !== "darwin") app.quit();
});
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
