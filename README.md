<div align="center">

<img src="assets/noscope-logo1.png" alt="NoScoped" width="360" />

# NoScoped

### Are you an easy target? Find out before someone else does — don't get no-scoped.

**One input. The right OSINT tool, automatically. For auditing _your own_ footprint.**

[![License](https://img.shields.io/badge/License-MIT_core_%2B_supporter-00ff9c.svg)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-33-2ea6ff.svg)](https://www.electronjs.org/)
[![Made with TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)
[![Authorized use only](https://img.shields.io/badge/Use-Authorized%20only-ff3b5c.svg)](DISCLAIMER.md)

</div>

---

> <img src="assets/icons/warn.svg" width="15" align="top"> **NoScoped is a self-audit tool.** It is intended for checking your **own** digital footprint, or one you are **explicitly authorized** to assess. Pointed at anyone else, the same lookups become surveillance and doxxing. See the [Disclaimer](DISCLAIMER.md). By using it you agree to those terms.

NoScoped is a friendly desktop front-end that wraps best-in-class open-source OSINT tools behind a **single smart input**. You type one detail — a username, email, domain, phone number or IP — and NoScoped detects what it is and routes it to the best tool(s) for the job, then explains what the results mean and **how to reduce your exposure**.

It re-implements none of the OSINT capability. All credit for that belongs to the upstream projects (see [Credits](#credits)). NoScoped just makes them approachable, unified, and safe-by-default.

## <img src="assets/icons/spark.svg" width="20" align="top"> Features

- **Smart routing** — enter any identifier; NoScoped auto-detects the type and picks the tools.
- **Person search (name + location)** — surfaces accounts you opened under your real name (scans name-derived handles with Sherlock + Maigret) and opens the rudimentary web searches a stranger could run, for you to review. Human-in-the-loop; nothing is scraped or stored.
- **Removal / takedown kit** — one-click opt-out links for the major data brokers, "find my listing" searches, and copy-ready GDPR/CCPA erasure request templates.
- **Free by default** — every input type has a no-API-key tool. Paid keys are optional and only add depth.
- **Unified, de-duplicated results** — one clean view across multiple engines, with confidence hints.
- **Exposure remediation advice** — per-type, plain-English guidance on how to fix what's found (and reassurance when nothing sensitive surfaces).
- **Encrypted key vault** — any API keys are stored via your OS keychain (`safeStorage`), never in plaintext, never transmitted anywhere but to the provider you query.
- **Responsible-use gate** — a first-run acknowledgment and tooltips explaining each tool's limitations.
- **Hacker-terminal aesthetic** — because why not.

## <img src="assets/icons/crosshair.svg" width="20" align="top"> What gets routed where

| You enter | Detected as | Free tool | Optional depth |
|-----------|-------------|-----------|----------------|
| `jsmith` | username | Sherlock + Maigret | — |
| `me@mail.com` | email | holehe | HIBP (key) · SpiderFoot |
| `+61 400 123 456` | phone | ignorant | SpiderFoot |
| `example.com` | domain | theHarvester | SpiderFoot |
| `8.8.8.8` | IP | — | SpiderFoot |

## <img src="assets/icons/doc.svg" width="20" align="top"> Download

Grab a prebuilt installer from the [**Releases**](https://github.com/WillBe89/noscoped/releases) page — macOS (`.dmg`), Windows (`.exe`), or Linux (`.AppImage` / `.deb`). Then run `scripts/setup.sh --home` once to install the OSINT tools the app drives.

> **Heads-up: the builds are unsigned.** macOS Gatekeeper and Windows SmartScreen will warn on first launch. That's expected for free, independently-released software — **there is no malicious code**; the full source is right here to read or build yourself. Code-signing certificates cost money each year (Apple US$99/yr, Windows OV/EV certs hundreds/yr) and these apps are free, so they aren't enrolled. The 30-second bypass for each OS is in **[docs/INSTALL.md](docs/INSTALL.md#installing-an-unsigned-build)**.

## <img src="assets/icons/terminal.svg" width="20" align="top"> Quick start

> Requires **Node 18+**, **Python 3.9+**, and **git**.

```bash
# 1. clone
git clone https://github.com/WillBe89/noscoped.git
cd noscoped

# 2. install the wrapped OSINT tools (creates isolated venvs)
./scripts/setup.sh

# 3. install app deps and run
npm install
npm start
```

On first launch you'll accept the use terms, then land in the console. Tool paths are auto-detected from `setup.sh`; you can override any of them under **Settings**. See [docs/INSTALL.md](docs/INSTALL.md) for details and troubleshooting.

## <img src="assets/icons/lock.svg" width="20" align="top"> Your keys stay yours

NoScoped has **no financial, commercial, or any other relationship** with any wrapped tool, repository, or API provider. Any API keys you add are billed to **you** by those providers directly — NoScoped never takes a cut and never sees a payment. Keys are encrypted at rest with your operating system's keychain and are only ever decrypted locally to make the exact request you asked for. See [SECURITY.md](SECURITY.md).

## <img src="assets/icons/shield.svg" width="20" align="top"> Exposure guidance

When results come back, NoScoped shows tailored, per-type advice on how to resolve or reduce the exposure — password/2FA hygiene for emails, SIM-swap protection for phones, WHOIS/DNS hardening for domains, network defense for IPs, and so on. If nothing personal or identifiable surfaces, it tells you you're doing a good job. Full write-up: [docs/EXPOSURE_GUIDE.md](docs/EXPOSURE_GUIDE.md).

## <img src="assets/icons/star.svg" width="20" align="top"> Credits

NoScoped is only a wrapper. **All OSINT capability belongs to these projects — please star and support them:**

| Tool | Author | License |
|------|--------|---------|
| [Sherlock](https://github.com/sherlock-project/sherlock) | The Sherlock Project | MIT |
| [Maigret](https://github.com/soxoj/maigret) | soxoj | MIT |
| [holehe](https://github.com/megadose/holehe) | megadose | GPL-3.0 |
| [ignorant](https://github.com/megadose/ignorant) | megadose | GPL-3.0 |
| [theHarvester](https://github.com/laramies/theHarvester) | Christian Martorella / laramies | GPL-2.0 |
| [SpiderFoot](https://github.com/smicallef/spiderfoot) | Steve Micallef | MIT |
| [Have I Been Pwned](https://haveibeenpwned.com) | Troy Hunt | API ToS |

## <img src="assets/icons/coffee.svg" width="20" align="top"> Support &amp; the premium tier

The **core self-audit is free and always will be** — and it's the whole point of the app. There's also an optional **one-time supporter unlock** that turns on the power features: the AI assistant, continuous monitoring + Exposure Score, AI-drafted removals, exposure reports, and multi-identity management.

A few things said plainly, because they matter:

- **This is not a strict commercial gate.** The premium check is deliberately simple — anyone determined enough could bypass it, and that's fine. It exists to give people who find NoScoped useful a way to **support the work and get some handy features in return**, not to police access.
- **It's a one-time payment, not a subscription.** NoScoped isn't meant to be an ongoing project with weekly updates. It'll get updated from time to time — if it gets some traction, or if I feel like it — but you're not paying for a treadmill.
- **You bring your own AI key** and pay that provider directly. NoScoped takes no cut and has no affiliation with any tool or API it connects to.

If it helped you, thank you — a supporter unlock or a coffee genuinely keeps me tinkering. If you can't, the free core is yours regardless.

[![Buy me a coffee](https://img.shields.io/badge/Buy_me_a_coffee-calclab-00ff9c?style=for-the-badge&logo=buymeacoffee&logoColor=black&labelColor=0b0f0d)](https://buymeacoffee.com/calclab)  ·  [willbe.dev](https://willbe.dev)

## <img src="assets/icons/doc.svg" width="20" align="top"> License

NoScoped is **dual-licensed** (see [LICENSE](LICENSE)):

- **Core / free features** — the search, person search, removal directory, advice, wrapper and UI — are **open-source under the [MIT License](LICENSE)**.
- **Premium / supporter features** — AI assistant, monitoring, reports, AI-drafted removals, identities, and the licensing code — are **source-available for transparency and self-build, but not MIT-licensed**: you may read and build them for personal use, but not redistribute or resell them as a product/service.

The wrapped OSINT tools retain their own licenses (see the credits table); NoScoped invokes them as separate processes and doesn't modify or redistribute their source.

## <img src="assets/icons/user.svg" width="20" align="top"> Author

Built by **will.be** — [willbe.dev](https://willbe.dev)

---

<div align="center"><sub>NoScoped — landing the shot without the crosshair. Use it on yourself.</sub></div>
