# Contributing to Statfeed

Statfeed is released **as-is**. This repository is the official source, so please read this before
you spend time on a change.

## What we take

- **Pull requests: only from collaborators.** Pull requests from anyone else are not accepted.
- **Issues are open, with no promise of a reply or a fix.** A bug report that has the doctor's
  output attached is the most useful one (below).
- **Forking is encouraged.** The code is [AGPL-3.0-only](LICENSE): clone it, change it, ship your
  own version. If you distribute a modified version, or run one that other people use over a network,
  you must give them its source code under the same license. This is a summary; the
  [LICENSE](LICENSE) file is what applies. Please give your fork its own name; see the
  [trademark policy](TRADEMARK.md).
- Security problems go through [`SECURITY.md`](SECURITY.md), never a public issue.

## Reporting a bug

Open an issue with the form and paste the doctor's report, which says what is wrong with the
installation in a form that is safe to share:

```bash
npm run -s doctor -- --json --share      # from source
```

On the Windows install: `& "$env:LOCALAPPDATA\Programs\Statfeed\Statfeed.cmd" doctor --json --share`.
`--share` replaces your home folder, user name and computer name. Also remove your Windows account
name from anything else you paste, such as the installer's JSON line.

## Get it running (for forks and collaborators)

You need Node 24 on Windows or Linux.

```bash
npm ci
npm run build                              # the web interface; the repository doesn't ship it
npm start                                  # server + HUD + portal at http://localhost:8123
```

To watch the HUD without the game, see "Seeing the UI without the game" in [`AGENTS.md`](AGENTS.md).
[`HANDOFF.md`](HANDOFF.md) maps the codebase: which module owns what, and the game quirks that are
easy to break.

## Code rules (worth keeping in a fork)

- `npm test` passes (server, web and site suites). `npm run build` type-checks the server and builds
  the web bundle; run it too.
- Every behaviour change comes with a test in the same change. Don't weaken an existing test to make
  it pass; if a test fails, the code is what needs fixing.
- **Code, comments, test names, log and error messages are written in English.** The UI itself is
  translated through the dictionaries in `web/src/i18n/` and `site/src/i18n/`; add new UI text to the
  English dictionary and the other languages as best you can.
- Keep persisted names as they are (database columns, raw-log fields, the types in `shared/dto.ts`):
  renaming them needs a migration on every player's machine.
- The Stats API schema lives only in `server/src/fields.ts`.
- Don't add anything that sends data off the player's machine. By default Statfeed opens no network
  connection of its own: the optional update check is off unless the user configures it.
- Test instances use their own `STATFEED_DATA_DIR`, `STATFEED_CONFIG_DIR`, `STATFEED_SKINS_DIR`, ports
  and `STATFEED_SKIP_INI=1`, never the player's real data or settings (details in
  [`AGENTS.md`](AGENTS.md)).

## License and CLA

Statfeed is [AGPL-3.0-only](LICENSE). A **collaborator** is someone whom the project owner (the
party named in [`TRADEMARK.md`](TRADEMARK.md)) has invited to contribute to this repository.
Collaborators agree to the [Contributor License Agreement](CLA.md) with their contribution, and they
sign it by commenting "I have read the CLA Document and I hereby sign the CLA" on their first pull
request; the owner records the signature with the version of the CLA it was given for, and it
covers their later contributions. In short: you keep the copyright on your contribution and license
it to the project owner, who may distribute it only under the AGPL-3.0 (or a later version of it)
or another copyleft license approved by the Open Source Initiative, that is, one that obliges
anyone who passes the code on to keep it open under the same terms; never under a permissive
license (such as MIT, Apache or BSD) or proprietary terms (clause 2). Offering it as an online
service counts as distributing it, for the owner too: the users of that service get its source
code. The owner can pass that license on, with the same limits, to whoever takes over or buys the
project. This is a summary; the CLA file is what applies. The name and logos are covered by the
[trademark policy](TRADEMARK.md), not by the AGPL.
