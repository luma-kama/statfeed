// web/src/i18n/ja/hud.ts — Japanese version of the HUD and Overlay.
// Mirrors ../pt-BR/hud.ts 1:1; `satisfies` in the aggregator locks parity.
//
// THIS SURFACE'S REGISTER — terse broadcast jargon. Two rules hold the file
// together (the per-surface vocabulary rule):
//
// (1) SHORT KATAKANA BADGE. Rocket League's official Japanese localization
//     transcribes the game's terms (セーブ, デモ, エアリアル, オーバータイム,
//     ブースト) and that's what the Japanese community reads on an overlay. Goal
//     seals stay ADJECTIVAL and short (エアリアル, タートル, バックワード), never
//     "…ゴール" — the spelled-out form (エアリアルゴール, デモリッション) lives in
//     match.ts, which is prose.
// (2) Arena environments are the game's OWN variant labels, the way the
//     player reads them on the map-select screen: マンフィールド（ストーミー）,
//     ベックウィズパーク（スノーウィ）. Hence transliteration, not translation
//     (ストーミー, not 嵐).
//
// Plural: Japanese doesn't inflect for number — `_one` and `_other` carry the
// SAME value on purpose. The counter is what carries the meaning (勝/敗, ゴール, 回).
export const hud = {
  // events (EVENT_META, events.ts)
  evGoal: 'ゴール',
  evHatTrick: 'ハットトリック',
  evAerialGoal: 'エアリアル',
  evLongGoal: 'ロングレンジ',
  evBackwardsGoal: 'バックワード',
  // 弾 is the Japanese sports-press suffix for "the goal that decides it"
  // (決勝弾) — it fits the badge and sounds like broadcast, unlike
  // オーバータイムゴール, which is the expository form and lives in match.ts.
  evOvertimeGoal: 'OT弾',
  evTurtleGoal: 'タートル',
  evPoolShot: 'プールショット',
  evBicycleGoal: 'バイシクル',
  evEpicSave: 'エピックセーブ',
  evSavior: 'セイバー',
  evPlaymaker: 'プレイメーカー',
  evFlipReset: 'フリップリセット',
  evBicycleHit: 'バイシクル',
  evMVP: 'MVP',
  evSave: 'セーブ',
  evDemolish: 'デモ',
  evCrossbarHit: 'クロスバー',
  traveOfensiva: '攻撃',
  traveDefensiva: '守備',
  // invariant across all 11 languages (RL statfeed label)
  evClearBall: 'CLEAR BALL',
  // invariant across all 11 languages (native in-game statfeed label, finding 1)
  evCenterBall: 'CENTER BALL',
  evShot: 'シュート',
  evAssist: 'アシスト',
  evLowFive: 'ローファイブ',
  // ?view=score extract row label (KickoffWon). CJK cap: 7 glyphs. Best-effort,
  // flagged for native review.
  evKickoffWon: '先タッチ',

  // rotating tables (tables.ts, POOL)
  tblAssists: 'アシスト',
  tblSaves: 'セーブ',
  tblChutes: 'シュート',
  tblDemos: 'デモ',
  tblBatidas: 'バンプ',
  tblSavesEpicos: 'エピックセーブ',
  tblGolsAereos: 'エアリアルゴール',
  tblBicicletas: 'バイシクル',
  tblBoostGasto: 'ブースト使用量',

  // player cards (PlayerCards.tsx) — narrow columns: アシ is the current
  // abbreviation used by the Japanese community, the same way pt shortens "Assist.".
  statAssist: 'アシ',
  statChutes: 'シュート',
  statDemol: 'デモ',
  demolido: 'デモられた',
  jaCruzouCaminho: '面識あり',
  pontosLabel: 'ポイント',
  rlMvpLabel: 'RL MVP', // invariant across all 11 languages (RL/MVP are universal terms)
  statfeedScoreLabel: 'Statfeed Score',
  boostLabel: 'ブースト',

  // timeline (TimelineBar.tsx)
  linhaDoTempo: 'タイムライン',
  timelineVazia: 'ここに試合が物語を刻んでいきます…',
  otLabel: 'OT',
  // VIEW toggle (A3): combines two already-invariant terms — invariant
  // across all 11 languages.
  viewCenterClearLabel: 'CENTER/CLEAR',

  // moment board (MomentBoard.tsx)
  assistMin: 'アシスト',
  posseDeBola: 'ボールポゼッション',
  bolaMin: 'ボール',
  // 回目 counter ("the nth time") — 「この試合3回目のセーブ」
  momentoContagem: 'この試合{n}回目の{rotulo}',
  momentoTop: '(TOP {rank})',

  // goal screen (GoalReplay.tsx)
  chuteLabel: 'シュート',
  cartaAltura: '高さ',
  cartaDistancia: '距離',
  cartaEntradaLabel: '到達点',
  cartaNaPartida: 'この試合',
  cartaGolGenerico: 'ゴール',
  cartaCelulaVirada: '逆転',
  cartaCelulaBotouNaFrente: '勝ち越し',
  cartaCelulaEmpatou: '同点',
  cartaCelulaNoEstouro: '残り0秒',
  cartaFaixaVirada: '逆転ゴール',
  cartaFaixaBotouNaFrente: '勝ち越しゴール',
  cartaFaixaEmpatou: '同点ゴール',
  cartaFaixaNoEstouro: '残り0秒のゴール',
  cartaFaixaClutch: 'クラッチゴール',
  cartaFaixaOvertime: '延長ゴール',
  cartaLinha2Carreira: '生涯',
  cartaLinha2Partida: 'この試合の',
  // 点目 is the same "n-th goal" counter used elsewhere (see momentoContagem) —
  // one convention, not two.
  cartaOrdinalGenerico: '{n}点目',
  // identical singular/plural: Japanese doesn't mark number on the noun
  // 点目 is the ordinal goal counter from Japanese football (「この試合3点目」)

  // MOMENT chip on the goal screen — flagged for native
  // review (5 new keys; `evOvertimeGoal`/`evHatTrick` reused).
  momentoVirada: '逆転ゴール',
  momentoBotouNaFrente: '勝ち越しゴール',
  momentoEmpatou: '同点ゴール',
  momentoNoEstouro: '残り0秒ゴール',
  momentoClutch: 'CLUTCH', // invariant across all 11 languages

  // live dashboards (Dashboard.tsx)
  dashboardLabel: 'ダッシュボード',
  progressoRecorde: '記録更新までの進捗',
  partidaAtual: '現在の試合',
  semRecordesAindaJogueAPrimeira: 'まだ記録なし — 最初の試合をプレイしよう',
  semLancesAinda: 'まだプレイなし',

  // OBS overlay (Overlay.tsx)
  sessaoLabel: 'セッション',
  // Overlay prints `{n} {seguida}` with no win/loss word (it's the streak's
  // absolute value) — that's why it's the neutral 連続, not 連勝.
  seguidaSing: '連続',
  seguidaPlural: '連続',
  poweredBy: 'powered by',

  // Hud.tsx — between-match screens (idle/free play/intro/postgame) + live
  ariaPartidaNumero: '第{n}試合',
  partidaNumeroLabel: '試合番号',
  qualJogadorVoce: 'あなたはどのプレイヤーですか？',
  // Hud.tsx#OwnerQuestion — "is this profile also you?" (between matches only; dono-multiperfil T3)
  ownerAskOne: 'このプロフィールもあなたですか？',
  ownerAskMany: 'このうちどれがあなたですか？',
  ownerMine: '自分です',
  ownerNotMe: '自分ではありません',
  ownerNoneOfThese: 'どれも違います',
  ownerNoOtherAccount: '他のアカウントはありません',
  ownerNotNow: '今はしない',
  ownerPortalLine: '確認待ちのプロフィールがあります：設定 › プロフィール',
  ownerConfirmedUndo: '{name} をあなたのプロフィールにしました。取り消し：設定 › プロフィール',
  ownerMatchesOne: '{n} 試合',
  ownerMatchesMany: '{n} 試合',
  ownerErrFailed: 'うまくいきませんでした。もう一度お試しください。',
  ownerErrPortal: 'このプロフィールはすでにあなたのプロフィールと対戦しています：設定 › プロフィール で確認してください。',
  tiltAviso: '{n}連敗 — ひと息つこう',
  pausaLabel: '一時停止',
  timeAzul: 'ブルー',
  timeLaranja: 'オレンジ',
  sessaoAtualLabel: '現在のセッション',
  saldoLabel: '得失点',
  mvpLabel: 'MVP',
  // 勝/敗 counters glued to the number in the session tiles (「12勝」)
  vitoriaLabel_one: '勝',
  vitoriaLabel_other: '勝',
  derrotaLabel_one: '敗',
  derrotaLabel_other: '敗',
  logoTagline: 'あなたの試合を、実況中継',
  statusConectado: '接続済み — 試合を待っています',
  portalLinkLabel: 'ポータル',
  treinoStatusPill: 'フリープレイ — 試合にはカウントされません',
  treinoLivreKicker: 'フリープレイ',
  ultimoGolKmh: '直近のゴール · km/h',
  melhorTreinoKmh: 'フリープレイ最速 · km/h',
  golNoTreino_one: 'フリープレイのゴール',
  golNoTreino_other: 'フリープレイのゴール',
  golMaisForteCarreira: 'キャリア最速のゴール：',
  recordeBatidoHoje_one: '本日更新した記録',
  recordeBatidoHoje_other: '本日更新した記録',
  proximasMetas: '次の目標',
  formaLabel: '調子',
  vdCurto: '勝–敗',
  winPercentLabel: '勝率',
  statfeedScoreMed: 'Statfeed Score 平均',
  ultimasLabel: '直近',
  recordePessoal: '自己記録',
  sequenciaLabel: '連続記録',
  sequenciaCarreiraLabel: '生涯連勝',
  partidaEncontrada: '試合が見つかりました',
  vsLabel: 'VS',
  xContra: '対戦{n}回',
  xNoSeuTime: '味方{n}回',
  xEncontros: '{n}回',
  voceLabel: 'あなた',
  fimDeJogo: '試合終了',
  mapaDeToques: 'タッチマップ',
  sessaoDoisPontos: 'セッション：',
  sessaoTitulo: 'セッション',
  desdeSufixo: ' · {e}前',

  // kickoff widget (E10, kickoff.ts) — recaps the kickoff that just
  // happened. kickoffGolContagem counts BOTH teams (goals in the MATCH so
  // far), unlike GoalReplay.tsx's own match-goal stat cell (just the scorer's own goals)
  kickoffLabel: 'キックオフ',
  kickoffGolContagem: 'この試合{n}点目',

  // waiting-screen targets (goals.ts)
  facaLabel: '{n}を目指す',
  partidaNumeroMeta: '第{n}試合',
  proximaPartidaJa: '次の試合！',
  emNJogos: 'あと{n}試合',

  // format.ts — arena environment (arena name NEVER translates) + reunion storyline
  envNight: 'ナイト',
  envRainy: 'レイニー',
  envStormy: 'ストーミー',
  envSnowy: 'スノーウィ',
  envDusk: 'ダスク',
  envDawn: 'ドーン',
  envDay: 'デイ',
  envFoggy: 'フォギー',
  agoraLabel: '今',
  reencontroAmigo: '味方',
  reencontroAdversario: '相手',

  // See ../pt-BR/hud.ts for the full comment (same keys)
  janelaHoje: '本日',
  janelaSemana: '7日間',
  janelaMes: '30日間',
  janelaSempre: '通算',
  recordeGoals: '1試合最多ゴール',
  recordeAssists: '最多アシスト',
  recordeSaves: '最多セーブ',
  recordeDemos: '最多デモ',
  recordeScore: '最高スコア',
  recordeRating: '最高評価',
  recordeRout: '最大得点差',
  recordeOvertime: '最長オーバータイム',
  recordeGoalSpeed: '最速ゴール',
  recordeWinStreak: '連勝記録',
  recordeKickoffsWon: '1試合最多キックオフ獲得',
  // "Carried and lost" badge: a high rating in a loss is the respect
  // the scoreboard denies — a separate record, distinct from "recordeRating".
  recordeRatingLoss: '敗戦での最高評価',

  // See ../pt-BR/hud.ts. Counters: ゴール/アシスト/セーブ/デモ
  // work as a direct numeral suffix in Japanese (「3ゴール」); wins use
  // 勝; the goal difference uses 点差 with the sign in front of the number.
  recordeUnidadeGols_one: '{n}ゴール', recordeUnidadeGols_other: '{n}ゴール',
  recordeUnidadeAssists_one: '{n}アシスト', recordeUnidadeAssists_other: '{n}アシスト',
  recordeUnidadeSaves_one: '{n}セーブ', recordeUnidadeSaves_other: '{n}セーブ',
  recordeUnidadeDemos_one: '{n}デモ', recordeUnidadeDemos_other: '{n}デモ',
  recordeUnidadeShots_one: '{n}シュート', recordeUnidadeShots_other: '{n}シュート',
  recordeUnidadeVitorias_one: '{n}勝', recordeUnidadeVitorias_other: '{n}勝',
  recordeUnidadeKickoffs_one: '{n}キックオフ', recordeUnidadeKickoffs_other: '{n}キックオフ',
  recordeUnidadeSaldo: '得失点差 +{n}',

  // vitrine mode (S8): badge marking fake data (SKINS.md rule 8).
  vitrineExemploLabel: 'サンプル',
  seloAoVivo: 'ライブ',
  seloAtraso: '遅延',
  seloReprise: 'リプレイ',

  // Simulated Tournament (T3, internal backlog item for the simulated tournament).
  torneioSeloSimulado: '模擬シナリオ',
  torneioLabel: '模擬トーナメント',
  torneioRodadaR1: '1回戦',
  torneioRodadaR2: '2回戦',
  torneioRodadaQF: '準々決勝',
  torneioRodadaSF: '準決勝',
  torneioRodadaF: '決勝',
  torneioSegundaChance: '敗者復活',
  torneioMd3Label: 'MD3',
  torneioSerieLabel: 'シリーズ',
  torneioJogoDaSerie: '第{n}戦',
  torneioCampeaoLabel: 'チャンピオン',
  torneioEliminadoLabel: '敗退',
  torneioAbandonouLabel: '棄権',
  torneioAvancouLabel: '勝ち上がり',
  torneioCaminhoTitulo: '優勝への道',
  torneioAdversarioNaFinal: '決勝の相手',
  torneioJogosContagem_one: '{n}試合',
  torneioJogosContagem_other: '{n}試合',

  // HUD preset editor (E6)
  editorTitulo: 'HUDエディタ',
  editorAbaEspera: '待機画面',
  editorAbaPosJogo: '試合後',
  editorCatalogoTitulo: 'ウィジェットカタログ',
  editorAbrirCatalogo: 'ウィジェットを追加',
  editorCriarDoZero: 'ゼロから作成',
  editorPresetsCurados: 'プリセット',
  // Curated-preset sidebar labels (DISPLAY only — see arrangement.ts#CURATED_PRESET_LABEL_KEY).
  editorPresetOficial: '公式',
  editorPresetCompacto: 'コンパクト',
  editorPresetEssencial: '必須のみ',
  editorLigado: 'オン',
  editorDesligado: 'オフ',
  editorObrigatorioNota: '常に表示',
  editorImpossivelTitulo: 'Stats APIにない情報',
  editorImpossivelTexto: 'MMR、ミニマップ、連続した位置情報はStats APIに存在しません — ここには表示されません。',
  editorRankDigitado: 'ランクは手入力です — Stats APIは提供しません。',
  editorEscalaLabel: 'サイズ',
  editorEscalaCompacto: 'コンパクト',
  editorEscalaNormal: '標準',
  editorEscalaGrande: '大',
  editorOpacidadeLabel: '不透明度',
  editorOpacidadeNormal: '標準',
  editorOpacidadeRecuado: '控えめ',
  editorColunaLabel: '列 {n}',
  editorCalmoAoVivo: 'ライブ中は静か',
  editorCalmoAoVivoDesc: 'プレー中は登場アニメーションを止めます',
  editorOlhoDeLonge: '引きで見る',
  editorNomePresetPlaceholder: 'プリセット名',
  editorSalvar: '保存',
  editorSalvarComoNovo: '新規として保存',
  editorSalvo: '保存しました',
  editorErroSalvar: '保存できませんでした — もう一度お試しください',
  editorExcluir: '削除',
  editorVoltarAoHud: 'HUDに戻る',
  editorSemPartidaAviso: 'まだ実際の試合がありません — サンプル画面を表示しています',
  editorCarregando: '読み込み中…',
  editorPesoHeroi: 'ヒーロー',
  editorPesoPainel: 'パネル',
  editorPesoFaixa: 'ストリップ',
  editorPesoPill: 'ピル',
  editorFechar: '閉じる',

  // "How long ago" — see pt-BR/hud.ts for the design note. No one/other
  // distinction in Japanese counters (same value in both forms, same style as
  // recordeUnidadeGols_one/_other above).
  relativoHoje: '今日',
  relativoOntem: '昨日',
  relativoWrapper: '{frase}前',
  relativoDias_one: '{n}日',
  relativoDias_other: '{n}日',
  relativoSemanas_one: '{n}週間',
  relativoSemanas_other: '{n}週間',
  relativoMeses_one: '{n}ヶ月',
  relativoMeses_other: '{n}ヶ月',
  relativoAnos_one: '{n}年',
  relativoAnos_other: '{n}年',
  relativoAnosEMeses: '{anos}と{meses}',

  // podio-v2 ("Capa do jogo"): own section at the END
  // of the object, prefix podio* (placar-v2's own session uses placar*).
  podioRecordeIgualado: '記録に並んだ',
  podioMvpDaCarreira: '生涯MVP',
  // placar v2 (revamp-v2, live scoreboard empty state) — see pt-BR/hud.ts.
  placarPrimeiraPartida: '初めての試合',
};
