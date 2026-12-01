// worker/update-check/src/index.js
//
// The active-instance counter allowed by the project's privacy rule. Cloudflare Worker + Workers KV.
//
// Design: the client limits itself
// to at most 1 ping per week (`server/src/update-check.ts`), so there is no
// session, cookie, token, or any way to tell one instance from another here —
// and that is the point, not a limitation: the privacy rule allows "no data beyond the
// version-check ping", and the Privacy page promises users that nothing is retained
// "beyond a count of active instances".
//
// WHAT THIS WORKER DOES NOT DO, and must keep not doing:
//  - does not read or store IP, User-Agent, Referer or any header;
//  - stores NOTHING per request — the only effect is `+1` on a per-week counter;
//  - does not put the received version in the key. Counting by version would be one more
//    dimension than the privacy rule allows, and the Privacy page talks about ONE number, not a table. The version
//    arrives because the ping is, by definition, a version check — and it is discarded.
//
// Known limitations, measured and accepted (not bugs, they are the price of having no ID):
//  - reinstalling the app or deleting the data folder makes the same machine count again in
//    the same week;
//  - `get` + `put` on KV is not atomic: two pings at the same instant can become one. The
//    error is always DOWNWARD, which is safe for a traction criterion — underestimating
//    delays the trigger, it never fires it undeservedly;
//  - anyone with `curl` can inflate the number. Without an identifier there is no way to prevent it, and
//    that is accepted: it is an order-of-magnitude gauge for a decision of ours, not a
//    contract with third parties.

/** The server's ISO-8601 week, in the key format: `2026-W35`. */
export function isoWeek(d) {
  const dt = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const diaDaSemana = dt.getUTCDay() || 7; // ISO: Sunday is 7
  dt.setUTCDate(dt.getUTCDate() + 4 - diaDaSemana); // Thursday decides the ISO year
  const inicioDoAno = Date.UTC(dt.getUTCFullYear(), 0, 1);
  const semana = Math.ceil(((dt.getTime() - inicioDoAno) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(semana).padStart(2, '0')}`;
}

const json = (corpo, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      // a count response must not be served from cache: every POST has to reach here
      'cache-control': 'no-store',
    },
  });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/' && url.pathname !== '/update-check') {
      return json({ error: 'not found' }, 404);
    }

    // GET counts nothing: it exists to check the Worker is up without polluting the metric
    // (and to give the client a second way out if the static file is down).
    if (request.method === 'GET') return json({ version: env.LATEST_VERSION ?? null });
    if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);

    // The body is read and DISCARDED. An old client (or someone curious with curl) may send
    // extra fields; none of it is looked at, and that is why none of it can leak into KV.
    try {
      await request.json();
    } catch {
      // an invalid body is no reason not to count: the instance is alive, which is the data point
    }

    const chave = `count:${isoWeek(new Date())}`;
    const atual = Number.parseInt((await env.COUNTS.get(chave)) ?? '0', 10) || 0;
    await env.COUNTS.put(chave, String(atual + 1));

    return json({ version: env.LATEST_VERSION ?? null });
  },
};
