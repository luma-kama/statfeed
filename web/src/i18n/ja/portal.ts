// web/src/i18n/ja/portal.ts — Japanese version.
// Mirrors ../pt-BR/portal.ts; parity checked at compile time by
// `satisfies Record<DictKey, string>` in ./index.ts.
//
// This surface's register: table/KPI labels — concise, official katakana from
// the localized Rocket League (ゴール/アシスト/セーブ/シュート/デモ/ブースト) for
// game terms, full Japanese for help text and explanatory notes.
//
// Plural: Japanese doesn't inflect for number — the `_one`/`_other` pairs carry
// the SAME value on purpose (not a forgotten copy-paste). What changes is the
// COUNTER chosen: 試合 (matches), ゴール (goals), 人 (people), 回
// (occurrences), 勝/敗 (wins/losses), 本 (shots), 点 (goal difference/score).
export const portal = {
  partidas: '試合', configuracoes: '設定', idioma: '言語',
  idiomaInterface: 'インターフェースの言語',
  idiomaAjuda: 'ポータル、HUD、オーバーレイのすべてに適用されます。',
  vitoria: '勝利', derrota: '敗北', prorrogacao: 'オーバータイム',
  // single-letter badge in the overlay (`{n}{letra}`, no space) — 勝/敗 is the
  // canonical pair in Japanese sports tables and fits in 1 character.
  letraVitoria: '勝', letraDerrota: '敗',
  gols: 'ゴール', assistencias: 'アシスト', defesas: 'セーブ',
  finalizacoes: 'シュート', demolicoes: 'デモ', toques: 'タッチ',
  posse: 'ボールポゼッション', jogador: 'プレイヤー', duracao: '試合時間',
  melhorGol: 'ベストゴール', placar: 'スコア', arena: 'アリーナ', quando: '日時',
  salvo: '保存しました。', erroSalvar: '保存できませんでした — サーバーは起動していますか？',

  // navigation / global chrome
  carregando: '読み込み中…', erro: 'エラー', erroPrefixo: 'エラー: ',
  navDashboard: 'ダッシュボード', navTemporadas: 'シーズン', navComparar: '比較',
  navJogadores: 'プレイヤー', navRecordes: '記録', navRank: '競技ランク',
  navMensal: '月間レポート', navHud: 'ライブHUD',
  ariaTrocarDashboard: 'ダッシュボードを切り替える', ariaTrocarLeitura: '試合の表示を切り替える',
  ariaPeriodo: '期間', ariaArena: 'アリーナ',
  voltarPartidas: '← 試合一覧', voltar: '← 戻る',
  naoEncontrada: '試合が見つかりません。', jogadorNaoEncontrado: 'プレイヤーが見つかりません。',

  // dashboard · Estudio
  aForma: '調子', ultimas10: '直近10試合', serieAberta: '連続記録なし',
  hoje: '今日', ontemMin: '昨日', dias7: '7日間', melhorSequencia: '最長連勝',
  statfeedScoreMedio: '平均Statfeed Score', desdeSempreMin: '通算', de10: '10点満点',
  ultimos7Dias: '直近7日間', recordeRecente: '最近の記録', numaPartida: '1試合で',
  melhorMarcaDefensiva: 'これまでで最高の守備。', oCanhao: '大砲',
  golMaisForteTemporada: 'シーズン最速のゴール', reencontroTitulo: '見覚えのある顔',
  // 野良 = the Japanese community's term for the random teammate/opponent
  // matchmaking assigns; "ランダム" would be a translation from Portuguese, not their own word.
  oRandomQueMaisCruzou: '最も多く道が交わった野良プレイヤー。',
  ultimasPartidas: '最近の試合', minhaLinha: '自分のライン', pts: 'Pts', rsHeader: 'SFS',
  nenhumaPartidaAinda: 'まだ試合がありません。',
  // 1–2 character abbreviations glued to the number (`{n}G · {n}A`): Japanese
  // sports tables use the same Latin initials — kanji wouldn't abbreviate anything here.
  sigGols: 'G', sigAssist: 'A', sigDefesas: 'Sv', sigChutes: 'Sh', sigDemos: 'Dm',
  sigCenter: 'Ce', sigClear: 'Cl',

  // dashboard · Manchete
  semPartidasAindaMin: 'まだ試合なし', desdeLabel: '開始', aproveitamentoDe: 'の勝率。',
  fichaDeRecordes: '記録シート', temporadaPartidaAPartida: 'シーズンを試合ごとに — 点は各試合、線は移動平均（7試合）',
  zonaBoa: 'グッドゾーン（7以上）', zonaRuim: 'バッドゾーン（5未満）', notaAMelhor: '評価{n} — 自己最高',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  mancheteDeck: 'このシーズンは{matches}{partidasPl}で{wins}{vitoriaPl}、{goals}{golsPl}、{assists}{assistsPl}、MVP{mvps}回。シーズン平均Statfeed Scoreは{avgRating}{bestNote}。',
  mancheteMelhorNoite: '、ベストな夜は{rating}のスコアで終えた',
  semPartidasNoPeriodo: 'この期間に試合はありません。', mediaMovel: '移動平均',
  gpKpi: 'ゴール / 試合', precisaoChute: 'シュート精度', vd: '勝 · 敗',

  // dashboard · Cockpit
  rs7dias: 'Statfeed Score · 7日間', winrate7dias: '勝率 · 7日間', golsPartida7: 'ゴール/試合 · 7日間',
  defesasPartida7: 'セーブ/試合 · 7日間', precisao7: '精度 · 7日間', partidas7: '試合数 · 7日間',
  vsSempre: '通算比', desdeSempreSufixo: '通算',
  rsTendencia: 'Statfeed Score · シーズンの推移', atividadePorDia: 'アクティビティ · 1日あたりの試合数',
  porPartida7vsSempre: '1試合あたり · 7日間 vs 通算', semPartidas: '試合がありません。',
  ultimos7DiasLegenda: '直近7日間',
  // Cockpit.tsx: `minColuna` prints `nf(m.minutes)` (match MINUTES, not
  // "minimum") and `linhaColuna` is the game's G/A/Sv/Dm/Sh row — checked against the usage.
  minColuna: '分', linhaColuna: 'スタッツ',
  catGols: 'ゴール', catAssist: 'アシスト', catDefesas: 'セーブ', catChutes: 'シュート', porPartida: '1試合あたり',

  // matches · listing
  prorrogacaoBtn: 'オーバータイム', viradaBtn: '逆転', hatTrickMeuBtn: '自分のハットトリック',
  vitoriasBtn: '勝利', derrotasBtn: '敗北', limpar: 'クリア', todasArenas: 'すべてのアリーナ',
  nenhumaComFiltros: 'この条件に合う試合はありません。', nenhumaNoPeriodo: 'この期間に試合はありません。',
  golsSeus: '自分のゴール', destaquesColuna: 'ハイライト', melhorGolColuna: 'ベストゴール', duracaoColuna: '試合時間',
  tituloReviver: 'もう一度見たい試合', subReviver: 'オーバータイム、逆転、または最後のプレーで決着。',
  tituloMelhorFutebol: 'ベストパフォーマンス', subMelhorFutebol: 'この期間で評価の高かった3試合。',
  tituloRecordesJanela: '期間の記録', subRecordesJanela: '最速ゴール、最大得点差、最多ゴール。',
  nadaNoPeriodo: 'この期間には何もありません。', maiorNota: '評価{n}位', maiorGoleada: '最大得点差',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  porqueViradaRegulamento: 'レギュレーションタイムでの逆転',
  porqueGolUnico: '1点差で決着', porqueJogoAberto: 'オープンな試合',
  porqueViradaDe_one: '{n}点差の逆転', porqueViradaDe_other: '{n}点差の逆転',
  maisGolsPartida: '1試合最多ゴール', virada: '逆転',
  // 降参 is the game's own Japanese label for forfeit (the menu button).
  wo: '降参',
  walkover: 'W.O.',
  avisoWalkover: '試合は早期に終了しました — 下のペースの数値は完全な試合を反映していません。',
  // Post-outage resume: the match the outage interrupted. Placed next to
  // avisoWalkover on purpose — both describe a match that didn't end normally.
  abandonada: '中断',
  avisoAbandonada: '試合は終了前に中断されました — 勝敗のどちらにもカウントされず、Statfeed Score もありません。',
  abandonadasContagem_one: '{n}件中断', abandonadasContagem_other: '{n}件中断',
  periodo7: '直近7日間', periodo15: '直近15日間', periodo30: '直近30日間', periodoSempre: '全期間',

  partidasContagem_one: '{n}試合', partidasContagem_other: '{n}試合',

  // Matches.tsx#sinopse — see ../pt-BR/portal.ts for the block
  // comment. `{golPl}` still comes from `golPl()` (Matches.tsx), today binary
  // en/pt — until that function becomes language-aware. Here
  // the slot stays GLUED to `{n}` because that's exactly where the Japanese
  // counter (「2ゴール差」) will land once the engine feeds it.
  sinopseOt: '通常時間は同点、オーバータイム{ot}秒で決着。',
  sinopseVirada: '{n}{golPl}差を追いつき、{meu}–{dele}で逆転勝ち。',
  sinopseSemDeficit: '一度もリードを許さず — それでも敗れた。',
  sinopseGols: 'シュート{chutes}本から{n}{golPl}。',
  sinopseGoleadaVenceu: '{meu}–{dele}の完勝。',
  sinopseGoleadaPerdeu: '{dele}–{meu}で完敗。',
  sinopseDecidida: '合計{total}ゴールの試合、{diff}点差で決着。',

  // players
  todosOsJogadores_one: 'これまでに出会ったプレイヤー、全{n}人。',
  todosOsJogadores_other: 'これまでに出会ったプレイヤー、全{n}人。',
  partidasJuntos: '一緒に戦った試合', comoAliado: '味方として', comoAdversario: '相手として',
  lado: 'サイド', resultado: '結果', golsDele: '本人のゴール', aliado: '味方', adversario: '相手',
  colunaJogador: 'プレイヤー', colunaPartidas: '試合数', colunaAliado: '味方', colunaAdversario: '相手',
  vdContra: '対戦勝敗', ultimaVez: '最後の対戦', ainguemAinda: 'まだ誰もいません — 何試合かプレイしてください。',
  buscarJogadorPlaceholder: 'プレイヤーを検索…', recorrentesBtn: '常連',
  nenhumJogadorFiltro: 'この条件に一致するプレイヤーはいません。',

  // records
  recordesTitulo: '記録',
  recordesIntro: '照会のたびに履歴から算出しています — 古びる保存値はありません。今日更新された記録は、試合の合間にHUDにも表示されます。',
  nenhumRecordeAinda: 'まだ記録がありません — 何試合かプレイしてください。',
  colunaRecorde: '記録', colunaMarca: '数値', colunaFaz: '時期', colunaPartida: '試合',
  hojeTag: '本日', varias: '複数', meuPerfilToques: '自分のタッチ傾向',
  semToquesPeriodo: 'この期間に記録されたタッチはありません。',

  // settings
  mostrarSeletorDash: '画面上部にダッシュボードの切り替えを表示する',
  mostrarSeletorDashSub: '切り替えを隠すと、ダッシュボードは常に下で選んだ既定のバリアントで開きます。',
  dashboardPadrao: '既定のダッシュボード',
  dashboardPadraoSub: 'ポータルに入ったときに開くバリアント（切り替えを隠している場合は固定されるもの）。',
  leituraPadrao: '既定の試合の表示',
  leituraPadraoSub: '3つの表示はどれも同じデータを見せます。ページ上のドロップダウンでいつでも切り替えられます。',
  emTraducao: ' — 翻訳中',
  // Pre + <b>Bold</b> + Pos: the fragments need to fit together as ONE
  // Japanese sentence — the particle goes at the start of the next chunk, not the end of the previous one.
  notaSemTraducaoPre: 'この言語はまだ', notaSemTraducaoBold: '校正済みの翻訳がありません',
  notaSemTraducaoPos: '。ネイティブスピーカーが校正するまで、インターフェースはポルトガル語のままです。テキストの方向、タイポグラフィ、数値の書式はすでに選択に追従しています。',
  notaSemGlifosPre: 'ハウスフォント（Rajdhani）には', notaSemGlifosBold: 'この文字体系のグリフがありません',
  notaSemGlifosPos: ' — ここではシステムフォントを使用します。',
  notaArabe: ' アラビア語は文字が連なる筆記体のため、合字が壊れないよう字間をゼロにしています。',

  // Compare.tsx
  cmpTitulo: '期間を比較', periodoA: '期間A', periodoB: '期間B',
  winRatePct: '勝率（%）', cmpGolsPartida: 'ゴール / 試合', cmpGolsTotal: 'ゴール（合計）',
  compChutes: 'シュート', compRatingMedio: '平均評価', cmpMetrica: '指標', cmpEvolucao: '変化',

  // Periods.tsx
  periodosTitulo: 'シーズンと期間',
  periodosIntro: '独自の期間を作って、自分の成長を計測・比較できます。',
  novaTemporada: '新しいシーズン / 期間', nomeExemploPlaceholder: '名前（例：エアリアル練習）',
  deLabel: '開始', ateLabel: '終了', criarBtn: '作成', mesesAutomaticos: '自動の月別期間',
  personalizadosTitulo: 'カスタム', nomeHeader: '名前', fimHeader: '終了', abertoLabel: '継続中',
  excluirBtn: '削除', nenhumPeriodoPersonalizado: 'カスタム期間はまだありません。',

  // Ranks.tsx
  ranksIntro: 'APIは競技ランクを公開していません — ランクマッチのセッションが終わったら、2クリックで記録してください。',
  // "Div" is how the Japanese community itself writes the rank division
  // (ダイヤ2 Div3) — the spelled-out ディビジョン doesn't fit the chip.
  divN: 'Div {n}', nenhumRankAinda: 'まだランクの記録がありません。', registrarRankAtual: '現在のランクを記録',
  registrarBtn: '記録', progressaoLabel: '{pl}の推移',
  progressaoSubiuDivisoes_one: '最初の記録から{n}ディビジョン上昇。',
  progressaoSubiuDivisoes_other: '最初の記録から{n}ディビジョン上昇。',
  progressaoCaiuDivisoes_one: '最初の記録から{n}ディビジョン下降。',
  progressaoCaiuDivisoes_other: '最初の記録から{n}ディビジョン下降。',
  progressaoEstavel: '最初の記録からディビジョンの変化なし。',
  progressaoUmRegistro: '{pl}はまだ1件の記録のみ — もう一度記録すると推移が見えます。',

  // MonthlyReport.tsx
  vitoriasPorMes: '月別の勝利数', golsPartidaPorMes: '月別のゴール / 試合',
  mesHeader: '月', vdBarra: '勝/敗', winRateHeader: '勝率', golsPtHeader: 'ゴール/試合', ratingHeader: '評価',
  vsMesAnterior: '前月比',

  // PeriodPicker.tsx
  presetHoje: '今日',

  // Charts.tsx
  poucosDadosGrafico: 'グラフを描くにはデータが足りません',

  // Dashboard.tsx / Matches.tsx — variant selector labels.
  // The three match views become the Japanese sports-press trio:
  // 中継 (live broadcast) · 詳報 (detailed report) · 観戦記 (the signed recap
  // from someone who watched the game) — exactly the pt/en register contrast.
  dashVarEstudio: 'スタジオ', dashVarManchete: 'ヘッドライン', dashVarCockpit: 'コックピット',
  matchVarTransmissao: '中継', matchVarDossie: '詳報', matchVarCronica: '観戦記',

  // Config.tsx — Simulated Tournament start button (T4).
  torneioConfigTitulo: '模擬トーナメント',
  torneioConfigDescricao: '実際のセッションに架空のトーナメント表を重ねます — 本物の試合に勝てば勝ち上がります。新しく管理する大会ではなく、借り物のドラマです。',
  torneioIniciarBotao: '模擬トーナメントを開始',
  torneioAbandonarBotao: 'トーナメントを放棄',
  torneioEmAndamento: 'トーナメント進行中',

  // See ../pt-BR/portal.ts for the block comment (same keys).
  notaPercentilLinha: 'このベースの{band}%より高い成績 · n={n}試合',
  garbageGoalsAviso_one: 'この試合は決着済み: 3点以上のリード中の{n}ゴールはスコアで軽めに扱われました。',
  garbageGoalsAviso_other: 'この試合は決着済み: 3点以上のリード中の{n}ゴールはスコアで軽めに扱われました。',
  reciboDaNotaLink: '採点レシート（JSON）',
  carregouBadge: 'キャリー',

  // ══ Portal sections — each section owns ONLY the keys with its own
  // prefix; never rename/delete an existing key. Markers with blank
  // lines between them keep merges conflict-free. ══

  // ── STATISTICS (est* prefix) ──
  estNav: '統計', estResumo: 'サマリー', estProducao: '成績',
  estPorModo: 'モード別', estPorArena: 'アリーナ別', estModo: 'モード',
  estLances: 'プレー', estGols: 'ゴール', estExtremos: '試合ベスト',
  estResultados: '結果',
  estMinutos: 'プレー時間（分）', estKickoffs: 'キックオフのファーストタッチ',
  estTotal: '合計', estConversao: '決定率', estScore: '試合スコア', estBoost: 'ブースト消費',
  estCrossbarLados: 'オフェンス{off} · ディフェンス{def}',
  estSemLances: 'この期間に他のプレーはありません。',
  estGolMaisRapido: '最速ゴール', estGolMaisDevagar: '最も遅いゴール',
  estGolMaisLonge: '最も遠いゴール', estGolMaisPerto: '最も近いゴール', estGolMaisAlto: '最も高いゴール',
  estGolMaisCedo: '最も早い時間のゴール', estGolMaisTarde: '最も遅い時間のゴール',
  estGolsOt: 'オーバータイムのゴール', estGolsAssistidos: 'アシスト付きゴール',
  estMediaVelocidade: '平均速度', estMediaDistancia: '平均距離', estMediaAltura: '平均高度',
  estDeNGols: '計測済み{n}ゴール中', estDeNPartidas: '{n}試合中', estOutras: 'その他（{n}）',
  estMais: '最多{m}', estMelhorNota: 'ベストレーティング', estPiorNota: 'ワーストレーティング',
  estPiorDerrota: '最大の敗戦', estPartidaMaisLonga: '最長試合',
  estMaiorProrrogacao: '最長オーバータイム',
  estViradas: '逆転勝ち', estHatTricks: '3得点以上の試合', estHatTrickSub: '達成数',
  estGolsFeitos: '自チームの得点', estGolsSofridos: '失点', estSaldo: '得失点差',
  estCleanSheets: '無失点試合', estUltimoMinuto: '最後の1分の失点',
  estVdProrrogacao: 'オーバータイムの勝敗', estVdUmGol: '1点差試合の勝敗',
  estProrrogacoes: 'オーバータイム', estOtSomado: '合計{clock}',
  estForfeits: '棄権', estAbandonadas: '中断',
  estSequenciaAtual: '現在の連勝', estPiorSequencia: '最悪の連敗',


  // ── RECORDS / COMPARE / MONTHLY (vit* prefix) ──


  // ── PLAYERS / SEASONS / RANK / SETTINGS (cad* prefix) ──
  // title of the automatic-month .pill (Periods.tsx) — the link already takes the month to Compare
  cadCompararMes: '{m} を比較',

  // ── YOUR PROFILES (profiles* prefix) — Settings › Your profiles + Dashboard card (multi-profile owner) ──
  profilesTitle: 'あなたのプロフィール',
  profilesIntro: 'あなたの各アカウント（Steam、Epic など）が1つのプロフィールです。キャリアはすべてを合算します。',
  profilesLoading: 'プロフィールを読み込み中…',
  profilesLoadError: 'プロフィールを読み込めませんでした。',
  profilesRetry: '再試行',
  profilesEmptyTitle: 'まだあなたのプロフィールはありません',
  profilesEmptyHint: '試合中にHUDを開き、表示されるリストから自分のプレイヤーを選んでください。以降、あなたの試合はここに反映されます。',
  profilesMatchCount_one: '{n} 試合',
  profilesMatchCount_other: '{n} 試合',
  profilesLastSeen: '最終確認: {when}',
  profilesRemove: '外す',
  profilesRemoveTitle: '{name} を外しますか？',
  profilesRemoveLeaves_one: 'このプロフィールの {n} 試合がキャリアから外れます。',
  profilesRemoveLeaves_other: 'このプロフィールの {n} 試合がキャリアから外れます。',
  profilesRemoveShared: 'あなたの別のプロフィールも出場した試合は、そのままカウントされます。',
  profilesRemoveNothingDeleted: '何も削除されません。試合は保存されたままです。このプロフィールが {dismissed} または {shared} に表示された場合は、そこから再び追加できます。',
  profilesRemoveLast: 'これが最後のプロフィールです。もう一度プロフィールを選ぶまで、キャリアは空になります。',
  profilesRemoveConfirm: 'プロフィールを外す',
  profilesCancel: 'キャンセル',
  profilesIsMine: '自分です',
  profilesNotMe: '自分ではありません',
  profilesNoneOfThese: 'どれも違います',
  profilesNoOtherAccount: '他のアカウントはありません',
  profilesAskAgain: '再び尋ねる',
  profilesQuestion_one: 'このプロフィールもあなたですか？',
  profilesQuestion_other: 'このうちどれがあなたですか？',
  profilesPresence_one: 'あなたのプロフィールがない記録済みの {n} 試合に出場しています。',
  profilesPresence_other: 'あなたのプロフィールがない記録済みの {n} 試合に出場しています。',
  profilesOthersTitle: 'あなたのプロフィールがない試合の他のプレイヤー',
  profilesSharedTitle: 'すでに一緒にプレイした人',
  profilesDismissedTitle: '却下済み',
  profilesDismissedHint: 'これらには「私ではありません」と答えました。間違いなら、もう一度追加してください。',
  profilesSharedReason_one: 'あなたのプロフィールと {n} 試合すでにプレイしています。',
  profilesSharedReason_other: 'あなたのプロフィールと {n} 試合すでにプレイしています。',
  profilesIsMineAnyway: 'それでも私です',
  profilesAnywayTitle: '{name} をそれでも追加しますか？',
  profilesAnywayText: 'あなたのプロフィールとすでにプレイした人は、たいてい別の人です。本当に自分の別アカウントのときだけ追加してください。その試合があなたのキャリアに入ります。',
  profilesAnywayConfirm: 'それでも追加',
  profilesEntered_one: '{name} の {n} 試合がキャリアに入りました。',
  profilesEntered_other: '{name} の {n} 試合がキャリアに入りました。',
  profilesUndo: '元に戻す',
  profilesUndone: '{name} はキャリアから外れ、{where} に移りました。今後このプロフィールについては尋ねません。もう一度追加するには、そこのボタンを使ってください。',
  profilesUndoneShared: '{name} はキャリアから外れ、{where} に移りました。もう一度追加するには、そこのボタンを使ってください。',
  profilesUndoneUnlisted: '{name} はキャリアから外れました。何も削除されていませんが、このプロフィールはこの画面のどのリストにも表示されないため、ここからは再び追加できません。',
  profilesNoOtherAccountHint: 'この質問は今後表示されなくなります。再開するには: {where} › {action}。',
  profilesRemoveNothingDeletedLast: '何も削除されません。試合は保存されたままです。このプロフィールを再度追加するには、試合中にHUDを開いて自分のプレイヤーを選んでください。',
  profilesDismissedNotice: '了解しました。これらのプロフィールについては今後尋ねません。取り消すには: {where}。',
  profilesListRefreshed: 'リストが古かったため再読み込みしました。',
  profilesClose: '閉じる',
  profilesQuestionOff: '他のアカウントはないと回答したため、Statfeed はもう尋ねません。',
  profilesOrphans_one: 'あなたのプロフィールがない実試合 {n} 件',
  profilesOrphans_other: 'あなたのプロフィールがない実試合 {n} 件',
  profilesOpen: '「あなたのプロフィール」を開く',
};
