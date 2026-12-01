// web/src/i18n/zh/portal.ts — Simplified Chinese, mirror of ../pt-BR/portal.ts
// Parity checked at compile time by
// `satisfies Record<DictKey, string>` in ./index.ts.
//
// Register: the portal is the EXPOSITORY surface (prose), unlike the HUD —
// the per-surface vocabulary rule. Localized zh-Hans
// Rocket League vocabulary: 进球 (goal), 助攻 (assist),
// 扑救 (save), 射门 (shot), 拆解 (demolition), 触球 (touch),
// 加时赛 (overtime), 竞技场 (arena), 加速 (boost).
//
// Chinese doesn't inflect for number: every `_one`/`_other` pair is IDENTICAL
// on purpose (Intl.PluralRules('zh') only returns 'other' — `_one` exists
// just for parity). Classifiers: 场 for matches, 名 for players, 球 for goals,
// 次 for countable actions (扑救/射门/拆解), 个 for tape "moments".
export const portal = {
  partidas: '比赛', configuracoes: '设置', idioma: '语言',
  idiomaInterface: '界面语言',
  idiomaAjuda: '对网页端、HUD 和 OBS 覆盖层同时生效。',
  vitoria: '胜利', derrota: '失利', prorrogacao: '加时赛',
  letraVitoria: '胜', letraDerrota: '负',
  gols: '进球', assistencias: '助攻', defesas: '扑救',
  finalizacoes: '射门', demolicoes: '拆解', toques: '触球',
  posse: '控球率', jogador: '球员', duracao: '时长',
  melhorGol: '最佳进球', placar: '比分', arena: '竞技场', quando: '时间',
  salvo: '已保存。', erroSalvar: '保存失败 — 服务器还在运行吗？',

  // navigation / global chrome
  carregando: '加载中…', erro: '错误', erroPrefixo: '错误：',
  navDashboard: '仪表盘', navTemporadas: '赛季', navComparar: '对比',
  navJogadores: '球员', navRecordes: '纪录', navRank: '竞技段位',
  navMensal: '月度报告', navHud: '实时 HUD',
  ariaTrocarDashboard: '切换仪表盘', ariaTrocarLeitura: '切换比赛视图',
  ariaPeriodo: '时间范围', ariaArena: '竞技场',
  voltarPartidas: '← 比赛', voltar: '← 返回',
  naoEncontrada: '未找到该场比赛。', jogadorNaoEncontrado: '未找到该球员。',

  // dashboard · Estudio
  aForma: '状态', ultimas10: '最近 10 场', serieAberta: '暂无连胜连败',
  hoje: '今天', ontemMin: '昨天', dias7: '7 天', melhorSequencia: '最佳连胜',
  statfeedScoreMedio: 'Statfeed Score 平均分', desdeSempreMin: '全部时间', de10: '满分 10',
  ultimos7Dias: '最近 7 天', recordeRecente: '近期纪录', numaPartida: '单场最佳',
  melhorMarcaDefensiva: '至今最好的防守数据。', oCanhao: '重炮',
  golMaisForteTemporada: '本赛季最强射门', reencontroTitulo: '老熟人',
  oRandomQueMaisCruzou: '与你相遇次数最多的路人。',
  ultimasPartidas: '最近比赛', minhaLinha: '我的数据', pts: '分', rsHeader: 'SFS',
  nenhumaPartidaAinda: '暂无比赛记录。',
  // 1-character abbreviations — glued to the number ("3进 · 1助 · 2扑")
  sigGols: '进', sigAssist: '助', sigDefesas: '扑', sigChutes: '射', sigDemos: '拆',
  sigCenter: 'Ce', sigClear: 'Cl',

  // dashboard · Manchete
  semPartidasAindaMin: '暂无比赛', desdeLabel: '自', aproveitamentoDe: '的胜率。',
  fichaDeRecordes: '纪录一览', temporadaPartidaAPartida: '整个赛季，一场一场看 — 圆点是比赛，曲线是 7 场移动平均',
  zonaBoa: '优秀区间（≥7）', zonaRuim: '低迷区间（<5）', notaAMelhor: '{n} 分 — 最高分',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  // Review finding: "赢了{wins}{vitoriaPl}" duplicated "胜" (vitoriaLabel_*, both
  // mean "win") and "助攻{assists}{assistsPl}" duplicated "助攻" (recordeUnidadeAssists_*
  // already spells it out) — rewritten with different verbs ("拿到"/"送出") so the number+word
  // from w() reads once, not twice.
  mancheteDeck: '本赛季{matches}{partidasPl}拿到{wins}{vitoriaPl}，打入{goals}{golsPl}，送出{assists}{assistsPl}，MVP {mvps}次。赛季平均Statfeed Score为{avgRating}{bestNote}。',
  mancheteMelhorNoite: '，最佳的一晚得分为{rating}',
  semPartidasNoPeriodo: '该时间段内没有比赛。', mediaMovel: '移动平均',
  gpKpi: '场均进球', precisaoChute: '射门命中率', vd: '胜 · 负',

  // dashboard · Cockpit
  rs7dias: 'Statfeed Score · 7 天', winrate7dias: '胜率 · 7 天', golsPartida7: '场均进球 · 7 天',
  defesasPartida7: '场均扑救 · 7 天', precisao7: '命中率 · 7 天', partidas7: '比赛场次 · 7 天',
  vsSempre: '较全部时间', desdeSempreSufixo: '全部时间',
  rsTendencia: 'Statfeed Score · 赛季走势', atividadePorDia: '活跃度 · 每日比赛数',
  porPartida7vsSempre: '场均 · 7 天对比全部时间', semPartidas: '暂无比赛。',
  ultimos7DiasLegenda: '最近 7 天', minColuna: '分钟', linhaColuna: '数据',
  catGols: '进球', catAssist: '助攻', catDefesas: '扑救', catChutes: '射门', porPartida: '场均',

  // matches · listing
  prorrogacaoBtn: '加时赛', viradaBtn: '逆转', hatTrickMeuBtn: '我的帽子戏法',
  vitoriasBtn: '胜场', derrotasBtn: '负场', limpar: '清除', todasArenas: '全部竞技场',
  nenhumaComFiltros: '没有符合筛选条件的比赛。', nenhumaNoPeriodo: '该时间段内没有比赛。',
  // concatenates after the number: "12 球由你打进"
  golsSeus: '球由你打进', destaquesColuna: '亮点', melhorGolColuna: '最佳进球', duracaoColuna: '时长',
  tituloReviver: '值得重温', subReviver: '加时、逆转，或最后一击定胜负。',
  tituloMelhorFutebol: '你的最佳表现', subMelhorFutebol: '该时间段内你的三个最高评分。',
  tituloRecordesJanela: '本段纪录', subRecordesJanela: '最强射门、最大比分差、单场最多进球。',
  nadaNoPeriodo: '该时间段内暂无内容。', maiorNota: '第 {n} 高分', maiorGoleada: '最大比分差',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  porqueViradaRegulamento: '常规时间逆转',
  porqueGolUnico: '一球定胜负', porqueJogoAberto: '势均力敌的比赛',
  porqueViradaDe_one: '{n}球逆转', porqueViradaDe_other: '{n}球逆转',
  maisGolsPartida: '单场最多进球', virada: '逆转', wo: '弃权',
  walkover: 'W.O.',
  avisoWalkover: '比赛提前结束 — 下方的节奏数据不反映完整的一场比赛。',
  // Post-outage resume: the match the outage interrupted. Placed next to
  // avisoWalkover on purpose — both describe a match that didn't end normally.
  abandonada: '中断',
  avisoAbandonada: '比赛在结束前中断 — 既不计为胜也不计为负，且没有 Statfeed Score。',
  abandonadasContagem_one: '{n} 场中断', abandonadasContagem_other: '{n} 场中断',
  periodo7: '最近 7 天', periodo15: '最近 15 天', periodo30: '最近 30 天', periodoSempre: '全部时间',

  partidasContagem_one: '{n} 场比赛', partidasContagem_other: '{n} 场比赛',

  // Matches.tsx#sinopse — see ../pt-BR/portal.ts for the comment
  // block. `{golPl}` (the plural form of "goal" the caller builds in golPl(),
  // Matches.tsx) is DELIBERATELY absent from these templates: Chinese doesn't
  // inflect for number, the 球 classifier is fixed text — and golPl() is still
  // the binary en/pt map, so keeping it here would print "gols" in
  // Portuguese in the middle of the Chinese sentence. fmt() (match/shared.tsx)
  // ignores the extra var, so the caller doesn't change.
  sinopseOt: '常规时间战平，加时 {ot} 秒分出胜负。',
  sinopseVirada: '曾落后 {n} 球，最终 {meu}–{dele} 完成逆转。',
  sinopseSemDeficit: '比分上从未落后 — 却还是输了。',
  sinopseGols: '你的 {n} 球来自 {chutes} 次射门。',
  sinopseGoleadaVenceu: '{meu}–{dele}，轻松拿下。',
  sinopseGoleadaPerdeu: '{dele}–{meu}，被对手碾压。',
  sinopseDecidida: '全场 {total} 球，{diff} 球之差定胜负。',

  // players
  todosOsJogadores_one: '你遇到过的全部 {n} 名球员。',
  todosOsJogadores_other: '你遇到过的全部 {n} 名球员。',
  partidasJuntos: '同场比赛', comoAliado: '作为队友', comoAdversario: '作为对手',
  lado: '阵营', resultado: '结果', golsDele: '他的进球', aliado: '队友', adversario: '对手',
  colunaJogador: '球员', colunaPartidas: '场次', colunaAliado: '队友', colunaAdversario: '对手',
  vdContra: '对阵胜负', ultimaVez: '最近一次', ainguemAinda: '还没有人 — 先打几场比赛吧。',
  buscarJogadorPlaceholder: '搜索球员…', recorrentesBtn: '常客',
  nenhumJogadorFiltro: '没有球员符合这个筛选条件。',

  // records
  recordesTitulo: '纪录',
  recordesIntro: '每次查询都从历史数据现场推导 — 没有会过期的存档数字。今天刚刷新的纪录也会在比赛间隙出现在 HUD 上。',
  nenhumRecordeAinda: '暂无纪录 — 先打几场比赛吧。',
  colunaRecorde: '纪录', colunaMarca: '成绩', colunaFaz: '距今', colunaPartida: '比赛',
  hojeTag: '今天', varias: '多场', meuPerfilToques: '我的触球分布',
  semToquesPeriodo: '该时间段内没有触球数据。',

  // settings
  mostrarSeletorDash: '在页面顶部显示仪表盘切换器',
  mostrarSeletorDashSub: '隐藏切换器后，仪表盘将始终以下方的默认样式打开。',
  dashboardPadrao: '默认仪表盘',
  dashboardPadraoSub: '进入网页端时打开的样式（切换器隐藏时也固定为它）。',
  leituraPadrao: '默认比赛视图',
  leituraPadraoSub: '三种视图展示的是同样的数据；页面上的下拉菜单可以随时切换。',
  emTraducao: '（翻译中）',
  notaSemTraducaoPre: '该语言', notaSemTraducaoBold: '尚未经过母语校对',
  notaSemTraducaoPos: '：在母语者校对之前，界面会保持葡萄牙语。文字方向、字体和数字格式已经跟随你的选择。',
  notaSemGlifosPre: '本站字体（Rajdhani）', notaSemGlifosBold: '没有这套文字的字形',
  notaSemGlifosPos: ' — 此处界面改用系统字体。',
  notaArabe: ' 阿拉伯文是连写的草体，因此这里的字间距设为零，以免破坏连字。',

  // Compare.tsx
  cmpTitulo: '时间段对比', periodoA: '时间段 A', periodoB: '时间段 B',
  winRatePct: '胜率（%）', cmpGolsPartida: '场均进球', cmpGolsTotal: '进球（总计）',
  compChutes: '射门', compRatingMedio: '平均评分', cmpMetrica: '指标', cmpEvolucao: '变化',

  // Periods.tsx
  periodosTitulo: '赛季与时间段',
  periodosIntro: '创建自定义的时间窗口，用来衡量和对比你的进步。',
  novaTemporada: '新建赛季 / 时间段', nomeExemploPlaceholder: '名称（例如：空中球训练）',
  deLabel: '从', ateLabel: '到', criarBtn: '创建', mesesAutomaticos: '自动按月',
  personalizadosTitulo: '自定义', nomeHeader: '名称', fimHeader: '结束', abertoLabel: '进行中',
  excluirBtn: '删除', nenhumPeriodoPersonalizado: '暂无自定义时间段。',

  // Ranks.tsx
  ranksIntro: 'Stats API 不提供竞技段位 — 排位打完之后两次点击就能记下来。',
  divN: '{n} 级', nenhumRankAinda: '暂无段位记录。', registrarRankAtual: '记录当前段位',
  registrarBtn: '记录', progressaoLabel: '{pl} 段位进程',
  progressaoSubiuDivisoes_one: '自首次记录以来上升了 {n} 个段位。',
  progressaoSubiuDivisoes_other: '自首次记录以来上升了 {n} 个段位。',
  progressaoCaiuDivisoes_one: '自首次记录以来下降了 {n} 个段位。',
  progressaoCaiuDivisoes_other: '自首次记录以来下降了 {n} 个段位。',
  progressaoEstavel: '自首次记录以来段位没有变化。',
  progressaoUmRegistro: '{pl} 目前只有 1 条记录 — 再记录一次即可查看变化趋势。',

  // MonthlyReport.tsx
  vitoriasPorMes: '每月胜场', golsPartidaPorMes: '每月场均进球',
  mesHeader: '月份', vdBarra: '胜/负', winRateHeader: '胜率', golsPtHeader: '场均进球', ratingHeader: '评分',
  vsMesAnterior: '较上月',

  // PeriodPicker.tsx
  presetHoje: '今天',

  // Charts.tsx
  poucosDadosGrafico: '数据太少，无法绘图',

  // Dashboard.tsx / Matches.tsx — variant selector labels
  dashVarEstudio: '演播室', dashVarManchete: '头条', dashVarCockpit: '座舱',
  matchVarTransmissao: '直播', matchVarDossie: '档案', matchVarCronica: '战报',

  // Config.tsx — Simulated Tournament start button (T4).
  torneioConfigTitulo: '模拟锦标赛',
  torneioConfigDescricao: '一个虚构的赛程伴随你的真实对局——赢下真实比赛即可晋级。这是借来的戏剧张力，不是又一个要你去张罗的锦标赛。',
  torneioIniciarBotao: '开始模拟锦标赛',
  torneioAbandonarBotao: '放弃锦标赛',
  torneioEmAndamento: '锦标赛进行中',

  // See ../pt-BR/portal.ts for the block comment (same keys).
  notaPercentilLinha: '优于本样本~{band}% · n={n}场',
  garbageGoalsAviso_one: '比赛已分出胜负：净胜3球以上时打入的{n}个进球，评分权重较低。',
  garbageGoalsAviso_other: '比赛已分出胜负：净胜3球以上时打入的{n}个进球，评分权重较低。',
  reciboDaNotaLink: '评分凭证（JSON）',
  carregouBadge: '独扛',

  // ══ Portal sections — each section owns ONLY the keys with its own
  // prefix; never rename/delete an existing key. Markers with blank
  // lines between them keep merges conflict-free. ══

  // ── STATISTICS (est* prefix) ──
  estNav: '统计', estResumo: '概览', estProducao: '产出',
  estPorModo: '按模式', estPorArena: '按竞技场', estModo: '模式',
  estLances: '事件', estGols: '进球', estExtremos: '单场极值',
  estResultados: '结果',
  estMinutos: '游戏分钟数', estKickoffs: '开球第一触球',
  estTotal: '总计', estConversao: '转化率', estScore: '比赛得分', estBoost: '氮气消耗',
  estCrossbarLados: '进攻 {off} · 防守 {def}',
  estSemLances: '本时段没有其他事件。',
  estGolMaisRapido: '最快进球', estGolMaisDevagar: '最慢进球',
  estGolMaisLonge: '最远进球', estGolMaisPerto: '最近进球', estGolMaisAlto: '最高进球',
  estGolMaisCedo: '最早进球', estGolMaisTarde: '最晚进球',
  estGolsOt: '加时进球', estGolsAssistidos: '助攻进球',
  estMediaVelocidade: '平均速度', estMediaDistancia: '平均距离', estMediaAltura: '平均高度',
  estDeNGols: '共 {n} 个已测进球', estDeNPartidas: '共 {n} 场', estOutras: '其他（{n}）',
  estMais: '最多{m}', estMelhorNota: '最佳评分', estPiorNota: '最差评分',
  estPiorDerrota: '最惨失利', estPartidaMaisLonga: '最长比赛',
  estMaiorProrrogacao: '最长加时',
  estViradas: '逆转', estHatTricks: '3球以上的比赛', estHatTrickSub: '达成次数',
  estGolsFeitos: '本队进球', estGolsSofridos: '失球', estSaldo: '净胜球',
  estCleanSheets: '零封', estUltimoMinuto: '最后一分钟失球',
  estVdProrrogacao: '加时胜负', estVdUmGol: '1球分差胜负',
  estProrrogacoes: '加时赛', estOtSomado: '共 {clock}',
  estForfeits: '认输', estAbandonadas: '中断',
  estSequenciaAtual: '当前连胜', estPiorSequencia: '最长连败',


  // ── RECORDS / COMPARE / MONTHLY (vit* prefix) ──


  // ── PLAYERS / SEASONS / RANK / SETTINGS (cad* prefix) ──
  // title of the automatic-month .pill (Periods.tsx) — the link already takes the month to Compare
  cadCompararMes: '比较 {m}',

  // ── YOUR PROFILES (profiles* prefix) — Settings › Your profiles + Dashboard card (multi-profile owner) ──
  profilesTitle: '你的档案',
  profilesIntro: '你的每个账号（Steam、Epic 等）就是一个档案。生涯会把它们全部相加。',
  profilesLoading: '正在加载你的档案…',
  profilesLoadError: '无法加载你的档案。',
  profilesRetry: '重试',
  profilesEmptyTitle: '还没有你的档案',
  profilesEmptyHint: '在比赛中打开 HUD，从出现的列表里选择你的玩家。之后你的比赛就会计入这里。',
  profilesMatchCount_one: '{n} 场',
  profilesMatchCount_other: '{n} 场',
  profilesLastSeen: '最后出现：{when}',
  profilesRemove: '移除',
  profilesRemoveTitle: '移除 {name}？',
  profilesRemoveLeaves_one: '此档案的 {n} 场比赛将从你的生涯中移出。',
  profilesRemoveLeaves_other: '此档案的 {n} 场比赛将从你的生涯中移出。',
  profilesRemoveShared: '你的另一个档案也参加过的比赛仍会计入。',
  profilesRemoveNothingDeleted: '不会删除任何内容：比赛仍然保存。如果该档案出现在 {dismissed} 或 {shared} 中，可以从那里重新添加。',
  profilesRemoveLast: '这是你的最后一个档案：在你再次选择档案之前，生涯将为空。',
  profilesRemoveConfirm: '移除档案',
  profilesCancel: '取消',
  profilesIsMine: '是我的',
  profilesNotMe: '不是我',
  profilesNoneOfThese: '都不是',
  profilesNoOtherAccount: '我没有其他账号',
  profilesAskAgain: '重新询问',
  profilesQuestion_one: '这个档案也是你的吗？',
  profilesQuestion_other: '其中哪个是你？',
  profilesPresence_one: '出现在 {n} 场没有你的档案的已记录比赛中。',
  profilesPresence_other: '出现在 {n} 场没有你的档案的已记录比赛中。',
  profilesOthersTitle: '没有你的档案的比赛中的其他玩家',
  profilesSharedTitle: '已和你一起玩过',
  profilesDismissedTitle: '已忽略',
  profilesDismissedHint: '你对这些人回答了“不是我”。如果是误点，重新添加即可。',
  profilesSharedReason_one: '已与你的档案一起玩过 {n} 场。',
  profilesSharedReason_other: '已与你的档案一起玩过 {n} 场。',
  profilesIsMineAnyway: '仍然是我',
  profilesAnywayTitle: '仍要添加 {name}？',
  profilesAnywayText: '已和你的档案一起玩过的人通常是另一个人。只有确实是你的另一个账号时才添加：他的比赛会计入你的生涯。',
  profilesAnywayConfirm: '仍然添加',
  profilesEntered_one: '{name} 的 {n} 场比赛已计入你的生涯。',
  profilesEntered_other: '{name} 的 {n} 场比赛已计入你的生涯。',
  profilesUndo: '撤销',
  profilesUndone: '{name} 已从你的生涯中移出，现在位于 {where}。不会再就它询问你；若要重新添加，请使用那里的按钮。',
  profilesUndoneShared: '{name} 已从你的生涯中移出，现在位于 {where}。若要重新添加，请使用那里的按钮。',
  profilesUndoneUnlisted: '{name} 已从你的生涯中移出。没有删除任何内容，但此档案不在本页面的任何列表中，因此无法从这里重新添加。',
  profilesNoOtherAccountHint: '这会永久关闭该询问。重新开启：{where} › {action}。',
  profilesRemoveNothingDeletedLast: '不会删除任何内容：比赛仍然保存。要重新添加此档案，请在比赛中打开 HUD 并选择你的玩家。',
  profilesDismissedNotice: '已记录：不会再就这些档案询问你。想改变主意：{where}。',
  profilesListRefreshed: '列表已过期，已重新加载。',
  profilesClose: '关闭',
  profilesQuestionOff: '你说过没有其他账号，所以 Statfeed 不再询问。',
  profilesOrphans_one: '{n} 场没有你的档案的真实比赛',
  profilesOrphans_other: '{n} 场没有你的档案的真实比赛',
  profilesOpen: '打开“你的档案”',
};
