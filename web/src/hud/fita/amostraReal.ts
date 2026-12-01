// web/src/hud/fita/amostraReal.ts
// REAL lines from the tape recorded by the publisher on 08/29
// (`session-1788034711122.ndjson`, 2,538 lines / 4.1 MB, 11.2 min, 2 matches).
// The whole file stays OUT of git by design; these five lines are
// checked in so the tests bite into the REAL format instead of a synthetic one I
// designed myself — that's how the DELTA frame (warning 2 of the tape's README)
// became a test case instead of a footnote.
//
// Copied verbatim, only the `dt` of LINHA_CORTE kept at 0 as in the file — and only
// the `name` of player `Steam|me|0` (the Owner) swapped for the fictional "Vantage"
// (the real nick stays out of the code; only /live, with the user's own data,
// shows it). The `primaryId` `Steam|me|0` is the gate's token
// (live-publish.ts) and doesn't change — it's THAT the tests use to find the Owner.

/** line 1 — the cut-in. `status` is LEGACY: `reduce()` ignores it for phase
 *  (`state.ts` case 'status' returns `s`), and `parseFita` does the same on
 *  purpose — the parser has to track the SAME phase the reducer produces. */
export const LINHA_CORTE = "{\"dt\":0,\"msg\":{\"type\":\"status\",\"phase\":\"match\",\"newMatch\":true}}";

/** line 2 — FULL `live`: carries `teams`, `arena` and `session`. Only the first
 *  frame after a cut-in comes like this. */
export const LINHA_LIVE_COMPLETO = "{\"dt\":3,\"msg\":{\"type\":\"live\",\"phase\":\"stinger\",\"myRating\":6.5,\"pressure\":null,\"possession\":[0.5,0.5],\"ballSpeed\":0,\"score\":[0,0],\"clock\":300,\"overtime\":false,\"teams\":[{\"num\":0,\"colorPrimary\":\"1873FF\",\"colorSecondary\":\"E5E5E5\"},{\"num\":1,\"colorPrimary\":\"C26418\",\"colorSecondary\":\"E5E5E5\"}],\"arena\":\"cs_day_p\",\"session\":{\"wins\":0,\"losses\":0,\"streak\":0,\"form\":[],\"goalDiff\":0,\"mvps\":0,\"avgRating\":0,\"since\":\"2026-08-29T20:43:19.764Z\"},\"lastGoal\":null,\"matchGoals\":[],\"players\":[{\"primaryId\":\"Steam|me|0\",\"name\":\"Vantage\",\"team\":0,\"rating\":6.5,\"score\":0,\"goals\":0,\"assists\":0,\"saves\":0,\"shots\":0,\"demos\":0,\"touches\":0,\"carTouches\":0,\"boost\":33,\"bBoosting\":false,\"bDemolished\":false,\"attacker\":null,\"boostSpent\":0,\"eventCounts\":{}},{\"primaryId\":\"Epic|s1|0\",\"name\":\"Halcyon\",\"team\":1,\"rating\":6.5,\"score\":0,\"goals\":0,\"assists\":0,\"saves\":0,\"shots\":0,\"demos\":0,\"touches\":0,\"carTouches\":0,\"boost\":null,\"bBoosting\":false,\"bDemolished\":false,\"attacker\":null,\"boostSpent\":0,\"eventCounts\":{}},{\"primaryId\":\"PS4|s2|0\",\"name\":\"Ridgeback\",\"team\":0,\"rating\":6.5,\"score\":0,\"goals\":0,\"assists\":0,\"saves\":0,\"shots\":0,\"demos\":0,\"touches\":0,\"carTouches\":0,\"boost\":33,\"bBoosting\":false,\"bDemolished\":false,\"attacker\":null,\"boostSpent\":0,\"eventCounts\":{}},{\"primaryId\":\"PS4|s3|0\",\"name\":\"Comet\",\"team\":1,\"rating\":6.5,\"score\":0,\"goals\":0,\"assists\":0,\"saves\":0,\"shots\":0,\"demos\":0,\"touches\":0,\"carTouches\":0,\"boost\":null,\"bBoosting\":false,\"bDemolished\":false,\"attacker\":null,\"boostSpent\":0,\"eventCounts\":{}}]}}";

