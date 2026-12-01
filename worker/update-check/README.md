# update-check — the active-instance counter

**Status: NOT PUBLISHED.** Deploying this is a maintainer decision (external channel, production
infrastructure) and belongs to the maintainer. The commands below are written out in full, but none of them has been run
to publish this Worker, and their syntax has not been checked against the pinned wrangler yet (see Publish).

What it is: the Worker that counts **active instances per week** — the only number that decides whether
Statfeed gets a cloud (the project's go/no-go criterion for the cloud phase; the privacy rule allows no
data beyond the version-check ping).

The client that talks to it is `server/src/update-check.ts`, and it ships **turned off**: as long as the
machine's `config.json` does not have the URLs, nothing leaves anyone's computer.

---

## Publish (maintainer)

Run from inside `worker/update-check/`. The recipe below pins **wrangler 4.153.0**, the version `WRANGLER_VERSION` in
`site/deploy-out.mjs` pins for the site's deploy — the two change together (never `@latest`: this runs with your Cloudflare
token). That version is installed ONCE, without the packages' install scripts, into a folder of its own outside this
repository; every command then runs that copy with `--no-install`, so `npx` never fetches anything. The syntax of these
commands has not been checked against 4.153.0 yet, and neither has what this page says about `--remote`. The KV commands
changed from `kv:namespace` to `kv namespace` in recent versions, so an old recipe from the internet is likely to fail here.

```bash
# 0. once per machine: the pinned wrangler, in a folder of its own, without the packages' install scripts
npm install --prefix "$HOME/.statfeed-wrangler" --ignore-scripts wrangler@4.153.0

# 1. authenticate (opens the browser; once per machine)
npx --no-install --prefix "$HOME/.statfeed-wrangler" wrangler login

# 2. create the KV namespace. WRITE DOWN the id this command prints
npx --no-install --prefix "$HOME/.statfeed-wrangler" wrangler kv namespace create COUNTS

# 3. paste the id into wrangler.toml, in place of REPLACE_WITH_THE_ID_WRANGLER_PRINTS

# 4. publish
npx --no-install --prefix "$HOME/.statfeed-wrangler" wrangler deploy
```

`deploy` prints the URL (`https://statfeed-update-check.<your-subdomain>.workers.dev`). That is what
goes into the client config, in the step below.

### Check that it is up, without polluting the metric

```bash
curl https://statfeed-update-check.<your-subdomain>.workers.dev/
```

`GET` **counts nothing** — it exists precisely for this. Only `POST` increments.

### Read the week's number

```bash
npx --no-install --prefix "$HOME/.statfeed-wrangler" wrangler kv key get "count:2026-W35" --binding COUNTS --remote --text
npx --no-install --prefix "$HOME/.statfeed-wrangler" wrangler kv key list --binding COUNTS --remote      # all weeks
```

`--remote` is not optional: without it wrangler reads the **local** development KV and answers
empty, which looks like "nobody used it" when it actually is "I looked in the wrong place".

---

## Turn on the client (maintainer, after the deploy)

The update-check only turns on when these two keys exist in the machine's `config.json`
(`%LOCALAPPDATA%\statfeed\config.json` on Windows, `~/.config/statfeed/config.json` on Linux):

```json
{
  "updateLatestUrl": "https://statfeed.gg/latest.json",
  "updateCountUrl": "https://statfeed-update-check.<your-subdomain>.workers.dev/"
}
```

Without them, `updateCheck()` returns `desligado` (off) and **opens no connection at all** — it is the factory default.

The other end is still missing: the `latest.json` on the site (`{"version":"0.2.0"}`), which is the canonical source
of the published version and is served by the CDN without going through the Worker or KV. That belongs to the site — this Worker does not
touch `site/`.

---

## What this Worker does not do

It does not store IP, User-Agent, headers, cookies, tokens or anything per instance. The only effect
of a ping is `+1` on a per-week key. The version that arrives in the body is read and **discarded**: it does not
go into the key, because counting by version would already be one more dimension than the privacy rule allows, and the
Privacy page promises users one number, not a table.

There is no `[observability]` in `wrangler.toml` on purpose — request logs keep IPs. Turning that on
here breaks the published Privacy page in the same commit.

## Known limits and errors (measured, accepted, not bugs)

- **Reinstalling counts again.** With no identifier, deleting the data folder resets the week's
  self-limit. Small noise next to 1,000.
- **`get` + `put` is not atomic.** Two pings in the same millisecond become one. The error is always
  **downward** — underestimating delays the cloud-phase trigger, it never fires it undeservedly.
- **It can be inflated with `curl`.** With no ID there is no way to prevent it. It is an order-of-magnitude gauge for
  a decision of ours, not a contract with third parties.
- **The free KV write cap is 1,000/day**, and how the writes are spread matters as much as
  the total. The first version of the client counted at the turn of the **ISO week**, which happens at the same
  instant for everyone — the writes would collide on Monday and could hit the cap
  exactly when the product was close to 1,000, the day the metric matters most.
  That is why **the client switched
  to a rolling 7-day window anchored on its own last check-in**, so each instance has
  its own cutoff. **This Worker did not change** — it still counts by calendar `count:<ISO week>`;
  what changed is when each instance reports, not which bucket the report falls into.
  A residual cluster remains (300 people who install on the same day tend to report on the same day
  every week), the size of that group and not of the whole population. If a write still fails, the
  effect is a silent undercount — the safe side to err on, because it never fakes traction that does not exist.
