# Security policy

## Reporting a vulnerability

Please report it **privately**, not in a public issue:

1. **Preferred:** [GitHub's private vulnerability reporting](https://github.com/luma-kama/statfeed/security/advisories/new)
   on this repository.
2. Or by e-mail to `privacy@statfeed.gg`.

Say what you found, how to reproduce it, and which version you tested (`version` in the doctor's JSON
report, or the release tag).

**Disclosure.** Please give us 90 days from your report before you publish any detail of the problem.

**Response.** Statfeed is a small project released as-is. Private reports are read, but there is no
promise of a response time or of a fix date. The 72-hour answer time that the privacy page gives is for
privacy requests and questions about that page; it does not apply to vulnerability reports.

**No bounty.** There is no bug bounty program.

## Scope

In scope:

- **The app that runs on the player's PC**: the local server (`server/`), the pages it serves
  (`web/`), what it reads from the game and what it writes to disk. Typical examples: reaching the
  server from another website or another machine, reading or changing the player's data without
  their action, writing outside the Statfeed folders, a crafted Stats API message or skin that runs
  code.
- **The installer and the release files** (`scripts/install.ps1`, `scripts/uninstall.ps1`, the ZIP,
  its checksums and the build workflow in `.github/`).
- **The website** (`site/`) and the optional update-check endpoint (`worker/`), as far as you can
  tell from their code in this repository.

Out of scope:

- Rocket League itself, the game's Stats API, Psyonix and Epic Games: report those to them.
- Problems that need someone who already controls the player's account or administrator rights on
  the PC. Statfeed's data is plain files owned by the player.
- Vulnerabilities in a dependency that Statfeed does not actually expose: report them upstream. If
  Statfeed's use of a dependency is what makes it exploitable, that is in scope.

## Testing

Test only on your own machine, which means running Statfeed on a computer you own, with your own
data. Don't probe `statfeed.gg`, GitHub or Cloudflare, and don't test anyone else's installation.

Good-faith research that follows this policy is welcome, and we will not take legal action over it.

## Supported versions

Only the latest release is considered; if a fix is made, it ships there.

## What Statfeed does by design

Knowing these will save you time:

- The server listens on `127.0.0.1` only. It refuses any request whose `Host` is not `localhost` or
  `127.0.0.1`, and any WebSocket connection that sends an `Origin` other than the server's own.
- A request that changes something is refused when it comes from another site (an `Origin` that is not
  the server's own, or a `Sec-Fetch-Site` of `cross-site` or `same-site`) and when its `Content-Type`
  is not `application/json`. A program on the same computer that sends no `Origin` header, curl for
  example, can still send JSON: this check keeps web pages out, not local programs.
- By default Statfeed opens no network connection of its own. The update check is switched off unless
  the user configures addresses for it.

---

> Statfeed is a free, independent tool. It is not affiliated with, endorsed by, or sponsored by
> Psyonix LLC or Epic Games, Inc. Rocket League is a trademark of Psyonix LLC.