/** line 3 — an actual phase change. */
export const LINHA_PHASE = "{\"dt\":39,\"msg\":{\"type\":\"phase\",\"phase\":\"live\",\"session\":{\"wins\":0,\"losses\":0,\"streak\":0,\"form\":[],\"goalDiff\":0,\"mvps\":0,\"avgRating\":0,\"since\":\"2026-08-29T20:43:19.764Z\"}}}";

/** line 4 — DELTA `live`: WITHOUT `teams`/`arena`/`session`. This is warning 2 of
 *  the README ("testing an isolated frame will look wrong"); the `?? s.X` in the
 *  reducer is what covers it. */
export const LINHA_LIVE_DELTA = "{\"dt\":216,\"msg\":{\"type\":\"live\",\"phase\":\"live\",\"myRating\":6.5,\"pressure\":null,\"ballSpeed\":0,\"score\":[0,0],\"clock\":300,\"overtime\":false,\"lastGoal\":null,\"players\":[{\"primaryId\":\"Steam|me|0\",\"name\":\"Vantage\",\"team\":0,\"rating\":6.5,\"score\":0,\"goals\":0,\"assists\":0,\"saves\":0,\"shots\":0,\"demos\":0,\"touches\":0,\"carTouches\":0,\"boost\":33,\"bBoosting\":false,\"bDemolished\":false,\"attacker\":null,\"boostSpent\":0,\"eventCounts\":{}},{\"primaryId\":\"Epic|s1|0\",\"name\":\"Halcyon\",\"team\":1,\"rating\":6.5,\"score\":0,\"goals\":0,\"assists\":0,\"saves\":0,\"shots\":0,\"demos\":0,\"touches\":0,\"carTouches\":0,\"boost\":null,\"bBoosting\":false,\"bDemolished\":false,\"attacker\":null,\"boostSpent\":0,\"eventCounts\":{}},{\"primaryId\":\"PS4|s2|0\",\"name\":\"Ridgeback\",\"team\":0,\"rating\":6.5,\"score\":0,\"goals\":0,\"assists\":0,\"saves\":0,\"shots\":0,\"demos\":0,\"touches\":0,\"carTouches\":0,\"boost\":33,\"bBoosting\":false,\"bDemolished\":false,\"attacker\":null,\"boostSpent\":0,\"eventCounts\":{}},{\"primaryId\":\"PS4|s3|0\",\"name\":\"Comet\",\"team\":1,\"rating\":6.5,\"score\":0,\"goals\":0,\"assists\":0,\"saves\":0,\"shots\":0,\"demos\":0,\"touches\":0,\"carTouches\":0,\"boost\":null,\"bBoosting\":false,\"bDemolished\":false,\"attacker\":null,\"boostSpent\":0,\"eventCounts\":{}}]}}";

/** line 101 — discrete event, which passes through immediately (not coalesced at 4 Hz). */
export const LINHA_GOL = "{\"dt\":31,\"msg\":{\"type\":\"goal\",\"goal\":{\"playerName\":\"Halcyon\",\"team\":1,\"speedKmh\":108.35999298095703,\"shotFrom\":{\"x\":-586.8558959960938,\"y\":-3109.509765625,\"z\":207.14068603515625,\"team\":1},\"via\":[],\"impact\":null,\"speedRecord\":false,\"distRecord\":false,\"wallClock\":1788036225459},\"history\":[{\"playerName\":\"Halcyon\",\"team\":1,\"speedKmh\":108.35999298095703,\"shotFrom\":{\"x\":-586.8558959960938,\"y\":-3109.509765625,\"z\":207.14068603515625,\"team\":1},\"via\":[],\"impact\":null,\"speedRecord\":false,\"distRecord\":false,\"wallClock\":1788036225459}]}}";

/** The five in file order, as a genuinely short tape. */
export const FITA_REAL_CURTA = [LINHA_CORTE, LINHA_LIVE_COMPLETO, LINHA_PHASE, LINHA_LIVE_DELTA, LINHA_GOL].join('\n');

/** The Owner's name in this sample (fictional — see the comment at the top of the
 *  file); the `primaryId` that actually identifies them (`Steam|me|0`, from the
 *  gate) is real. */
export const OWNER_REAL = 'Vantage';
