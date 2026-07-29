# Premium setup (Lemon Squeezy)

NoScoped's optional supporter unlock is verified against Lemon Squeezy with **no backend**. This is the one-time setup for you, the distributor.

## 1. Create the product

1. Sign up at [lemonsqueezy.com](https://lemonsqueezy.com) and create your **store**. New stores need approval for *live* payouts, but **test mode works immediately** — you can wire and verify everything now.
2. **New Product** → one-time pricing, your price (e.g. **A$29.99**).
3. In the product's **variant settings**, enable **"This product generates license keys."**
   - **Activation limit:** e.g. `3` (a key unlocks on ~3 of the buyer's own devices; NoScoped registers one activation per machine).
   - **Expiration:** none.
4. **Publish.**

## 2. Fill the app (Settings → Supporter store)

No source editing — it's all in the running app.

| Field | Value |
|-------|-------|
| Lemon Squeezy checkout URL | the product's **Share / buy** link (`https://yourstore.lemonsqueezy.com/buy/…`) |
| Lemon Squeezy product ID | numeric product id — **or leave blank** to accept any valid key from your store |
| Price label | what to show on the button, e.g. `A$29.99` |

**Easiest way to get the product ID:** do a test purchase (below), then paste the resulting key into the **"Test key"** box in the same Settings section — NoScoped shows the product ID and auto-fills the field. Save to lock unlocks to your product.

## 3. Test it end-to-end

1. Toggle **Test mode** in Lemon Squeezy (top of the dashboard).
2. Open your checkout link and pay with the test card **`4242 4242 4242 4242`**, any future expiry/CVC.
3. Lemon Squeezy shows + emails a **test license key**.
4. In NoScoped → **Settings → Supporter store → Test key**, paste it → you should see `✓ valid · product … · activations 0/3`. (This uses the *validate* endpoint, so it does **not** consume an activation.)
5. Then do the real thing: **About → Supporter unlock → paste key → UNLOCK.** You should get the **"supporter ✓"** badge and the ASSISTANT / MONITOR tabs unlock.
6. Turn test mode off once your store is approved for live payments. (Test keys and live keys validate the same way; test ones just carry a test flag.)

## 4. Custom confirmation note

This goes in Lemon Squeezy's **product confirmation / receipt message**. It's shown on the buyer's order page — it is **not** an email and can't be replied to, and the **license key itself appears in the order**, not in this note. So the note's job is to point people to their order and give them a way to reach you.

```
// access granted — thanks for backing NoScoped.

Your supporter license key is in your order: open your order (the link in your
receipt) and copy the key from the license section.

UNLOCK IN 10 SECONDS
  1 — open NoScoped, go to the ABOUT tab
  2 — paste your key under "Supporter unlock"
  3 — hit UNLOCK

That turns on the premium layer: the AI assistant, background monitoring with your
live Exposure Score, and AI-drafted removals. Verified once, cached locally, works
offline afterwards.

Key won't take, or got a question? Message me on my coffee page:
buymeacoffee.com/calclab

Keep your footprint small.
— will.be · willbe.dev
```

Don't paste a real key into the note — each buyer's key is generated per order and shown to them in their own order.

## Notes

- The unlock is an **honesty gate, not DRM** — a determined user could bypass a local check. That's fine for a $20 supporter tier; the full source is public anyway.
- Lemon Squeezy is the **merchant of record**, so it handles card processing and VAT/GST for you.
- NoScoped never sees a payment and takes no cut; supporters bring their own AI key and pay that provider directly.
