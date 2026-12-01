// site/canary.mjs — run it right after publishing: is the tape gate really answering at this address?
//   node site/canary.mjs <base-url> [session-<epoch>.ndjson ...]     e.g. node site/canary.mjs https://example.test
// Besides the recording the pointer names, every file name given after the address is asked for by its real name: past its time, it must be
// refused in the straight spelling and in every disguised one; within its time, it must come out at its straight address.
// The FIRST line of the output says the instant every age is judged at and whose clock it is (the site's own, from the Date header of its
// answer, or this machine's); the line right before the verdict repeats it (when the run did not finish, both lines say so and state no instant). Exit 0 ONLY after printing "CANARY OK". Otherwise it prints one
// of four verdicts and exits 1: DELIVERED (an address may have handed out the file: treat it as open once the clocks are checked),
// REFUSED BY SOMETHING ELSE (no address that should refuse handed out the file, but the gate was not what answered: it may be absent),
// CONTROLS (the address did not answer like the site, a recording within its time did not come out, or a recording could not be judged)
// and DID NOT FINISH when the canary itself breaks (nothing can be concluded).
// The verdict is always the LAST line. Exit 2 = wrong use (nothing is asked). What it asks and how it judges: site/canary-lib.mjs.
// It always runs when started (no "is this the main module"
// test: that comparison can fail on another drive-letter case or through a link and would end in a silent exit 0). It sets
// process.exitCode and lets the process end by itself: an exit forced right after a print can cut the output on a Windows terminal.
import { runCanary, parseTapeNames, VERDICTS } from './canary-lib.mjs';

const base = process.argv[2];
const { names, bad } = parseTapeNames(process.argv.slice(3));
if (!base || !/^https?:\/\//.test(base)) {
  console.error('usage: node site/canary.mjs <base-url> [session-<epoch>.ndjson ...]   (for example http://127.0.0.1:8788)');
  process.exitCode = 2;
} else if (bad.length > 0) {
  // positions count from the address (the address is argument 1)
  const at = bad.map((n) => n + 1);
  console.error(`usage: node site/canary.mjs <base-url> [session-<epoch>.ndjson ...]   (${at.length > 1 ? `arguments ${at.slice(0, -1).join(', ')} and ${at[at.length - 1]} are not recording names` : `argument ${at[0]} is not a recording name`}: give the file name only, as it is written in the published folder, with no folder in front)`);
  process.exitCode = 2;
} else {
  process.exitCode = 1;
  try {
    const { outcome, lines, clockLine, warning, closing } = await runCanary(base, undefined, undefined, { names });
    console.log(clockLine);
    if (warning) console.log(warning);
    for (const line of lines) (line.startsWith('FAIL') ? console.error : console.log)(line);
    for (const line of closing) console.log(line);
    console.log(VERDICTS[outcome]);
    if (outcome === 'ok') process.exitCode = 0;
  } catch (err) {
    // the clock may or may not have been decided when the run broke, and this handler cannot tell which: it states no instant and says no more
    console.log('clock: the run did not finish, so no instant is stated here');
    console.error(`FAIL DID-NOT-FINISH the canary itself broke: ${String(err && err.message ? err.message : err)}`);
    console.log('clock: the run did not finish, so no instant is stated here: nothing can be concluded');
    console.log(VERDICTS.broke);
  }
}
