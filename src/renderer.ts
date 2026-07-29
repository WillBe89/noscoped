// NoScoped renderer — no imports (compiles to a plain browser script).
// Talks to the main process through the `noscoped` bridge exposed in preload.

const api = (window as any).noscoped;

function $(sel: string): HTMLElement {
  const el = document.querySelector(sel);
  if (!el) throw new Error("missing element: " + sel);
  return el as HTMLElement;
}
function rid(): string {
  const a = Math.floor(performance.now()).toString(36);
  const b = Math.floor((performance.now() * 1000) % 1000).toString(36);
  return "r" + a + b;
}
function esc(s: string): string {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
}

let cachedConfig: any = {};

// Inline hacker-style icons (inherit color via currentColor).
const SVG = (inner: string) =>
  `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const ICO = {
  lock: SVG('<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'),
  shield: SVG('<path d="M12 2 4 5v6c0 5 3.5 8 8 10 4.5-2 8-5 8-10V5l-8-3Z"/><path d="M9 12l2 2 4-4"/>'),
  warn: SVG('<path d="M12 3 2 20h20L12 3Z"/><line x1="12" y1="9" x2="12" y2="14"/><line x1="12" y1="17.3" x2="12" y2="17.4"/>'),
};

// ---------------------------------------------------------------------------
// Input type detection → routing
// ---------------------------------------------------------------------------
type Kind = "email" | "username" | "domain" | "phone" | "ip";

function detectType(raw: string): Kind {
  const v = raw.trim();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return "email";
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(v)) return "ip";
  if (/^\+?[\d][\d\s\-()]{6,}$/.test(v)) return "phone";
  if (/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(v) && !v.includes(" ") && /[a-z]{2,}$/i.test(v)) return "domain";
  return "username";
}

const ROUTES: Record<Kind, { label: string; tools: string[]; usesPaid: boolean }> = {
  email: { label: "email address", tools: ["holehe (free)", "HIBP (key)"], usesPaid: true },
  username: { label: "username", tools: ["Sherlock (free)", "Maigret (free)"], usesPaid: false },
  domain: { label: "domain", tools: ["theHarvester (free)", "SpiderFoot"], usesPaid: true },
  phone: { label: "phone number", tools: ["ignorant (free)", "SpiderFoot"], usesPaid: false },
  ip: { label: "IP address", tools: ["SpiderFoot passive"], usesPaid: true },
};

// Split a phone string into ignorant's (country code, national number).
function parsePhone(raw: string, defaultCC: string): { cc: string; number: string } {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    const m = trimmed.match(/^\+(\d{1,3})[\s.\-]+(.+)$/);
    if (m) return { cc: m[1], number: m[2].replace(/\D/g, "") };
    if (defaultCC && digits.startsWith(defaultCC)) return { cc: defaultCC, number: digits.slice(defaultCC.length) };
    return { cc: digits.slice(0, 2), number: digits.slice(2) };
  }
  if (defaultCC) return { cc: defaultCC, number: digits.replace(/^0+/, "") };
  return { cc: "", number: digits };
}

function hasPaidKeys(): boolean {
  const k = cachedConfig.apiKeys || {};
  return Object.values(k).some((v) => typeof v === "string" && v.trim().length > 0);
}

// ---------------------------------------------------------------------------
// Boot helpers: terms, tabs, tooltips, external links
// ---------------------------------------------------------------------------
async function initTerms(): Promise<void> {
  const overlay = $("#terms");
  if (cachedConfig.acceptedTerms) { overlay.classList.add("hidden"); return; }
  overlay.classList.remove("hidden");
  const agree = $("#terms-agree") as HTMLInputElement;
  const cont = $("#terms-continue") as HTMLButtonElement;
  agree.addEventListener("change", () => (cont.disabled = !agree.checked));
  cont.addEventListener("click", async () => {
    cachedConfig = await api.setConfig({ acceptedTerms: true });
    overlay.classList.add("hidden");
    await maybeShowInstaller();
  });
}

// First-run engine installer overlay
async function maybeShowInstaller(): Promise<void> {
  let status: any;
  try { status = await api.installStatus(); } catch { return; }
  if (status.installed) return;
  const overlay = $("#installer");
  overlay.classList.remove("hidden");
  const runBtn = $("#inst-run") as HTMLButtonElement;
  if (!status.python) {
    $("#inst-nopy").classList.remove("hidden");
    runBtn.disabled = true;
  }
}
function initInstaller(): void {
  const runBtn = $("#inst-run") as HTMLButtonElement;
  const skipBtn = $("#inst-skip") as HTMLButtonElement;
  const doneBtn = $("#inst-done") as HTMLButtonElement;
  const bar = $("#inst-bar");
  const step = $("#inst-step");
  const log = $("#inst-log");

  api.on("install:log", (p: any) => { log.textContent += p.line + "\n"; log.scrollTop = log.scrollHeight; });
  api.on("install:progress", (p: any) => {
    bar.style.width = Math.round((p.done / p.total) * 100) + "%";
    step.textContent = `installed ${p.label} (${p.done}/${p.total})`;
  });
  api.on("install:done", async (p: any) => {
    if (p.needPython) { $("#inst-nopy").classList.remove("hidden"); runBtn.disabled = false; runBtn.textContent = "INSTALL ENGINES"; return; }
    cachedConfig = await api.getConfig();
    if (p.ok) { step.textContent = "all engines installed ✓"; bar.style.width = "100%"; }
    else { step.textContent = `finished with issues — missing: ${(p.missing || []).join(", ")}. You can set paths in Settings.`; }
    runBtn.classList.add("hidden");
    skipBtn.classList.add("hidden");
    doneBtn.classList.remove("hidden");
  });

  runBtn.addEventListener("click", () => {
    $("#inst-intro").classList.add("hidden");
    $("#inst-progress").classList.remove("hidden");
    runBtn.disabled = true;
    runBtn.textContent = "installing…";
    api.installRun();
  });
  skipBtn.addEventListener("click", () => { $("#installer").classList.add("hidden"); gotoTab("settings"); });
  doneBtn.addEventListener("click", () => { $("#installer").classList.add("hidden"); ($("#q-input") as HTMLInputElement).dispatchEvent(new Event("input")); });
}

function gotoTab(name: string): void {
  document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
  document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
  const btn = document.querySelector(`.tab[data-tab="${name}"]`);
  btn?.classList.add("active");
  $(`.panel[data-panel="${name}"]`).classList.add("active");
}
function initTabs(): void {
  document.querySelectorAll(".tab").forEach((btn) =>
    btn.addEventListener("click", () => gotoTab((btn as HTMLElement).dataset.tab!))
  );
  document.body.addEventListener("click", (e) => {
    const link = (e.target as HTMLElement).closest("[data-tab-link]") as HTMLElement | null;
    if (link) { e.preventDefault(); gotoTab(link.dataset.tabLink!); }
  });
}

function initTooltips(): void {
  const tip = $("#tooltip");
  document.body.addEventListener("mouseover", (e) => {
    const t = e.target as HTMLElement;
    if (t.classList && t.classList.contains("ttip")) {
      tip.textContent = t.dataset.tip || "";
      tip.classList.remove("hidden");
      const r = t.getBoundingClientRect();
      tip.style.left = Math.min(r.left, window.innerWidth - 340) + "px";
      tip.style.top = r.bottom + 8 + "px";
    }
  });
  document.body.addEventListener("mouseout", (e) => {
    if ((e.target as HTMLElement).classList?.contains("ttip")) tip.classList.add("hidden");
  });
}

function initExternalLinks(): void {
  document.body.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest("a[data-ext]") as HTMLElement | null;
    if (a) { e.preventDefault(); api.openExternal(a.dataset.ext); }
  });
}

// ---------------------------------------------------------------------------
// Smart search
// ---------------------------------------------------------------------------
let currentRun = "";
function log(line: string): void {
  const el = $("#q-log");
  el.textContent += line + "\n";
  el.scrollTop = el.scrollHeight;
}
function setRunning(on: boolean): void {
  $("#q-run").classList.toggle("hidden", on);
  $("#q-cancel").classList.toggle("hidden", !on);
  $("#q-spinner").classList.toggle("hidden", !on);
}

// Reusable opt-in "deep scan" (SpiderFoot passive) button appended to results.
function appendDeepScan(out: HTMLElement, value: string): void {
  const wrap = document.createElement("div");
  wrap.innerHTML = `<button class="btn" id="deep-btn">＋ DEEP SCAN (SpiderFoot — slower, correlates socials/names/aliases)</button>`;
  out.appendChild(wrap);
  const btn = wrap.querySelector("#deep-btn") as HTMLButtonElement;
  btn.addEventListener("click", async () => {
    btn.textContent = "running SpiderFoot passive scan… (can take minutes)";
    btn.disabled = true;
    $("#q-spinner").classList.remove("hidden");
    const events: any[] = await api.spiderfootEmail(currentRun, value);
    $("#q-spinner").classList.add("hidden");
    const groups: Record<string, Set<string>> = {};
    for (const ev of events || []) {
      const type = ev.type || ev[3] || "DATA";
      const data = ev.data || ev[1] || "";
      (groups[type] = groups[type] || new Set()).add(String(data));
    }
    const body = Object.keys(groups).length
      ? Object.entries(groups).map(([t, set]) => `<div class="breach"><h3>${esc(t)}</h3><div class="meta">${Array.from(set).map((v) => esc(v)).join("<br/>")}</div></div>`).join("")
      : `<p class="hint pad">No additional passive findings (add API keys for deeper sources).</p>`;
    wrap.innerHTML = section("Deep scan", "SpiderFoot passive", body);
  });
}
function section(title: string, sub: string, body: string): string {
  return `<div class="section"><div class="section-h">${esc(title)}<span class="section-sub">${esc(sub)}</span></div>${body}</div>`;
}

// ---------------------------------------------------------------------------
// Per-type exposure remediation advice
// ---------------------------------------------------------------------------
const ADVICE: Record<Kind, { intro: string; steps: string[] }> = {
  email: {
    intro: "An exposed email is the master key attackers try first. Priorities:",
    steps: [
      "Change the password on <em>every</em> breached site — and never reuse that password anywhere else.",
      "Assume any password in a 'Collection', 'combolist' or 'naz.api'-style breach is public. Rotate it everywhere it was ever used.",
      "Turn on 2FA everywhere — prefer an authenticator app or passkey over SMS.",
      "Use a password manager so each site gets a unique, strong password.",
      "Expect targeted phishing that name-drops these exact services — verify senders before clicking.",
      "For future sign-ups, consider an email alias/masking service so one leak doesn't expose your main address.",
    ],
  },
  username: {
    intro: "A reused handle lets people link your accounts together. To shrink that:",
    steps: [
      "Audit each account's privacy settings; lock down or delete dormant ones you no longer use.",
      "Don't share one handle between sensitive and public personas — separate them.",
      "Strip real name, location, birth date and workplace from public profiles.",
      "Search your handle yourself now and then to see what's linkable.",
    ],
  },
  phone: {
    intro: "A leaked number enables SIM-swaps and smishing. Protect it:",
    steps: [
      "Set a SIM-swap / port-out PIN with your mobile carrier.",
      "Move 2FA off SMS to an authenticator app or passkey wherever possible.",
      "Use a secondary/VoIP number for public sign-ups, not your primary line.",
      "Be alert to SMS phishing (smishing) that references the services found above.",
    ],
  },
  domain: {
    intro: "Exposed domain data maps your attack surface. Harden it:",
    steps: [
      "Enable WHOIS privacy/redaction at your registrar so your personal details aren't public.",
      "Turn on registrar transfer lock and DNSSEC.",
      "Review the subdomains/hosts found — close, firewall, or add auth to anything not meant to be public.",
      "Make sure staging/admin hosts aren't publicly indexed; put them behind authentication or a VPN.",
      "Configure SPF, DKIM and DMARC so your domain can't be spoofed in phishing.",
    ],
  },
  ip: {
    intro: "A public IP is usually your home/office edge — defend it at the network level:",
    steps: [
      "Confirm your router firewall is on; disable UPnP if you don't need it.",
      "Remove unused port-forwards; never expose RDP, SSH or cameras directly — put them behind a VPN.",
      "Change default router admin credentials and keep firmware updated.",
      "Use a VPN to mask your IP for sensitive activity.",
      "Check the IP isn't on spam/abuse blocklists — that can indicate a compromised device on your network.",
    ],
  },
};

// severity == number of exposures found, used to nudge urgency (0 == clean)
function appendAdvice(out: HTMLElement, kind: Kind, severity: number): void {
  const a = ADVICE[kind];
  const steps = a.steps.map((s) => `<li>${s}</li>`).join("");
  const wrap = document.createElement("div");

  if (severity === 0) {
    // Nothing personal/identifiable surfaced — reassure, then offer preventive tips.
    wrap.innerHTML = `<div class="clean-banner">✓ Nothing personal or identifiable surfaced for this ${esc(ROUTES[kind].label)}. That's a good sign — whatever you're doing to keep this locked down is working. Keep it up.</div>
    <details class="advice">
      <summary>${ICO.shield} Preventive tips to stay this clean</summary>
      <div class="advice-body"><p class="advice-intro">${esc(a.intro)}</p><ul class="advice-steps">${steps}</ul>
      <p class="hint">General guidance, not a substitute for professional security advice. Full write-up in the repo's <a data-ext="https://github.com/WillBe89/noscoped/blob/main/docs/EXPOSURE_GUIDE.md">Exposure Guide</a>.</p></div>
    </details>`;
    out.appendChild(wrap);
    return;
  }

  const urgent =
    severity >= 5
      ? `<div class="notice inline"><span>◆</span><div><strong>${severity} exposures found.</strong> Prioritise a full password/2FA sweep today — start with anything financial or with your primary email.</div></div>`
      : "";
  wrap.innerHTML = `<details class="advice" ${severity >= 5 ? "open" : ""}>
    <summary>${ICO.shield} How to reduce this exposure</summary>
    <div class="advice-body">${urgent}<p class="advice-intro">${esc(a.intro)}</p><ul class="advice-steps">${steps}</ul>
    <p class="hint">General guidance, not a substitute for professional security advice. Full write-up in the repo's <a data-ext="https://github.com/WillBe89/noscoped/blob/main/docs/EXPOSURE_GUIDE.md">Exposure Guide</a>.</p></div>
  </details>`;
  out.appendChild(wrap);
}

function initSmartSearch(): void {
  const input = $("#q-input") as HTMLInputElement;
  const chip = $("#q-type");
  const route = $("#q-route");
  const limited = $("#q-limited");

  const preview = () => {
    const v = input.value.trim();
    if (!v) { chip.classList.add("hidden"); route.classList.add("hidden"); limited.classList.add("hidden"); return; }
    const kind = detectType(v);
    const r = ROUTES[kind];
    chip.textContent = r.label;
    chip.className = `type-chip kind-${kind}`;
    route.textContent = `→ routing to: ${r.tools.join("  ·  ")}`;
    route.classList.remove("hidden");
    limited.classList.toggle("hidden", !(r.usesPaid && !hasPaidKeys()));
  };
  input.addEventListener("input", preview);

  $("#q-run").addEventListener("click", () => runSearch(input.value.trim()));
  input.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") runSearch(input.value.trim()); });
  $("#q-cancel").addEventListener("click", async () => {
    if (currentRun) await api.cancel(currentRun);
    currentRun = "";
    setRunning(false);
    log(">>> cancelled");
  });

  // shared streaming log
  api.on("search:log", (p: any) => { if (p.runId === currentRun) log(`[${p.tool}] ${p.line}`); });
  api.on("search:tooldone", (p: any) => { if (p.runId === currentRun) log(`>>> ${p.tool} finished — ${p.count} hit(s)`); });
  api.on("email:log", (p: any) => { if (p.runId === currentRun) log(`[deep] ${p.line}`); });
}

async function runSearch(value: string): Promise<void> {
  if (!value) return;
  const kind = detectType(value);
  currentRun = rid();
  const out = $("#q-results");
  const count = $("#q-count");
  count.textContent = "0";
  $("#q-log").textContent = `>>> detected ${ROUTES[kind].label}: "${value}"\n>>> routing to ${ROUTES[kind].tools.join(" + ")}\n`;
  out.innerHTML = `<p class="hint pad">Running…</p>`;
  setRunning(true);

  try {
    if (kind === "username") await searchUsername(value);
    else if (kind === "email") await searchEmail(value);
    else if (kind === "phone") await searchPhone(value);
    else if (kind === "domain") await searchDomain(value);
    else await searchSpiderfoot(value, kind);
  } catch (e) {
    log("!!! " + String(e));
  }
  setRunning(false);
}

// --- username: Sherlock + Maigret, streamed live ---
async function searchUsername(username: string): Promise<void> {
  const out = $("#q-results");
  const count = $("#q-count");
  out.innerHTML = `<div class="section"><div class="section-h">Accounts found<span class="section-sub">Sherlock + Maigret</span></div>
    <table id="acct-table"><thead><tr><th>Site</th><th>URL</th><th>Found by</th></tr></thead><tbody></tbody></table></div>`;
  const tbody = out.querySelector("#acct-table tbody") as HTMLElement;
  const rows: Record<string, HTMLElement> = {};

  const hitHandler = (p: any) => {
    if (p.runId !== currentRun) return;
    const key = p.url.replace(/\/$/, "").toLowerCase();
    if (rows[key]) {
      const cell = rows[key].querySelector(".found-cell") as HTMLElement;
      if (!cell.innerHTML.includes(p.tool)) cell.innerHTML += `<span class="tool-badge both">${p.tool}</span>`;
    } else {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${esc(p.site)}</td><td><a data-ext="${esc(p.url)}">${esc(p.url)}</a></td><td class="found-cell"><span class="tool-badge">${p.tool}</span></td>`;
      tbody.appendChild(tr);
      rows[key] = tr;
      count.textContent = String(Object.keys(rows).length);
    }
  };
  api.on("search:hit", hitHandler);

  const tools: string[] = [];
  if (($("#q-input") as HTMLInputElement) && true) { tools.push("sherlock", "maigret"); }
  const merged = await api.searchUsername(currentRun, username, tools);
  count.textContent = String(merged.length || Object.keys(rows).length);
  if (!Object.keys(rows).length) out.innerHTML = `<p class="verdict clean pad">No accounts confirmed for "${esc(username)}". Note: sites like Reddit block automated checks and won't appear here.</p>`;
  appendAdvice(out, "username", Object.keys(rows).length);
  log(">>> search complete");
}

