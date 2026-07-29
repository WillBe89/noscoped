# Install & run

There are two ways to run NoScoped: **download a prebuilt app** (easiest) or **run from source**.

Either way, NoScoped is a GUI front-end — the actual OSINT engines are Python tools that live alongside it. The `scripts/setup.sh` installer puts them in place.

## Requirements

- **Python 3.9+** (3.11–3.13 recommended) and **git** — needed for the OSINT tools in both options.
- For running from source only: **Node.js 18+** and npm.

---

## Option A — Download a prebuilt app (recommended)

1. Grab the installer for your OS from the [**Releases**](https://github.com/WillBe89/noscoped/releases) page:
   - **macOS** — `NoScoped-<version>-mac-arm64.dmg` (Apple Silicon) or `-x64.dmg` (Intel)
   - **Windows** — `NoScoped-<version>-win-x64.exe`
   - **Linux** — `NoScoped-<version>-linux-x86_64.AppImage` or `.deb`
2. Open NoScoped. Because it's **unsigned**, your OS will warn on first launch — see [Installing an unsigned build](#installing-an-unsigned-build) below for the 30-second bypass.
3. On first run, NoScoped shows a **one-click "Install engines"** screen that downloads and sets up the OSINT tools into `~/.noscoped/tools` automatically (needs Python 3 on your system; it links you to python.org if it's missing). No terminal required.
   - Prefer the command line? You can instead download `scripts/setup.sh` and run `./setup.sh --home`.

## Option B — Run from source

```bash
git clone https://github.com/WillBe89/noscoped.git
cd noscoped
./scripts/setup.sh      # installs the OSINT tools into ./tools/ (one-off, a few minutes)
npm install             # installs Electron + TypeScript
npm start               # builds and launches
```

`scripts/setup.sh` creates an isolated Python virtualenv per tool, so nothing touches your system Python. NoScoped auto-detects the paths on launch.

To build your own installers: `npm run pack:mac` / `pack:win` / `pack:linux` (each must run on that OS, or use the bundled GitHub Actions workflow).

---

## Installing an unsigned build

**NoScoped is not code-signed or notarized, so macOS Gatekeeper and Windows SmartScreen will flag it on first launch.** This is expected and is *not* a sign the app is unsafe.

**Why it's unsigned:** code-signing certificates cost money every year — Apple's Developer Program is US$99/yr, and a Windows OV/EV certificate is hundreds of dollars a year. NoScoped (like all of will.be's apps) is **free**, so it isn't enrolled in those paid programs. **There is no malicious code in any of these apps** — the full source is in this repo for you to read and build yourself. If you'd rather not trust a prebuilt binary at all, use **Option B** and build from source.

The one-time steps to run it anyway:

### macOS

The first double-click will say *"NoScoped can't be opened because Apple cannot check it for malicious software"* (or *"is damaged"* on Apple Silicon). Pick **one** of these:

- **Easiest:** right-click (or Control-click) the app → **Open** → **Open** in the dialog. macOS remembers the choice.
- **Or** via **System Settings → Privacy & Security** → scroll to the NoScoped message → **Open Anyway**.
- **Or**, if you get *"is damaged and can't be opened"* (common for downloaded unsigned apps on Apple Silicon), clear the quarantine flag in Terminal:
  ```bash
  xattr -dr com.apple.quarantine /Applications/NoScoped.app
  ```

### Windows

You'll see a blue **"Windows protected your PC"** SmartScreen dialog:

1. Click **More info**.
2. Click **Run anyway**.

The installer may also show an "unknown publisher" UAC prompt — that's the same unsigned-software warning; choose **Yes** to proceed.

### Linux

AppImages just need to be made executable:

```bash
chmod +x NoScoped-*-linux-x86_64.AppImage
./NoScoped-*-linux-x86_64.AppImage
```

For the `.deb`: `sudo apt install ./NoScoped-*-linux-amd64.deb`. No signing prompts apply on Linux.

---

## First launch

1. Accept the responsible-use acknowledgment.
2. Confirm the tool paths under **Settings** (auto-detected from `~/.noscoped/tools` or `./tools`). Adjust if you installed elsewhere.
3. (Optional) Add API keys — e.g. a [HaveIBeenPwned](https://haveibeenpwned.com/API/Key) key for authoritative breach data. Keys are encrypted via your OS keychain.
4. Type any identifier in the **Search** box and hit **Run**.

## Configuration

Everything is editable under **Settings**:

- **Tool paths** — auto-filled; change them if you installed a tool elsewhere.
- **Default country code** — used for phone lookups when you don't prefix `+CC`.
- **API keys** — optional; stored encrypted.

Config lives in your app-data folder:

- macOS: `~/Library/Application Support/NoScoped/`
- Linux: `~/.config/NoScoped/`
- Windows: `%APPDATA%/NoScoped/`

Non-secret settings are in `noscoped.config.json`; API keys are in the encrypted `noscoped.vault.enc`.

## Troubleshooting

- **A tool "fails to launch"** → open Settings and confirm its path points at the binary (inside `~/.noscoped/tools` or `./tools`). If empty, run `./scripts/setup.sh --home`.
- **TLS/SSL errors from a Python tool** (macOS python.org builds) → NoScoped already sets `SSL_CERT_FILE` to each venv's certifi bundle. If you still see them, re-run the setup script.
- **SpiderFoot deep scan hangs** → passive scans can take minutes; a couple of slow network modules keep "running" after the useful data is in. That's expected.
- **HIBP returns 401** → the API key is missing or invalid (it's a paid key). holehe (free) still works without it.
