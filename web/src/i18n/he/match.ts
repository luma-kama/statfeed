// web/src/i18n/he/match.ts — Hebrew mirror of ../pt-BR/match.ts. Not a
// literal translation: the Cronica is a written match recap, so it reads like
// Israeli sports journalism, not machine-translated Portuguese.
//
// EXPOSITORY REGISTER (the opposite of ./hud.ts, and on purpose — the
// per-surface vocabulary rule): here it's PROSE,
// not a broadcast badge, so full Hebrew sports-press wording wins over the
// anglicism — שער (not גול), הצלה (not סייב), בישול (not אסיסט), הריסה
// (not דמו), כובש (not "scorer"). The two registers coexist in the same
// language exactly the way they do in Portuguese ("Defesa" in prose, "Save"
// in the badge): an Israeli shouts "סייב!" and then reads "הצלה" in the
// written recap. What has NO Hebrew form (פליפ ריסט, פול שוט) stays
// transliterated on both sides.
//
// THREE STRUCTURAL DECISIONS IN THIS FILE (not style, they break if changed):
// (1) GENDER in `{cor}`: the Hebrew adjective inflects, and mTimeAzul is
//     injected into `pesoColoca`/`croTimeGenerico` (shared.tsx:141,
//     Transmissao.tsx:90) AND used standalone (Scorebug.tsx:27,
//     MatchAggregates.tsx:25). "קבוצה" is feminine and would need "כחולה",
//     which is wrong standalone. Fix without touching code: both templates
//     were rewritten around "צד" (side, MASCULINE) — "הצד הכחול" — so the
//     same word "כחול" serves both standalone and interpolated. The callers'
//     `.toLowerCase()` is a no-op in Hebrew.
// (2) SCORELINE with no bidi ambiguity: "{meu} ל־{dele}" (the natural Hebrew
//     form, "3 ל־1") instead of en's dash ("{meu}–{dele}"). A dash between two
//     numbers in RTL is neutral and the pair's visual order is at the
//     algorithm's mercy; "ל־" is strongly RTL and anchors {meu} on the
//     right — which is where a Hebrew reader starts reading. Measured in Chrome.
// (3) `croE` serves TWO roles (Cronica.tsx:66 concatenates the lede; :68 is
//     the `.join()` separator for the hat-trick list). It became " ו" (vav
//     with no space on the right): in the lede it gives "מאחור וסיים"
//     (perfect) and in the list it gives "Alice וBob" (the normative form
//     would be "ו־Bob"). I chose the common path; flagged for native review.
// `abre()` (Cronica.tsx) capitalizes the 1st fragment: a harmless no-op in
// Hebrew, which has no case — nothing to do.
export const match = {
  // shared.tsx — game vocabulary (EventName → human label), prefix `mev`
  mevGoal: 'שער', mevShot: 'בעיטה למטרה', mevSave: 'הצלה', mevEpicSave: 'הצלה אדירה',
  mevSavior: 'המציל', mevAssist: 'בישול', mevDemolish: 'הריסה', mevCrossbarHit: 'פגיעה בקורה',
  mevHatTrick: 'האט־טריק', mevAerialGoal: 'שער אווירי', mevOvertimeGoal: 'שער בהארכה',
  mevPoolShot: 'פול שוט', mevBicycleHit: 'בעיטת מספריים', mevBicycleGoal: 'שער מספריים',
  mevFlipReset: 'פליפ ריסט', mevLongGoal: 'שער מרחוק', mevBackwardsGoal: 'שער לאחור',
  mevTurtleGoal: 'שער בטרטל', mevPlaymaker: 'מארגן המשחק', mevMVP: 'MVP', mevWin: 'ניצחון',
  // The exact wording from the game's own popup, identical across all 11 languages.
  mevCenterBall: 'CENTER BALL', mevClearBall: 'CLEAR BALL',

  // shared.tsx — pesoDoGol/origemDoGol
  pesoVitoria: 'שער הניצחון.', pesoEmpata: 'משווה את התוצאה.',
  pesoColoca: 'מעלה את הצד ה{cor} ליתרון.', pesoAmplia: 'מרחיב ל־{s}.', pesoDiminui: 'מקרב ל־{s}.',
  origemAssistencia: 'בישול של {nome}', origemDesviou: 'סטה מ־{nome}', origemDesvio: 'סטה בדרך',
  origemIndividual: 'מהלך אישי',

  // team colors — see note (1) at the top. No uppercase in Hebrew, so
  // timeAzulMaiusc repeats mTimeAzul's text; the emphasis is CSS's job.
  mTimeAzul: 'כחול', mTimeLaranja: 'כתום', timeAzulMaiusc: 'כחול', timeLaranjaMaiusc: 'כתום',

  // Transmissao.tsx / NoAr
  croNoAr: 'בשידור', croAntesDoSaque: 'לפני הפתיחה',
  croAjudaPre: 'לחץ על ', verboReproduzir: 'הפעל',
  croAjudaTexto: ' או על רגע בסרט כדי לחיות מחדש את המשחק רגע אחר רגע.',
  croOtQuando: 'הארכה · {clock} בהארכה', croRestantes: 'נותרו {clock}',
  subDemolido: 'יריב נהרס — ה־Stats API לא מדווח מי הקורבן.',
  subTravessao: 'הכדור פגע בקורה וחזר.',
  subFinalizacao: 'בעיטה למטרה — נעצרה או החטיאה.',
  croTimeGenerico: 'הצד ה{cor}',
  // unidadeAltura serves two shapes (inline in the Cronica and a tile
  // caption in the Transmissao): "גובה" (noun) is the only one that holds up in both.
  unidadeKmh: 'קמ״ש', unidadeMetros: 'מטרים', unidadeAltura: 'גובה',
  unidadePlacar: 'תוצאה', unidadePesoRs: 'משקל SFS',

  // Scorebug.tsx
  croReprise: 'שידור חוזר', croOtSuddenDeath: 'הארכה · מוות פתאומי', croTempoNormal: 'הזמן הרגיל',

  // TimelineTape.tsx
  croFitaTitulo: 'סרט המשחק — כל סימן הוא אירוע שנרשם',
  croLances_one: '{n} מהלך', croLances_other: '{n} מהלכים',
  croProrrogacaoMaiusc: 'הארכה',

  // ReplayControls.tsx — the media triangles are NOT mirrored (measured in
  // Chrome) and player convention doesn't mirror transport controls in RTL:
  // ◀ stays "previous" and ▶ "next", in the same positions as pt-BR. The
  // arrows in `replayDica` are the PHYSICAL ← → keys, not a direction affordance.
  replayAnterior: '◀ הקודם', replayPausar: '❚❚ השהה', replayReproduzir: '▶ הפעל',
  replayProximo: 'הבא ▶', replayInicio: 'התחלה',
  replayDica: '← → צעד אחר צעד · רווח מפעיל · לחיצה על הסרט מדלגת',

  // GoalBook.tsx
  croLivroGols: 'ספר השערים — {n}, עם מקור, פיזיקה ומשקל',
  colRelogio: 'שעון', colAutor: 'כובש', colOrigem: 'מקור', colDistancia: 'מרחק', colPesoRS: 'משקל SFS',
  notaPesoRsTexto: ' הוא המנוף האמיתי של ה־Statfeed Score: שער שווה יותר כשהוא משווה, שובר שוויון או נופל בסוף. תקרה 3.00.',

  // GoalLadder.tsx
  croEscadaTitulo: 'סולם התוצאה — ', croGolsTotal_one: '{n} שער', croGolsTotal_other: '{n} שערים',

  // MatchAggregates.tsx
  croAgregadosTitulo: 'סיכומי המשחק',
  croBoostGasto: 'בוסט שנוצל — רק הקבוצה שלי', croDoSaqueAoFim: 'מהפתיחה ועד השריקה האחרונה',
  croViradaNotaPre: 'קאמבק: היה ', croGolAtras_one: '{n} שער מאחור', croGolAtras_other: '{n} שערים מאחור',
  aggBoostNotaPre: 'ה־Stats API ', aggBoostNotaBold: 'לא שולח את הבוסט של היריב',
  aggBoostNotaPos: ' — ולכן מופיעה כאן רק הקבוצה שלי.',

  // MatchFlow.tsx
  croFluxoTitulo: 'מהלך המשחק — מי הוביל, ומה כל אחד עשה, על אותו ציר זמן',
  croEmpateEixo: 'שוויון', croVantagemL1: 'יתרון', croVantagemL2: 'לקבוצה שלי',
  legendaAzul: 'הכחולים מובילים', legendaLaranja: 'הכתומים מובילים', legendaTraveDemolicao: 'קורה / הריסה',

  // MatchSheet.tsx
  croFichaTitulo: 'דף המשחק',

  // PlayerAnalysis.tsx
  croStatfeedScoreTitulo: 'Statfeed Score של המשחק — ציון 0 עד 10, ניטרלי לתוצאה',
  croConversaoTitulo: 'המרה — בעיטות שהפכו לשער',
  croNotaNeutraPre: 'הציון ', croNotaNeutraBold: 'ניטרלי לתוצאה',
  croNotaNeutraPos: ': הוא מודד השפעה לדקה, עם משקל לפי מצב התוצאה והשעון.',
  croNotaExcecaoPre: ' לכן ', croNotaExcecaoPos: ' יכול להיות הטוב במגרש במשחק שהקבוצה שלו הפסידה.',
  croBarraLegenda: 'עמודה בהירה = בעיטות, ענבר = שערים. ',
  croGolsEmFinalizacoes: '{n} שערים מתוך {m} בעיטות',
  croAproveitamentoPartida: ' — {pct}% המרה במשחק.',

  // DossieKpis.tsx
  croPlacarFinal: 'תוצאה סופית', croDecididoNaProrrogacao: 'הוכרע בהארכה',
  croMeuStatfeedScore: 'ה־Statfeed Score שלי', croPossePartida: 'החזקת הקבוצה שלי',
  croPctAdversario: '{pct}% ליריב', croGolsNaPartida: 'שערים במשחק',
  // leading space preserved: concatenates after croGolsTotal (a review finding)
  croEmClockDeRelogio: ' ב־{clock} על השעון', croGolMaisForte: 'השער החזק ביותר', croGolMaisDistante: 'השער הרחוק ביותר',

  // Dossie.tsx
  croMapaToques: 'מפת נגיעות — היכן כל אחד נגע בכדור',
  croDirbar: '↑ ההתקפה שלי · ↓ ההתקפה של היריב',

  // Cronica.tsx — header and prose. "{n}v{n}" kept as in en: the game's own
  // playlist name ("Standard 3v3") is what the Israeli player reads and says.
  croFormatoEquipes: '{n}v{n}',
  croMancheteOt: '{meu} ל־{dele}, בהארכה.', croMancheteVirada: '{meu} ל־{dele}, בקאמבק.',
  croMancheteFolgada: '{meu} ל־{dele}, בלי לחץ.', croManchetePadrao: '{meu} ל־{dele}.',
  croEsteve: 'היה ', croE: ' ו', croTerminouComPre: 'סיים עם ',
  croComHatTrick: ', עם האט־טריק של ', croUltimoSaiuDe: '. האחרון הגיע מ־',
  croComProrrogacao: ' עם {clock} של הארכה', croAosClock: ' ב־{clock}',
  croKmhMaisForte: 'קמ״ש בחזק ביותר', croElenco: 'הסגל', mStatfeedScoreLabel: 'Statfeed Score',

  // Cronica.tsx — play-by-play verbs (narration, 3rd person MASCULINE past
  // tense: it's the Israeli UI convention and Hebrew has no neutral form —
  // flagged for native review). Vivid over literal, as in en:
  // "כבש" (netted/scored), not "עשה גול".
  verboGoal: 'כבש', verboShot: 'בעט', verboSave: 'הציל',
  verboEpicSave: 'עשה הצלה אדירה', verboDemolish: 'הרס יריב', verboCrossbarHit: 'פגע בקורה',

  // Cronica.tsx — player role in the cast. Epithets with a definite article
  // ("החומה", "המבשל") as Hebrew journalism requires; "המבשל" keeps the joke
  // from pt-BR's "waiter" — בישול is literally the assist in Hebrew.
  papelDecisivoOt: 'הכריע בהארכה', papelMelhorPerdeu: 'הטוב במגרש — ובכל זאת הפסיד',
  papelMelhor: 'הטוב במגרש', papelHatTrick: 'האט־טריק', papelMuralha: 'החומה',
  papelGarcom: 'המבשל', papelDiscreto: 'השקט ביותר', papelCoadjuvante: 'שחקן משנה',

  // cronica-model.ts — act titles
  croTituloProrrogacao: 'ההארכה', croTituloSegundosFinais: 'השניות האחרונות', croTituloSemGols: 'בלי שערים',
  croTituloAbertura: 'השער הפותח',
  croTituloGolsParaComecar_one: '{n} שער לפתיחה', croTituloGolsParaComecar_other: '{n} שערים לפתיחה',
  croTituloViradaDecidiu: 'הקאמבק שהכריע', croTituloEmpate: 'שער השוויון',
  croTituloGolsAteEmpate_one: '{n} שער עד השוויון', croTituloGolsAteEmpate_other: '{n} שערים עד השוויון',
  croTituloGolsEmSegundos_one: '{n} שער ב־{s} שניות', croTituloGolsEmSegundos_other: '{n} שערים ב־{s} שניות',
  croTituloVirada: 'הקאמבק', croTituloResposta: 'התשובה',
  croTituloFimPor: 'הסתיים ב{o}',
};