// --- email: holehe (free) + HIBP (key), with optional deep scan ---
async function searchEmail(email: string): Promise<void> {
  const out = $("#q-results");
  const count = $("#q-count");
  out.innerHTML = "";
  let total = 0;

  // holehe (free)
  const holeheBox = document.createElement("div");
  holeheBox.innerHTML = section("Registered accounts", "holehe · no key needed", `<p class="hint pad">checking…</p>`);
  out.appendChild(holeheBox);
  const sites: string[] = await api.holehe(currentRun, email);
  total += sites.length;
  holeheBox.innerHTML = section(
    "Registered accounts",
    `holehe · ${sites.length} found`,
    sites.length
      ? `<div class="chips">${sites.map((s) => `<span class="site-chip">${esc(s)}</span>`).join("")}</div>`
      : `<p class="hint pad">No accounts detected (or all sites rate-limited).</p>`
  );

  // HIBP (key)
  const hibpBox = document.createElement("div");
  out.appendChild(hibpBox);
  const res = await api.hibp(email);
  if (res.error) {
    hibpBox.innerHTML = section("Breaches", "HaveIBeenPwned", `<div class="notice inline"><span>◆</span><div>${esc(res.error)} Add a key in <a data-tab-link="settings">Settings</a> for authoritative breach data, or check <a data-ext="https://haveibeenpwned.com">haveibeenpwned.com</a> directly.</div></div>`);
  } else if (!res.breaches.length) {
    hibpBox.innerHTML = section("Breaches", "HaveIBeenPwned", `<p class="verdict clean pad">✓ No breaches found for this address.</p>`);
  } else {
    total += res.breaches.length;
    const cards = res.breaches.map((b: any) => {
      const classes = (b.DataClasses || []).map((c: string) => `<span>${esc(c)}</span>`).join("");
      return `<div class="breach"><h3>${esc(b.Title || b.Name)}</h3><div class="meta">${esc(b.BreachDate || "")} · ${(b.PwnCount || 0).toLocaleString()} accounts</div><div class="classes">${classes}</div></div>`;
    }).join("");
    hibpBox.innerHTML = section("Breaches", `HaveIBeenPwned · ${res.breaches.length}`, `<p class="verdict exposed pad">${ICO.warn} Found in ${res.breaches.length} breach(es)</p>${cards}`);
  }

  // deep scan opt-in
  appendDeepScan(out, email);
  appendAdvice(out, "email", total);

  count.textContent = String(total);
  log(">>> search complete");
}

