// web/src/i18n/ar/match.ts — Arabic mirror of ../pt-BR/match.ts (Transmissao,
// Dossie, Cronica, and the match-detail components).
//
// REGISTER — EXPOSITORY register (translation phase)
//
// This file is Modern Standard Arabic (MSA) sports-press prose; hud.ts is the
// terse badge. The contrast is deliberate and load-bearing
// (the per-surface vocabulary rule). In Arabic it
// lands on two axes — the restored core ('جوي' → 'هدف جوي') and the register
// ('أسيست' → 'تمريرة حاسمة', 'ديمو' → 'تدمير'). Where Arabic offers NO pair
// (the same situation as 'Save'/'Save' in en), both sides stay identical and
// it's registered below, key by key.
//
// Paired scorelines ('{meu}–{dele}') were rewritten with a WORD separator
// ('مقابل') — see note (b) in ../ar/portal.ts: a dash between two numbers in
// an RTL paragraph can display the score inverted, and the translation
// output avoids bidi control marks. Zero RLM/LRM/LRI marks used in this package.
export const match = {
  // shared.tsx — game vocabulary in the EXPOSITORY register. Prefix `mev`.
  // No possible pair in Arabic (identical to hud.ts, and registered):
  //   mevGoal/mevShot — 'هدف'/'تسديدة' are already both the neutral and
  //     expository form.
  //   mevSave/mevEpicSave — 'تصدّي' is the narration term; there's no
  //     expository synonym (see note (2) in ../ar/hud.ts about rejecting 'سيف').
  //   mevHatTrick — 'هاتريك' is naturalized in the Arabic press; the
  //     periphrasis ('ثلاثية') exists but the RL audience reads the anglicism.
  //   mevFlipReset — no Arabic term; the transliterated community form is the
  //     only one.
  //   mevMVP — an initialism, stays Latin on both sides.
  mevGoal: 'هدف', mevShot: 'تسديدة', mevSave: 'تصدّي', mevEpicSave: 'تصدّي أسطوري',
  mevSavior: 'المنقذ', mevAssist: 'تمريرة حاسمة', mevDemolish: 'تدمير', mevCrossbarHit: 'كرة في العارضة',
  mevHatTrick: 'هاتريك', mevAerialGoal: 'هدف جوي', mevOvertimeGoal: 'هدف في الوقت الإضافي',
  mevPoolShot: 'ضربة بلياردو', mevBicycleHit: 'ضربة مقصية', mevBicycleGoal: 'هدف بالمقصية',
  mevFlipReset: 'فليب ريسيت', mevLongGoal: 'هدف من بعيد', mevBackwardsGoal: 'هدف بالظهر',
  mevTurtleGoal: 'هدف السلحفاة', mevPlaymaker: 'صانع الألعاب', mevMVP: 'MVP', mevWin: 'فوز',
  // The exact wording from the game's own popup, identical across all 11 languages.
  mevCenterBall: 'CENTER BALL', mevClearBall: 'CLEAR BALL',

  // shared.tsx — pesoDoGol/origemDoGol.
  // {s} arrives ALREADY FORMATTED by the code (a scoreline pair built outside
  // the dictionary): it's the only scoreline spot I couldn't shield with a
  // word separator — registered for visual QA.
  pesoVitoria: 'هدف الفوز.', pesoEmpata: 'يعادل المباراة.',
  pesoColoca: 'يضع الفريق {cor} في المقدمة.', pesoAmplia: 'يوسّع الفارق إلى {s}.', pesoDiminui: 'يقلّص الفارق إلى {s}.',
  origemAssistencia: 'تمريرة حاسمة من {nome}', origemDesviou: 'ارتدّت من {nome}', origemDesvio: 'ارتداد في الطريق',
  origemIndividual: 'مجهود فردي',

  // team colors — DEFINITE form on purpose: {cor} goes into
  // 'الفريق {cor}' and into 'يضع الفريق {cor} في المقدمة', and Arabic requires
  // definiteness agreement between noun and adjective ('الفريق الأزرق',
  // never 'الفريق أزرق'). The HUD (hud.ts) uses the short, indefinite form
  // ('أزرق'), which is the scorebug's standalone label — the contrast comes for free.
  mTimeAzul: 'الأزرق', mTimeLaranja: 'البرتقالي', timeAzulMaiusc: 'الأزرق', timeLaranjaMaiusc: 'البرتقالي',

  // Transmissao.tsx / NoAr
  croNoAr: 'على الهواء', croAntesDoSaque: 'قبل الانطلاقة',
  croAjudaPre: 'استخدم ', verboReproduzir: 'تشغيل',
  croAjudaTexto: ' أو انقر على لقطة في الشريط لتعيش المباراة لحظة بلحظة.',
  croOtQuando: 'الوقت الإضافي · {clock} منه', croRestantes: 'يتبقى {clock}',
  subDemolido: 'تم تدمير الخصم — لا تُبلّغ Stats API عن الضحية.',
  subTravessao: 'ارتطمت الكرة بالعارضة وعادت.',
  subFinalizacao: 'تسديدة على المرمى — تم التصدي لها أو ذهبت خارجًا.',
  croTimeGenerico: 'الفريق {cor}',
  // 'ارتفاعًا' (accusative of specification) serves the TWO shapes en
  // registered: inline in the Cronica ('3.4 m ارتفاعًا') and as a standalone
  // tile caption under the big number in Transmissao.
  unidadeKmh: 'km/h', unidadeMetros: 'متر', unidadeAltura: 'ارتفاعًا',
  unidadePlacar: 'النتيجة', unidadePesoRs: 'وزن SFS',

  // Scorebug.tsx
  croReprise: 'إعادة', croOtSuddenDeath: 'الوقت الإضافي · الموت المفاجئ', croTempoNormal: 'الوقت الأصلي',

  // TimelineTape.tsx
  croFitaTitulo: 'شريط المباراة — كل علامة حدث مسجّل',
  croLances_one: '{n} لقطة', croLances_other: '{n} لقطات',
  croProrrogacaoMaiusc: 'الوقت الإضافي',

  // ReplayControls.tsx — transport glyphs KEPT as in pt/en: these are player
  // controls (the tape's own spatial metaphor), not page navigation. The
  // '← →' arrows in the hint are the PHYSICAL keyboard keys, which don't flip.
  // Flagged for visual QA: if the tape gets mirrored by CSS in RTL, these
  // glyphs and only these need to flip.
  replayAnterior: '◀ السابق', replayPausar: '❚❚ إيقاف', replayReproduzir: '▶ تشغيل',
  replayProximo: 'التالي ▶', replayInicio: 'البداية',
  replayDica: '← → خطوة بخطوة · مسافة للتشغيل · انقر على الشريط للانتقال',

  // GoalBook.tsx
  croLivroGols: 'كتاب الأهداف — {n}، مع المصدر والفيزياء والوزن',
  colRelogio: 'التوقيت', colAutor: 'المسجّل', colOrigem: 'المصدر', colDistancia: 'المسافة', colPesoRS: 'وزن SFS',
  notaPesoRsTexto: ' هو الرافعة الحقيقية لـ Statfeed Score: قيمة الهدف ترتفع إذا عادل أو كسر التعادل أو جاء متأخرًا. الحد الأقصى 3.00.',

  // GoalLadder.tsx
  croEscadaTitulo: 'سلّم النتيجة — ', croGolsTotal_one: '{n} هدف', croGolsTotal_other: '{n} أهداف',

  // MatchAggregates.tsx
  croAgregadosTitulo: 'إجماليات المباراة',
  croBoostGasto: 'البوست المستهلك — فريقي فقط', croDoSaqueAoFim: 'من الانطلاقة حتى النهاية',
  // 'behind/down' lives in the PREFIX ('تأخّر بفارق ') at both points of use —
  // croViradaNotaPre here and croEsteve in the Cronica — so croGolAtras_*
  // carries only the count, as Arabic requires.
  croViradaNotaPre: 'قلب النتيجة: تأخّر بفارق ', croGolAtras_one: '{n} هدف', croGolAtras_other: '{n} أهداف',
  aggBoostNotaPre: 'إنّ Stats API ', aggBoostNotaBold: 'لا ترسل بوست الخصم',
  aggBoostNotaPos: ' — لذلك يظهر فريقي فقط.',

  // MatchFlow.tsx
  croFluxoTitulo: 'مسار المباراة — من كان متقدّمًا، وماذا فعل كل لاعب، على المحور الزمني نفسه',
  croEmpateEixo: 'تعادل', croVantagemL1: 'أفضلية', croVantagemL2: 'لفريقي',
  legendaAzul: 'الأزرق متقدّم', legendaLaranja: 'البرتقالي متقدّم', legendaTraveDemolicao: 'عارضة / تدمير',

  // MatchSheet.tsx
  croFichaTitulo: 'كشف المباراة',

  // PlayerAnalysis.tsx
  croStatfeedScoreTitulo: 'Statfeed Score للمباراة — تقييم من 0 إلى 10، محايد تجاه النتيجة',
  croConversaoTitulo: 'التحويل — التسديدات التي صارت أهدافًا',
  croNotaNeutraPre: 'التقييم ', croNotaNeutraBold: 'محايد تجاه النتيجة',
  croNotaNeutraPos: ': يقيس الأثر في الدقيقة، بوزن حسب حالة النتيجة والوقت.',
  croNotaExcecaoPre: ' لذلك قد يكون ', croNotaExcecaoPos: ' أفضل لاعب في الملعب في مباراة خسرها فريقه.',
  croBarraLegenda: 'الشريط الفاتح = التسديدات، والكهرماني = الأهداف. ',
  croGolsEmFinalizacoes: '{n} أهداف من {m} تسديدات',
  croAproveitamentoPartida: ' — نسبة تحويل {pct}% في المباراة.',

  // DossieKpis.tsx
  croPlacarFinal: 'النتيجة النهائية', croDecididoNaProrrogacao: 'حُسمت في الوقت الإضافي',
  croMeuStatfeedScore: 'Statfeed Score الخاص بي', croPossePartida: 'استحواذ فريقي',
  croPctAdversario: '{pct}% للخصم', croGolsNaPartida: 'أهداف المباراة',
  // leading space: concatenates after croGolsTotal ('3 أهداف في 5:00…')
  croEmClockDeRelogio: ' في {clock} من زمن اللعب', croGolMaisForte: 'أقوى هدف', croGolMaisDistante: 'أبعد هدف',

  // Dossie.tsx — vertical arrows, no RTL concerns.
  croMapaToques: 'خريطة اللمسات — أين لمس كل لاعب الكرة',
  croDirbar: '↑ هجوم فريقي · ↓ هجوم الخصم',

  // Cronica.tsx — header and prose.
  // · croFormatoEquipes: '{n} ضد {n}', not '{n}v{n}'. The 'v' in the game's
  //   playlists ('3v3') is read in Latin by the Arabic community, but this key
  //   opens a prose header; 'ضد' is strong R text and, as a bonus, fixes the
  //   order of the two numbers with no bidi mark.
  // · The lede's fragments are CONCATENATED (croEsteve + croGolAtras + croE +
  //   croTerminouComPre + …). They were calibrated to fit the two orders
  //   Cronica.tsx produces — with and without a comeback — which is why
  //   croTerminouComPre opens a sentence on its own. `abre()` capitalizes the
  //   first fragment: in Arabic that's a no-op (no case), harmless.
  // · croE is ' و' with NO space on the right: that's the correct spelling of
  //   the Arabic conjunction, and the same key also joins the hat-trick
  //   scorers' NAMES (`.join(t('croE'))`) — 'أحمد ومحمد'. With a Latin name it
  //   becomes 'Ahmad وMohammed', tight but correct; a call for the native
  //   reviewer on whether they'd rather have ' و '.
  // · croTerminouComPre ends with NO space, unlike pt/en: 'بـ' is a clitic
  //   preposition and glues to the numeral that follows ('…بـ5 أهداف').
  //   Renders as 'تأخّر بفارق 2 أهداف وأنهى المباراة بـ5 أهداف'.
  croFormatoEquipes: '{n} ضد {n}',
  croMancheteOt: '{meu} مقابل {dele}، في الوقت الإضافي.', croMancheteVirada: '{meu} مقابل {dele}، بقلب النتيجة.',
  croMancheteFolgada: '{meu} مقابل {dele}، بلا أي قلق.', croManchetePadrao: '{meu} مقابل {dele}.',
  croEsteve: 'تأخّر بفارق ', croE: ' و', croTerminouComPre: 'أنهى المباراة بـ',
  croComHatTrick: '، مع هاتريك من ', croUltimoSaiuDe: '. وجاء آخرها من ',
  croComProrrogacao: ' بعد {clock} من الوقت الإضافي', croAosClock: ' عند {clock}',
  croKmhMaisForte: 'km/h في الأقوى', croElenco: 'الطاقم', mStatfeedScoreLabel: 'Statfeed Score',

  // Cronica.tsx — play-by-play verbs (narration, 3rd person masculine past tense).
  verboGoal: 'سجّل', verboShot: 'سدّد', verboSave: 'تصدّى',
  verboEpicSave: 'صنع تصدّيًا أسطوريًا', verboDemolish: 'دمّر خصمًا', verboCrossbarHit: 'أصاب العارضة',

  // Cronica.tsx — player role in the cast.
  // 'صانع الفرص' (chance creator) for papelGarcom, and NOT 'صانع الألعاب' —
  // that one is already mevPlaymaker above, and pt-BR also keeps the two
  // separate (its "waiter" vs "playmaker"). Arabic football vocabulary has both terms.
  papelDecisivoOt: 'حسمها في الوقت الإضافي', papelMelhorPerdeu: 'أفضل لاعب في الملعب — ومع ذلك خسر',
  papelMelhor: 'أفضل لاعب في الملعب', papelHatTrick: 'هاتريك', papelMuralha: 'الجدار',
  papelGarcom: 'صانع الفرص', papelDiscreto: 'ليلة هادئة', papelCoadjuvante: 'دور مساند',

  // cronica-model.ts — act titles. No "Title Case": Arabic has no case, so
  // the title hierarchy is 100% typography's job (tokens.css) — what en
  // solves with capitals here has no equivalent and wasn't faked.
  croTituloProrrogacao: 'الوقت الإضافي', croTituloSegundosFinais: 'الثواني الأخيرة', croTituloSemGols: 'بلا أهداف',
  croTituloAbertura: 'افتتاح التسجيل',
  croTituloGolsParaComecar_one: '{n} هدف في البداية', croTituloGolsParaComecar_other: '{n} أهداف في البداية',
  croTituloViradaDecidiu: 'قلب النتيجة الذي حسم المباراة', croTituloEmpate: 'هدف التعادل',
  croTituloGolsAteEmpate_one: '{n} هدف حتى التعادل', croTituloGolsAteEmpate_other: '{n} أهداف حتى التعادل',
  croTituloGolsEmSegundos_one: '{n} هدف في {s} ثانية', croTituloGolsEmSegundos_other: '{n} أهداف في {s} ثانية',
  croTituloVirada: 'قلب النتيجة', croTituloResposta: 'الرد',
  croTituloFimPor: 'انتهت بـ{o}',
};
