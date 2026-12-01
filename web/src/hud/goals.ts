// web/src/hud/goals.ts
// "Next match" goals for the waiting screen: shown when there's NO record
// broken today. The recap is the past; whoever's in queue wants to know what to chase.
// The streak goal deliberately does NOT appear here — the center bar (StreakGoal)
// already is that; repeating it would be the same echo this lane removes from the rail.
// Own structural types to avoid a circular import with Hud.tsx.
import { t } from '../i18n';
import { recordLabel } from './skins/recordColors';

export interface GoalBest {
  id: string;
  label: string;
  value: number;
}

export interface NextGoal {
  icon: string; // icon name from the core set (icons.tsx)
  label: string;
  value: string;
}

// records attackable within a single match (the others — score, rating, blowout — depend
// on too much context to become a "next" goal)
const ICON: Record<string, string> = { assists: 'assist', saves: 'save', goals: 'goal', demos: 'demo' };

/** Up to 3 goals: beat the 2 lowest records + the next round match count. */
export function nextGoals(bests: GoalBest[], totalMatches: number, lang: string = 'pt-BR'): NextGoal[] {
  const out: NextGoal[] = [];

  const alvos = bests
    .filter((b) => ICON[b.id] !== undefined && b.value > 0)
    .sort((a, b) => a.value - b.value)
    .slice(0, 2);
  for (const b of alvos) {
    out.push({
      icon: ICON[b.id],
      // b.label comes ready-made from the server (server/src/stats.ts#personalBests);
      // recordLabel translates by id, falling back to the server's text (same design
      // as BestsTicker/RecordProgress — see recordColors.ts#RECORD_LABEL_KEY).
      label: `${recordLabel((chave) => t(lang, chave), b.id, b.label)} (${b.value})`,
      value: t(lang, 'facaLabel').replace('{n}', String(b.value + 1)),
    });
  }

  if (totalMatches > 0) {
    // always ahead: whoever's on match 60 aims for 70, not for 60 itself
    const alvo = Math.ceil((totalMatches + 1) / 10) * 10;
    const faltam = alvo - totalMatches;
    out.push({
      icon: 'ball',
      label: t(lang, 'partidaNumeroMeta').replace('{n}', String(alvo)),
      value: faltam === 1 ? t(lang, 'proximaPartidaJa') : t(lang, 'emNJogos').replace('{n}', String(faltam)),
    });
  }

  return out;
}
