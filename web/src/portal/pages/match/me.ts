// web/src/portal/pages/match/me.ts
// "eu" of a match page: with several Owner profiles in the same match it is the TITULAR's row
// (`MatchDetail.myPrimaryId`), with the old `find(isMe)` as the fallback (older server, or no titular).
interface WithMe<P extends { primaryId: string; isMe: boolean }> { myPrimaryId?: string | null; players: P[] }

export function findMe<P extends { primaryId: string; isMe: boolean }>(d: WithMe<P>): P | undefined {
  if (d.myPrimaryId) {
    const titular = d.players.find((p) => p.primaryId === d.myPrimaryId);
    if (titular) return titular;
  }
  return d.players.find((p) => p.isMe);
}
