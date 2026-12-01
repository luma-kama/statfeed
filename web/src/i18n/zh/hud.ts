// web/src/i18n/zh/hud.ts — Simplified Chinese, mirror of ../pt-BR/hud.ts.
//
// Two rules hold this file together, inherited from the pt/en pair:
// (1) TERSE REGISTER — this is broadcast-badge language, so goal seals are
//     adjectival and short (空中, 远射, 背身, 龟壳), never "…进球"; the
//     spelled-out form ("空中进球") lives in match.ts. The contrast is
//     deliberate: the per-surface vocabulary rule.
// (2) Arena environments are the game's OWN variant labels — the localized
//     zh-Hans Rocket League shows 曼恩球场（暴风雨）on the map screen. Arena
//     name NEVER translates.
//
// Chinese doesn't inflect for number: `_one`/`_other` pairs are identical on purpose.
export const hud = {
  // events (EVENT_META, events.ts) — glanceable badge. `Win` reuses `vitoria` from the portal.
  evGoal: '进球',
  evHatTrick: '帽子戏法',
  evAerialGoal: '空中',
  evLongGoal: '远射',
  evBackwardsGoal: '背身',
  evOvertimeGoal: '加时绝杀',
  evTurtleGoal: '龟壳',
  evPoolShot: '台球',
  evBicycleGoal: '倒钩',
  evEpicSave: '神扑',
  evSavior: '救世主',
  evPlaymaker: '组织者',
  // 'Flip Reset' stays in English on purpose: the Chinese RL community uses the
  // raw term in streams/overlays (same policy as MVP and Statfeed Score).
  evFlipReset: 'Flip Reset',
  evBicycleHit: '倒钩',
  evMVP: 'MVP',
  evSave: '扑救',
  evDemolish: '拆解',
  evCrossbarHit: '中横梁',
  traveOfensiva: '进攻',
  traveDefensiva: '防守',
  // invariant across all 11 languages (RL statfeed label)
  evClearBall: 'CLEAR BALL',
  // invariant across all 11 languages (native in-game statfeed label, finding 1)
  evCenterBall: 'CENTER BALL',
  evShot: '射门',
  evAssist: '助攻',
  evLowFive: '击掌',
  // ?view=score extract row label (KickoffWon). CJK cap: 7 glyphs. Best-effort,
  // flagged for native review.
  evKickoffWon: '首次触球',

  // rotating tables (tables.ts, POOL)
  tblAssists: '助攻',
  tblSaves: '扑救',
  tblChutes: '射门',
  tblDemos: '拆解',
  tblBatidas: '撞击',
  tblSavesEpicos: '神扑',
  tblGolsAereos: '空中进球',
  tblBicicletas: '倒钩',
  tblBoostGasto: '加速消耗',

  // player cards (PlayerCards.tsx)
  statAssist: '助攻',
  statChutes: '射门',
  statDemol: '拆解',
  demolido: '被拆解',
  jaCruzouCaminho: '你们交手过',
  pontosLabel: '积分',
  rlMvpLabel: 'RL MVP', // invariant across all 11 languages (RL/MVP are universal terms)
  statfeedScoreLabel: 'Statfeed Score',
  boostLabel: '加速',

  // timeline (TimelineBar.tsx)
  linhaDoTempo: '时间轴',
  timelineVazia: '这场比赛的故事将在这里展开…',
  otLabel: '加时',
  // VIEW toggle (A3): combines two already-invariant terms — invariant
  // across all 11 languages.
  viewCenterClearLabel: 'CENTER/CLEAR',

  // moment board (MomentBoard.tsx)
  assistMin: '助攻',
  posseDeBola: '控球',
  bolaMin: '球',
  momentoContagem: '本场第 {n} 次{rotulo}',
  momentoTop: '（TOP {rank}）',

  // goal screen (GoalReplay.tsx)
  chuteLabel: '射门',
  cartaAltura: '高度',
  cartaDistancia: '距离',
  cartaEntradaLabel: '入网点',
  cartaNaPartida: '本场',
  cartaGolGenerico: '球',
  cartaCelulaVirada: '逆转',
  cartaCelulaBotouNaFrente: '反超',
  cartaCelulaEmpatou: '扳平',
  cartaCelulaNoEstouro: '绝杀',
  cartaFaixaVirada: '逆转球',
  cartaFaixaBotouNaFrente: '反超球',
  cartaFaixaEmpatou: '扳平球',
  cartaFaixaNoEstouro: '绝杀球',
  cartaFaixaClutch: '关键球',
  cartaFaixaOvertime: '加时球',
  cartaLinha2Carreira: '生涯',
  cartaLinha2Partida: '本场',
  cartaOrdinalGenerico: '第{n}',

  // MOMENT badge on the goal screen — flagged for native
  // review (5 new keys; `evOvertimeGoal`/`evHatTrick` reused).
  momentoVirada: '逆转球',
  momentoBotouNaFrente: '领先',
  momentoEmpatou: '扳平',
  momentoNoEstouro: '零秒绝杀',
  momentoClutch: 'CLUTCH', // invariant across all 11 languages, never translated

  // live dashboards (Dashboard.tsx)
  dashboardLabel: '仪表盘',
  progressoRecorde: '距离纪录的进度',
  partidaAtual: '本场比赛',
  semRecordesAindaJogueAPrimeira: '暂无纪录 — 先打第一场比赛吧',
  semLancesAinda: '暂无操作',

  // OBS overlay (Overlay.tsx)
  sessaoLabel: '本次连打',
  // "3 胜 连续" (SessionPanel) and "3 连续" (Overlay, no sign) — the same
  // fragment serves both spots, as in pt/en; the ORDER comes from the code, not the dictionary.
  seguidaSing: '连续',
  seguidaPlural: '连续',
  poweredBy: 'powered by',

  // Hud.tsx — between-match screens (idle/free play/intro/postgame) + live
  ariaPartidaNumero: '第 {n} 场比赛',
  partidaNumeroLabel: '场次',
  qualJogadorVoce: '你是哪位球员？',
  // Hud.tsx#OwnerQuestion — "is this profile also you?" (between matches only; dono-multiperfil T3)
  ownerAskOne: '这个档案也是你的吗？',
  ownerAskMany: '其中哪个是你？',
  ownerMine: '是我的',
  ownerNotMe: '不是我',
  ownerNoneOfThese: '都不是',
  ownerNoOtherAccount: '我没有其他账号',
  ownerNotNow: '暂不',
  ownerPortalLine: '有待确认的档案：设置 › 你的档案',
  ownerConfirmedUndo: '{name} 已成为你的档案。撤销：设置 › 你的档案',
  ownerMatchesOne: '{n} 场比赛',
  ownerMatchesMany: '{n} 场比赛',
  ownerErrFailed: '操作失败，请重试。',
  ownerErrPortal: '该档案已与你的档案同场比赛过：请在 设置 › 你的档案 中确认。',
  tiltAviso: '{n} 连败 — 深呼吸',
  pausaLabel: '暂停',
  timeAzul: '蓝队',
  timeLaranja: '橙队',
  sessaoAtualLabel: '当前连打',
  saldoLabel: '净胜球',
  mvpLabel: 'MVP',
  vitoriaLabel_one: '胜',
  vitoriaLabel_other: '胜',
  derrotaLabel_one: '负',
  derrotaLabel_other: '负',
  logoTagline: '你的比赛，现场直播',
  statusConectado: '已连接 — 等待比赛开始',
  portalLinkLabel: '门户',
  treinoStatusPill: '自由练习 — 不计入比赛记录',
  treinoLivreKicker: '自由练习',
  ultimoGolKmh: '最近进球 · km/h',
  melhorTreinoKmh: '训练最佳 · km/h',
  golNoTreino_one: '训练进球',
  golNoTreino_other: '训练进球',
  golMaisForteCarreira: '生涯最强射门：',
  recordeBatidoHoje_one: '今日刷新的纪录',
  recordeBatidoHoje_other: '今日刷新的纪录',
  proximasMetas: '下一个目标',
  formaLabel: '状态',
  vdCurto: '胜–负',
  winPercentLabel: '胜率',
  statfeedScoreMed: 'Statfeed Score 均分',
  ultimasLabel: '最近',
  recordePessoal: '个人纪录',
  sequenciaLabel: '连胜',
  sequenciaCarreiraLabel: '生涯连胜',
  partidaEncontrada: '已匹配到比赛',
  vsLabel: 'VS',
  xContra: '对阵 {n} 次',
  xNoSeuTime: '同队 {n} 次',
  xEncontros: '{n} 次',
  voceLabel: '你',
  fimDeJogo: '比赛结束',
  mapaDeToques: '触球分布图',
  sessaoDoisPontos: '本次连打：',
  sessaoTitulo: '本次连打',
  desdeSufixo: ' · 已进行 {e}',

  // kickoff widget (E10, kickoff.ts) — recaps the kickoff that just
  // happened; kickoffGolContagem counts BOTH teams (goals in the MATCH so
  // far), unlike GoalReplay.tsx's own match-goal stat cell (just the scorer's own goals)
  kickoffLabel: '开球',
  kickoffGolContagem: '本场第 {n} 球',

  // waiting-screen targets (goals.ts)
  facaLabel: '达到 {n}',
  partidaNumeroMeta: '第 {n} 场',
  proximaPartidaJa: '就是下一场！',
  emNJogos: '还差 {n} 场',

  // format.ts — arena environment (arena name NEVER translates) + reunion storyline
  envNight: '夜晚',
  envRainy: '雨天',
  envStormy: '暴风雨',
  envSnowy: '雪天',
  envDusk: '黄昏',
  envDawn: '黎明',
  envDay: '白天',
  envFoggy: '雾天',
  agoraLabel: '刚刚',
  reencontroAmigo: '队友',
  reencontroAdversario: '对手',

  // window and record labels (stable server id → key here).
  janelaHoje: '今天',
  janelaSemana: '7 天',
  janelaMes: '30 天',
  janelaSempre: '全部时间',
  recordeGoals: '单场最多进球',
  recordeAssists: '最多助攻',
  recordeSaves: '最多扑救',
  recordeDemos: '最多拆解',
  recordeScore: '最高积分',
  recordeRating: '最佳评分',
  recordeRout: '最大比分差',
  recordeOvertime: '最长加时',
  recordeGoalSpeed: '最强射门',
  recordeWinStreak: '最长连胜',
  recordeKickoffsWon: '单场最多赢得开球',
  // "Carried and lost" badge: a high score in a loss is the respect the
  // scoreboard denies — its own record, distinct from "recordeRating".
  recordeRatingLoss: '负场最佳评分',

  // units for PersonalBest.display rebuilt on the client (records.ts).
  // Classifier by the nature of the mark: 球 for goals, 次 for actions, 连胜 for a streak.
  recordeUnidadeGols_one: '{n} 球', recordeUnidadeGols_other: '{n} 球',
  recordeUnidadeAssists_one: '{n} 次助攻', recordeUnidadeAssists_other: '{n} 次助攻',
  recordeUnidadeSaves_one: '{n} 次扑救', recordeUnidadeSaves_other: '{n} 次扑救',
  recordeUnidadeDemos_one: '{n} 次拆解', recordeUnidadeDemos_other: '{n} 次拆解',
  recordeUnidadeShots_one: '{n} 射门', recordeUnidadeShots_other: '{n} 射门',
  recordeUnidadeVitorias_one: '{n} 连胜', recordeUnidadeVitorias_other: '{n} 连胜',
  recordeUnidadeKickoffs_one: '{n} 次开球', recordeUnidadeKickoffs_other: '{n} 次开球',
  recordeUnidadeSaldo: '净胜 {n} 球',

  // vitrine mode (S8): badge marking fake data (SKINS.md rule 8).
  vitrineExemploLabel: '示例',
  seloAoVivo: '直播',
  seloAtraso: '延迟',
  seloReprise: '回放',

  // Simulated Tournament (T3, internal backlog item for the simulated tournament).
  torneioSeloSimulado: '模拟场景',
  torneioLabel: '模拟锦标赛',
  torneioRodadaR1: '第一轮',
  torneioRodadaR2: '第二轮',
  torneioRodadaQF: '四分之一决赛',
  torneioRodadaSF: '半决赛',
  torneioRodadaF: '决赛',
  torneioSegundaChance: '第二次机会',
  torneioMd3Label: 'MD3',
  torneioSerieLabel: '系列赛',
  torneioJogoDaSerie: '第{n}场',
  torneioCampeaoLabel: '冠军',
  torneioEliminadoLabel: '被淘汰',
  torneioAbandonouLabel: '弃权',
  torneioAvancouLabel: '晋级',
  torneioCaminhoTitulo: '夺冠之路',
  torneioAdversarioNaFinal: '决赛对手',
  torneioJogosContagem_one: '{n} 场比赛',
  torneioJogosContagem_other: '{n} 场比赛',

  // HUD preset editor (E6)
  editorTitulo: 'HUD 编辑器',
  editorAbaEspera: '等待画面',
  editorAbaPosJogo: '赛后',
  editorCatalogoTitulo: '组件目录',
  editorAbrirCatalogo: '添加组件',
  editorCriarDoZero: '从零开始',
  editorPresetsCurados: '预设',
  // Curated-preset sidebar labels (DISPLAY only — see arrangement.ts#CURATED_PRESET_LABEL_KEY).
  editorPresetOficial: '官方',
  editorPresetCompacto: '紧凑',
  editorPresetEssencial: '仅核心',
  editorLigado: '开启',
  editorDesligado: '关闭',
  editorObrigatorioNota: '始终可见',
  editorImpossivelTitulo: 'Stats API 之外',
  editorImpossivelTexto: 'MMR、小地图和连续位置在 Stats API 中不存在——这里不会显示。',
  editorRankDigitado: '段位由你手动输入——Stats API 不提供。',
  editorEscalaLabel: '大小',
  editorEscalaCompacto: '紧凑',
  editorEscalaNormal: '正常',
  editorEscalaGrande: '大',
  editorOpacidadeLabel: '不透明度',
  editorOpacidadeNormal: '正常',
  editorOpacidadeRecuado: '淡化',
  editorColunaLabel: '第 {n} 列',
  editorCalmoAoVivo: '直播时保持安静',
  editorCalmoAoVivoDesc: '在关键时刻冻结进场动画',
  editorOlhoDeLonge: '远观视角',
  editorNomePresetPlaceholder: '预设名称',
  editorSalvar: '保存',
  editorSalvarComoNovo: '另存为新预设',
  editorSalvo: '已保存',
  editorErroSalvar: '保存失败——请重试',
  editorExcluir: '删除',
  editorVoltarAoHud: '返回 HUD',
  editorSemPartidaAviso: '还没有真实比赛——正在显示示例场景',
  editorCarregando: '加载中…',
  editorPesoHeroi: '主角',
  editorPesoPainel: '面板',
  editorPesoFaixa: '条带',
  editorPesoPill: '胶囊',
  editorFechar: '关闭',

  // "How long ago" — see pt-BR/hud.ts for the design note. No one/other
  // distinction in Chinese counters (same value in both forms).
  relativoHoje: '今天',
  relativoOntem: '昨天',
  relativoWrapper: '{frase}前',
  relativoDias_one: '{n} 天',
  relativoDias_other: '{n} 天',
  relativoSemanas_one: '{n} 周',
  relativoSemanas_other: '{n} 周',
  relativoMeses_one: '{n} 个月',
  relativoMeses_other: '{n} 个月',
  relativoAnos_one: '{n} 年',
  relativoAnos_other: '{n} 年',
  relativoAnosEMeses: '{anos}和{meses}',

  // podio-v2 ("Capa do jogo"): own section at the END
  // of the object, prefix podio* (placar-v2's own session uses placar*).
  podioRecordeIgualado: '追平纪录',
  podioMvpDaCarreira: '生涯MVP',
  // placar v2 (revamp-v2, live scoreboard empty state) — see pt-BR/hud.ts.
  placarPrimeiraPartida: '首场比赛',
};