// --- phone: ignorant (free) + optional deep scan ---
async function searchPhone(raw: string): Promise<void> {
  const out = $("#q-results");
  out.innerHTML = "";
  const { cc, number } = parsePhone(raw, cachedConfig.defaultCountryCode || "");
  if (!cc) {
    out.innerHTML = section("Phone", "ignorant", `<div class="notice inline"><span>◆</span><div>Couldn't determine the country code. Prefix the number with <code>+CC</code> (e.g. <code>+61 400123456</code>) or set a default country code in <a data-tab-link="settings">Settings</a>.</div></div>`);
    appendDeepScan(out, raw);
    appendAdvice(out, "phone", 0);
    log(">>> need country code for ignorant");
    return;
  }
  log(`>>> ignorant: +${cc} ${number}`);
  const box = document.createElement("div");
  box.innerHTML = section("Registered accounts", "ignorant · no key needed", `<p class="hint pad">checking…</p>`);
  out.appendChild(box);
  const sites: string[] = await api.ignorant(currentRun, cc, number);
  box.innerHTML = section(
    "Registered accounts",
    `ignorant · +${esc(cc)} ${esc(number)} · ${sites.length} found`,
    sites.length
      ? `<div class="chips">${sites.map((s) => `<span class="site-chip">${esc(s)}</span>`).join("")}</div>`
      : `<p class="hint pad">No accounts detected for this number (or sites rate-limited).</p>`
  );
  appendDeepScan(out, raw);
  appendAdvice(out, "phone", sites.length);
  $("#q-count").textContent = String(sites.length);
  log(">>> search complete");
}

// --- domain: theHarvester (free sources) + optional deep scan ---
async function searchDomain(domain: string): Promise<void> {
  const out = $("#q-results");
  out.innerHTML = section("Domain footprint", "theHarvester", `<p class="hint pad">Enumerating subdomains, hosts and emails… free sources can take a minute.</p>`);
  const res: { hosts: string[]; emails: string[]; ips: string[] } = await api.theharvester(currentRun, domain);
  const total = (res.hosts?.length || 0) + (res.emails?.length || 0) + (res.ips?.length || 0);
  let html = "";
  const listSection = (title: string, sub: string, items: string[]) =>
    items && items.length
      ? section(title, `${sub} · ${items.length}`, `<div class="chips">${items.map((s) => `<span class="site-chip">${esc(s)}</span>`).join("")}</div>`)
      : "";
  html += listSection("Hosts / subdomains", "theHarvester", res.hosts);
  html += listSection("Emails", "theHarvester", res.emails);
  html += listSection("IP addresses", "theHarvester", res.ips);
  if (!total) html = section("Domain footprint", "theHarvester", `<p class="hint pad">No public records from free sources. Domains yield much more with API keys (Shodan, SecurityTrails, etc.) — add them in Settings, or use the deep scan below.</p>`);
  out.innerHTML = html;
  appendDeepScan(out, domain);
  appendAdvice(out, "domain", total);
  $("#q-count").textContent = String(total);
  log(">>> search complete");
}

