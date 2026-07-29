# Changelog

## v1.0.0

First public release. NoScoped is a friendly desktop front-end that wraps
best-in-class OSINT tools behind one smart input, for auditing **your own**
footprint. The core is free and open-source (MIT); an optional one-time
supporter unlock adds the power features.

### Free (core, MIT)
- **Smart routing** — enter a username, email, domain, phone or IP; NoScoped
  detects the type and runs the right tool(s): Sherlock, Maigret, holehe,
  ignorant, theHarvester (all no-key), plus BYO-key deep scans (HIBP, SpiderFoot).
- **Person search** — name + location derives likely handles, scans them with
  Sherlock/Maigret, and opens the rudimentary web searches for you to review.
- **Removal directory** — one-click opt-outs for the major data brokers, plus
  copy-ready GDPR/CCPA request templates.
- **Exposure advice** — per-type, plain-English guidance on how to reduce what's
  found (and reassurance when nothing sensitive surfaces).
- **Encrypted key vault** — any API keys are stored via your OS keychain.
- **First-run installer** — one click sets up the OSINT engines; no terminal.
- **Responsible-use gate** and per-tool limitation tooltips.

### Premium (one-time supporter unlock)
- **AI assistant** — bring your own AI CLI (Claude Code, Gemini CLI, Codex,
  Ollama…). Chat, get a plan of attack, and — via a lightweight action loop — let
  it actually run scans and triage results. No MCP required.
- **Monitoring + Exposure Score** — launch at login, re-run saved searches on a
  schedule, a 0–100 score with trend sparklines, and desktop change-alerts.
- **AI-drafted removal emails** — the assistant drafts per-broker requests across
  17 jurisdictions (region auto-detected from your OS locale, broker-location
  aware), sent from your SMTP with one-tap approval — never autonomously.
- **Exposure reports** — per-identity PDF report with score and findings, plus
  optional scheduled email delivery for a documented record.
- **Identities** — keep up to 2 active identities (you, or someone you're
  authorized to audit).
- **Encrypted settings export/import** — move your setup to a second machine
  (your key allows 2 activations); the export is AES-256 passphrase-encrypted.

### Notes
- Builds are **unsigned** (no paid Apple/Microsoft certs) — see
  [docs/INSTALL.md](docs/INSTALL.md#installing-an-unsigned-build) for the bypass.
- The premium gate is an **honesty gate, not DRM** — it's there to support the
  work, not to police access.
- NoScoped has **no affiliation** with any wrapped tool or API; your keys are
  billed by those providers directly.

Full credit to the upstream authors: the Sherlock Project, soxoj (Maigret),
megadose (holehe, ignorant), Christian Martorella / laramies (theHarvester),
Steve Micallef (SpiderFoot), and Troy Hunt (Have I Been Pwned).
