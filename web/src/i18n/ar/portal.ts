// web/src/i18n/ar/portal.ts — Arabic mirror of ../pt-BR/portal.ts.
// Parity checked at compile time by `satisfies Record<DictKey, string>` (./index.ts).
//
// REGISTER — decisions that apply to the whole file (translation phase)
//
// (a) ARROWS. '←' is NOT mirrored by the bidi algorithm (U+2190 doesn't have
//     the Bidi_Mirrored property). In an RTL UI, an arrow drawn pointing LEFT
//     points "forward", the opposite of "back". That's why voltar/voltarPartidas
//     use '→'. This applies only to PAGE navigation; the tape's transport
//     controls (◀ ❚❚ ▶ in match.ts) stay as-is — they're player glyphs, with
//     their own spatial metaphor. Flagged for visual QA and native review.
//
// (b) SCORELINE PAIRS. '{meu}–{dele}' with a dash is the classic bidi trap:
//     between two numbers the dash is neutral, the UBA treats numbers as R to
//     resolve neutrals, and the pair can be displayed inverted — the user
//     would read the score SWAPPED. Instead of a control mark (LRM/LRI), I
//     used a TRANSLATION output: a word separator in Arabic ('مقابل'), which
//     is strong R text and fixes the order with no invisible character. Zero
//     bidi marks in this package.
//
// (c) MATH SYMBOLS. zonaBoa/zonaRuim's '≥'/'<' became words
//     ('7 فأكثر', 'أقل من 5'): '≥' HAS Bidi_Mirrored and swaps glyphs in an
//     RTL context, which would invert the reading of the criterion.
//
// (d) DIGITS. Literals in LATIN numerals, not Eastern Arabic (٠١٢): the
//     engine injects the number via `String(n)` (tCount) and `nf()` formats
//     with a fixed 'pt-BR' locale (web/src/portal/format.ts) — an Eastern
//     Arabic digit in the literal would sit next to a Latin digit coming
//     from the code, in the same sentence. Registered as input for the
//     engine's backlog, not fixed here.
export const portal = {
  partidas: 'المباريات', configuracoes: 'الإعدادات', idioma: 'اللغة',
  idiomaInterface: 'لغة الواجهة',
  idiomaAjuda: 'تسري على البوابة وواجهة HUD والأوفرلاي.',
  vitoria: 'فوز', derrota: 'خسارة', prorrogacao: 'الوقت الإضافي',
  // Arabic initials: ف from فوز (win), خ from خسارة (loss).
  letraVitoria: 'ف', letraDerrota: 'خ',
  gols: 'أهداف', assistencias: 'تمريرات حاسمة', defesas: 'تصديات',
  finalizacoes: 'تسديدات', demolicoes: 'تدميرات', toques: 'لمسات',
  posse: 'الاستحواذ', jogador: 'لاعب', duracao: 'المدة',
  melhorGol: 'أفضل هدف', placar: 'النتيجة', arena: 'الملعب', quando: 'متى',
  salvo: 'تم الحفظ.', erroSalvar: 'تعذّر الحفظ — هل الخادم يعمل؟',

  // navigation / global chrome
  carregando: 'جارٍ التحميل…', erro: 'خطأ', erroPrefixo: 'خطأ: ',
  navDashboard: 'لوحة المعلومات', navTemporadas: 'المواسم', navComparar: 'المقارنة',
  navJogadores: 'اللاعبون', navRecordes: 'الأرقام القياسية', navRank: 'الرتبة التنافسية',
  navMensal: 'التقرير الشهري', navHud: 'HUD المباشر',
  ariaTrocarDashboard: 'تبديل اللوحة', ariaTrocarLeitura: 'تبديل عرض المباراة',
  ariaPeriodo: 'الفترة', ariaArena: 'الملعب',
  // arrow flipped on purpose — see note (a) at the top.
  voltarPartidas: '→ المباريات', voltar: '→ رجوع',
  naoEncontrada: 'لم يتم العثور على المباراة.', jogadorNaoEncontrado: 'لم يتم العثور على اللاعب.',

  // dashboard · Estudio
  aForma: 'الحالة', ultimas10: 'آخر 10 مباريات',
  // pt-BR FINDING (not fixed here): `serieAberta`
  // only renders when `streaks.current === 0` (portal/pages/dash/Estudio.tsx:51),
  // i.e. it's a zero-state. pt-BR says "open streak" (reads as a LABEL); en
  // already fixed it to 'No active streak'. Arabic follows the INTENT (= en).
  serieAberta: 'لا سلسلة جارية',
  hoje: 'اليوم', ontemMin: 'أمس', dias7: '7 أيام', melhorSequencia: 'أفضل سلسلة',
  statfeedScoreMedio: 'متوسط Statfeed Score', desdeSempreMin: 'الإجمالي', de10: 'من 10',
  ultimos7Dias: 'آخر 7 أيام', recordeRecente: 'رقم قياسي حديث', numaPartida: 'في مباراة واحدة',
  melhorMarcaDefensiva: 'أفضل أداء دفاعي حتى الآن.', oCanhao: 'المدفع',
  golMaisForteTemporada: 'أقوى هدف في الموسم', reencontroTitulo: 'وجه مألوف',
  oRandomQueMaisCruzou: 'اللاعب العشوائي الذي تقاطعت معه أكثر من غيره.',
  ultimasPartidas: 'آخر المباريات', minhaLinha: 'أرقامي', pts: 'نقاط', rsHeader: 'SFS',
  nenhumaPartidaAinda: 'لا مباريات بعد.',
  // column abbreviations: DIFFERENT roots on purpose. 'تص' (تصدّي) and 'تس'
  // (تسديدة) are only distinguished by the position of a dot and would be
  // illegible in a glanceable table — that's why defesas uses 'صد' (صدّ), not 'تص'.
  sigGols: 'هـ', sigAssist: 'أس', sigDefesas: 'صد', sigChutes: 'تس', sigDemos: 'دم',
  sigCenter: 'Ce', sigClear: 'Cl',

  // dashboard · Manchete
  semPartidasAindaMin: 'لا مباريات بعد', desdeLabel: 'منذ', aproveitamentoDe: 'نسبة الفوز.',
  fichaDeRecordes: 'سجل الأرقام القياسية', temporadaPartidaAPartida: 'الموسم، مباراة بمباراة — كل نقطة مباراة، والخط هو المتوسط المتحرك (7)',
  // symbol became a word — see note (c) at the top.
  zonaBoa: 'منطقة جيدة (7 فأكثر)', zonaRuim: 'منطقة ضعيفة (أقل من 5)', notaAMelhor: 'تقييم {n} — الأفضل',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  mancheteDeck: 'هذه {wins} {vitoriaPl} في {matches} {partidasPl}، مع {goals} {golsPl}، و{assists} {assistsPl} و{mvps} MVP. متوسط Statfeed Score لهذا الموسم هو {avgRating}{bestNote}.',
  mancheteMelhorNoite: ' — وانتهت أفضل ليلة بتقييم {rating}',
  semPartidasNoPeriodo: 'لا مباريات في هذه الفترة.', mediaMovel: 'المتوسط المتحرك',
  gpKpi: 'أهداف / مباراة', precisaoChute: 'دقة التسديد', vd: 'ف · خ',

  // dashboard · Cockpit
  rs7dias: 'Statfeed Score · 7 أيام', winrate7dias: 'نسبة الفوز · 7 أيام', golsPartida7: 'أهداف/مباراة · 7 أيام',
  defesasPartida7: 'تصديات/مباراة · 7 أيام', precisao7: 'الدقة · 7 أيام', partidas7: 'المباريات · 7 أيام',
  vsSempre: 'مقابل الإجمالي', desdeSempreSufixo: 'الإجمالي',
  rsTendencia: 'Statfeed Score · اتجاه الموسم', atividadePorDia: 'النشاط · مباريات في اليوم',
  porPartida7vsSempre: 'لكل مباراة · 7 أيام مقابل الإجمالي', semPartidas: 'لا مباريات.',
  ultimos7DiasLegenda: 'آخر 7 أيام',
  // Cockpit table columns: 'Min' is MINUTES (duration), next to Pts and SFS
  // (portal/pages/dash/Cockpit.tsx:142) — not "minimum".
  minColuna: 'دقائق', linhaColuna: 'الأرقام',
  catGols: 'أهداف', catAssist: 'تمريرات', catDefesas: 'تصديات', catChutes: 'تسديدات', porPartida: 'لكل مباراة',

  // matches · listing
  prorrogacaoBtn: 'الوقت الإضافي', viradaBtn: 'قلب النتيجة', hatTrickMeuBtn: 'هاتريك لي',
  vitoriasBtn: 'انتصارات', derrotasBtn: 'خسائر', limpar: 'مسح', todasArenas: 'كل الملاعب',
  nenhumaComFiltros: 'لا مباريات بهذه المرشّحات.', nenhumaNoPeriodo: 'لا مباريات في هذه الفترة.',
  golsSeus: 'أهداف لك', destaquesColuna: 'أبرز اللقطات', melhorGolColuna: 'أفضل هدف', duracaoColuna: 'المدة',
  tituloReviver: 'تستحق إعادة المشاهدة', subReviver: 'وقت إضافي أو قلب نتيجة أو حسم في اللقطة الأخيرة.',
  tituloMelhorFutebol: 'أفضل ما لعبت', subMelhorFutebol: 'أعلى ثلاثة تقييمات لك في هذه الفترة.',
  tituloRecordesJanela: 'أرقام الفترة القياسية', subRecordesJanela: 'أقوى هدف، أكبر اكتساح، أكثر أهداف.',
  nadaNoPeriodo: 'لا شيء في هذه الفترة.', maiorNota: 'أعلى تقييم رقم {n}', maiorGoleada: 'أكبر اكتساح',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  porqueViradaRegulamento: 'قلب النتيجة في الوقت الأصلي',
  porqueGolUnico: 'حُسمت بهدف واحد', porqueJogoAberto: 'مباراة متكافئة',
  porqueViradaDe_one: 'قلب نتيجة بفارق {n} هدف', porqueViradaDe_other: 'قلب نتيجة بفارق {n} أهداف',
  maisGolsPartida: 'أكثر أهداف في مباراة', virada: 'قلب النتيجة', wo: 'انسحاب',
  walkover: 'W.O.',
  avisoWalkover: 'انتهت المباراة مبكرًا — أرقام الإيقاع أدناه لا تعكس مباراة كاملة.',
  // Post-outage resume: the match the outage interrupted. Placed next to
  // avisoWalkover on purpose — both describe a match that didn't end normally.
  abandonada: 'متوقفة',
  avisoAbandonada: 'توقفت المباراة قبل نهايتها — لا تُحتسب فوزًا ولا خسارة، وليس لها Statfeed Score.',
  abandonadasContagem_one: '{n} متوقفة', abandonadasContagem_other: '{n} متوقفة',
  periodo7: 'آخر 7 أيام', periodo15: 'آخر 15 يومًا', periodo30: 'آخر 30 يومًا', periodoSempre: 'منذ البداية',

  partidasContagem_one: '{n} مباراة', partidasContagem_other: '{n} مباريات',

  // Matches.tsx#sinopse — see ../pt-BR/portal.ts for the comment.
  //
  // REGISTERED ENGINE BUG (not fixed in this dictionary):
  // `{golPl}` is NOT a data placeholder, it's the plural of "gol" resolved in
  // CODE by `golPl()` (web/src/portal/pages/Matches.tsx:252), which is
  // written as `lang === 'en' ? {goal|goals} : {gol|gols}` — no branch for
  // any language from this phase. Kept as-is in Arabic, `{golPl}` would
  // inject the PORTUGUESE word "gols" inside the Arabic sentence. That's why
  // `sinopseVirada` and `sinopseGols` spell out the noun instead and do NOT
  // use `{golPl}` — `fmt()` simply doesn't substitute what isn't in the
  // template, so nothing breaks. All DATA placeholders
  // ({n}/{meu}/{dele}/{chutes}/{total}/{diff}/{ot}) stay intact. Real fix:
  // have `golPl()` read the dictionary's _one/_other pair (croGolsTotal_*
  // already exists) — applies to es/de/it/fr/ru/ja/zh/he/ar.
  sinopseOt: 'تعادل في الوقت الأصلي وحُسمت بعد {ot} ثانية من الوقت الإضافي.',
  sinopseVirada: 'تأخّر بفارق {n} أهداف وفاز {meu} مقابل {dele}.',
  sinopseSemDeficit: 'لم يتأخّر في النتيجة قط — ومع ذلك خسر.',
  sinopseGols: '{n} أهداف لك من {chutes} تسديدات.',
  sinopseGoleadaVenceu: 'فوز مريح {meu} مقابل {dele}.',
  sinopseGoleadaPerdeu: 'اكتساح: {dele} مقابل {meu} ضدك.',
  sinopseDecidida: '{total} أهداف في المباراة، حُسمت بفارق {diff}.',

  // players
  todosOsJogadores_one: '{n} لاعب تقاطعت معه حتى الآن.',
  todosOsJogadores_other: '{n} لاعبين تقاطعت معهم حتى الآن.',
  partidasJuntos: 'مباريات معًا', comoAliado: 'كحليف', comoAdversario: 'كخصم',
  lado: 'الجهة', resultado: 'النتيجة', golsDele: 'أهدافه', aliado: 'حليف', adversario: 'خصم',
  colunaJogador: 'اللاعب', colunaPartidas: 'المباريات', colunaAliado: 'حليف', colunaAdversario: 'خصم',
  vdContra: 'ف/خ ضده', ultimaVez: 'آخر مرة', ainguemAinda: 'لا أحد بعد — العب بعض المباريات.',
  buscarJogadorPlaceholder: 'ابحث عن لاعب…', recorrentesBtn: 'المتكررون',
  nenhumJogadorFiltro: 'لا يوجد لاعب يطابق هذا الفلتر.',

  // records
  recordesTitulo: 'الأرقام القياسية',
  recordesIntro: 'تُشتقّ من السجل مع كل استعلام — لا رقم مخزّن يمكن أن يتقادم. والرقم القياسي الذي يتحطّم اليوم يظهر أيضًا في HUD بين المباريات.',
  nenhumRecordeAinda: 'لا أرقام قياسية بعد — العب بعض المباريات.',
  colunaRecorde: 'الرقم القياسي', colunaMarca: 'العلامة', colunaFaz: 'منذ', colunaPartida: 'المباراة',
  hojeTag: 'اليوم', varias: 'عدة مرات', meuPerfilToques: 'ملفّ لمساتي',
  semToquesPeriodo: 'لا لمسات مرصودة في هذه الفترة.',

  // settings
  mostrarSeletorDash: 'إظهار مبدّل اللوحة أعلى الشاشة',
  mostrarSeletorDashSub: 'مع إخفاء المبدّل، تفتح اللوحة دائمًا على النسخة الافتراضية أدناه.',
  dashboardPadrao: 'اللوحة الافتراضية',
  dashboardPadraoSub: 'النسخة التي تُفتح عند دخول البوابة (والثابتة، إن كان المبدّل مخفيًا).',
  leituraPadrao: 'عرض المباراة الافتراضي',
  leituraPadraoSub: 'العروض الثلاثة تُظهر البيانات نفسها؛ والقائمة المنسدلة في الصفحة تبدّل في أي وقت.',
  emTraducao: ' — قيد الترجمة',
  notaSemTraducaoPre: 'هذه اللغة ما زالت ', notaSemTraducaoBold: 'بلا ترجمة مراجَعة',
  notaSemTraducaoPos: ': تبقى الواجهة بالبرتغالية حتى يراجعها متحدث أصلي. أما اتجاه النص والخطوط وتنسيق الأرقام فتستجيب لاختيارك بالفعل.',
  notaSemGlifosPre: 'خط الاستوديو (Rajdhani) ', notaSemGlifosBold: 'لا يملك محارف لهذه الأبجدية',
  notaSemGlifosPos: ' — تستخدم الواجهة خط النظام هنا.',
  notaArabe: ' العربية خط متصل، لذلك ينزل التباعد بين الحروف إلى الصفر حتى لا تنكسر الوصلات.',

  // Compare.tsx — 'أ'/'ب' are the first two letters of the abjadi
  // order, the direct Arabic equivalent of "A/B".
  cmpTitulo: 'مقارنة الفترات', periodoA: 'الفترة أ', periodoB: 'الفترة ب',
  winRatePct: 'نسبة الفوز (%)', cmpGolsPartida: 'أهداف / مباراة', cmpGolsTotal: 'الأهداف (الإجمالي)',
  compChutes: 'التسديدات', compRatingMedio: 'متوسط التقييم', cmpMetrica: 'المقياس', cmpEvolucao: 'التغيّر',

  // Periods.tsx
  periodosTitulo: 'المواسم والفترات',
  periodosIntro: 'أنشئ نوافذ زمنية مخصّصة لقياس تطوّرك ومقارنته.',
  novaTemporada: 'موسم / فترة جديدة', nomeExemploPlaceholder: 'الاسم (مثال: تدريب الكرات الجوية)',
  deLabel: 'من', ateLabel: 'إلى', criarBtn: 'إنشاء', mesesAutomaticos: 'أشهر تلقائية',
  personalizadosTitulo: 'مخصّصة', nomeHeader: 'الاسم', fimHeader: 'النهاية', abertoLabel: 'مفتوحة',
  excluirBtn: 'حذف', nenhumPeriodoPersonalizado: 'لا فترات مخصّصة بعد.',

  // Ranks.tsx — {pl} receives the playlist's NAME, which doesn't translate.
  ranksIntro: 'واجهة API لا تكشف الرتبة التنافسية — سجّلها بنقرتين في نهاية جلسة تنافسية.',
  divN: 'قسم {n}', nenhumRankAinda: 'لا رتبة مسجّلة بعد.', registrarRankAtual: 'تسجيل الرتبة الحالية',
  registrarBtn: 'تسجيل', progressaoLabel: 'تطوّر {pl}',
  progressaoSubiuDivisoes_one: 'ارتقى {n} شعبة منذ أول تسجيل.',
  progressaoSubiuDivisoes_other: 'ارتقى {n} شعب منذ أول تسجيل.',
  progressaoCaiuDivisoes_one: 'هبط {n} شعبة منذ أول تسجيل.',
  progressaoCaiuDivisoes_other: 'هبط {n} شعب منذ أول تسجيل.',
  progressaoEstavel: 'لا تغيير في الشعبة منذ أول تسجيل.',
  progressaoUmRegistro: 'تسجيل واحد فقط في {pl} — سجّل مرة أخرى لرؤية التطور.',

  // MonthlyReport.tsx
  vitoriasPorMes: 'الانتصارات شهريًا', golsPartidaPorMes: 'أهداف / مباراة شهريًا',
  mesHeader: 'الشهر', vdBarra: 'ف/خ', winRateHeader: 'نسبة الفوز', golsPtHeader: 'أهداف/مباراة', ratingHeader: 'التقييم',
  vsMesAnterior: 'مقارنة بالشهر السابق',

  // PeriodPicker.tsx
  presetHoje: 'اليوم',

  // Charts.tsx
  poucosDadosGrafico: 'بيانات غير كافية للرسم البياني',

  // Dashboard.tsx / Matches.tsx — variant selector labels
  dashVarEstudio: 'الاستوديو', dashVarManchete: 'العنوان', dashVarCockpit: 'قمرة القيادة',
  matchVarTransmissao: 'البث', matchVarDossie: 'الملف', matchVarCronica: 'الحكاية',

  // Config.tsx — Simulated Tournament start button (T4).
  torneioConfigTitulo: 'بطولة محاكاة',
  torneioConfigDescricao: 'قائمة تصفيات وهمية ترافق جلستك الحقيقية — افز بمباريات حقيقية للتقدّم. إنها دراما مُستعارة، لا بطولة إضافية عليك تنظيمها.',
  torneioIniciarBotao: 'بدء بطولة المحاكاة',
  torneioAbandonarBotao: 'التخلي عن البطولة',
  torneioEmAndamento: 'البطولة قيد التقدم',

  // See ../pt-BR/portal.ts for the block comment (same keys).
  notaPercentilLinha: 'أفضل من ~{band}% من هذه القاعدة · n={n} مباراة',
  garbageGoalsAviso_one: 'حُسمت المباراة: {n} هدف سُجّل بفارق 3 أهداف أو أكثر احتُسب بقيمة أقل في التقييم.',
  garbageGoalsAviso_other: 'حُسمت المباراة: {n} أهداف سُجّلت بفارق 3 أهداف أو أكثر احتُسبت بقيمة أقل في التقييم.',
  reciboDaNotaLink: 'إيصال التقييم (JSON)',
  carregouBadge: 'حمل',

  // ══ Portal sections — each section owns ONLY the keys with its own
  // prefix; never rename/delete an existing key. Markers with blank
  // lines between them keep merges conflict-free. ══

  // ── STATISTICS (est* prefix) ──
  estNav: 'الإحصائيات', estResumo: 'ملخص', estProducao: 'الإنتاج',
  estPorModo: 'حسب النمط', estPorArena: 'حسب الملعب', estModo: 'النمط',
  estLances: 'اللقطات', estGols: 'الأهداف', estExtremos: 'أقصى ما في المباريات',
  estResultados: 'النتائج',
  estMinutos: 'الدقائق الملعوبة', estKickoffs: 'اللمسة الأولى في الانطلاق',
  estTotal: 'الإجمالي', estConversao: 'نسبة التحويل', estScore: 'نقاط المباراة', estBoost: 'الدفع المستهلك',
  estCrossbarLados: '{off} هجومية · {def} دفاعية',
  estSemLances: 'لا توجد لقطات أخرى في هذه الفترة.',
  estGolMaisRapido: 'أسرع هدف', estGolMaisDevagar: 'أبطأ هدف',
  estGolMaisLonge: 'أبعد هدف', estGolMaisPerto: 'أقرب هدف', estGolMaisAlto: 'أعلى هدف',
  estGolMaisCedo: 'أبكر هدف', estGolMaisTarde: 'آخر هدف',
  estGolsOt: 'أهداف الوقت الإضافي', estGolsAssistidos: 'أهداف بتمريرة حاسمة',
  estMediaVelocidade: 'متوسط السرعة', estMediaDistancia: 'متوسط المسافة', estMediaAltura: 'متوسط الارتفاع',
  estDeNGols: 'من {n} هدفًا مقاسًا', estDeNPartidas: 'من {n} مباراة', estOutras: 'أخرى ({n})',
  estMais: 'الأكثر: {m}', estMelhorNota: 'أفضل تقييم', estPiorNota: 'أسوأ تقييم',
  estPiorDerrota: 'أسوأ خسارة', estPartidaMaisLonga: 'أطول مباراة',
  estMaiorProrrogacao: 'أطول وقت إضافي',
  estViradas: 'العودة في النتيجة', estHatTricks: 'مباريات بـ 3 أهداف أو أكثر', estHatTrickSub: 'محرزة',
  estGolsFeitos: 'أهداف فريقي', estGolsSofridos: 'الأهداف المستقبَلة', estSaldo: 'فارق الأهداف',
  estCleanSheets: 'مباريات بشباك نظيفة', estUltimoMinuto: 'أهداف في الدقيقة الأخيرة',
  estVdProrrogacao: 'ف/خ في الوقت الإضافي', estVdUmGol: 'ف/خ في مباريات الهدف الواحد',
  estProrrogacoes: 'الأوقات الإضافية', estOtSomado: '{clock} بالإجمال',
  estForfeits: 'الانسحابات', estAbandonadas: 'مباريات متروكة',
  estSequenciaAtual: 'السلسلة الحالية', estPiorSequencia: 'أسوأ سلسلة خسائر',


  // ── RECORDS / COMPARE / MONTHLY (vit* prefix) ──


  // ── PLAYERS / SEASONS / RANK / SETTINGS (cad* prefix) ──
  // title of the automatic-month .pill (Periods.tsx) — the link already takes the month to Compare
  cadCompararMes: 'مقارنة {m}',

  // ── YOUR PROFILES (profiles* prefix) — Settings › Your profiles + Dashboard card (multi-profile owner) ──
  profilesTitle: 'ملفاتك الشخصية',
  profilesIntro: 'كل حساب من حساباتك (Steam وEpic…) هو ملف شخصي. مسيرتك تجمعها كلها.',
  profilesLoading: 'جارٍ تحميل ملفاتك الشخصية…',
  profilesLoadError: 'تعذّر تحميل ملفاتك الشخصية.',
  profilesRetry: 'أعد المحاولة',
  profilesEmptyTitle: 'لا يوجد ملف شخصي لك بعد',
  profilesEmptyHint: 'افتح الـ HUD أثناء مباراة واختر لاعبك من القائمة التي تظهر. بعد ذلك تُحتسب مبارياتك هنا.',
  profilesMatchCount_one: 'مباراة {n}',
  profilesMatchCount_other: '{n} مباريات',
  profilesLastSeen: 'آخر ظهور: {when}',
  profilesRemove: 'إزالة',
  profilesRemoveTitle: 'إزالة {name}؟',
  profilesRemoveLeaves_one: 'مباراة {n} من هذا الملف تخرج من مسيرتك.',
  profilesRemoveLeaves_other: '{n} مباريات من هذا الملف تخرج من مسيرتك.',
  profilesRemoveShared: 'المباريات التي لعبها ملف آخر لك أيضًا تبقى محتسبة.',
  profilesRemoveNothingDeleted: 'لا يُحذف شيء: تبقى المباريات محفوظة. إذا ظهر الملف ضمن {dismissed} أو {shared}، يمكنك إضافته من جديد من هناك.',
  profilesRemoveLast: 'هذا آخر ملف لك: تبقى المسيرة فارغة حتى تختار ملفًا مرة أخرى.',
  profilesRemoveConfirm: 'إزالة الملف',
  profilesCancel: 'إلغاء',
  profilesIsMine: 'هذا لي',
  profilesNotMe: 'لست أنا',
  profilesNoneOfThese: 'لا أحد منهم',
  profilesNoOtherAccount: 'ليس لدي حساب آخر',
  profilesAskAgain: 'اسأل مرة أخرى',
  profilesQuestion_one: 'هل هذا الملف الشخصي لك أيضًا؟',
  profilesQuestion_other: 'أيٌّ من هؤلاء أنت؟',
  profilesPresence_one: 'كان في مباراة مسجّلة {n} بلا ملف لك.',
  profilesPresence_other: 'كان في {n} مباريات مسجّلة بلا ملف لك.',
  profilesOthersTitle: 'لاعبون آخرون من مباريات بلا ملف لك',
  profilesSharedTitle: 'لعبوا معك من قبل',
  profilesDismissedTitle: 'مستبعَدون',
  profilesDismissedHint: 'أجبت «لست أنا» عن هؤلاء. إن كان ذلك خطأ، أضفهم من جديد.',
  profilesSharedReason_one: 'لعب مباراة {n} مع ملف لك.',
  profilesSharedReason_other: 'لعب {n} مباريات مع ملف لك.',
  profilesIsMineAnyway: 'هذا أنا على أي حال',
  profilesAnywayTitle: 'إضافة {name} على أي حال؟',
  profilesAnywayText: 'من لعب مع ملف لك من قبل يكون غالبًا شخصًا آخر. أضف فقط إذا كان فعلًا حسابًا آخر لك: ستدخل مبارياته في مسيرتك.',
  profilesAnywayConfirm: 'أضف على أي حال',
  profilesEntered_one: 'دخلت مباراة {n} من {name} في مسيرتك.',
  profilesEntered_other: 'دخلت {n} مباريات من {name} في مسيرتك.',
  profilesUndo: 'تراجع',
  profilesUndone: 'خرج {name} من مسيرتك وهو الآن في {where}. لن تُسأل عنه مجددًا؛ ولإضافته من جديد استخدم الزر هناك.',
  profilesUndoneShared: 'خرج {name} من مسيرتك وهو الآن في {where}. لإضافته من جديد استخدم الزر هناك.',
  profilesUndoneUnlisted: 'خرج {name} من مسيرتك. لم يُحذف شيء، لكن هذا الملف لا يظهر في قوائم هذه الشاشة، لذا لا توجد طريقة لإضافته من جديد من هنا.',
  profilesNoOtherAccountHint: 'هذا يوقف السؤال نهائيًا. لإعادة تشغيله: {where} › {action}.',
  profilesRemoveNothingDeletedLast: 'لا يُحذف شيء: تبقى المباريات محفوظة. لإضافة هذا الملف مرة أخرى، افتح الـ HUD أثناء مباراة واختر لاعبك.',
  profilesDismissedNotice: 'تم التسجيل: لن تُسأل عن هذه الملفات مجددًا. للتراجع: {where}.',
  profilesListRefreshed: 'كانت القائمة قديمة وأُعيد تحميلها.',
  profilesClose: 'إغلاق',
  profilesQuestionOff: 'قلت إنه ليس لديك حساب آخر، لذا يتوقف Statfeed عن السؤال.',
  profilesOrphans_one: 'مباراة حقيقية {n} بلا ملف لك',
  profilesOrphans_other: '{n} مباريات حقيقية بلا ملف لك',
  profilesOpen: 'افتح «ملفاتك الشخصية»',
};