// --- domain / phone / ip: SpiderFoot passive ---
async function searchSpiderfoot(value: string, kind: Kind): Promise<void> {
  const out = $("#q-results");
  out.innerHTML = section(ROUTES[kind].label, "SpiderFoot passive", `<p class="hint pad">Scanning ${esc(value)}… passive scans can take a couple of minutes.</p>`);
  const events: any[] = await api.spiderfootEmail(currentRun, value); // generic passive target
  const groups: Record<string, Set<string>> = {};
  for (const ev of events || []) {
    const type = ev.type || ev[3] || "DATA";
    const data = ev.data || ev[1] || "";
    (groups[type] = groups[type] || new Set()).add(String(data));
  }
  const body = Object.keys(groups).length
    ? Object.entries(groups).map(([t, set]) => `<div class="breach"><h3>${esc(t)}</h3><div class="meta">${Array.from(set).map((v) => esc(v)).join("<br/>")}</div></div>`).join("")
    : `<p class="hint pad">No passive findings. Domains/phones/IPs benefit most from API keys — add them in Settings.</p>`;
  out.innerHTML = section(ROUTES[kind].label, "SpiderFoot passive", body);
  appendAdvice(out, kind, Object.keys(groups).length);
  $("#q-count").textContent = String(Object.keys(groups).length);
  log(">>> search complete");
}

// ---------------------------------------------------------------------------
// SpiderFoot launcher
// ---------------------------------------------------------------------------
function initSpiderfoot(): void {
  const status = $("#sf-status");
  ($("#sf-start") as HTMLButtonElement).addEventListener("click", async () => {
    status.textContent = "starting…";
    const r = await api.spiderfootStart();
    if (r.ok) { status.textContent = "running · 127.0.0.1:5001"; status.classList.remove("off"); status.classList.add("on"); }
  });
  ($("#sf-open") as HTMLButtonElement).addEventListener("click", () => api.spiderfootOpen());
  ($("#sf-stop") as HTMLButtonElement).addEventListener("click", async () => {
    await api.spiderfootStop();
    status.textContent = "stopped"; status.classList.add("off"); status.classList.remove("on");
  });
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
async function initSettings(): Promise<void> {
  const c = cachedConfig;
  // vault status banner
  try {
    const v = await api.vaultStatus();
    const banner = $("#vault-banner");
    if (v.available) {
      banner.innerHTML = `${ICO.lock} Keys encrypted at rest via ${esc(v.backend)}. They never leave this machine except to the provider you query.`;
      banner.classList.add("ok");
    } else {
      banner.innerHTML = `${ICO.warn} OS keychain unavailable — keys are stored locally with restricted file permissions but not OS-encrypted. Add keys at your discretion.`;
      banner.classList.add("warn");
    }
  } catch { /* leave default */ }

  ($("#s-sherlock") as HTMLInputElement).value = c.sherlock || "";
  ($("#s-maigret") as HTMLInputElement).value = c.maigret || "";
  ($("#s-holehe") as HTMLInputElement).value = c.holehe || "";
  ($("#s-ignorant") as HTMLInputElement).value = c.ignorant || "";
  ($("#s-theharvester") as HTMLInputElement).value = c.theharvester || "";
  ($("#s-cc") as HTMLInputElement).value = c.defaultCountryCode || "";
  ($("#s-sfdir") as HTMLInputElement).value = c.spiderfootDir || "";
  ($("#s-sfpy") as HTMLInputElement).value = c.spiderfootPython || "";
  ($("#s-hibp") as HTMLInputElement).value = (c.apiKeys && c.apiKeys.hibp) || "";
  ($("#s-aicmd") as HTMLInputElement).value = c.aiCommand || "";
  ($("#s-lscheckout") as HTMLInputElement).value = c.lsCheckoutUrl || "";
  ($("#s-lspid") as HTMLInputElement).value = c.lsProductId || "";
  ($("#s-lsprice") as HTMLInputElement).value = c.lsPriceLabel || "";
  ($("#s-smtphost") as HTMLInputElement).value = c.smtpHost || "";
  ($("#s-smtpport") as HTMLInputElement).value = c.smtpPort || "465";
  ($("#s-smtpsecure") as HTMLInputElement).checked = c.smtpSecure !== false;
  ($("#s-smtpuser") as HTMLInputElement).value = c.smtpUser || "";
  ($("#s-smtppass") as HTMLInputElement).value = (c.apiKeys && c.apiKeys.smtpPass) || "";
  ($("#s-smtpfrom") as HTMLInputElement).value = c.smtpFrom || "";

  // One save routine — every SAVE button (each section has its own) calls it,
  // so it doesn't matter which one you press; all fields are saved together.
  const saveSettings = async (): Promise<void> => {
    cachedConfig = await api.setConfig({
      aiCommand: ($("#s-aicmd") as HTMLInputElement).value.trim(),
      lsCheckoutUrl: ($("#s-lscheckout") as HTMLInputElement).value.trim(),
      lsProductId: ($("#s-lspid") as HTMLInputElement).value.replace(/\D/g, ""),
      lsPriceLabel: ($("#s-lsprice") as HTMLInputElement).value.trim(),
      sherlock: ($("#s-sherlock") as HTMLInputElement).value.trim(),
      maigret: ($("#s-maigret") as HTMLInputElement).value.trim(),
      holehe: ($("#s-holehe") as HTMLInputElement).value.trim(),
      ignorant: ($("#s-ignorant") as HTMLInputElement).value.trim(),
      theharvester: ($("#s-theharvester") as HTMLInputElement).value.trim(),
      defaultCountryCode: ($("#s-cc") as HTMLInputElement).value.replace(/\D/g, ""),
      spiderfootDir: ($("#s-sfdir") as HTMLInputElement).value.trim(),
      spiderfootPython: ($("#s-sfpy") as HTMLInputElement).value.trim(),
      smtpHost: ($("#s-smtphost") as HTMLInputElement).value.trim(),
      smtpPort: ($("#s-smtpport") as HTMLInputElement).value.replace(/\D/g, "") || "465",
      smtpSecure: ($("#s-smtpsecure") as HTMLInputElement).checked,
      smtpUser: ($("#s-smtpuser") as HTMLInputElement).value.trim(),
      smtpFrom: ($("#s-smtpfrom") as HTMLInputElement).value.trim(),
      apiKeys: {
        hibp: ($("#s-hibp") as HTMLInputElement).value.trim(),
        smtpPass: ($("#s-smtppass") as HTMLInputElement).value,
      },
    });
    ($("#q-input") as HTMLInputElement).dispatchEvent(new Event("input"));
    refreshAssistant();
    wireBuyButton();
    refreshMail();
  };
  document.querySelectorAll(".savebtn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      (btn as HTMLButtonElement).disabled = true;
      await saveSettings();
      (btn as HTMLButtonElement).disabled = false;
      const mark = btn.parentElement?.querySelector(".savemark") as HTMLElement | null;
      if (mark) { mark.classList.remove("hidden"); setTimeout(() => mark.classList.add("hidden"), 1600); }
    });
  });

  ($("#s-export") as HTMLButtonElement).addEventListener("click", async () => {
    const msg = $("#s-transfer-msg");
    msg.textContent = "";
    const pass = ($("#s-transfer-pass") as HTMLInputElement).value;
    const r = await api.settingsExport(pass);
    if (r.ok) msg.textContent = "exported (encrypted) ✓ — remember your passphrase";
    else if (!r.canceled) msg.textContent = "✗ " + (r.error || "export failed");
  });
  ($("#s-import") as HTMLButtonElement).addEventListener("click", async () => {
    const msg = $("#s-transfer-msg");
    msg.textContent = "";
    const pass = ($("#s-transfer-pass") as HTMLInputElement).value;
    const r = await api.settingsImport(pass);
    if (r.ok) {
      msg.textContent = r.premium ? "imported ✓ — reloading…" : "imported ✓" + (r.licenseError ? " · " + r.licenseError : "") + " — reloading…";
      setTimeout(() => window.location.reload(), 900);
    } else if (!r.canceled) {
      msg.textContent = "✗ " + (r.error || "import failed");
    }
  });

  ($("#s-lstestbtn") as HTMLButtonElement).addEventListener("click", async () => {
    const key = ($("#s-lstest") as HTMLInputElement).value.trim();
    const out = $("#s-lstestout");
    if (!key) { out.textContent = "Paste a key to test."; return; }
    out.textContent = "checking…";
    const r = await api.licenseTest(key);
    if (!r.ok) { out.textContent = "✗ " + (r.error || "test failed"); return; }
    if (!r.valid) { out.textContent = `✗ not valid (status: ${r.status || "unknown"})`; return; }
    const usage = r.activationLimit != null ? ` · activations ${r.activationUsage}/${r.activationLimit}` : "";
    out.textContent = `✓ valid · product ${r.productId} (${r.productName})${usage}`;
    const pid = $("#s-lspid") as HTMLInputElement;
    if (!pid.value && r.productId) { pid.value = r.productId; out.textContent += " · product ID filled in above — Save to lock unlocks to it."; }
  });
}

