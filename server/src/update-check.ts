// server/src/update-check.ts
//
// Update-check — the product's ONLY egress, and the traction-criterion gauge.
//
// The privacy rule, literally: "auto-update is the active-instance counter. No
// additional telemetry; no data beyond the version-check ping. This is the only
// server infrastructure allowed before traction." The Privacy page already
// published the same contract to the user ("the ping carries the app's version number.
// Nothing else... we don't log or retain anything from it beyond a count of active
// instances"), so this isn't an implementation choice: it's a written promise.
//
// The design separates two questions that used to be glued into one:
//
//  1. "is there a new version?" — reading a static file (`latest.json` on Pages, served
//     by the CDN). Can be done on every boot: no Worker, no KV, counts nothing.
//  2. "count me as active this week" — the only hit that matters for the traction
//     criterion, and the client limits itself to at most one every 7 days. The CLIENT
//     decides whether it already counted itself, so the ping's body never needs to grow
//     beyond `{version}`.
//
// The window is a ROLLING one, anchored to this instance's last check-in, not the
// calendar week — after finding that the ISO week turns over at the same
// instant for everyone and concentrates the KV writes on Monday. The Worker didn't
// change: it still counts by calendar week. What changed is WHEN each
// instance reports in, not which bucket the report lands in.
//
// There's no identifier here. No UUID, no token, not even an ephemeral one — the server
// has no way to know whether two consecutive weeks came from the same machine, and that's
// on purpose. The price is known and accepted: reinstalling counts again. Small noise near
// 1,000, and the alternative would be inventing a persistent identifier, which is a
// maintainer decision that has never been taken or written down.
//
// Why WEEKLY and not daily: Workers KV's free WRITE cap is 1,000/day. Counting
// daily would make 1,000 active instances hit the cap exactly on the day the traction
// criterion would fire — the gauge would break exactly when it started working.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configPath, readConfig, writeConfig } from './config.js';

/** Neither too fast (a bad network would count as absent) nor slow (this can't become a wait). */
const TIMEOUT_MS = 5000;

const VERSAO_DEV = '0.0.0-dev';

/**
 * This app's version. In the packaged artifact there's no `package.json` at the root (the
 * build produces `node.exe` + bundle + `web/dist`), so `build-release.mjs` injects the value
 * into the bundle via esbuild's `define`; in development it falls back to reading the file.
 */
