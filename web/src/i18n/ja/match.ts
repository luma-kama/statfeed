// web/src/i18n/ja/match.ts — Japanese version of the match detail.
//
// THIS SURFACE'S REGISTER — expository prose, full Japanese in a sports-press
// register. It's the deliberate opposite of hud.ts, which is a terse badge
// (the per-surface vocabulary rule): here the term
// comes SPELLED OUT the way the game itself names the event (デモリッション,
// オーバータイムゴール, バイシクルヒット), while the HUD stays with デモ / OT弾 /
// バイシクル. Where Japanese has its own press term, it wins over
// transliteration: 司令塔 (playmaker), 鉄壁 (the wall), 個人技 (unassisted play).
//
// WORD ORDER — several texts here are FRAGMENTS concatenated by the
// component (`Pre` + <b>bold</b> + `Pos`). Japanese puts the particle after
// the term, so each fragment carries the particle that links to the PREVIOUS
// one, not the next. This changes how the text is split across keys compared
// to pt/en — it's intentional, and each case is commented at its point of use.
export const match = {
  // shared.tsx — game vocabulary (EventName → label), EXPOSITORY register.
  // Contrast with hud.ts: 「デモ」→「デモリッション」, 「OT弾」→「オーバータイムゴール」,
  // 「エアリアル」→「エアリアルゴール」, 「プレイメーカー」→「司令塔」.
  // セーブ/エピックセーブ/セイバー stay the same on both surfaces because
  // Japanese RL vocabulary has no established expository alternative — the
  // same situation English recorded in ../en/match.ts.
  mevGoal: 'ゴール', mevShot: 'シュート', mevSave: 'セーブ', mevEpicSave: 'エピックセーブ',
  mevSavior: 'セイバー', mevAssist: 'アシスト', mevDemolish: 'デモリッション', mevCrossbarHit: 'クロスバー直撃',
  mevHatTrick: 'ハットトリック', mevAerialGoal: 'エアリアルゴール', mevOvertimeGoal: 'オーバータイムゴール',
  mevPoolShot: 'プールショット', mevBicycleHit: 'バイシクルヒット', mevBicycleGoal: 'バイシクルゴール',
  mevFlipReset: 'フリップリセット', mevLongGoal: 'ロングレンジゴール', mevBackwardsGoal: 'バックワードゴール',
  mevTurtleGoal: 'タートルゴール', mevPlaymaker: '司令塔', mevMVP: 'MVP', mevWin: '勝利',
  // The exact wording from the game's own popup, identical across all 11 languages.
  mevCenterBall: 'CENTER BALL', mevClearBall: 'CLEAR BALL',

  // shared.tsx — pesoDoGol/origemDoGol (short prose reused across several views)
  pesoVitoria: '決勝ゴール。', pesoEmpata: '同点に追いつく。',
  pesoColoca: '{cor}チームがリードを奪う。', pesoAmplia: '{s}に突き放す。', pesoDiminui: '{s}に詰め寄る。',
  origemAssistencia: '{nome}のアシスト', origemDesviou: '{nome}に当たってコースが変わった', origemDesvio: '途中でコースが変わった',
  // 個人技 = the Japanese press word for a goal from individual skill,
  // no assist — more precise than "アシストなし" (just the negative).
  origemIndividual: '個人技',

  // team colors — Japanese has no uppercase, so the Maiusc/normal pairs
  // carry the SAME value (the visual emphasis is handled by CSS, not text).
  mTimeAzul: 'ブルー', mTimeLaranja: 'オレンジ', timeAzulMaiusc: 'ブルー', timeLaranjaMaiusc: 'オレンジ',

  // Transmissao.tsx / NoAr
  croNoAr: '中継中', croAntesDoSaque: 'キックオフ前',
  // croAjudaPre + <b>verboReproduzir</b> + croAjudaTexto. Japanese has no
  // command verb BEFORE the object ("Use X" / "Hit X"): the sentence opens
  // with the button's own name and the verb comes at the end. That's why the
  // prefix is empty on purpose — `t()` returns '' without falling back (just
  // nullish `?? `).
  croAjudaPre: '', verboReproduzir: '再生',
  croAjudaTexto: 'ボタンを押すか、テープ上のプレーをクリックすると、試合を一つずつ追体験できます。',
  croOtQuando: 'オーバータイム · 突入から{clock}', croRestantes: '残り{clock}',
  subDemolido: '相手をデモリッシュ — Stats APIは被害者を通知しません。',
  subTravessao: 'ボールがクロスバーを直撃して跳ね返った。',
  subFinalizacao: '枠内シュート — セーブされたか、枠を外れた。',
  croTimeGenerico: '{cor}チーム',
  // unidadeAltura serves two shapes, as in English: inline in the Cronica
  // (「3.4 m 高さ」) and as a standalone caption under a big number in the
  // Transmissao (「高さ」). 高さ alone is the only form that holds up in both.
  unidadeKmh: 'km/h', unidadeMetros: 'メートル', unidadeAltura: '高さ',
  unidadePlacar: 'スコア', unidadePesoRs: 'SFS加重',

  // Scorebug.tsx
  croReprise: 'リプレイ', croOtSuddenDeath: 'オーバータイム · サドンデス', croTempoNormal: '通常時間',

  // TimelineTape.tsx
  croFitaTitulo: '試合のテープ — 一つ一つのマークが記録されたイベント',
  croLances_one: '{n}プレー', croLances_other: '{n}プレー',
  // no uppercase in Japanese — same value as croOtQuando without the clock
  croProrrogacaoMaiusc: 'オーバータイム',

  // ReplayControls.tsx
  replayAnterior: '◀ 前へ', replayPausar: '❚❚ 一時停止', replayReproduzir: '▶ 再生',
  replayProximo: '次へ ▶', replayInicio: '最初へ',
  replayDica: '← → 一つずつ · スペースで再生 · テープをクリックでシーク',

  // GoalBook.tsx — {n} arrives as a raw number (m.totGols), so the ゴール
  // counter stays in the template.
  croLivroGols: 'ゴールブック — {n}ゴール、起点・物理・加重つき',
  colRelogio: '時計', colAutor: '得点者', colOrigem: '起点', colDistancia: '距離', colPesoRS: 'SFS加重',
  // concatenates after <b>colPesoRS</b>: 「SFS加重」+「はStatfeed Scoreを…」
  notaPesoRsTexto: 'はStatfeed Scoreを本当に動かすレバーです。同点に追いつく、均衡を破る、終盤に決まる — そういうゴールほど価値が上がります。上限は3.00。',

  // GoalLadder.tsx — croEscadaTitulo + tCount(croGolsTotal)
  croEscadaTitulo: 'ゴールの階段 — ', croGolsTotal_one: '{n}ゴール', croGolsTotal_other: '{n}ゴール',

  // MatchAggregates.tsx
  croAgregadosTitulo: '試合の集計',
  croBoostGasto: 'ブースト使用量 — 自チームのみ', croDoSaqueAoFim: 'キックオフから試合終了まで',
  // croViradaNotaPre + <b>croGolAtras</b>. The から particle stays at the END
  // of croGolAtras because this same key also opens the Cronica's lede, where
  // it needs to flow into the next fragment (「2点ビハインドから、3ゴール…」).
  croViradaNotaPre: '逆転：', croGolAtras_one: '{n}点ビハインドから', croGolAtras_other: '{n}点ビハインドから',
  aggBoostNotaPre: 'Stats APIは', aggBoostNotaBold: '相手のブーストを送信しません',
  aggBoostNotaPos: ' — そのため自チームのみが表示されます。',

  // MatchFlow.tsx
  croFluxoTitulo: '試合の流れ — 誰がリードし、それぞれが何をしたのかを同じ時間軸で',
  // L1 and L2 are the two lines of ONE axis label; in Japanese the
  // determiner comes before the head noun, so L1 carries the subject and L2 the noun.
  croEmpateEixo: '同点', croVantagemL1: '自チームの', croVantagemL2: 'リード',
  legendaAzul: 'ブルーがリード', legendaLaranja: 'オレンジがリード', legendaTraveDemolicao: 'クロスバー / デモ',

  // MatchSheet.tsx
  croFichaTitulo: '試合データ',

  // PlayerAnalysis.tsx
  croStatfeedScoreTitulo: 'この試合のStatfeed Score — 0〜10の評価、勝敗に左右されない',
  croConversaoTitulo: '決定力 — ゴールになったシュート',
  croNotaNeutraPre: '評価は', croNotaNeutraBold: '勝敗に左右されません',
  croNotaNeutraPos: '。1分あたりのインパクトを、スコア状況と時計の重みをかけて測っています。',
  // croNotaExcecaoPre + <b>nome</b> + ' (nota)' + croNotaExcecaoPos — the は
  // particle opens the Pos to link back to the bolded name.
  croNotaExcecaoPre: ' だからこそ', croNotaExcecaoPos: 'は、チームが敗れた試合でもフィールド最高の存在になり得ます。',
  croBarraLegenda: '淡いバー = シュート、アンバー = ゴール。',
  croGolsEmFinalizacoes: 'シュート{m}本中{n}ゴール',
  croAproveitamentoPartida: ' — この試合の決定率{pct}%。',

  // DossieKpis.tsx
  croPlacarFinal: '最終スコア', croDecididoNaProrrogacao: 'オーバータイムで決着',
  croMeuStatfeedScore: '自分のStatfeed Score', croPossePartida: '自チームのポゼッション',
  croPctAdversario: '相手が{pct}%', croGolsNaPartida: '試合のゴール数',
  // two shapes, as in en: a standalone caption under the number in the
  // Dossie AND flowing after croGolsTotal in the Cronica's lede
  // (「3ゴール（試合時間 4:12）」). The parentheses are what makes the fragment
  // work in both places.
  croEmClockDeRelogio: '（試合時間 {clock}）', croGolMaisForte: '最速ゴール', croGolMaisDistante: '最長距離ゴール',

  // Dossie.tsx
  croMapaToques: 'タッチマップ — 誰がどこでボールに触れたか',
  croDirbar: '↑ 自チームの攻撃 · ↓ 相手の攻撃',

  // Cronica.tsx — header and prose.
  // The lede (cr-deck) is built from up to 4 conditional fragments, in this order:
  //   [croEsteve][B:croGolAtras][croE] [croTerminouComPre][B:croGolsTotal][croEmClockDeRelogio]
  //   [croComHatTrick][B:nomes]  [croUltimoSaiuDe][B:nome][croComProrrogacao|croAosClock]
  // In Japanese the particle links BACKWARD, so croEsteve and croTerminouComPre
  // stay empty (the bolded term itself opens the sentence) and the stitching
  // lives in the fragments that follow. `abre()` capitalizes the first
  // fragment — a harmless no-op here, Japanese has no case.
  // croE is also the separator for the hat-trick scorers LIST
  // (`nomes.join(croE)`): 、 is the only form that works as both a sentence
  // connector AND an enumeration comma at once.
  // '{n}v{n}': the game's own playlist names in Japanese are
  // 「デュエル 1v1」「ダブル 2v2」「スタンダード 3v3」 — nobody writes 3対3.
  croFormatoEquipes: '{n}v{n}',
  croMancheteOt: '{meu}–{dele}、オーバータイムで決着。', croMancheteVirada: '{meu}–{dele}、逆転勝ち。',
  croMancheteFolgada: '{meu}–{dele}、危なげなく。', croManchetePadrao: '{meu}–{dele}。',
  croEsteve: '', croE: '、', croTerminouComPre: '',
  croComHatTrick: '。ハットトリックは', croUltimoSaiuDe: '。最後の1点を決めたのは',
  croComProrrogacao: '、オーバータイム{clock}', croAosClock: '、{clock}',
  croKmhMaisForte: '最速ゴール km/h', croElenco: '出場選手', mStatfeedScoreLabel: 'Statfeed Score',

  // Cronica.tsx — play-by-play verbs. Rendered as `<b>{nome}</b> {verbo}`, the
  // Japanese live-text format (「山田 ゴールを決めた」). Vivid instead of
  // literal, as in en: 「クロスバーを叩いた」, not 「クロスバーに当たった」.
  verboGoal: 'ゴールを決めた', verboShot: 'シュートを放った', verboSave: 'セーブで止めた',
  verboEpicSave: 'エピックセーブを見せた', verboDemolish: '相手をデモリッシュした', verboCrossbarHit: 'クロスバーを叩いた',

  // Cronica.tsx — player role in the cast. Epithets from the Japanese
  // sports press: 鉄壁 (iron wall) for the wall, アシスト王 for the playmaker,
  // 脇役 for the supporting role — all terms a Japanese sports reader already knows.
  papelDecisivoOt: 'オーバータイムで決着をつけた', papelMelhorPerdeu: 'この試合のベスト — それでも敗戦',
  papelMelhor: 'この試合のベスト', papelHatTrick: 'ハットトリック', papelMuralha: '鉄壁',
  papelGarcom: 'アシスト王', papelDiscreto: '静かな一夜', papelCoadjuvante: '脇役',

  // cronica-model.ts — act titles. Japanese sports-headline register:
  // nominalized and short (「先制点」「同点弾」「反撃」), the way a Japanese
  // recap breaks the game into sections.
  croTituloProrrogacao: 'オーバータイム', croTituloSegundosFinais: '最後の数秒', croTituloSemGols: '無得点',
  croTituloAbertura: '先制点',
  croTituloGolsParaComecar_one: '立ち上がりの{n}ゴール', croTituloGolsParaComecar_other: '立ち上がりの{n}ゴール',
  croTituloViradaDecidiu: '決着をつけた逆転', croTituloEmpate: '同点弾',
  croTituloGolsAteEmpate_one: '同点までの{n}ゴール', croTituloGolsAteEmpate_other: '同点までの{n}ゴール',
  croTituloGolsEmSegundos_one: '{s}秒で{n}ゴール', croTituloGolsEmSegundos_other: '{s}秒で{n}ゴール',
  croTituloVirada: '逆転', croTituloResposta: '反撃',
  croTituloFimPor: '{o}で終了',
};