// ---------------------------------------------------------------------------
// Person search (name + location) — builds rudimentary public searches the
// user reviews themselves. Nothing is scraped or stored; human stays in loop.
// ---------------------------------------------------------------------------
function enc(s: string): string {
  return encodeURIComponent(s);
}
function engineURL(engine: string, q: string): string {
  const e = enc(q);
  if (engine === "bing") return `https://www.bing.com/search?q=${e}`;
  if (engine === "ddg") return `https://duckduckgo.com/?q=${e}`;
  if (engine === "gimg") return `https://www.google.com/search?tbm=isch&q=${e}`;
  return `https://www.google.com/search?q=${e}`;
}

function buildPersonQueries(first: string, last: string, country: string, state: string) {
  const name = `"${first} ${last}"`;
  const loc = [state, country].filter(Boolean).join(" ");
  const lq = loc ? ` ${loc}` : "";
  return [
    { title: "General web", desc: "Your name across the open web", q: [
      { label: "Google", url: engineURL("google", `${name}${lq}`) },
      { label: "Bing", url: engineURL("bing", `${name}${lq}`) },
      { label: "DuckDuckGo", url: engineURL("ddg", `${name}${lq}`) },
    ]},
    { title: "People-search & data brokers", desc: "Sites that publish address, phone, age, relatives", q: [
      { label: "Find broker listings", url: engineURL("google", `${name}${lq} (site:spokeo.com OR site:whitepages.com OR site:beenverified.com OR site:mylife.com OR site:radaris.com OR site:thatsthem.com OR site:fastpeoplesearch.com OR site:truepeoplesearch.com)`) },
    ]},
    { title: "Social media", desc: "Profiles and public mentions", q: [
      { label: "Find social profiles", url: engineURL("google", `${name}${lq} (site:linkedin.com OR site:facebook.com OR site:instagram.com OR site:x.com OR site:tiktok.com OR site:youtube.com)`) },
    ]},
    { title: "Images", desc: "Photos tied to your name", q: [
      { label: "Google Images", url: engineURL("gimg", `${name}${lq}`) },
    ]},
    { title: "Documents & pastes", desc: "Your name inside files, paste sites, leaks", q: [
      { label: "Documents (pdf/xls/doc)", url: engineURL("google", `${name}${lq} (filetype:pdf OR filetype:xls OR filetype:xlsx OR filetype:docx)`) },
      { label: "Paste sites", url: engineURL("google", `${name} (site:pastebin.com OR site:justpaste.it OR site:controlc.com)`) },
    ]},
  ];
}

// Derive the handles people commonly build from their real name.
function nameHandles(first: string, last: string): string[] {
  const f = first.toLowerCase().replace(/[^a-z0-9]/g, "");
  const l = last.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!f || !l) return [];
  return Array.from(new Set(
    [`${f}${l}`, `${f}.${l}`, `${f}_${l}`, `${f}${l.charAt(0)}`, `${f.charAt(0)}${l}`, `${f}-${l}`].filter((h) => h.length > 2)
  ));
}

// Run the real username engines (Sherlock + Maigret) on a name-derived handle,
// by dropping into single-detail mode. This is the "Maigret-tier" surfacing.
function triggerSingle(value: string): void {
  ($("#mode-single") as HTMLElement).click();
  const input = $("#q-input") as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event("input"));
  ($("#q-run") as HTMLButtonElement).click();
}

function runPersonSearch(): void {
  const first = ($("#p-first") as HTMLInputElement).value.trim();
  const last = ($("#p-last") as HTMLInputElement).value.trim();
  const country = ($("#p-country") as HTMLInputElement).value.trim();
  const state = ($("#p-state") as HTMLInputElement).value.trim();
  const out = $("#q-results");
  if (!first || !last) {
    out.innerHTML = `<div class="notice inline" style="margin:14px"><span>◆</span><div>Enter at least a first and last name.</div></div>`;
    return;
  }
  // pre-fill the Removal tab with the same identity
  ($("#r-name") as HTMLInputElement).value = `${first} ${last}`;
  ($("#r-loc") as HTMLInputElement).value = state || country;
  renderBrokers();

  const loc = [state, country].filter(Boolean).join(", ");
  const handles = nameHandles(first, last);
  const cats = buildPersonQueries(first, last, country, state);
  $("#results-title").textContent = "WEB EXPOSURE";
  $("#q-log").textContent = `>>> person search: ${first} ${last}${loc ? " · " + loc : ""}\n>>> ${handles.length} name-based handles to scan · ${cats.reduce((n, c) => n + c.q.length, 0)} web searches\n`;

  // 1) Accounts under name-based handles — the "did I use my real name?" check
  let html = `<div class="section"><div class="section-h">Accounts under your name<span class="section-sub">scan name-based handles with Sherlock + Maigret</span></div>`;
  html += `<p class="hint pad">People usually sign up with a handle built from their real name. Scan these to surface accounts you may have forgotten — then log in and change the name or lock them down.</p>`;
  html += `<div class="pcard-btns pad">${handles
    .map((h) => `<button class="btn scan-handle" data-handle="${esc(h)}">scan ${esc(h)} ↗</button>`)
    .join("")}</div></div>`;

  // 2) Public web searches to review yourself (real-name mentions, docs, images)
  html += `<div class="section"><div class="section-h">Public web searches<span class="section-sub">each opens in your browser</span></div>`;
  html += `<p class="hint pad">Ordinary searches for <strong>${esc(first)} ${esc(last)}</strong>${loc ? ` in ${esc(loc)}` : ""} — exactly what a stranger could run. Open each to see what's public. NoScoped scrapes and stores nothing.</p>`;
  for (const c of cats) {
    html += `<div class="pcard"><div class="pcard-h">${esc(c.title)}<span>${esc(c.desc)}</span></div><div class="pcard-btns">${c.q
      .map((x) => `<a class="btn" data-ext="${esc(x.url)}">${esc(x.label)} ↗</a>`)
      .join("")}</div></div>`;
  }
  html += `</div>`;
  out.innerHTML = html;
  out.querySelectorAll(".scan-handle").forEach((b) =>
    b.addEventListener("click", () => triggerSingle((b as HTMLElement).dataset.handle!))
  );
  $("#q-count").textContent = String(handles.length + cats.reduce((n, c) => n + c.q.length, 0));

  const adv = document.createElement("div");
  adv.innerHTML = `<details class="advice" open><summary>${ICO.shield} Reduce &amp; remove this exposure</summary><div class="advice-body">
    <p class="advice-intro">Found yourself on people-search sites? You can get taken down — for free.</p>
    <ul class="advice-steps">
      <li>Open the <a data-tab-link="removal">Removal</a> tab — direct opt-out links for the major brokers, pre-filled with your name, plus GDPR/CCPA request templates.</li>
      <li>Use Google's <a data-ext="https://myactivity.google.com/results-about-you">Results about you</a> tool to monitor and request removal of results exposing your contact details.</li>
      <li>Remove birth date, address and phone from public social profiles; tighten privacy settings.</li>
    </ul></div></details>`;
  out.appendChild(adv);
}

function initModeToggle(): void {
  const single = $("#mode-single"), person = $("#mode-person");
  const singleM = $("#single-mode"), personM = $("#person-mode"), limited = $("#q-limited");
  single.addEventListener("click", () => {
    single.classList.add("active"); person.classList.remove("active");
    singleM.classList.remove("hidden"); personM.classList.add("hidden");
  });
  person.addEventListener("click", () => {
    person.classList.add("active"); single.classList.remove("active");
    personM.classList.remove("hidden"); singleM.classList.add("hidden"); limited.classList.add("hidden");
  });
  $("#p-run").addEventListener("click", runPersonSearch);
  ["p-first", "p-last", "p-country", "p-state"].forEach((id) =>
    $("#" + id).addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") runPersonSearch(); })
  );
}

