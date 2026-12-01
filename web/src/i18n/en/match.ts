// web/src/i18n/en/match.ts — English mirror of ../pt-BR/match.ts. Not a literal
// translation: the Cronica templates in particular read as match-recap prose,
// not machine-translated Portuguese — this is meant to already read polished.
export const match = {
  // shared.tsx — RL vocabulary (EventName → label) in the EXPOSITORY register:
  // this is prose, not a broadcast badge, so the terms are spelled out the way
  // the game itself names the event ("Demolition", "Overtime Goal", "Bicycle
  // Hit"), while hud.ts keeps the terse badge form ("Demo", "OT Winner",
  // "Bicycle"). That contrast is deliberate and load-bearing —
  // the per-surface vocabulary rule. Prefix `mev`
  // (a review finding: hud.ts has its own ev*, same keys collided on the spread).
  // "Save"/"Epic Save"/"Savior" read the same on both surfaces because English
  // has no expository alternative — but the pt-BR pair diverges (its prose names
  // for save and demolition differ from the badge ones), so the reuse rule (equal
  // in BOTH languages) still doesn't fire and the keys stay separate.
  mevGoal: 'Goal', mevShot: 'Shot', mevSave: 'Save', mevEpicSave: 'Epic Save',
  mevSavior: 'Savior', mevAssist: 'Assist', mevDemolish: 'Demolition', mevCrossbarHit: 'Crossbar',
  mevHatTrick: 'Hat Trick', mevAerialGoal: 'Aerial Goal', mevOvertimeGoal: 'Overtime Goal',
  mevPoolShot: 'Pool Shot', mevBicycleHit: 'Bicycle Hit', mevBicycleGoal: 'Bicycle Goal',
  mevFlipReset: 'Flip Reset', mevLongGoal: 'Long Goal', mevBackwardsGoal: 'Backwards Goal',
  mevTurtleGoal: 'Turtle Goal', mevPlaymaker: 'Playmaker', mevMVP: 'MVP', mevWin: 'Win',
  // Verbatim label from the game's own popup,
  // identical across all 11 languages — same treatment as MVP.
  mevCenterBall: 'CENTER BALL', mevClearBall: 'CLEAR BALL',

  // shared.tsx — pesoDoGol/origemDoGol
  pesoVitoria: 'Game-winner.', pesoEmpata: 'Ties it up.',
  pesoColoca: 'Puts the {cor} team in front.', pesoAmplia: 'Extends it to {s}.', pesoDiminui: 'Cuts it to {s}.',
  origemAssistencia: 'assist from {nome}', origemDesviou: 'deflected off {nome}', origemDesvio: 'deflected in',
  origemIndividual: 'unassisted',

  // team colors
  mTimeAzul: 'Blue', mTimeLaranja: 'Orange', timeAzulMaiusc: 'BLUE', timeLaranjaMaiusc: 'ORANGE',

  // Transmissao.tsx / NoAr
  croNoAr: 'On Air', croAntesDoSaque: 'Before kickoff',
  croAjudaPre: 'Hit ', verboReproduzir: 'Play',
  croAjudaTexto: ' or click a moment on the tape to relive the match play by play.',
  croOtQuando: 'Overtime · {clock} into OT', croRestantes: '{clock} left',
  subDemolido: "Opponent demolished — the Stats API doesn't report the victim.",
  subTravessao: 'Ball hit the crossbar and bounced away.',
  subFinalizacao: 'Shot on goal — saved or off target.',
  croTimeGenerico: 'Team {cor}',
  // unidadeAltura serves two shapes: inline in Cronica ("3.4 m in height") and as
  // a standalone tile caption under a big number in Transmissao. "high" reads
  // better inline but is a poor tile label — "in height" is the only form that
  // holds in both, so it stays.
  unidadeKmh: 'km/h', unidadeMetros: 'meters', unidadeAltura: 'in height',
  unidadePlacar: 'score', unidadePesoRs: 'SFS weight',

  // Scorebug.tsx
  croReprise: 'Replay', croOtSuddenDeath: 'Overtime · sudden death', croTempoNormal: 'Regulation',

  // TimelineTape.tsx
  croFitaTitulo: 'The match tape — every mark is a recorded event',
  croLances_one: '{n} play', croLances_other: '{n} plays',
  croProrrogacaoMaiusc: 'OVERTIME',

  // ReplayControls.tsx
  replayAnterior: '◀ Previous', replayPausar: '❚❚ Pause', replayReproduzir: '▶ Play',
  replayProximo: 'Next ▶', replayInicio: 'Start',
  replayDica: '← → step by step · space plays/pauses · click the tape to seek',

  // GoalBook.tsx
  croLivroGols: 'Goal book — {n}, with origin, physics and weight',
  colRelogio: 'Clock', colAutor: 'Scorer', colOrigem: 'Origin', colDistancia: 'Distance', colPesoRS: 'SFS Weight',
  notaPesoRsTexto: ' is the real lever of the Statfeed Score: a goal is worth more when it ties the game, breaks a tie, or comes late. Capped at 3.00.',

  // GoalLadder.tsx
  croEscadaTitulo: 'Goal ladder — ', croGolsTotal_one: '{n} goal', croGolsTotal_other: '{n} goals',

  // MatchAggregates.tsx
  croAgregadosTitulo: 'Match totals',
  croBoostGasto: 'Boost used — my team only', croDoSaqueAoFim: 'kickoff to final whistle',
  croViradaNotaPre: 'Comeback: from ', croGolAtras_one: '{n} goal down', croGolAtras_other: '{n} goals down',
  aggBoostNotaPre: 'The Stats API ', aggBoostNotaBold: "never sends the opponent's boost",
  aggBoostNotaPos: " — that's why only my team shows up here.",

  // MatchFlow.tsx
  croFluxoTitulo: 'Match flow — who was ahead, and what everyone did, on the same time axis',
  croEmpateEixo: 'tied', croVantagemL1: 'ADVANTAGE', croVantagemL2: 'FOR MY TEAM',
  legendaAzul: 'Blue ahead', legendaLaranja: 'Orange ahead', legendaTraveDemolicao: 'Crossbar / demo',

  // MatchSheet.tsx
  croFichaTitulo: 'Match sheet',

  // PlayerAnalysis.tsx
  croStatfeedScoreTitulo: 'Statfeed Score for the match — 0–10 rating, independent of the result',
  croConversaoTitulo: 'Conversion — shots that became goals',
  croNotaNeutraPre: 'The rating is ', croNotaNeutraBold: 'independent of the result',
  croNotaNeutraPos: ': it measures impact per minute, weighted by scoreboard and clock situation.',
  croNotaExcecaoPre: " That's why ", croNotaExcecaoPos: ' can be the best player on the field in a match their team lost.',
  croBarraLegenda: 'Light bar = shots, amber = goals. ',
  croGolsEmFinalizacoes: '{n} goals in {m} shots',
  croAproveitamentoPartida: ' — {pct}% conversion in the match.',

  // DossieKpis.tsx
  croPlacarFinal: 'Final score', croDecididoNaProrrogacao: 'decided in overtime',
  croMeuStatfeedScore: 'My Statfeed Score', croPossePartida: "My team's possession",
  croPctAdversario: '{pct}% for the opponent', croGolsNaPartida: 'Goals in the match',
  croEmClockDeRelogio: ' in {clock} on the clock', croGolMaisForte: 'Hardest goal', croGolMaisDistante: 'Longest goal',

  // Dossie.tsx
  croMapaToques: 'Touch map — where everyone touched the ball',
  croDirbar: "↑ My team's attack · ↓ Opponent's attack",

  // Cronica.tsx — header and prose.
  // The three calls left open here:
  // · '{n}v{n}' CONFIRMED over "N vs N" — the game's own playlist names are
  //   "Duel 1v1"/"Doubles 2v2"/"Standard 3v3"; no RL player writes "3 vs 3".
  // · 'no scares' DROPPED for 'never in doubt' — the first is British caster
  //   slang, the second is neutral broadcast English an NA/EU/AU audience all
  //   read the same way (and echoes "Cruised" in the match list synopsis).
  // · deck fragments stay lowercase because they're concatenated (croEsteve +
  //   croE + croTerminouComPre); the sentence-start capital is a code job, not a
  //   value one — registered, not faked here.
  croFormatoEquipes: '{n}v{n}',
  croMancheteOt: '{meu}–{dele}, in overtime.', croMancheteVirada: '{meu}–{dele}, a comeback win.',
  croMancheteFolgada: '{meu}–{dele}, never in doubt.', croManchetePadrao: '{meu}–{dele}.',
  croEsteve: 'Went ', croE: ' and ', croTerminouComPre: 'finished with ',
  croComHatTrick: ', with a hat trick from ', croUltimoSaiuDe: '. The last one came from ',
  croComProrrogacao: ', {clock} into overtime', croAosClock: ' at {clock}',
  croKmhMaisForte: 'km/h on the hardest shot', croElenco: 'The Cast', mStatfeedScoreLabel: 'Statfeed Score',

  // Cronica.tsx — play-by-play verbs (narration, simple past). Vivid over literal:
  // "rattled the crossbar", not "hit the crossbar".
  verboGoal: 'scored', verboShot: 'fired a shot', verboSave: 'made a save',
  verboEpicSave: 'pulled off an epic save', verboDemolish: 'demoed an opponent', verboCrossbarHit: 'rattled the crossbar',

  // Cronica.tsx — player role in the cast. Noun-phrase epithets take Title Case
  // ('The Wall'), full clauses take sentence case ('Sealed it in overtime').
  // "field", not "pitch": RL's own vocabulary is field (field awareness, half the
  // field) — "pitch" imports a football register the game never uses.
  papelDecisivoOt: 'Sealed it in overtime', papelMelhorPerdeu: 'Best on the field — and still lost',
  papelMelhor: 'Best on the field', papelHatTrick: 'Hat Trick', papelMuralha: 'The Wall',
  papelGarcom: 'The Playmaker', papelDiscreto: 'Quiet Night', papelCoadjuvante: 'Supporting Cast',

  // cronica-model.ts — act titles. Title Case KEPT — English sports
  // recaps headline their sections that way ("The Comeback That Sealed It"), and
  // the Cronica is a written recap, not a HUD label. "Level It" → "Tie It": the
  // first is British football, and "tie" already carries the concept in
  // pesoEmpata ("Ties it up.").
  croTituloProrrogacao: 'Overtime', croTituloSegundosFinais: 'The Final Seconds', croTituloSemGols: 'No Goals',
  croTituloAbertura: 'Opening the Scoring',
  croTituloGolsParaComecar_one: '{n} Goal to Open', croTituloGolsParaComecar_other: '{n} Goals to Open',
  croTituloViradaDecidiu: 'The Comeback That Sealed It', croTituloEmpate: 'The Equalizer',
  croTituloGolsAteEmpate_one: '{n} Goal to Tie It', croTituloGolsAteEmpate_other: '{n} Goals to Tie It',
  croTituloGolsEmSegundos_one: '{n} Goal in {s} Seconds', croTituloGolsEmSegundos_other: '{n} Goals in {s} Seconds',
  croTituloVirada: 'The Comeback', croTituloResposta: 'The Response',
  // Final-act title when the match ends by walkover (a badge, the
  // count doesn't change). {o} gets the already-translated label (t('walkover')).
  croTituloFimPor: 'Ended by {o}',
};
