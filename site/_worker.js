// site/_worker.js — the tape gate: the ONLY program the site runs at the edge. Cloudflare Pages invokes it just for the
// addresses in _routes.json (the recordings' folder and the spellings of it that the static layer would normalize into it);
// every other address is served as a plain file, with _redirects and _headers, and never reaches this code.
//
// What it does: it stops serving a recording that is 90 days old. That is all it decides. It takes no data of its own, stores
// nothing and writes no log. It does not look at who is asking: no IP, country, user agent, referer, cookie or body is read here.
// The request is handed whole to the site's own file layer, as that layer received it before this program existed; the hosting
// platform measures requests by itself (and may keep logs if the project turns them on), which this code neither sees nor controls.
// build.test.mjs reads this file, allows only the words it needs, and fails on anything else.
//
// If anything goes wrong in here the answer is an error, never the file.
import { liveGate } from './tape-gate.mjs';

// No body, no header: a refusal says nothing but its status.
const refuse = (status) => new Response(null, { status });

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(404);
      if (!liveGate(url.pathname, Date.now())) return refuse(404);
      // Ask the static layer for exactly the path that was judged (no query, dot segments already resolved).
      const res = await env.ASSETS.fetch(new Request(url.origin + url.pathname, request));
      // A name that does not exist is answered by Pages with the home page and a 200: that is not a recording.
      if (res.status === 200 && (res.headers.get('content-type') || '').startsWith('text/html')) return refuse(404);
      return res;
    } catch {
      return refuse(500);
    }
  },
};