// ---------------------------------------------------------------------------
// Removal / takedown directory
// ---------------------------------------------------------------------------
const BROKERS = [
  { name: "Spokeo", site: "spokeo.com", optout: "https://www.spokeo.com/optout", country: "US" },
  { name: "Whitepages", site: "whitepages.com", optout: "https://www.whitepages.com/suppression-requests", country: "US" },
  { name: "BeenVerified", site: "beenverified.com", optout: "https://www.beenverified.com/app/optout/search", country: "US" },
  { name: "Intelius", site: "intelius.com", optout: "https://www.intelius.com/opt-out/", country: "US" },
  { name: "Radaris", site: "radaris.com", optout: "https://radaris.com/control/privacy", country: "US" },
  { name: "MyLife", site: "mylife.com", optout: "https://www.mylife.com/ccpa/index.pubview", country: "US" },
  { name: "FastPeopleSearch", site: "fastpeoplesearch.com", optout: "https://www.fastpeoplesearch.com/removal", country: "US" },
  { name: "TruePeopleSearch", site: "truepeoplesearch.com", optout: "https://www.truepeoplesearch.com/removal", country: "US" },
  { name: "ThatsThem", site: "thatsthem.com", optout: "https://thatsthem.com/optout", country: "US" },
];

// Legal bases for removal requests, keyed for auto-selection by OS region.
const JURIS: { code: string; label: string; law: string; cc: string[] }[] = [
  { code: "EU", label: "EU / EEA — GDPR Art. 17", law: "the GDPR, Article 17 (right to erasure)", cc: ["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IE","IT","LV","LT","LU","MT","NL","PL","PT","RO","SK","SI","ES","SE","IS","LI","NO"] },
  { code: "GB", label: "UK — UK GDPR Art. 17", law: "the UK GDPR, Article 17 (right to erasure)", cc: ["GB","UK"] },
  { code: "US-CA", label: "US (California) — CCPA / CPRA", law: "the CCPA/CPRA (right to delete and to opt out of sale/sharing)", cc: ["US"] },
  { code: "US", label: "US (other states) — state privacy law", law: "my state's consumer-privacy law (right to delete) — e.g. VCDPA, CPA, CTDPA, TDPSA, as applicable", cc: [] },
  { code: "AU", label: "Australia — Privacy Act 1988 (APP 11.2)", law: "the Australian Privacy Act 1988 — APP 11.2 (destroy/de-identify data no longer needed) and APP 13 (correction)", cc: ["AU"] },
  { code: "NZ", label: "New Zealand — Privacy Act 2020", law: "the New Zealand Privacy Act 2020", cc: ["NZ"] },
  { code: "CA", label: "Canada — PIPEDA / Law 25", law: "PIPEDA (and Quebec's Law 25 where applicable)", cc: ["CA"] },
  { code: "BR", label: "Brazil — LGPD", law: "the LGPD (Lei Geral de Proteção de Dados), right to deletion (Art. 18)", cc: ["BR"] },
  { code: "CH", label: "Switzerland — FADP", law: "the Swiss Federal Act on Data Protection (revFADP)", cc: ["CH"] },
  { code: "JP", label: "Japan — APPI", law: "Japan's Act on the Protection of Personal Information (APPI)", cc: ["JP"] },
  { code: "KR", label: "South Korea — PIPA", law: "Korea's Personal Information Protection Act (PIPA)", cc: ["KR"] },
  { code: "ZA", label: "South Africa — POPIA", law: "South Africa's Protection of Personal Information Act (POPIA)", cc: ["ZA"] },
  { code: "IN", label: "India — DPDP Act 2023", law: "India's Digital Personal Data Protection Act 2023 (right to erasure)", cc: ["IN"] },
  { code: "SG", label: "Singapore — PDPA", law: "Singapore's Personal Data Protection Act (PDPA)", cc: ["SG"] },
  { code: "CN", label: "China — PIPL", law: "China's Personal Information Protection Law (PIPL)", cc: ["CN"] },
  { code: "AE", label: "UAE — PDPL", law: "the UAE Federal Personal Data Protection Law", cc: ["AE"] },
  { code: "GEN", label: "General / voluntary opt-out", law: "the site's own voluntary opt-out / privacy policy and general data-protection principles", cc: [] },
];
function jurisForCountry(cc: string): string {
  cc = (cc || "").toUpperCase();
  if (!cc) return "GEN";
  const hit = JURIS.find((j) => j.cc.includes(cc));
  return hit ? hit.code : "GEN";
}
function lawFor(code: string): string {
  return (JURIS.find((j) => j.code === code) || JURIS[JURIS.length - 1]).law;
}
function brokerCountryFor(target: string): string {
  const t = (target || "").toLowerCase();
  const b = BROKERS.find((x) => t.includes(x.name.toLowerCase()) || t.includes(x.site));
  return b ? b.country : "unknown";
}
function countryName(cc: string): string {
  try { return new (Intl as any).DisplayNames(["en"], { type: "region" }).of((cc || "").toUpperCase()) || ""; } catch { return ""; }
}
const PLATFORMS = [
  { name: "Google — Results about you", optout: "https://myactivity.google.com/results-about-you", desc: "Monitor & request removal of results exposing your contact info" },
  { name: "Google — Remove outdated content", optout: "https://search.google.com/search-console/remove-outdated-content", desc: "Purge cached pages that no longer exist" },
  { name: "Bing — Content removal", optout: "https://www.bing.com/webmasters/tools/contentremoval", desc: "Remove outdated results from Bing" },
  { name: "DuckDuckGo help", optout: "https://duckduckgo.com/duckduckgo-help-pages/", desc: "DDG draws on Bing's index — removals there propagate" },
];

function renderBrokers(): void {
  const list = document.querySelector("#broker-list");
  const plat = document.querySelector("#platform-removals");
  if (!list || !plat) return;
  const name = ($("#r-name") as HTMLInputElement).value.trim();
  const loc = ($("#r-loc") as HTMLInputElement).value.trim();
  const nameq = name ? `"${name}"` : "";
  const lq = loc ? ` ${loc}` : "";
  const findURL = (site: string) => engineURL("google", `${nameq}${lq} site:${site}`.trim());
  list.innerHTML = BROKERS.map((b) =>
    `<div class="broker"><span class="broker-n">${esc(b.name)}</span><span class="broker-btns"><a class="btn ghost" data-ext="${esc(findURL(b.site))}">find my listing</a><a class="btn" data-ext="${esc(b.optout)}">opt out ↗</a></span></div>`
  ).join("");
  plat.innerHTML = PLATFORMS.map((p) =>
    `<div class="broker"><span class="broker-n">${esc(p.name)}<span class="broker-desc">${esc(p.desc)}</span></span><span class="broker-btns"><a class="btn" data-ext="${esc(p.optout)}">open ↗</a></span></div>`
  ).join("");
}

function initRemoval(): void {
  renderBrokers();
  ($("#r-name") as HTMLInputElement).addEventListener("input", renderBrokers);
  ($("#r-loc") as HTMLInputElement).addEventListener("input", renderBrokers);
  document.querySelectorAll(".copy-btn").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const id = (btn as HTMLElement).dataset.copy!;
      const txt = $("#" + id).textContent || "";
      await api.copyText(txt);
      const orig = btn.textContent;
      btn.textContent = "copied ✓";
      setTimeout(() => (btn.textContent = orig), 1400);
    })
  );
}

