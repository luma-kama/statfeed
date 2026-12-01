// web/src/i18n/he/hud.ts — Hebrew mirror of ../pt-BR/hud.ts. Parity checked
// at compile time by `satisfies Record<DictKey, string>` in ../index.ts, and
// in the opposite direction (a key only here) by the bidirectional test in ../index.test.ts.
//
// VOCABULARY — the argument that decides this file: Rocket League is NOT
// localized into Hebrew. The Israeli player reads "Epic Save", "Hat Trick",
// "MVP", "Demolished" in ENGLISH on the game's own screen, and that's how they
// talk. This HUD is the badge layer that mirrors the game's own statfeed, so
// the transliterated community term is the right choice here (סייב, דמו, אסיסט,
// פליפ ריסט, פול שוט, טרטל), and the Latin acronym stays Latin where it's an
// icon (MVP, VS, OT, SFS). The spelled-out full-Hebrew form lives in match.ts —
// a deliberate contrast, per the per-surface vocabulary rule.
// Where Hebrew has a short word the player would say anyway, it wins over the
// anglicism: גול, מציל, מרחוק, אווירי, בקורה, מספריים.
//
// Two rules inherited from en/hud.ts apply the same way:
// (1) TERSE — goal seals are adjectival ("אווירי", "אחורה", "מרחוק"),
//     never "שער אווירי"; the expository form is match.ts's.
// (2) Arena environments: here they WERE translated, unlike en (which kept
//     them since they're the game's own labels). Reason: they're common
//     weather words (לילה/גשם/שלג) and the arena's PROPER name stays Latin
//     next to it ("Mannfield · סערה") — a Hebrew reader reads the weather in Hebrew.
//
// RTL: logical order, zero control marks. The "{n}x" keeps the Latin x on
// purpose — it's the compact convention the player already reads ("3x"), and
// the bidi resolves the number+x pair as a single block (measured in Chrome).
export const hud = {
  // events (EVENT_META, events.ts)
  evGoal: 'גול',
  evHatTrick: 'האט־טריק',
  evAerialGoal: 'אווירי',
  evLongGoal: 'מרחוק',
  evBackwardsGoal: 'אחורה',
  evOvertimeGoal: 'בהארכה',
  evTurtleGoal: 'טרטל',
  evPoolShot: 'פול שוט',
  evBicycleGoal: 'מספריים',
  evEpicSave: 'סייב אפי',
  evSavior: 'מציל',
  evPlaymaker: 'פליימייקר',
  evFlipReset: 'פליפ ריסט',
  evBicycleHit: 'מספריים',
  evMVP: 'MVP',
  evSave: 'סייב',
  evDemolish: 'דמו',
  evCrossbarHit: 'בקורה',
  traveOfensiva: 'התקפית',
  traveDefensiva: 'הגנתית',
  // invariant across all 11 languages (RL statfeed label)
  evClearBall: 'CLEAR BALL',
  // invariant across all 11 languages (native in-game statfeed label, finding 1)
  evCenterBall: 'CENTER BALL',
  evShot: 'בעיטה',
  evAssist: 'אסיסט',
  evLowFive: 'לואו פייב',
  // ?view=score extract row label (KickoffWon). Best-effort, flagged for native review.
  evKickoffWon: 'מגע ראשון',

  // rotating tables (tables.ts, POOL)
  tblAssists: 'אסיסטים',
  tblSaves: 'סייבים',
  tblChutes: 'בעיטות',
  tblDemos: 'דמואים',
  tblBatidas: 'התנגשויות',
  tblSavesEpicos: 'סייבים אפיים',
  tblGolsAereos: 'גולים אוויריים',
  tblBicicletas: 'מספריים',
  tblBoostGasto: 'בוסט שנוצל',

  // player cards (PlayerCards.tsx)
  statAssist: 'אסיסט',
  statChutes: 'בעיטות',
  statDemol: 'דמו',
  demolido: 'קיבל דמו',
  jaCruzouCaminho: 'כבר נפגשתם בעבר',
  pontosLabel: 'נקודות',
  rlMvpLabel: 'RL MVP', // invariant across all 11 languages (RL/MVP are universal terms)
  statfeedScoreLabel: 'Statfeed Score',
  boostLabel: 'בוסט',

  // timeline (TimelineBar.tsx)
  linhaDoTempo: 'ציר הזמן',
  timelineVazia: 'המשחק יספר כאן את הסיפור שלו…',
  otLabel: 'OT',
  // VIEW toggle (A3): combines two already-invariant terms — invariant
  // across all 11 languages.
  viewCenterClearLabel: 'CENTER/CLEAR',

  // moment board (MomentBoard.tsx) — "מס׳" (geresh, no escape) is the
  // Hebrew abbreviation for "number"; pt-BR's ordinal "{n}º" has no digit
  // form in Hebrew, so it becomes a cardinal preceded by מס׳.
  assistMin: 'אסיסט',
  posseDeBola: 'החזקת כדור',
  bolaMin: 'כדור',
  momentoContagem: '{rotulo} מס׳ {n} שלו במשחק',
  momentoTop: '(מקום {rank})',

  // goal screen (GoalReplay.tsx)
  chuteLabel: 'בעיטה',
  cartaAltura: 'גובה',
  cartaDistancia: 'מרחק',
  cartaEntradaLabel: 'כניסה',
  cartaNaPartida: 'במשחק',
  cartaGolGenerico: 'שער',
  cartaCelulaVirada: 'מהפך',
  cartaCelulaBotouNaFrente: 'יתרון',
  cartaCelulaEmpatou: 'השוואה',
  cartaCelulaNoEstouro: 'שנייה אחרונה',
  cartaFaixaVirada: 'שער המהפך',
  cartaFaixaBotouNaFrente: 'שער היתרון',
  cartaFaixaEmpatou: 'שער השוואה',
  cartaFaixaNoEstouro: 'שער בשנייה האחרונה',
  cartaFaixaClutch: 'שער קלאץ׳',
  cartaFaixaOvertime: 'שער בהארכה',
  cartaLinha2Carreira: 'בקריירה',
  cartaLinha2Partida: 'במשחק',
  // "מס׳" (geresh, no escape) is the Hebrew abbreviation for "number" — same
  // call as momentoContagem above (no digit-based ordinal form in Hebrew).
  cartaOrdinalGenerico: 'מס׳ {n}',

  // MOMENT chip on the goal screen — flagged for native
  // review (5 new keys; `evOvertimeGoal`/`evHatTrick` reused).
  momentoVirada: 'שער המהפך',
  momentoBotouNaFrente: 'עולה ליתרון',
  momentoEmpatou: 'משווה',
  momentoNoEstouro: 'שער בשנייה האחרונה',
  momentoClutch: 'CLUTCH', // invariant across all 11 languages

  // live dashboards (Dashboard.tsx)
  dashboardLabel: 'דאשבורד',
  progressoRecorde: 'התקדמות אל השיא',
  partidaAtual: 'המשחק הנוכחי',
  semRecordesAindaJogueAPrimeira: 'עדיין אין שיאים — שחק את המשחק הראשון',
  semLancesAinda: 'אין עדיין מהלכים',

  // OBS overlay (Overlay.tsx) — seguidaSing/Plural stay identical: "ברצף" is
  // adverbial in Hebrew and doesn't inflect (the same degradation accepted in en).
  sessaoLabel: 'סשן',
  seguidaSing: 'ברצף',
  seguidaPlural: 'ברצף',
  poweredBy: 'מופעל על ידי',

  // Hud.tsx — between-match screens (idle/free play/intro/postgame) + live
  ariaPartidaNumero: 'משחק מספר {n}',
  partidaNumeroLabel: 'משחק מס׳',
  qualJogadorVoce: 'איזה שחקן אתה?',
  // Hud.tsx#OwnerQuestion — "is this profile also you?" (between matches only; dono-multiperfil T3)
  ownerAskOne: 'האם הפרופיל הזה גם שלך?',
  ownerAskMany: 'איזה מאלה הוא שלך?',
  ownerMine: 'זה שלי',
  ownerNotMe: 'זה לא אני',
  ownerNoneOfThese: 'אף אחד מאלה',
  ownerNoOtherAccount: 'אין לי חשבון נוסף',
  ownerNotNow: 'לא עכשיו',
  ownerPortalLine: 'יש פרופילים לאישור: הגדרות › הפרופילים שלך',
  ownerConfirmedUndo: '{name} הוא עכשיו הפרופיל שלך. לביטול: הגדרות › הפרופילים שלך',
  ownerMatchesOne: 'משחק {n}',
  ownerMatchesMany: '{n} משחקים',
  ownerErrFailed: 'זה לא עבד. נסו שוב.',
  ownerErrPortal: 'הפרופיל הזה כבר שיחק עם אחד הפרופילים שלך: אשרו בהגדרות › הפרופילים שלך.',
  tiltAviso: '{n} הפסדים ברצף — קח נשימה',
  pausaLabel: 'מושהה',
  timeAzul: 'כחול',
  timeLaranja: 'כתום',
  sessaoAtualLabel: 'הסשן הנוכחי',
  saldoLabel: 'הפרש',
  mvpLabel: 'MVP',
  vitoriaLabel_one: 'ניצחון',
  vitoriaLabel_other: 'ניצחונות',
  derrotaLabel_one: 'הפסד',
  derrotaLabel_other: 'הפסדים',
  logoTagline: 'המשחקים שלך, בשידור',
  statusConectado: 'מחובר — ממתין למשחק',
  portalLinkLabel: 'פורטל',
  treinoStatusPill: 'אימון חופשי — לא נספר כמשחק',
  treinoLivreKicker: 'אימון חופשי',
  // קמ״ש (gershayim, no escape) is the unit an Israeli reads without thinking;
  // Latin "km/h" would stick out as a foreign body in the middle of the Hebrew.
  ultimoGolKmh: 'הגול האחרון · קמ״ש',
  melhorTreinoKmh: 'הטוב באימון · קמ״ש',
  // no {n}: the number is separate, in the <b> next to it (Hud.tsx:351), and
  // the label comes from `plural()`, which does NOT substitute a placeholder —
  // an {n} here would show up raw on screen. Same reason pt-BR/en don't have one either.
  golNoTreino_one: 'גול באימון',
  golNoTreino_other: 'גולים באימון',
  golMaisForteCarreira: 'הגול החזק בקריירה:',
  recordeBatidoHoje_one: 'שיא נשבר היום',
  recordeBatidoHoje_other: 'שיאים נשברו היום',
  proximasMetas: 'היעדים הבאים',
  formaLabel: 'כושר',
  vdCurto: 'נ–ה',
  winPercentLabel: 'אחוז ניצחון',
  statfeedScoreMed: 'Statfeed Score ממוצע',
  ultimasLabel: 'אחרונים',
  recordePessoal: 'שיא אישי',
  sequenciaLabel: 'רצף',
  sequenciaCarreiraLabel: 'רצף הקריירה',
  partidaEncontrada: 'נמצא משחק',
  vsLabel: 'VS',
  xContra: '{n}x נגד',
  xNoSeuTime: '{n}x בקבוצה שלך',
  xEncontros: '{n}x',
  voceLabel: 'אתה',
  fimDeJogo: 'סוף המשחק',
  mapaDeToques: 'מפת נגיעות',
  sessaoDoisPontos: 'סשן:',
  sessaoTitulo: 'סשן',
  desdeSufixo: ' · לפני {e}',

  // kickoff widget (E10, kickoff.ts) — recaps the kickoff that just
  // happened; kickoffGolContagem counts BOTH teams (goals in the MATCH so
  // far), unlike GoalReplay.tsx's own match-goal stat cell (just the scorer's own goals)
  kickoffLabel: 'פתיחה',
  kickoffGolContagem: 'מס׳ {n} במשחק',

  // waiting-screen targets (goals.ts)
  facaLabel: 'הגע ל־{n}',
  partidaNumeroMeta: 'משחק מס׳ {n}',
  proximaPartidaJa: 'זה המשחק הבא!',
  emNJogos: 'בעוד {n} משחקים',

  // format.ts — arena environment (arena name NEVER translates) + reunion storyline
  envNight: 'לילה',
  envRainy: 'גשם',
  envStormy: 'סערה',
  envSnowy: 'שלג',
  envDusk: 'דמדומים',
  envDawn: 'שחר',
  envDay: 'יום',
  envFoggy: 'ערפל',
  agoraLabel: 'עכשיו',
  reencontroAmigo: 'חבר',
  reencontroAdversario: 'יריב',

  // See ../pt-BR/hud.ts for the full comment.
  janelaHoje: 'היום',
  janelaSemana: '7 ימים',
  janelaMes: '30 ימים',
  janelaSempre: 'כל הזמנים',
  recordeGoals: 'הכי הרבה גולים במשחק',
  recordeAssists: 'הכי הרבה אסיסטים',
  recordeSaves: 'הכי הרבה סייבים',
  recordeDemos: 'הכי הרבה דמואים',
  recordeScore: 'הניקוד הגבוה ביותר',
  recordeRating: 'הציון הטוב ביותר',
  recordeRout: 'הניצחון הסוחף ביותר',
  recordeOvertime: 'ההארכה הארוכה ביותר',
  recordeGoalSpeed: 'הגול החזק ביותר',
  recordeWinStreak: 'רצף ניצחונות',
  recordeKickoffsWon: 'הכי הרבה פתיחות שנוצחו במשחק',
  // "Carried and lost" badge: a high score in a loss is the respect
  // the result refuses to give — a separate record, not "recordeRating".
  recordeRatingLoss: 'הציון הטוב ביותר בהפסד',

  // See ../pt-BR/hud.ts. `_other` covers dual+plural+many (Hebrew's
  // dual isn't used after a numeral — see the note in ./portal.ts).
  // recordeUnidadeSaldo: the "+" goes AFTER the word ("הפרש +3") because in
  // Hebrew logical order the noun comes first; measured in Chrome, it reads
  // correctly right to left (הפרש → + → 3).
  recordeUnidadeGols_one: '{n} גול', recordeUnidadeGols_other: '{n} גולים',
  recordeUnidadeAssists_one: '{n} אסיסט', recordeUnidadeAssists_other: '{n} אסיסטים',
  recordeUnidadeSaves_one: '{n} סייב', recordeUnidadeSaves_other: '{n} סייבים',
  recordeUnidadeDemos_one: '{n} דמו', recordeUnidadeDemos_other: '{n} דמואים',
  recordeUnidadeShots_one: '{n} בעיטה', recordeUnidadeShots_other: '{n} בעיטות',
  recordeUnidadeVitorias_one: '{n} ניצחון', recordeUnidadeVitorias_other: '{n} ניצחונות',
  recordeUnidadeKickoffs_one: '{n} פתיחה', recordeUnidadeKickoffs_other: '{n} פתיחות',
  recordeUnidadeSaldo: 'הפרש +{n}',

  // vitrine mode (S8): badge marking fake data (SKINS.md rule 8).
  vitrineExemploLabel: 'דוגמה',
  seloAoVivo: 'שידור חי',
  seloAtraso: 'בהשהיה',
  seloReprise: 'שידור חוזר',

  // Simulated Tournament (T3, internal backlog item for the simulated tournament).
  torneioSeloSimulado: 'תרחיש מדומה',
  torneioLabel: 'טורניר מדומה',
  torneioRodadaR1: 'סיבוב 1',
  torneioRodadaR2: 'סיבוב 2',
  torneioRodadaQF: 'רבע גמר',
  torneioRodadaSF: 'חצי גמר',
  torneioRodadaF: 'גמר',
  torneioSegundaChance: 'הזדמנות שנייה',
  torneioMd3Label: 'MD3',
  torneioSerieLabel: 'סדרה',
  torneioJogoDaSerie: 'משחק {n}',
  torneioCampeaoLabel: 'אלוף',
  torneioEliminadoLabel: 'הודח',
  torneioAbandonouLabel: 'פרש',
  torneioAvancouLabel: 'התקדם',
  torneioCaminhoTitulo: 'הדרך לתואר',
  torneioAdversarioNaFinal: 'היריב בגמר',
  torneioJogosContagem_one: '{n} משחק',
  torneioJogosContagem_other: '{n} משחקים',

  // HUD preset editor (E6)
  editorTitulo: 'עורך ה-HUD',
  editorAbaEspera: 'מסך המתנה',
  editorAbaPosJogo: 'אחרי המשחק',
  editorCatalogoTitulo: 'קטלוג הרכיבים',
  editorAbrirCatalogo: 'הוספת רכיב',
  editorCriarDoZero: 'להתחיל מאפס',
  editorPresetsCurados: 'הגדרות קבועות מראש',
  // Curated-preset sidebar labels (DISPLAY only — see arrangement.ts#CURATED_PRESET_LABEL_KEY).
  editorPresetOficial: 'רשמי',
  editorPresetCompacto: 'קומפקטי',
  editorPresetEssencial: 'רק החיוני',
  editorLigado: 'פעיל',
  editorDesligado: 'כבוי',
  editorObrigatorioNota: 'תמיד גלוי',
  editorImpossivelTitulo: 'מחוץ ל-Stats API',
  editorImpossivelTexto: 'MMR, מפה מוקטנת ומיקום רציף לא קיימים ב-Stats API — הם לא יופיעו כאן.',
  editorRankDigitado: 'את/ה מזין/ה את הדרגה בעצמך — Stats API לא מספקת אותה.',
  editorEscalaLabel: 'גודל',
  editorEscalaCompacto: 'קומפקטי',
  editorEscalaNormal: 'רגיל',
  editorEscalaGrande: 'גדול',
  editorOpacidadeLabel: 'שקיפות',
  editorOpacidadeNormal: 'רגילה',
  editorOpacidadeRecuado: 'מוחלשת',
  editorColunaLabel: 'עמודה {n}',
  editorCalmoAoVivo: 'רגוע בשידור חי',
  editorCalmoAoVivoDesc: 'מקפיא את אנימציית הכניסה במהלך הנקודה',
  editorOlhoDeLonge: 'מבט מרוחק',
  editorNomePresetPlaceholder: 'שם ההגדרה',
  editorSalvar: 'שמירה',
  editorSalvarComoNovo: 'שמירה כחדש',
  editorSalvo: 'נשמר',
  editorErroSalvar: 'לא ניתן לשמור — נסה שוב',
  editorExcluir: 'מחיקה',
  editorVoltarAoHud: 'חזרה ל-HUD',
  editorSemPartidaAviso: 'עדיין אין משחק אמיתי — מוצגת סצנת דוגמה',
  editorCarregando: 'טוען…',
  editorPesoHeroi: 'גיבור',
  editorPesoPainel: 'פאנל',
  editorPesoFaixa: 'רצועה',
  editorPesoPill: 'תגית',
  editorFechar: 'סגירה',

  // "How long ago" — see pt-BR/hud.ts for the design note. Same one/other
  // simplification the rest of this dictionary already uses for Hebrew (no dedicated
  // dual form for "2" — see records.ts).
  relativoHoje: 'היום',
  relativoOntem: 'אתמול',
  relativoWrapper: 'לפני {frase}',
  relativoDias_one: '{n} יום',
  relativoDias_other: '{n} ימים',
  relativoSemanas_one: '{n} שבוע',
  relativoSemanas_other: '{n} שבועות',
  relativoMeses_one: '{n} חודש',
  relativoMeses_other: '{n} חודשים',
  relativoAnos_one: '{n} שנה',
  relativoAnos_other: '{n} שנים',
  relativoAnosEMeses: '{anos} ו-{meses}',

  // podio-v2 ("Capa do jogo"): own section at the END
  // of the object, prefix podio* (placar-v2's own session uses placar*).
  podioRecordeIgualado: 'השווה את השיא',
  podioMvpDaCarreira: 'MVP בקריירה',
  // placar v2 (revamp-v2, live scoreboard empty state) — see pt-BR/hud.ts.
  placarPrimeiraPartida: 'משחק ראשון',
};
