// web/src/i18n/zh/match.ts — Simplified Chinese for the match detail (Transmissao,
// Dossie, Cronica). Not a literal translation: the Cronica reads as
// 战报 prose (Chinese sports-press recap), not machine-translated Portuguese.
//
// EXPOSITORY REGISTER — unlike the HUD's terse badge, the event comes spelled
// out here, the way the game names it in prose (空中进球, 倒钩进球, 拆解对手),
// while hud.ts keeps the short form (空中, 倒钩, 拆解). The contrast is
// deliberate and load-bearing (the per-surface vocabulary rule).
// Where Chinese has no real short/long pair (扑救, 助攻, 射门,
// 帽子戏法), the text matches the HUD — same as what happens with "Save" in English.
//
// No spaces between words in Chinese: the concatenated fragments (croEsteve +
// croE + croTerminouComPre …) were designed to glue together WITHOUT a space,
// with full-width punctuation already built into the next fragment.
export const match = {
  // shared.tsx — game vocabulary (EventName → label). Prefix `mev`.
  mevGoal: '进球', mevShot: '射门', mevSave: '扑救', mevEpicSave: '精彩扑救',
  mevSavior: '救世主', mevAssist: '助攻', mevDemolish: '拆解对手', mevCrossbarHit: '击中横梁',
  mevHatTrick: '帽子戏法', mevAerialGoal: '空中进球', mevOvertimeGoal: '加时赛进球',
  mevPoolShot: '台球式进球', mevBicycleHit: '倒钩击球', mevBicycleGoal: '倒钩进球',
  mevFlipReset: 'Flip Reset', mevLongGoal: '远距离进球', mevBackwardsGoal: '背身进球',
  mevTurtleGoal: '龟壳进球', mevPlaymaker: '组织核心', mevMVP: 'MVP', mevWin: '胜利',
  // The exact wording from the game's own popup, identical across all 11 languages.
  mevCenterBall: 'CENTER BALL', mevClearBall: 'CLEAR BALL',

  // shared.tsx — pesoDoGol/origemDoGol. `{cor}` already arrives as "蓝队"/"橙队"
  // (pesoDoGol uses t('mTimeAzul')), so the template does NOT repeat 队.
  pesoVitoria: '制胜球。', pesoEmpata: '扳平比分。',
  pesoColoca: '{cor}就此领先。', pesoAmplia: '将比分扩大到 {s}。', pesoDiminui: '把分差缩小到 {s}。',
  origemAssistencia: '{nome} 助攻', origemDesviou: '经 {nome} 折射入网', origemDesvio: '途中折射入网',
  origemIndividual: '无人助攻',

  // team colors. Chinese has no case: the Maiusc pairs are identical on purpose.
  mTimeAzul: '蓝队', mTimeLaranja: '橙队', timeAzulMaiusc: '蓝队', timeLaranjaMaiusc: '橙队',

  // Transmissao.tsx / NoAr
  croNoAr: '直播中', croAntesDoSaque: '开球前',
  croAjudaPre: '按 ', verboReproduzir: '播放',
  croAjudaTexto: '，或点击时间带上的某个瞬间，逐段重温这场比赛。',
  croOtQuando: '加时赛 · 已进行 {clock}', croRestantes: '剩余 {clock}',
  subDemolido: '对手被拆解 — Stats API 不提供受害者信息。',
  subTravessao: '皮球击中横梁后弹了回来。',
  subFinalizacao: '射向球门 — 被扑出或偏出。',
  // fallback with no player name: `{cor}` is already "蓝队"/"橙队" (Transmissao.tsx#90)
  croTimeGenerico: '{cor}',
  // unidadeAltura serves two shapes, as in en: inline in the Cronica ("3.4 m 高度")
  // and as a standalone caption under a big number in the Transmissao ("高度").
  unidadeKmh: 'km/h', unidadeMetros: '米', unidadeAltura: '高度',
  unidadePlacar: '比分', unidadePesoRs: 'SFS 权重',

  // Scorebug.tsx
  croReprise: '回放', croOtSuddenDeath: '加时赛 · 金球制', croTempoNormal: '常规时间',

  // TimelineTape.tsx
  croFitaTitulo: '比赛时间带 — 每一个刻度都是一次记录在案的事件',
  croLances_one: '{n} 个瞬间', croLances_other: '{n} 个瞬间',
  croProrrogacaoMaiusc: '加时赛',

  // ReplayControls.tsx
  replayAnterior: '◀ 上一个', replayPausar: '❚❚ 暂停', replayReproduzir: '▶ 播放',
  replayProximo: '下一个 ▶', replayInicio: '回到开头',
  replayDica: '← → 逐步移动 · 空格键播放 · 点击时间带跳转',

  // GoalBook.tsx
  croLivroGols: '进球记录册 — 共 {n} 球，含来源、物理数据与权重',
  colRelogio: '时间', colAutor: '射手', colOrigem: '来源', colDistancia: '距离', colPesoRS: 'SFS 权重',
  notaPesoRsTexto: ' 是 Statfeed Score 真正的杠杆：扳平、反超或压哨打进的球价值更高。上限 3.00。',

  // GoalLadder.tsx
  croEscadaTitulo: '比分阶梯 — ', croGolsTotal_one: '{n} 球', croGolsTotal_other: '{n} 球',

  // MatchAggregates.tsx
  croAgregadosTitulo: '全场数据汇总',
  croBoostGasto: '加速消耗 — 仅限我方', croDoSaqueAoFim: '从开球到终场',
  croViradaNotaPre: '逆转：曾', croGolAtras_one: '落后 {n} 球', croGolAtras_other: '落后 {n} 球',
  aggBoostNotaPre: 'Stats API ', aggBoostNotaBold: '不发送对手的加速数据',
  aggBoostNotaPos: ' — 所以这里只显示我方。',

  // MatchFlow.tsx
  croFluxoTitulo: '比赛走势 — 谁在领先，各自做了什么，都在同一条时间轴上',
  croEmpateEixo: '平局', croVantagemL1: '领先优势', croVantagemL2: '我方',
  legendaAzul: '蓝队领先', legendaLaranja: '橙队领先', legendaTraveDemolicao: '横梁 / 拆解',

  // MatchSheet.tsx
  croFichaTitulo: '技术统计表',

  // PlayerAnalysis.tsx
  croStatfeedScoreTitulo: '本场 Statfeed Score — 0 到 10 分，与胜负无关',
  croConversaoTitulo: '转化率 — 变成进球的射门',
  croNotaNeutraPre: '这项评分', croNotaNeutraBold: '与比赛胜负无关',
  croNotaNeutraPos: '：它衡量的是每分钟的影响力，并按比分与时间状况加权。',
  croNotaExcecaoPre: ' 所以 ', croNotaExcecaoPos: ' 可以是一场自己球队输掉的比赛里的全场最佳。',
  croBarraLegenda: '浅色条 = 射门，琥珀色 = 进球。',
  croGolsEmFinalizacoes: '{m} 次射门打进 {n} 球',
  croAproveitamentoPartida: ' — 本场转化率 {pct}%。',

  // DossieKpis.tsx
  croPlacarFinal: '最终比分', croDecididoNaProrrogacao: '加时赛决出胜负',
  croMeuStatfeedScore: '我的 Statfeed Score', croPossePartida: '我方控球率',
  croPctAdversario: '对手 {pct}%', croGolsNaPartida: '本场进球',
  // no leading punctuation: glues directly after croGolsTotal in the Cronica
  // ("打进 3 球用时 5:00") and also works as a standalone caption in the Dossie.
  croEmClockDeRelogio: '用时 {clock}', croGolMaisForte: '最强射门', croGolMaisDistante: '最远进球',

  // Dossie.tsx
  croMapaToques: '触球分布图 — 每个人都在哪里碰到了球',
  croDirbar: '↑ 我方进攻方向 · ↓ 对手进攻方向',

  // Cronica.tsx — header and prose.
  // '{n}v{n}' kept: the Chinese community writes 3v3/2v2 like the game does, not "三对三".
  croFormatoEquipes: '{n}v{n}',
  croMancheteOt: '{meu} 比 {dele}，加时赛分出胜负。', croMancheteVirada: '{meu} 比 {dele}，完成逆转。',
  croMancheteFolgada: '{meu} 比 {dele}，全程无忧。', croManchetePadrao: '{meu} 比 {dele}。',
  croEsteve: '一度', croE: '，', croTerminouComPre: '最终打进',
  croComHatTrick: '，帽子戏法来自', croUltimoSaiuDe: '。最后一球来自',
  croComProrrogacao: '，加时赛 {clock}', croAosClock: '，比赛时间 {clock}',
  croKmhMaisForte: 'km/h 最强一击', croElenco: '出场阵容', mStatfeedScoreLabel: 'Statfeed Score',

  // Cronica.tsx — play-by-play verbs (narration). Rendered as "张三 攻入一球".
  verboGoal: '攻入一球', verboShot: '完成一次射门', verboSave: '完成一次扑救',
  verboEpicSave: '奉献了一次精彩扑救', verboDemolish: '拆解了一名对手', verboCrossbarHit: '击中了横梁',

  // Cronica.tsx — player role in the cast (战报-style epithets).
  papelDecisivoOt: '加时绝杀', papelMelhorPerdeu: '全场最佳 — 却输了球',
  papelMelhor: '全场最佳', papelHatTrick: '帽子戏法', papelMuralha: '铜墙铁壁',
  papelGarcom: '助攻大师', papelDiscreto: '最安静的一位', papelCoadjuvante: '绿叶',

  // cronica-model.ts — act titles (the generator builds them from templates, not code).
  croTituloProrrogacao: '加时赛', croTituloSegundosFinais: '最后几秒', croTituloSemGols: '零进球',
  croTituloAbertura: '打破僵局',
  croTituloGolsParaComecar_one: '开局 {n} 球', croTituloGolsParaComecar_other: '开局 {n} 球',
  croTituloViradaDecidiu: '一锤定音的逆转', croTituloEmpate: '扳平的一球',
  croTituloGolsAteEmpate_one: '{n} 球扳平', croTituloGolsAteEmpate_other: '{n} 球扳平',
  croTituloGolsEmSegundos_one: '{s} 秒内 {n} 球', croTituloGolsEmSegundos_other: '{s} 秒内 {n} 球',
  croTituloVirada: '逆转', croTituloResposta: '回敬',
  croTituloFimPor: '因{o}结束',
};
