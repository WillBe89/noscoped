# Wrapped tools

NoScoped invokes each of these as a **separate process** and parses its output. It does not modify or redistribute their source. All credit for the OSINT capability belongs to their authors — please support them.

| Tool | Input | What NoScoped uses it for | Needs a key? | License |
|------|-------|---------------------------|--------------|---------|
| [Sherlock](https://github.com/sherlock-project/sherlock) | username | Finds accounts across a tight, high-signal list of sites | No | MIT |
| [Maigret](https://github.com/soxoj/maigret) | username | Deep sweep across thousands of sites with profile detail | No | MIT |
| [holehe](https://github.com/megadose/holehe) | email | Which sites an email is *registered* on (via reset/signup) | No | GPL-3.0 |
| [ignorant](https://github.com/megadose/ignorant) | phone | Which sites a phone number is registered on | No | GPL-3.0 |
| [theHarvester](https://github.com/laramies/theHarvester) | domain | Subdomains, hosts, and emails from public sources | Optional | GPL-2.0 |
| [SpiderFoot](https://github.com/smicallef/spiderfoot) | any | Breach correlation + 200+ modules (deep scan / web console) | Optional | MIT |
| [Have I Been Pwned](https://haveibeenpwned.com) | email | Authoritative breach records | Yes (paid) | API ToS |

## Known limitations (surfaced in the app as tooltips)

- **Reddit and some other platforms block automated checks** — they won't appear even if you have an account there.
- **Maigret's large database over-reports** on forums and adult sites (false positives). Cross-check before trusting.
- **HIBP requires a paid API key** for the breach-lookup endpoint. Without it, use holehe (free) and the deep scan.
- **theHarvester's richest sources need keys** (Shodan, SecurityTrails, etc.). Free sources still return real subdomain/host data.
- **Adult-site and forum "matches" are the least reliable** across all tools.

## How routing works

NoScoped detects the input type with simple pattern matching (email → `@`, IP → dotted-quad, phone → digits with optional `+CC`, domain → dotted host, otherwise username) and dispatches to the tools in the table above. See `src/renderer.ts` (`detectType`, `ROUTES`).