// ---------------------------------------------------------------------------
// Premium supporter unlock (Lemon Squeezy, verified in main process)
// ---------------------------------------------------------------------------
// Point the "Get a supporter key" button at the configured checkout URL, or
// send the distributor to Settings if it isn't set yet.
function wireBuyButton(): void {
  const buy = $("#lic-buy");
  const url = (cachedConfig.lsCheckoutUrl || "").trim();
  if (url) { buy.dataset.ext = url; delete buy.dataset.tabLink; buy.removeAttribute("data-tab-link"); }
  else { buy.removeAttribute("data-ext"); buy.dataset.tabLink = "settings"; }
  const label = (cachedConfig.lsPriceLabel || "").trim();
  const priceEl = document.querySelector("#lic-price");
  if (priceEl) priceEl.textContent = label ? "— " + label : "";
  const inlineEl = document.querySelector("#lic-price-inline");
  if (inlineEl) inlineEl.textContent = label || "one-time";
}
async function initLicense(): Promise<void> {
  wireBuyButton();
  const badge = $("#lic-badge"), locked = $("#lic-locked"), unlocked = $("#lic-unlocked");
  const apply = (premium: boolean) => {
    if (premium) {
      badge.textContent = "supporter ✓"; badge.classList.add("on");
      locked.classList.add("hidden"); unlocked.classList.remove("hidden");
    } else {
      badge.textContent = "free tier"; badge.classList.remove("on");
      locked.classList.remove("hidden"); unlocked.classList.add("hidden");
    }
  };
  let st: any; try { st = await api.licenseStatus(); } catch { st = { premium: false }; }
  apply(!!st.premium);

  const btn = $("#lic-activate") as HTMLButtonElement;
  const input = $("#lic-key") as HTMLInputElement;
  const msg = $("#lic-msg");
  btn.addEventListener("click", async () => {
    const key = input.value.trim();
    if (!key) { msg.textContent = "Enter your supporter key."; return; }
    btn.disabled = true; const orig = btn.textContent; btn.textContent = "checking…"; msg.textContent = "";
    const r = await api.licenseActivate(key);
    btn.disabled = false; btn.textContent = orig;
    if (r.ok) {
      apply(true);
      msg.textContent = "unlocked ✓ — loading your premium features…";
      // Re-init everything so all premium-gated tabs pick up the new state.
      setTimeout(() => window.location.reload(), 700);
    } else {
      msg.textContent = r.error || "Couldn't verify that key.";
    }
  });
  input.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") btn.click(); });
}

// ---------------------------------------------------------------------------
// Monitoring + Exposure Score (premium)
// ---------------------------------------------------------------------------
function sparkline(scores: number[]): string {
  if (scores.length < 2) return "";
  const w = 90, h = 24, max = Math.max(100, ...scores);
  const pts = scores.map((s, i) => `${(i / (scores.length - 1)) * w},${h - (s / max) * h}`).join(" ");
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
}
function scoreColor(s: number): string {
  return s >= 60 ? "var(--red)" : s >= 25 ? "var(--amber)" : "var(--green)";
}
async function renderMonitors(): Promise<void> {
  const list = $("#mon-list");
  const mons: any[] = await api.monitorsList();
  if (!mons.length) { list.innerHTML = `<p class="hint pad">No monitors yet. Add your username, email or name above to start tracking your exposure over time.</p>`; }
  else {
    list.innerHTML = mons.map((m) => {
      const last = m.history[m.history.length - 1];
      const prev = m.history.length > 1 ? m.history[m.history.length - 2] : null;
      const delta = last && prev ? last.count - prev.count : 0;
      const arrow = delta > 0 ? `<span style="color:var(--red)">▲ +${delta}</span>` : delta < 0 ? `<span style="color:var(--green)">▼ ${delta}</span>` : "";
      const sub = last ? `${esc(m.type)} · exposure ${last.count} · score ${last.score} ${arrow}` : `${esc(m.type)} · scanning…`;
      const spark = sparkline(m.history.map((h: any) => h.score));
      return `<div class="broker mon-card"><span class="broker-n">${esc(m.label)}<span class="broker-desc">${sub}</span></span><span class="broker-btns"><span class="spark-wrap" style="color:${scoreColor(last ? last.score : 0)}">${spark}</span><button class="btn ghost mon-run" data-id="${m.id}">run</button><button class="btn ghost mon-rm" data-id="${m.id}">remove</button></span></div>`;
    }).join("");
    list.querySelectorAll(".mon-run").forEach((b) => b.addEventListener("click", async () => {
      (b as HTMLButtonElement).textContent = "running…"; (b as HTMLButtonElement).disabled = true;
      await api.monitorsRun((b as HTMLElement).dataset.id!); await renderMonitors();
    }));
    list.querySelectorAll(".mon-rm").forEach((b) => b.addEventListener("click", async () => {
      await api.monitorsRemove((b as HTMLElement).dataset.id!); await renderMonitors();
    }));
  }
  // headline score = worst current exposure
  const latest = mons.map((m) => (m.history.length ? m.history[m.history.length - 1].score : 0));
  const top = latest.length ? Math.max(...latest) : 0;
  const scoreEl = $("#mon-score"), ring = $("#mon-ring");
  scoreEl.textContent = latest.length ? String(top) : "–";
  ring.style.borderColor = scoreColor(top);
  scoreEl.style.color = scoreColor(top);
}
async function initMonitor(): Promise<void> {
  const premium = !!cachedConfig.premium;
  $("#mon-locked").classList.toggle("hidden", premium);
  $("#mon-unlocked").classList.toggle("hidden", !premium);
  if (!premium) return;

  try { const a = await api.autostartStatus(); ($("#mon-autostart") as HTMLInputElement).checked = !!a.enabled; } catch { /* ignore */ }
  ($("#mon-autostart") as HTMLInputElement).addEventListener("change", (e) => api.autostartSet((e.target as HTMLInputElement).checked));

  $("#mon-add").addEventListener("click", async () => {
    const type = ($("#mon-type") as HTMLSelectElement).value;
    const value = ($("#mon-value") as HTMLInputElement).value.trim();
    const intervalHours = parseInt(($("#mon-interval") as HTMLSelectElement).value, 10);
    if (!value) return;
    const r = await api.monitorsAdd({ type, value, label: value, intervalHours });
    if (r.ok) { ($("#mon-value") as HTMLInputElement).value = ""; await renderMonitors(); }
  });

  api.on("monitors:updated", () => { renderMonitors(); });
  api.on("monitors:alert", (p: any) => { /* desktop notification fires from main; refresh here */ renderMonitors(); });
  await renderMonitors();
}

// ---------------------------------------------------------------------------
// AI assistant (premium, bring-your-own CLI)
// ---------------------------------------------------------------------------
let aiBubble: HTMLElement | null = null;
async function refreshAssistant(): Promise<void> {
  let st: any; try { st = await api.aiStatus(); } catch { st = { premium: false, configured: false }; }
  $("#ai-locked").classList.toggle("hidden", !!st.premium);
  $("#ai-setup").classList.toggle("hidden", !(st.premium && !st.configured));
  $("#ai-chat").classList.toggle("hidden", !(st.premium && st.configured));
}
function aiContext(): string {
  const score = ($("#mon-score").textContent || "").trim();
  const results = (($("#q-results") as HTMLElement).innerText || "").trim().slice(0, 1600);
  return `${score && score !== "–" ? "Exposure score: " + score + "\n" : ""}Recent search results:\n${results || "(no search run yet)"}`;
}
function aiAddMsg(role: string, text: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "ai-msg ai-" + role;
  el.textContent = text;
  const box = $("#ai-messages");
  box.appendChild(el); box.scrollTop = 1e9;
  return el;
}
function initAssistant(): void {
  const input = $("#ai-input") as HTMLInputElement;
  const send = $("#ai-send") as HTMLButtonElement;
  const stop = $("#ai-stop") as HTMLButtonElement;
  const ask = async (msg: string) => {
    if (!msg.trim()) return;
    aiAddMsg("user", msg); input.value = "";
    aiBubble = aiAddMsg("assistant", "");
    send.classList.add("hidden"); stop.classList.remove("hidden");
    const r = await api.aiAsk(msg, aiContext());
    if (!r.ok && aiBubble) aiBubble.textContent = r.error || "Assistant unavailable.";
    send.classList.remove("hidden"); stop.classList.add("hidden");
  };
  send.addEventListener("click", () => ask(input.value));
  input.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") ask(input.value); });
  stop.addEventListener("click", () => api.aiCancel());
  document.querySelectorAll(".ai-preset").forEach((b) => b.addEventListener("click", () => ask((b as HTMLElement).dataset.p!)));
  api.on("ai:chunk", (p: any) => { if (aiBubble) { aiBubble.textContent += p.text; $("#ai-messages").scrollTop = 1e9; } });
  api.on("ai:action", (p: any) => {
    if (aiBubble) { // strip the ACTION: syntax from the displayed bubble
      aiBubble.textContent = (aiBubble.textContent || "").replace(/^ACTION:.*$/gim, "").trim();
      if (!aiBubble.textContent) aiBubble.remove();
    }
    aiAddMsg("action", "▸ " + p.desc);
    aiBubble = aiAddMsg("assistant", "");
  });
  api.on("ai:done", () => { send.classList.remove("hidden"); stop.classList.add("hidden"); aiBubble = null; });
  refreshAssistant();
}

