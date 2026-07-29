# Security

## How NoScoped handles your secrets

- **API keys are encrypted at rest** using Electron's [`safeStorage`](https://www.electronjs.org/docs/latest/api/safe-storage), which is backed by your operating system's keychain:
  - macOS → **Keychain**
  - Windows → **DPAPI**
  - Linux → **libsecret** (GNOME Keyring / KWallet)
- Keys are written to a separate vault file (`noscoped.vault.enc`) in your app-data directory with `0600` permissions, **never** to the plaintext config.
- Keys are decrypted **only in the main process**, **only in memory**, and **only** to make the exact request you initiated.
- Keys are **never transmitted** to any endpoint other than the provider they belong to. NoScoped has no telemetry and phones home to nothing.
- If your OS keychain is unavailable, NoScoped tells you in the Settings tab and falls back to a permission-restricted local file rather than silently pretending keys are encrypted.

## Data handling

- NoScoped stores no results in the cloud. Everything runs locally against tools installed on your machine.
- Some tools (SpiderFoot, HIBP, theHarvester sources) necessarily send your query term (e.g. the email you're auditing) to third-party services to look it up. This is inherent to how those lookups work and is surfaced in the app's tooltips.

## Reporting a vulnerability

If you find a security issue in NoScoped itself, please **do not** open a public issue. Email the maintainer via [willbe.dev](https://willbe.dev) with details and steps to reproduce. You'll get an acknowledgment as soon as possible.

For vulnerabilities in the **wrapped tools**, please report to those projects directly (see the credits table in the README).