export function appVersion(here = path.dirname(fileURLToPath(import.meta.url))): string {
  const injetada = process.env.STATFEED_VERSION;
  if (injetada) return injetada;
  try {
    const pkg: unknown = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'package.json'), 'utf8'));
    const v = (pkg as { version?: unknown }).version;
    return typeof v === 'string' ? v : VERSAO_DEV;
  } catch {
    return VERSAO_DEV;
  }
}

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Can it count again yet? A 7-day rolling window anchored to this instance's LAST
 * check-in — a decision made in response to a hole found in the original design.
 *
 * What existed before: "did the ISO week turn over?". The problem isn't the gauge being
 * weekly, it's the calendar week turning over at the SAME instant for everyone — every
 * instance used to count itself on Monday, the KV writes collided on the same day, and the
 * free cap (1,000/day) would tighten exactly when the product was near the traction
 * criterion's 1,000. Anchored to its own last check-in, each instance gets its own cutoff.
 *
 * The Worker didn't change: it still counts by its own calendar `count:<ISO week>`. What
 * changed is only WHEN each instance reports in.
 *
 * A clock running backward counts again, on purpose: a negative `desde` means the machine
 * went back in time (timezone adjustment, motherboard battery swap, a user fiddling with
 * it). Without this clause, a future-dated stamp would lock the check-in out until the
 * clock caught up to it — which could be months, effectively silencing the instance forever.
 *
 * The parameter is `unknown` because that's what it really is: the value comes from
 * `config.json`, a text file on the user's machine with no validation at all
 * (`readConfig` casts, it doesn't check). Anything that isn't a finite number counts
 * as ABSENT — found during QA: with `"ontem"`, `NaN`, or `{}` in place of the stamp, the
 * subtraction becomes `NaN`, and since `NaN >= x` and `NaN < 0` are both `false`, the
 * instance would go silent forever. That was exactly the effect the backward-clock clause
 * exists to prevent, sneaking in through another door.
 */
export function podeContar(agora: Date, ultimo?: unknown): boolean {
  if (typeof ultimo !== 'number' || !Number.isFinite(ultimo)) return true;
  const desde = agora.getTime() - ultimo;
  return desde >= SETE_DIAS_MS || desde < 0;
}

/** Is `a` newer than `b`? Compares number by number: 0.10.0 is GREATER than 0.9.0. */
export function versaoMaisNova(a: string, b: string): boolean {
  const partes = (v: string): number[] => v.split('-')[0].split('.').map((n) => Number.parseInt(n, 10) || 0);
  const [x, y] = [partes(a), partes(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const [xi, yi] = [x[i] ?? 0, y[i] ?? 0];
    if (xi !== yi) return xi > yi;
  }
  return false;
}

export type UpdateCheckResult = {
  /** `desligado` is the factory default: with no URL in the config, nothing leaves the machine. */
  status: 'desligado' | 'ok' | 'falhou';
  /** the published version, when it could be determined */
  latest: string | null;
  /** only filled in when the published version is REALLY newer than ours */
  novaVersao: string | null;
  /** did this run send the ping that counts as "active instance this week"? */
  contou: boolean;
  erro?: string;
};

export interface UpdateCheckDeps {
  versao?: string;
  agora?: Date;
  fetchImpl?: typeof fetch;
  configFile?: string;
}

/**
 * Runs the update-check. NEVER throws: any failure becomes `status: 'falhou'` — this path
 * can't become a reason for "Statfeed won't open" (same rule as `raw-write-error`).
 *
 * Off by default. As long as the URLs aren't written to `config.json`, this function
 * doesn't open any connection — turning on the external channel is that decision's call.
 */
export async function updateCheck(deps: UpdateCheckDeps = {}): Promise<UpdateCheckResult> {
  const { agora = new Date(), fetchImpl = fetch, configFile = configPath() } = deps;
  const versao = deps.versao ?? appVersion();
  const desligado: UpdateCheckResult = { status: 'desligado', latest: null, novaVersao: null, contou: false };

  const cfg = readConfig(configFile);
  if (!cfg.updateLatestUrl && !cfg.updateCountUrl) return desligado;

  let latest: string | null = null;
  let contou = false;
  try {
    if (cfg.updateCountUrl && podeContar(agora, cfg.updateCountedAt)) {
      const resposta = await fetchImpl(cfg.updateCountUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // the ping's entire body. If anyone ever adds a field here, they're
        // breaking the privacy rule and the Privacy page in the same commit.
        body: JSON.stringify({ version: versao }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (resposta.ok) {
        // the anchor only advances when the ping ARRIVED. A Worker that's down means trying
        // again on the next boot: the rule is "at most one COUNT every 7 days", and an
        // attempt that didn't arrive didn't count anything.
        contou = true;
        // `updateCountedWeek: undefined` ERASES the old gauge's key: `writeConfig`
        // merges and `JSON.stringify` omits undefined. Without this, the config of anyone
        // who already ran the previous version would forever keep a field nobody reads
        // anymore — and this is a file the user can open to check what the product stores about them.
        writeConfig({ updateCountedAt: agora.getTime(), updateCountedWeek: undefined }, configFile);
        latest = versaoDaResposta(await resposta.json());
      }
    }
    // the cheap question, which can be asked on every boot: a static file, no KV. Only
    // needed when the weekly ping didn't run (it already brings the answer along with it).
    if (latest === null && cfg.updateLatestUrl) {
      const resposta = await fetchImpl(cfg.updateLatestUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (resposta.ok) latest = versaoDaResposta(await resposta.json());
    }
  } catch (err) {
    return { status: 'falhou', latest: null, novaVersao: null, contou, erro: String(err) };
  }

  return {
    status: 'ok',
    latest,
    novaVersao: latest && versaoMaisNova(latest, versao) ? latest : null,
    contou,
  };
}

function versaoDaResposta(corpo: unknown): string | null {
  const v = (corpo as { version?: unknown } | null)?.version;
  return typeof v === 'string' ? v : null;
}