// ---------------------------------------------------------------------------
// AI-drafted removal emails (premium)
// ---------------------------------------------------------------------------
function refreshMail(): void {
  const premium = !!cachedConfig.premium;
  $("#mail-locked").classList.toggle("hidden", premium);
  $("#mail-composer").classList.toggle("hidden", !premium);
  const badge = $("#mail-badge");
  badge.textContent = premium ? "supporter ✓" : "supporter";
  badge.classList.toggle("on", premium);
}
async function initMail(): Promise<void> {
  refreshMail();
  // Populate the legal-basis dropdown and default it to the OS region.
  const sel = $("#mail-law") as HTMLSelectElement;
  sel.innerHTML = JURIS.map((j) => `<option value="${j.code}">${esc(j.label)}</option>`).join("");
  try {
    const loc = await api.localeCountry();
    const cc = (loc && loc.country) || "";
    if (cc) {
      sel.value = jurisForCountry(cc);
      // gentle prefill of the person-search country + removal region from OS region
      const name = countryName(cc);
      const pc = $("#p-country") as HTMLInputElement;
      if (pc && !pc.value && name) pc.value = name;
      const rl = $("#r-loc") as HTMLInputElement;
      if (rl && !rl.value && name) rl.value = name;
    }
  } catch { /* keep default */ }

  ($("#mail-draft") as HTMLButtonElement).addEventListener("click", async () => {
    const btn = $("#mail-draft") as HTMLButtonElement;
    const target = ($("#mail-target") as HTMLInputElement).value.trim();
    if (!target) { $("#mail-status").textContent = "Enter the site / broker name."; return; }
    btn.textContent = "drafting…"; btn.disabled = true; $("#mail-status").textContent = "";
    const name = ($("#r-name") as HTMLInputElement).value.trim();
    const loc = ($("#r-loc") as HTMLInputElement).value.trim();
    const law = lawFor((sel as HTMLSelectElement).value);
    const brokerCountry = brokerCountryFor(target);
    const r = await api.mailDraft(target, name, loc, law, ($("#mail-url") as HTMLInputElement).value.trim(), brokerCountry);
    btn.textContent = "DRAFT WITH AI"; btn.disabled = false;
    if (!r.ok) { $("#mail-status").textContent = r.error || "Draft failed."; return; }
    ($("#mail-subject") as HTMLInputElement).value = r.subject || "";
    ($("#mail-body") as HTMLTextAreaElement).value = r.body || "";
    $("#mail-status").textContent = "drafted — review and edit, then send.";
  });
  ($("#mail-send") as HTMLButtonElement).addEventListener("click", async () => {
    const to = ($("#mail-to") as HTMLInputElement).value.trim();
    const subject = ($("#mail-subject") as HTMLInputElement).value.trim();
    const body = ($("#mail-body") as HTMLTextAreaElement).value.trim();
    if (!to || !subject || !body) { $("#mail-status").textContent = "Fill recipient, subject and body first."; return; }
    if (!window.confirm(`Send this removal request to ${to}?`)) return;
    const btn = $("#mail-send") as HTMLButtonElement;
    btn.textContent = "sending…"; btn.disabled = true;
    const r = await api.mailSend(to, subject, body);
    btn.textContent = "REVIEW & SEND"; btn.disabled = false;
    $("#mail-status").textContent = r.ok ? "sent ✓" : "✗ " + (r.error || "send failed");
  });
}

// ---------------------------------------------------------------------------
// Identities + exposure reports (premium)
// ---------------------------------------------------------------------------
async function renderIdentities(): Promise<void> {
  const list = $("#rep-list");
  const idns: any[] = await api.identitiesList();
  $("#rep-count").textContent = `${idns.length} / 2`;
  ($("#ri-add") as HTMLButtonElement).disabled = idns.length >= 2;
  if (!idns.length) { list.innerHTML = `<p class="hint pad">No identities yet. Add one below to generate a report.</p>`; return; }
  list.innerHTML = idns.map((i) => {
    const parts = [i.username && "@" + i.username, i.email, i.phone, i.name].filter(Boolean).join(" · ");
    return `<div class="broker"><span class="broker-n">${esc(i.label)}<span class="broker-desc">${esc(parts) || "no identifiers"}</span></span><span class="broker-btns"><button class="btn rep-gen" data-id="${i.id}">report ↗</button><button class="btn ghost rep-del" data-id="${i.id}">delete</button></span></div>`;
  }).join("");
  list.querySelectorAll(".rep-gen").forEach((b) => b.addEventListener("click", async () => {
    const btn = b as HTMLButtonElement; btn.textContent = "generating…"; btn.disabled = true;
    const r = await api.reportGenerate((b as HTMLElement).dataset.id!);
    btn.textContent = "report ↗"; btn.disabled = false;
    $("#ri-msg").textContent = r.ok ? `report opened (score ${r.score}/100)` : "✗ " + (r.error || "failed");
  }));
  list.querySelectorAll(".rep-del").forEach((b) => b.addEventListener("click", async () => {
    await api.identitiesRemove((b as HTMLElement).dataset.id!); await renderIdentities();
  }));
}
async function initReport(): Promise<void> {
  const premium = !!cachedConfig.premium;
  $("#rep-locked").classList.toggle("hidden", premium);
  $("#rep-unlocked").classList.toggle("hidden", !premium);
  if (!premium) return;

  ($("#ri-add") as HTMLButtonElement).addEventListener("click", async () => {
    const get = (id: string) => ($("#" + id) as HTMLInputElement).value.trim();
    const identity = { label: get("ri-label"), name: get("ri-name"), username: get("ri-username"), email: get("ri-email"), phone: get("ri-phone") };
    if (!identity.username && !identity.email && !identity.name && !identity.phone) { $("#ri-msg").textContent = "Add at least one identifier."; return; }
    const r = await api.identitiesAdd(identity);
    if (!r.ok) { $("#ri-msg").textContent = r.error || "Couldn't add."; return; }
    ["ri-label", "ri-name", "ri-username", "ri-email", "ri-phone"].forEach((id) => (($("#" + id) as HTMLInputElement).value = ""));
    $("#ri-msg").textContent = ""; await renderIdentities();
  });

  const st = await api.reportStatus();
  ($("#rep-sched") as HTMLInputElement).checked = !!st.enabled;
  ($("#rep-interval") as HTMLSelectElement).value = st.intervalHours || "720";
  const schedMsg = $("#rep-schedmsg");
  if (!st.smtpReady) schedMsg.textContent = "⚠ set up SMTP in Settings to enable scheduled emails";
  const saveSched = async () => {
    const r = await api.reportSchedule(($("#rep-sched") as HTMLInputElement).checked, ($("#rep-interval") as HTMLSelectElement).value);
    schedMsg.textContent = r.enabled ? (st.smtpReady ? "scheduled ✓" : "⚠ needs SMTP in Settings") : "off";
  };
  ($("#rep-sched") as HTMLInputElement).addEventListener("change", saveSched);
  ($("#rep-interval") as HTMLSelectElement).addEventListener("change", saveSched);

  api.on("report:sent", () => { /* could toast */ });
  await renderIdentities();
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
window.addEventListener("DOMContentLoaded", async () => {
  cachedConfig = await api.getConfig();
  initTabs();
  initTooltips();
  initExternalLinks();
  initSmartSearch();
  initModeToggle();
  initRemoval();
  initSpiderfoot();
  initInstaller();
  await initLicense();
  await initMonitor();
  await initReport();
  initAssistant();
  initMail();
  await initSettings();
  await initTerms();
  if (cachedConfig.acceptedTerms) await maybeShowInstaller();
});
