// web/src/i18n/ar/hud.ts — Arabic mirror of ../pt-BR/hud.ts (HUD + Overlay).
// Parity checked at compile time by `satisfies Record<DictKey, string>` (./index.ts)
// and in the opposite direction by the bidirectional test in ../index.test.ts.
//
// REGISTER — HUD vocabulary in Arabic (translation phase)
//
// (0) Rocket League has NO official Arabic localization (the game's 13
//     languages don't include ar). So there's no "established in-game form"
//     to anchor to, the way there is in es/de/fr/ja. The anchor here is the
//     real register of the Arabic RL/FIFA community: Modern Standard Arabic
//     (MSA) + anglicisms already naturalized in sports press and gamer vocabulary.
//
// (1) TERSE — this is the broadcast BADGE register. The deliberate contrast
//     with match.ts (the per-surface vocabulary rule)
//     was preserved in Arabic along TWO axes:
//     · the core axis: the HUD drops the head noun and stays on the
//       adjective/prepositional phrase ('جوي', 'من بعيد', 'سلحفاة'); match.ts
//       restores it ('هدف جوي', 'هدف من بعيد', 'هدف السلحفاة'). Same move as
//       the pt-BR badge/prose pair for "aerial" (short label vs "aerial goal").
//     · the register axis: where the community uses an anglicism, the badge
//       uses the anglicism and the prose uses the MSA term — 'أسيست' (badge) vs
//       'تمريرة حاسمة' (prose), 'ديمو' (badge) vs 'تدمير' (prose). It's the
//       strongest contrast Arabic offers, and it lands exactly on the two
//       pairs pt-BR separates.
//
// (2) 'Save' → 'تصدّي', NOT 'سيف'. The original request suggested 'سيف' (a
//     transliteration of "save") and it IS used out loud in the community, but
//     WRITTEN alone on a badge it's the everyday Arabic word for "sword" — a
//     reader who doesn't play RL would read "SWORD" on the overlay. 'تصدّي' is
//     the exact Arabic sports-narration term for a goalkeeper's save, it's
//     short, and it has no homograph. FLAGGED FOR NATIVE REVIEW: if the
//     reviewer finds the community writes 'سيف' with no confusion, it's a
//     one-line swap (evSave/tblSaves/statAssist don't depend on it).
//
// (3) 'Overtime' → 'الوقت الإضافي' spelled out in prose; in the HUD, where
//     only a short label fits, 'إضافي' (otLabel). I did NOT invent an acronym
//     ('و.إ'): Arabic doesn't form initials the way Latin does and a new
//     acronym wouldn't be legible. The overtime goal seal (evOvertimeGoal)
//     became 'هدف قاتل' — the idiomatic term in Arabic narration for the goal
//     that decides it at the end, semantically exact in RL (overtime is
//     sudden death: the OT goal IS the winning goal).
//
// (4) Arena environments: the arena's NAME never translates (Mannfield,
//     Beckwith Park); these keys are only the weather/time-of-day variant the
//     game shows next to it.
export const hud = {
  // events (EVENT_META, events.ts) — terse badge
  evGoal: 'هدف',
  evHatTrick: 'هاتريك',
  evAerialGoal: 'جوي',
  evLongGoal: 'من بعيد',
  evBackwardsGoal: 'بالظهر',
  evOvertimeGoal: 'هدف قاتل',
  evTurtleGoal: 'سلحفاة',
  evPoolShot: 'بلياردو',
  evBicycleGoal: 'مقصية',
  evEpicSave: 'تصدّي أسطوري',
  evSavior: 'منقذ',
  evPlaymaker: 'صانع ألعاب',
  evFlipReset: 'فليب ريسيت',
  evBicycleHit: 'مقصية',
  evMVP: 'MVP',
  evSave: 'تصدّي',
  evDemolish: 'ديمو',
  evCrossbarHit: 'العارضة',
  traveOfensiva: 'هجومية',
  traveDefensiva: 'دفاعية',
  // invariant across all 11 languages (RL statfeed label)
  evClearBall: 'CLEAR BALL',
  // invariant across all 11 languages (native in-game statfeed label, finding 1)
  evCenterBall: 'CENTER BALL',
  evShot: 'تسديدة',
  evAssist: 'أسيست',
  evLowFive: 'لو فايف',
  // ?view=score extract row label (KickoffWon). Best-effort, flagged for native review.
  evKickoffWon: 'أول لمسة',

  // rotating tables (tables.ts, POOL)
  tblAssists: 'أسيست',
  tblSaves: 'تصديات',
  tblChutes: 'تسديدات',
  tblDemos: 'ديمو',
  tblBatidas: 'اصطدامات',
  tblSavesEpicos: 'تصديات أسطورية',
  tblGolsAereos: 'أهداف جوية',
  tblBicicletas: 'مقصيات',
  tblBoostGasto: 'بوست مستهلك',

  // player cards (PlayerCards.tsx)
  statAssist: 'أسيست',
  statChutes: 'تسديدات',
  statDemol: 'ديمو',
  demolido: 'مُدمَّر',
  jaCruzouCaminho: 'سبق أن تقاطعت معه',
  pontosLabel: 'نقاط',
  rlMvpLabel: 'RL MVP', // invariant across all 11 languages (RL/MVP are universal terms)
  statfeedScoreLabel: 'Statfeed Score',
  boostLabel: 'بوست',

  // timeline (TimelineBar.tsx)
  linhaDoTempo: 'الخط الزمني',
  timelineVazia: 'ستروي المباراة قصتها هنا…',
  otLabel: 'إضافي',
  // VIEW toggle (A3): combines two already-invariant terms — invariant
  // across all 11 languages.
  viewCenterClearLabel: 'CENTER/CLEAR',

  // moment board (MomentBoard.tsx)
  assistMin: 'أسيست',
  posseDeBola: 'الاستحواذ على الكرة',
  bolaMin: 'الكرة',
  // the Arabic ordinal is avoided on purpose: 'رقم {n}' ("number {n}") doesn't
  // inflect for gender or position, and the {rotulo} that goes here can be
  // masculine ('هدف') or feminine ('تسديدة').
  momentoContagem: '{rotulo} رقم {n} له في المباراة',
  momentoTop: '(أفضل {rank})',

  // goal screen (GoalReplay.tsx)
  chuteLabel: 'تسديدة',
  cartaAltura: 'الارتفاع',
  cartaDistancia: 'المسافة',
  cartaEntradaLabel: 'نقطة الدخول',
  cartaNaPartida: 'في المباراة',
  cartaGolGenerico: 'هدف',
  cartaCelulaVirada: 'عودة',
  cartaCelulaBotouNaFrente: 'تقدم',
  cartaCelulaEmpatou: 'تعادل',
  cartaCelulaNoEstouro: 'اللحظات الأخيرة',
  cartaFaixaVirada: 'هدف العودة',
  cartaFaixaBotouNaFrente: 'هدف التقدم',
  cartaFaixaEmpatou: 'هدف التعادل',
  cartaFaixaNoEstouro: 'هدف اللحظات الأخيرة',
  cartaFaixaClutch: 'هدف حاسم',
  cartaFaixaOvertime: 'هدف في الوقت الإضافي',
  cartaLinha2Carreira: 'في المسيرة',
  cartaLinha2Partida: 'في المباراة',
  // the Arabic ordinal is avoided on purpose, same call as momentoContagem above.
  cartaOrdinalGenerico: 'رقم {n}',
  // Arabic does NOT distinguish the verb here (a non-human plural takes
  // feminine singular agreement: دخلت in both cases) — the sing/plural
  // distinction moved to the noun (الكرة/الكرات), which is where it survives.

  // MOMENT chip on the goal screen — flagged for native
  // review (5 new keys; `evOvertimeGoal`/`evHatTrick` reused).
  momentoVirada: 'هدف العودة',
  momentoBotouNaFrente: 'يتقدم',
  momentoEmpatou: 'يعادل',
  momentoNoEstouro: 'هدف اللحظات الأخيرة',
  momentoClutch: 'CLUTCH', // invariant across all 11 languages

  // live dashboards (Dashboard.tsx)
  dashboardLabel: 'اللوحة',
  progressoRecorde: 'التقدّم نحو الرقم القياسي',
  partidaAtual: 'المباراة الحالية',
  semRecordesAindaJogueAPrimeira: 'لا أرقام قياسية بعد — العب مباراتك الأولى',
  semLancesAinda: 'لا توجد لقطات بعد',

  // OBS overlay (Overlay.tsx)
  sessaoLabel: 'الجلسة',
  // Arabic agreement helps here: a non-human plural ('انتصارات') takes a
  // feminine SINGULAR adjective — 'متتالية' is correct from 3 to 99+, without
  // the plural problem that affects the _one/_other pairs.
  seguidaSing: 'متتالي',
  seguidaPlural: 'متتالية',
  poweredBy: 'بدعم من',

  // Hud.tsx — between-match screens (idle/free play/intro/postgame) + live
  ariaPartidaNumero: 'المباراة رقم {n}',
  partidaNumeroLabel: 'المباراة رقم',
  qualJogadorVoce: 'أي لاعب أنت؟',
  // Hud.tsx#OwnerQuestion — "is this profile also you?" (between matches only; dono-multiperfil T3)
  ownerAskOne: 'هل هذا الملف الشخصي لك أيضًا؟',
  ownerAskMany: 'أيٌّ من هؤلاء أنت؟',
  ownerMine: 'هذا لي',
  ownerNotMe: 'لست أنا',
  ownerNoneOfThese: 'لا أحد منهم',
  ownerNoOtherAccount: 'ليس لدي حساب آخر',
  ownerNotNow: 'ليس الآن',
  ownerPortalLine: 'ملفات شخصية بانتظار التأكيد: الإعدادات › ملفاتك الشخصية',
  ownerConfirmedUndo: 'أصبح {name} ملفك الشخصي. للتراجع: الإعدادات › ملفاتك الشخصية',
  ownerMatchesOne: '{n} مباراة',
  ownerMatchesMany: '{n} مباريات',
  ownerErrFailed: 'لم تنجح العملية. حاول مرة أخرى.',
  ownerErrPortal: 'لعب هذا الملف مع أحد ملفاتك من قبل: أكّد ذلك في الإعدادات › ملفاتك الشخصية.',
  tiltAviso: '{n} خسائر متتالية — خذ نفسًا',
  pausaLabel: 'إيقاف مؤقت',
  timeAzul: 'أزرق',
  timeLaranja: 'برتقالي',
  sessaoAtualLabel: 'الجلسة الحالية',
  saldoLabel: 'الفارق',
  mvpLabel: 'MVP',
  vitoriaLabel_one: 'فوز',
  vitoriaLabel_other: 'انتصارات',
  derrotaLabel_one: 'خسارة',
  derrotaLabel_other: 'خسائر',
  logoTagline: 'مبارياتك على الهواء',
  statusConectado: 'متصل — في انتظار مباراة',
  portalLinkLabel: 'البوابة',
  treinoStatusPill: 'تدريب حر — لا تُحتسب كمباراة',
  treinoLivreKicker: 'تدريب حر',
  ultimoGolKmh: 'آخر هدف · km/h',
  melhorTreinoKmh: 'الأفضل في التدريب · km/h',
  golNoTreino_one: 'هدف في التدريب',
  golNoTreino_other: 'أهداف في التدريب',
  golMaisForteCarreira: 'أقوى هدف في مسيرتك:',
  recordeBatidoHoje_one: 'رقم قياسي تحطّم اليوم',
  recordeBatidoHoje_other: 'أرقام قياسية تحطّمت اليوم',
  // 'metas' → 'المحطات' (milestones), not 'أهداف': in Arabic 'هدف' is the
  // SAME word as "goal", and 'الأهداف القادمة' on an RL screen reads as "the next goals".
  proximasMetas: 'المحطات القادمة',
  formaLabel: 'الحالة',
  vdCurto: 'ف–خ',
  winPercentLabel: 'الفوز %',
  statfeedScoreMed: 'متوسط Statfeed Score',
  ultimasLabel: 'آخر',
  recordePessoal: 'رقم قياسي شخصي',
  sequenciaLabel: 'السلسلة',
  sequenciaCarreiraLabel: 'سلسلة المسيرة',
  partidaEncontrada: 'تم العثور على مباراة',
  vsLabel: 'ضد',
  // '{n}x' → '{n} مرة': the multiplicative 'x' doesn't exist in written
  // Arabic. 'مرة' (singular after a numeral) is correct for 1 and for 11+; 2
  // to 10 would need 'مرات' — a SINGLE key (no _one/_other pair), so there's
  // no way to get both right (an engine limitation, not a translation choice).
  xContra: '{n} مرة ضدك',
  xNoSeuTime: '{n} مرة في فريقك',
  xEncontros: '{n} مرة',
  voceLabel: 'أنت',
  fimDeJogo: 'انتهت المباراة',
  mapaDeToques: 'خريطة اللمسات',
  sessaoDoisPontos: 'الجلسة:',
  sessaoTitulo: 'الجلسة',
  desdeSufixo: ' · قبل {e}',

  // kickoff widget (E10, kickoff.ts) — recaps the kickoff that just
  // happened; kickoffGolContagem counts BOTH teams (goals in the MATCH so
  // far), unlike GoalReplay.tsx's own match-goal stat cell (just the scorer's own goals)
  kickoffLabel: 'الانطلاقة',
  kickoffGolContagem: 'رقم {n} في المباراة',

  // waiting-screen targets (goals.ts)
  facaLabel: 'حقّق {n}',
  partidaNumeroMeta: 'المباراة رقم {n}',
  proximaPartidaJa: 'إنها التالية!',
  emNJogos: 'خلال {n} مباريات',

  // format.ts — arena environment (arena name NEVER translates) + reunion storyline
  envNight: 'ليل',
  envRainy: 'مطر',
  envStormy: 'عاصفة',
  envSnowy: 'ثلج',
  envDusk: 'غروب',
  envDawn: 'فجر',
  envDay: 'نهار',
  envFoggy: 'ضباب',
  agoraLabel: 'الآن',
  reencontroAmigo: 'حليف',
  reencontroAdversario: 'خصم',

  // See ../pt-BR/hud.ts for the full comment (same keys).
  janelaHoje: 'اليوم',
  janelaSemana: '7 أيام',
  janelaMes: '30 يومًا',
  janelaSempre: 'الكل',
  recordeGoals: 'أكثر أهداف في مباراة',
  recordeAssists: 'أكثر تمريرات حاسمة',
  recordeSaves: 'أكثر تصديات',
  recordeDemos: 'أكثر تدميرات',
  recordeScore: 'أعلى نقاط',
  recordeRating: 'أفضل تقييم',
  recordeRout: 'أكبر اكتساح',
  recordeOvertime: 'أطول وقت إضافي',
  recordeGoalSpeed: 'أقوى هدف',
  recordeWinStreak: 'أطول سلسلة انتصارات',
  recordeKickoffsWon: 'أكثر انطلاقات مربوحة في مباراة',
  // "Carried and lost" badge: a high score in a loss is the respect
  // the result denies — its own separate record, distinct from "recordeRating".
  recordeRatingLoss: 'أفضل تقييم في خسارة',

  // See ../pt-BR/hud.ts. `_other` = the 3–10 form (broken
  // plural), which degrades best: correct at 0 and 3–10, understandable (but
  // grammatically wrong) at 2, 11–99, and 100+.
  recordeUnidadeGols_one: '{n} هدف', recordeUnidadeGols_other: '{n} أهداف',
  recordeUnidadeAssists_one: '{n} تمريرة حاسمة', recordeUnidadeAssists_other: '{n} تمريرات حاسمة',
  recordeUnidadeSaves_one: '{n} تصدّي', recordeUnidadeSaves_other: '{n} تصديات',
  recordeUnidadeDemos_one: '{n} تدمير', recordeUnidadeDemos_other: '{n} تدميرات',
  recordeUnidadeShots_one: '{n} تسديدة', recordeUnidadeShots_other: '{n} تسديدات',
  recordeUnidadeVitorias_one: '{n} فوز', recordeUnidadeVitorias_other: '{n} انتصارات',
  recordeUnidadeKickoffs_one: '{n} انطلاقة', recordeUnidadeKickoffs_other: '{n} انطلاقات',
  // '+' removed on purpose: a standalone sign between Arabic text (R) and a
  // Latin number (EN) is neutral and the bidi algorithm can reorder it, and
  // the sign carries no information here (the goal-difference record is
  // always positive). Registered.
  recordeUnidadeSaldo: '{n} فارق أهداف',

  // vitrine mode (S8): marked fake-data badge (SKINS.md rule 8).
  vitrineExemploLabel: 'مثال',
  seloAoVivo: 'مباشر',
  seloAtraso: 'مؤجل',
  seloReprise: 'إعادة',

  // Simulated Tournament (T3, internal backlog item for the simulated tournament).
  torneioSeloSimulado: 'سيناريو محاكاة',
  torneioLabel: 'بطولة محاكاة',
  torneioRodadaR1: 'الجولة 1',
  torneioRodadaR2: 'الجولة 2',
  torneioRodadaQF: 'ربع النهائي',
  torneioRodadaSF: 'نصف النهائي',
  torneioRodadaF: 'النهائي',
  torneioSegundaChance: 'فرصة ثانية',
  torneioMd3Label: 'MD3',
  torneioSerieLabel: 'السلسلة',
  torneioJogoDaSerie: 'المباراة {n}',
  torneioCampeaoLabel: 'البطل',
  torneioEliminadoLabel: 'مستبعد',
  torneioAbandonouLabel: 'انسحب',
  torneioAvancouLabel: 'تأهّل',
  torneioCaminhoTitulo: 'الطريق إلى اللقب',
  torneioAdversarioNaFinal: 'خصم النهائي',
  torneioJogosContagem_one: '{n} مباراة',
  torneioJogosContagem_other: '{n} مباريات',

  // HUD preset editor (E6)
  editorTitulo: 'محرر HUD',
  editorAbaEspera: 'شاشة الانتظار',
  editorAbaPosJogo: 'بعد المباراة',
  editorCatalogoTitulo: 'كتالوج الودجات',
  editorAbrirCatalogo: 'إضافة ودجت',
  editorCriarDoZero: 'البدء من الصفر',
  editorPresetsCurados: 'الإعدادات المسبقة',
  // Curated-preset sidebar labels (DISPLAY only — see arrangement.ts#CURATED_PRESET_LABEL_KEY).
  editorPresetOficial: 'رسمي',
  editorPresetCompacto: 'مضغوط',
  editorPresetEssencial: 'الأساسي فقط',
  editorLigado: 'مفعّل',
  editorDesligado: 'معطّل',
  editorObrigatorioNota: 'ظاهر دائمًا',
  editorImpossivelTitulo: 'خارج Stats API',
  editorImpossivelTexto: 'الـ MMR والخريطة المصغرة والموقع المستمر غير موجودة في Stats API — لن تظهر هنا.',
  editorRankDigitado: 'أنت من تُدخل الرتبة — Stats API لا توفّرها.',
  editorEscalaLabel: 'الحجم',
  editorEscalaCompacto: 'مضغوط',
  editorEscalaNormal: 'عادي',
  editorEscalaGrande: 'كبير',
  editorOpacidadeLabel: 'العتامة',
  editorOpacidadeNormal: 'عادية',
  editorOpacidadeRecuado: 'خافتة',
  editorColunaLabel: 'العمود {n}',
  editorCalmoAoVivo: 'هادئ أثناء البث',
  editorCalmoAoVivoDesc: 'يُجمّد حركة الدخول أثناء النقطة',
  editorOlhoDeLonge: 'عرض من بعيد',
  editorNomePresetPlaceholder: 'اسم الإعداد المسبق',
  editorSalvar: 'حفظ',
  editorSalvarComoNovo: 'حفظ كجديد',
  editorSalvo: 'تم الحفظ',
  editorErroSalvar: 'تعذّر الحفظ — حاول مرة أخرى',
  editorExcluir: 'حذف',
  editorVoltarAoHud: 'العودة إلى HUD',
  editorSemPartidaAviso: 'لا توجد مباراة حقيقية بعد — يتم عرض مشهد توضيحي',
  editorCarregando: 'جارٍ التحميل…',
  editorPesoHeroi: 'البطل',
  editorPesoPainel: 'اللوحة',
  editorPesoFaixa: 'الشريط',
  editorPesoPill: 'الحبة',
  editorFechar: 'إغلاق',

  // "How long ago" — see pt-BR/hud.ts for the design note. Same one/other
  // simplification the rest of this dictionary already uses for Arabic (no dedicated
  // dual/paucal form — see records.ts).
  relativoHoje: 'اليوم',
  relativoOntem: 'أمس',
  relativoWrapper: 'منذ {frase}',
  relativoDias_one: '{n} يوم',
  relativoDias_other: '{n} أيام',
  relativoSemanas_one: '{n} أسبوع',
  relativoSemanas_other: '{n} أسابيع',
  relativoMeses_one: '{n} شهر',
  relativoMeses_other: '{n} أشهر',
  relativoAnos_one: '{n} سنة',
  relativoAnos_other: '{n} سنوات',
  relativoAnosEMeses: '{anos} و{meses}',

  // podio-v2 ("Capa do jogo"): own section at the END
  // of the object, prefix podio* (placar-v2's own session uses placar*).
  podioRecordeIgualado: 'عادل الرقم القياسي',
  podioMvpDaCarreira: 'MVP في المسيرة',
  // placar v2 (revamp-v2, live scoreboard empty state) — see pt-BR/hud.ts.
  placarPrimeiraPartida: 'أول مباراة',
};
