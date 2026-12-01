// web/src/i18n/pt-BR/hud.ts — HUD and Overlay keys.
// Source of truth for the keys (its en/hud.ts pair mirrors it 1:1, `satisfies` locks
// parity in the aggregator). Text with {n}/{e}/{rotulo}/{rank} are templates —
// the caller does `t(chave).replace('{n}', String(valor))` (same pattern as
// `tCount`, without reimplementing the engine for it).
//
// Reuse: gols/defesas/toques/vitoria/derrota/letraVitoria/letraDerrota/
// partidasContagem_* already exist in pt-BR/portal.ts (same text) — NOT
// duplicated here, see events.ts/tables.ts/PlayerCards.tsx/Hud.tsx.
export const hud = {
  // events (EVENT_META, events.ts) — labels used in moment cards,
  // rotating tables, goal badges, and the timeline tooltip. `Win` reuses
  // `vitoria` from the portal (same text) — not duplicated here.
  evGoal: 'Gol',
  evHatTrick: 'Hat trick',
  evAerialGoal: 'Aéreo',
  evLongGoal: 'De longe',
  evBackwardsGoal: 'De costas',
  evOvertimeGoal: 'No overtime',
  evTurtleGoal: 'De tartaruga',
  evPoolShot: 'Caçapada',
  evBicycleGoal: 'De bicicleta',
  evEpicSave: 'Save épico',
  evSavior: 'Salvador',
  evPlaymaker: 'Playmaker',
  evFlipReset: 'Flip reset',
  evBicycleHit: 'Bicicleta',
  evMVP: 'MVP',
  evSave: 'Save',
  evDemolish: 'Demo',
  evCrossbarHit: 'Na trave',
  traveOfensiva: 'Ofensiva',
  traveDefensiva: 'Defensiva',
  // NATIVE in-game statfeed label ("CLEAR BALL" shows up exactly like that on
  // screen, confirmed with screenshots on 08/03) — invariant across all 11
  // languages, same value everywhere (like evMVP/rlMvpLabel). Do NOT translate.
  evClearBall: 'CLEAR BALL',
  // NATIVE label from the game's own popup ("CENTER BALL +10" readable in the
  // session recording, confirmed in 19/19 cases) — invariant across all 11
  // languages, same treatment as evClearBall above. Do NOT translate.
  evCenterBall: 'CENTER BALL',
  evShot: 'Chute',
  evAssist: 'Assist',
  evLowFive: 'Low five',
  // ?view=score, Statfeed Score extract (KickoffWon event — "1st touch"). It's the
  // original label shortened to fit the 12-char cap; it is NOT the same thing as `kickoffLabel` ("Saque", the moment
  // widget) — that one names the MOMENT, this one names the ACTION of the player
  // who won the ball. Don't harmonize the two.
  evKickoffWon: '1º toque',

  // rotating tables (tables.ts, POOL) — goals/touches reuse gols/toques from the portal
  tblAssists: 'Assists',
  tblSaves: 'Saves',
  tblChutes: 'Chutes',
  tblDemos: 'Demos',
  tblBatidas: 'Batidas',
  tblSavesEpicos: 'Saves épicos',
  tblGolsAereos: 'Gols aéreos',
  tblBicicletas: 'Bicicletas',
  tblBoostGasto: 'Boost gasto',

  // player cards (PlayerCards.tsx) — statAssist/statChutes/statDemol are the
  // card's abbreviated columns (goals/saves/touches reuse gols/defesas/toques)
  statAssist: 'Assist.',
  statChutes: 'Chutes',
  statDemol: 'Demol.',
  demolido: 'Demolido',
  jaCruzouCaminho: 'já cruzou seu caminho',
  pontosLabel: 'Pontos',
  statfeedScoreLabel: 'Statfeed Score',
  // "RL MVP" column header (podium): RL and MVP are
  // universal terms — invariant across all 11 languages, same value everywhere.
  rlMvpLabel: 'RL MVP',
  boostLabel: 'Boost',

  // timeline (TimelineBar.tsx)
  linhaDoTempo: 'Linha do tempo',
  timelineVazia: 'a partida vai contar sua história aqui…',
  otLabel: 'OT',
  // VIEW toggle (A3): label on the pill that hides CENTER+CLEAR together
  // from the tape+tables. Combines two already-invariant terms — invariant
  // across all 11 languages, same value everywhere.
  viewCenterClearLabel: 'CENTER/CLEAR',

  // moments board (MomentBoard.tsx)
  assistMin: 'assist',
  posseDeBola: 'Posse de bola',
  bolaMin: 'bola',
  momentoContagem: '{n}º {rotulo} dele na partida',
  momentoTop: '(TOP {rank})',

  // goal screen (GoalReplay.tsx) — Carta do lance (GOL v2, 26/09)
  chuteLabel: 'chute',
  cartaAltura: 'Altura',
  cartaDistancia: 'Dist.',
  cartaEntradaLabel: 'Entrada',
  // 3rd stat cell's fallback caption when the goal has no MOMENT (goalMoment.ts) —
  // the value next to it is the scorer's own goal count this match (ordinalDaCarreira).
  cartaNaPartida: 'Na partida',
  // ribbon's line 1 fallback (no moment) — goalCard.ts#careerRibbon.
  cartaGolGenerico: 'Gol',
  // per-moment ribbon: its own grammatical phrase — never the live chip's short
  // label (momentoVirada etc.) reused raw (an ordinal + the raw "took the lead" label +
  // "of the career" does not read as a sentence).
  // attribute cell (short, one word — the full phrase lives in the ribbon above)
  cartaCelulaVirada: 'VIRADA',
  cartaCelulaBotouNaFrente: 'À FRENTE',
  cartaCelulaEmpatou: 'EMPATE',
  cartaCelulaNoEstouro: 'ESTOURO',
  cartaFaixaVirada: 'GOL DE VIRADA',
  cartaFaixaBotouNaFrente: 'GOL QUE BOTOU NA FRENTE',
  cartaFaixaEmpatou: 'GOL DE EMPATE',
  cartaFaixaNoEstouro: 'GOL NO ESTOURO',
  cartaFaixaClutch: 'GOL CLUTCH',
  cartaFaixaOvertime: 'GOL NA PRORROGAÇÃO',
  cartaLinha2Carreira: 'da carreira',
  cartaLinha2Partida: 'na partida',
  // ordinal for every language EXCEPT en/fr (real suffix via Intl.PluralRules
  // ordinal, goalCard.ts#ordinalDaCarreira) — one fixed template per language,
  // same "spell it out, don't inflect" call as momentoContagem below for he/ar.
  cartaOrdinalGenerico: '{n}º',

  // MOMENT chip on the goal screen (goalMoment.ts) — final taxonomy: the
  // situation names it, the clock weighs it. `evOvertimeGoal`/`evHatTrick` above are
  // REUSED (OT and a personal feat), not duplicated here. ALSO reused verbatim as
  // the goal card's ribbon line 1 (the comeback-goal label, atop "of the career") —
  // one vocabulary, not two.
  momentoVirada: 'GOL DA VIRADA',
  momentoBotouNaFrente: 'BOTOU NA FRENTE',
  momentoEmpatou: 'EMPATOU',
  momentoNoEstouro: 'NO ESTOURO',
  // invariant across all 11 languages — "not translated, everyone uses it", same
  // treatment as rlMvpLabel/viewCenterClearLabel above.
  momentoClutch: 'CLUTCH',

  // live dashboards (Dashboard.tsx)
  dashboardLabel: 'Dashboard',
  progressoRecorde: 'Progresso até o recorde',
  partidaAtual: 'partida atual',
  semRecordesAindaJogueAPrimeira: 'sem recordes ainda — jogue a primeira partida',
  // Statfeed Score Live (?view=score): empty column extract (first 30s of the
  // match, everyone at 6.5, nobody has scored yet). 22-char cap.
  semLancesAinda: 'sem lances ainda',

  // OBS overlay (Overlay.tsx) — statfeedScoreLabel/letraVitoria/letraDerrota reused
  sessaoLabel: 'Sessão',
  seguidaSing: 'seguida',
  seguidaPlural: 'seguidas',
  poweredBy: 'powered by',

  // Hud.tsx — between-match screens (idle/training/intro/post-game) + live
  ariaPartidaNumero: 'Partida número {n}',
  partidaNumeroLabel: 'Partida N°',
  qualJogadorVoce: 'Qual jogador é você?',
  // Hud.tsx#OwnerQuestion — "is this profile also you?" (between matches only; dono-multiperfil T3)
  ownerAskOne: 'Este perfil também é você?',
  ownerAskMany: 'Qual destes é você?',
  ownerMine: 'É meu',
  ownerNotMe: 'Não sou eu',
  ownerNoneOfThese: 'Nenhum destes',
  ownerNoOtherAccount: 'Não tenho outra conta',
  ownerNotNow: 'Agora não',
  ownerPortalLine: 'Há perfis a confirmar: Configurações › Seus perfis',
  ownerConfirmedUndo: '{name} agora é seu perfil. Para desfazer: Configurações › Seus perfis',
  ownerMatchesOne: '{n} partida',
  ownerMatchesMany: '{n} partidas',
  ownerErrFailed: 'Não deu certo. Tente de novo.',
  ownerErrPortal: 'Este perfil já jogou com um perfil seu: confirme em Configurações › Seus perfis.',
  tiltAviso: '{n} derrotas seguidas — respira',
  pausaLabel: 'Pausa',
  timeAzul: 'Azul',
  timeLaranja: 'Laranja',
  sessaoAtualLabel: 'Sessão atual',
  saldoLabel: 'saldo',
  mvpLabel: 'MVP',
  vitoriaLabel_one: 'vitória',
  vitoriaLabel_other: 'vitórias',
  derrotaLabel_one: 'derrota',
  derrotaLabel_other: 'derrotas',
  logoTagline: 'a transmissão das suas partidas',
  statusConectado: 'conectado — aguardando partida',
  // shortcut to the stats portal (requested 08/13) — idle screen only
  portalLinkLabel: 'Portal',
  treinoStatusPill: 'treino livre — não conta como partida',
  treinoLivreKicker: 'Treino livre',
  ultimoGolKmh: 'último gol · km/h',
  melhorTreinoKmh: 'melhor do treino · km/h',
  golNoTreino_one: 'gol no treino',
  golNoTreino_other: 'gols no treino',
  golMaisForteCarreira: 'gol mais forte da carreira:',
  recordeBatidoHoje_one: 'Recorde batido hoje',
  recordeBatidoHoje_other: 'Recordes batidos hoje',
  proximasMetas: 'Próximas metas',
  formaLabel: 'Forma',
  vdCurto: 'V–D',
  winPercentLabel: 'Win%',
  statfeedScoreMed: 'Statfeed Score méd.',
  ultimasLabel: 'últimas',
  recordePessoal: 'Recorde pessoal',
  sequenciaLabel: 'Sequência',
  sequenciaCarreiraLabel: 'Sequência da carreira',
  partidaEncontrada: 'Partida encontrada',
  vsLabel: 'VS',
  xContra: '{n}x contra',
  xNoSeuTime: '{n}x no seu time',
  xEncontros: '{n}x',
  voceLabel: 'você',
  fimDeJogo: 'Fim de jogo',
  mapaDeToques: 'Mapa de toques',
  sessaoDoisPontos: 'Sessão:',
  sessaoTitulo: 'Sessão',
  desdeSufixo: ' · há {e}',

  // kickoff widget (E10, kickoff.ts) — recaps the kickoff that just happened;
  // kickoffGolContagem counts BOTH teams (how many goals the MATCH has had so
  // far), unlike GoalReplay.tsx's own match-goal stat cell (just the scorer's own goals)
  kickoffLabel: 'Saque',
  kickoffGolContagem: '{n}º da partida',

  // waiting-screen targets (goals.ts)
  facaLabel: 'faça {n}',
  partidaNumeroMeta: 'PARTIDA Nº {n}',
  proximaPartidaJa: 'é a próxima!',
  emNJogos: 'em {n} jogos',

  // format.ts — arena environment (arena name NEVER translates) + reunion storyline
  envNight: 'Noite',
  envRainy: 'Chuva',
  envStormy: 'Tempestade',
  envSnowy: 'Neve',
  envDusk: 'Entardecer',
  envDawn: 'Amanhecer',
  envDay: 'Dia',
  envFoggy: 'Névoa',
  agoraLabel: 'agora',
  reencontroAmigo: 'Amigo',
  reencontroAdversario: 'Adversário',

  // HudWindow.label and PersonalBest.label are born ready-made on the
  // server (server/src/stats.ts); the id is stable, the text is translated here
  // (same design as the API errors). See web/src/hud/skins/recordColors.ts#RECORD_LABEL_KEY
  // (recordLabel) and Hud.tsx#WINDOW_LABEL_KEY (windowLabel) for the id → key maps.
  janelaHoje: 'Hoje',
  janelaSemana: '7 dias',
  janelaMes: '30 dias',
  janelaSempre: 'Sempre',
  recordeGoals: 'Mais gols numa partida',
  recordeAssists: 'Mais assistências',
  recordeSaves: 'Mais defesas',
  recordeDemos: 'Mais demolições',
  recordeScore: 'Maior pontuação',
  recordeRating: 'Melhor nota',
  recordeRout: 'Maior goleada',
  recordeOvertime: 'Maior prorrogação',
  recordeGoalSpeed: 'Gol mais forte',
  recordeWinStreak: 'Sequência de vitórias',
  // kickoffsWon (a review finding): the wiring had been forgotten — the 3 maps
  // below only knew the original 10, so the 11th fell through raw in Portuguese
  // with a generic icon. "Saque" is the same term already used in kickoffLabel
  // (above) — never a loose "kickoff", so no other-language word leaks into the label.
  recordeKickoffsWon: 'Mais saques ganhos numa partida',
  // "Carried the team and still lost" badge: a high score in a loss is the
  // respect the scoreboard denies — its own record, distinct from the general
  // "recordeRating".
  recordeRatingLoss: 'Melhor nota em derrota',

  // PersonalBest.display is born formatted in Portuguese on the server
  // (server/src/stats.ts#bestOf); recordDisplay (web/src/records.ts) rebuilds it by
  // id + value, these are the units. score/goalSpeed reuse pts/unidadeKmh
  // (identical text in both languages) — not duplicated here.
  recordeUnidadeGols_one: '{n} gol', recordeUnidadeGols_other: '{n} gols',
  recordeUnidadeAssists_one: '{n} assistência', recordeUnidadeAssists_other: '{n} assistências',
  recordeUnidadeSaves_one: '{n} defesa', recordeUnidadeSaves_other: '{n} defesas',
  recordeUnidadeDemos_one: '{n} demo', recordeUnidadeDemos_other: '{n} demos',
  recordeUnidadeShots_one: '{n} chute', recordeUnidadeShots_other: '{n} chutes',
  recordeUnidadeVitorias_one: '{n} vitória', recordeUnidadeVitorias_other: '{n} vitórias',
  recordeUnidadeKickoffs_one: '{n} saque', recordeUnidadeKickoffs_other: '{n} saques',
  recordeUnidadeSaldo: '+{n} de saldo',

  // vitrine mode (S8): marked fake-data badge (rule 8 in SKINS.md).
  vitrineExemploLabel: 'Exemplo',
  seloAoVivo: 'Ao vivo',
  seloAtraso: 'Com atraso',
  seloReprise: 'Reprise',

  // Simulated Tournament (T3, internal backlog item for the simulated tournament).
  // Closed vocabulary: tournament, bracket, knockout, MD3,
  // round/quarterfinal/semifinal/final, eliminated, champion, run. "Quests"/"challenges"
  // are BANNED (clash with RL's own official tab / mobile-game smell). "abandonou"
  // is the only label for MY OWN abandon — never "W.O." (that would flip the blame).
  torneioSeloSimulado: 'Cenário simulado',
  torneioLabel: 'Torneio simulado',
  torneioRodadaR1: '1ª rodada',
  torneioRodadaR2: '2ª rodada',
  torneioRodadaQF: 'Quartas de final',
  torneioRodadaSF: 'Semifinal',
  torneioRodadaF: 'Final',
  torneioSegundaChance: 'Segunda chance',
  torneioMd3Label: 'MD3',
  torneioSerieLabel: 'Série',
  torneioJogoDaSerie: 'Jogo {n}',
  torneioCampeaoLabel: 'Campeão',
  torneioEliminadoLabel: 'Eliminado',
  torneioAbandonouLabel: 'Abandonou',
  torneioAvancouLabel: 'Avançou',
  torneioCaminhoTitulo: 'Caminho do título',
  torneioAdversarioNaFinal: 'Adversário na final',
  torneioJogosContagem_one: '{n} jogo',
  torneioJogosContagem_other: '{n} jogos',

  // HUD preset editor (E6, internal backlog item for the HUD preset editor).
  // Closed vocabulary: the user saves a
  // PRESET; "arrangement"/"layout" never show up on screen.
  editorTitulo: 'Editor de HUD',
  editorAbaEspera: 'Espera',
  editorAbaPosJogo: 'Pós-jogo',
  editorCatalogoTitulo: 'Catálogo de widgets',
  editorAbrirCatalogo: 'Adicionar widget',
  editorCriarDoZero: 'Criar do zero',
  editorPresetsCurados: 'Presets',
  // Curated-preset sidebar labels (DISPLAY only — see arrangement.ts#CURATED_PRESET_LABEL_KEY).
  // The persisted `name` string stays the pt-BR one (the three values below) in every language.
  editorPresetOficial: 'Oficial',
  editorPresetCompacto: 'Compacto',
  editorPresetEssencial: 'Só o essencial',
  editorLigado: 'Ligado',
  editorDesligado: 'Desligado',
  editorObrigatorioNota: 'sempre visível',
  editorImpossivelTitulo: 'Fora da Stats API',
  editorImpossivelTexto: 'MMR, minimapa e posição contínua não existem na Stats API — não vão aparecer aqui.',
  editorRankDigitado: 'Rank é digitado por você — a Stats API não informa patente.',
  editorEscalaLabel: 'Tamanho',
  editorEscalaCompacto: 'Compacto',
  editorEscalaNormal: 'Normal',
  editorEscalaGrande: 'Grande',
  editorOpacidadeLabel: 'Opacidade',
  editorOpacidadeNormal: 'Normal',
  editorOpacidadeRecuado: 'Recuado',
  editorColunaLabel: 'Coluna {n}',
  editorCalmoAoVivo: 'Calmo ao vivo',
  editorCalmoAoVivoDesc: 'Congela a animação de entrada durante o ponto',
  editorOlhoDeLonge: 'Olho de longe',
  editorNomePresetPlaceholder: 'Nome do preset',
  editorSalvar: 'Salvar',
  editorSalvarComoNovo: 'Salvar como novo',
  editorSalvo: 'Salvo',
  editorErroSalvar: 'Não deu pra salvar — tenta de novo',
  editorExcluir: 'Excluir',
  editorVoltarAoHud: 'Voltar ao HUD',
  editorSemPartidaAviso: 'Sem partida real ainda — mostrando a cena de exemplo',
  editorCarregando: 'Carregando…',
  editorPesoHeroi: 'Herói',
  editorPesoPainel: 'Painel',
  editorPesoFaixa: 'Faixa',
  editorPesoPill: 'Pill',
  editorFechar: 'Fechar',

  // "How long ago" (shared core in ../../format-relative.ts, used by both the
  // HUD and the portal). `relativoWrapper` carries the ONLY structural difference between
  // languages — where "ago" sits relative to the duration ({frase} is the already-built,
  // pluralized bare phrase: "3 dias", "2 semanas"...). `relativoAnosEMeses` composes two
  // already-pluralized bare phrases ({anos}, {meses}) for the >1-year-with-remainder case.
  relativoHoje: 'hoje',
  relativoOntem: 'ontem',
  relativoWrapper: 'há {frase}',
  relativoDias_one: '{n} dia',
  relativoDias_other: '{n} dias',
  relativoSemanas_one: '{n} semana',
  relativoSemanas_other: '{n} semanas',
  relativoMeses_one: '{n} mês',
  relativoMeses_other: '{n} meses',
  relativoAnos_one: '{n} ano',
  relativoAnos_other: '{n} anos',
  relativoAnosEMeses: '{anos} e {meses}',

  // podio-v2 ("Capa do jogo"): own section at the END
  // of the object, prefix podio* (placar-v2's own session uses placar*).
  podioRecordeIgualado: 'Igualou o recorde',
  podioMvpDaCarreira: 'MVP da carreira',
  // scoreboard v2: the session's zero state on the live scoreboard — replaces the
  // "0V·0D" record (pt-BR wins·losses) when the session has no match yet.
  placarPrimeiraPartida: 'Primeira partida',
};
