// web/src/portal/pages/match/GoalLadder.tsx
// Score ladder: every goal of the match in order, who scored it, and the resulting score.
import { tCount, useT } from '../../../i18n';
import { clock, type Lance } from './shared';

export function GoalLadder({ lances, gols, sel, onSelect }: {
  lances: Lance[];
  gols: Lance[];
  sel: number;
  onSelect: (k: number) => void;
}) {
  const { lang, t } = useT();
  return (
    <div className="panel-2">
      <div className="eyebrow">{t('croEscadaTitulo')}{tCount(lang, 'croGolsTotal', gols.length)}</div>
      <div className="escada">
        {gols.map((g) => {
          const k = lances.indexOf(g);
          const lead = g.s0 === g.s1 ? 'tie' : g.s0 > g.s1 ? 'lead0' : 'lead1';
          return (
            <div key={k} className={`degrau t${g.team} ${lead}${k === sel ? ' sel' : ''}`} onClick={() => onSelect(k)}>
              <span className="t num">{g.metadata.ot ? '+' : ''}{clock(g.gameTime)}</span>
              <span className="who">
                {g.playerName}
                {g.assist && <span className="muted"> ← {g.assist}</span>}
                {g.metadata.ot && <span className="ot-flag"> OT</span>}
              </span>
              <span className="sc num">{g.s0}–{g.s1}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
