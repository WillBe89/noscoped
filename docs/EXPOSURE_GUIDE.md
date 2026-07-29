# Exposure Guide — what to do about what you find

NoScoped shows a short version of this per result. Here's the full write-up. None of this is a substitute for professional security advice, but for most people it closes the biggest gaps.

> **Golden rule:** treat every finding as a *lead to verify*, not a fact. Breach and OSINT data is often stale or misattributed.

---

## Exposed email

An email address is the master key attackers try first — it's the login for most of your accounts and the target of phishing.

1. **Rotate breached passwords.** Change the password on every site listed, and never reuse it elsewhere.
2. **Assume combolists are public.** If your address shows up in aggregated dumps (Collection #1–5, naz.api, verifications.io, etc.), assume the associated password is known to attackers. Change it everywhere it was ever used.
3. **Turn on 2FA** — prefer an authenticator app or a passkey over SMS (SMS can be SIM-swapped).
4. **Use a password manager** so every site gets a unique, strong password. One leak then can't cascade.
5. **Expect targeted phishing** that references the exact services you were breached on. Verify senders; don't click links in unexpected "security" emails.
6. **Mask future signups** with an email alias service so a future leak doesn't expose your primary address.
7. **Monitor** — register your address with [Have I Been Pwned](https://haveibeenpwned.com)'s free notification service to be alerted to future breaches.

## Exposed username

A reused handle is what lets someone connect your accounts into a single profile.

1. **Audit privacy settings** on each account; lock down or delete dormant ones.
2. **Separate personas** — don't share one handle between sensitive and public-facing accounts.
3. **Minimise public PII** — remove real name, location, birthday, and employer from public profiles.
4. **Self-check periodically** — search your handle to see what's publicly linkable.

## Exposed phone number

A leaked number enables SIM-swap attacks and SMS phishing (smishing).

1. **Set a carrier port-out / SIM-swap PIN** so nobody can hijack your number.
2. **Move 2FA off SMS** to an authenticator app or passkey wherever the option exists.
3. **Use a secondary / VoIP number** for public signups and marketplace listings, not your primary line.
4. **Watch for smishing** referencing the services the number was found on.

## Exposed domain

Domain OSINT maps your attack surface — subdomains, hosts, staging servers, and emails.

1. **Enable WHOIS privacy/redaction** at your registrar so your personal contact details aren't public.
2. **Lock the domain** (registrar transfer lock) and enable **DNSSEC**.
3. **Review discovered subdomains/hosts** — close, firewall, or authenticate anything that isn't meant to be public (old staging, admin panels, dev boxes).
4. **De-index sensitive hosts** and put them behind authentication or a VPN.
5. **Set SPF, DKIM, and DMARC** so your domain can't be spoofed in phishing campaigns.

## Exposed IP address

A public IP is usually your home or office network edge. Defend it at the network layer.

1. **Confirm the router firewall is on**; disable UPnP if you don't need it.
2. **Remove unused port-forwards.** Never expose RDP, SSH, NAS, or cameras directly to the internet — put them behind a VPN.
3. **Change default router admin credentials** and keep firmware up to date.
4. **Use a VPN** to mask your IP for sensitive activity.
5. **Check blocklists** — if your IP appears on spam/abuse lists, a device on your network may be compromised.

---

## When nothing sensitive shows up

If a search returns no personal or identifiable information, **that's a win** — it means whatever you're doing to stay locked down is working. Keep it up:

- Maintain unique passwords + 2FA everywhere.
- Keep public profiles lean.
- Re-run a self-audit every few months and after any service you use reports a breach.

A clean result today isn't permanent — the internet's exposure surface changes as new breaches happen. Periodic self-checks are the habit that keeps it clean.
