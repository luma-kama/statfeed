// web/src/i18n/en/hud.ts — English mirror of ../pt-BR/hud.ts. Parity checked at
// compile time by `satisfies Record<DictKey, string>` on ../index.ts, and in the
// other direction (no key here without a pt-BR pair) by ../index.test.ts.
// Vocabulary: Rocket League community terms (Aerial, Demo, Save, Kickoff-adjacent
// broadcast language), editorially reviewed. Two rules hold this file:
// (1) TERSE — this is the broadcast badge register, so goal seals are adjectival
// ('Aerial', 'Backwards', 'Turtle'), never '… Goal'; the expository forms live in
// match.ts (the per-surface vocabulary rule).
// (2) The arena environments are the game's OWN variant labels (Mannfield
// (Stormy), Beckwith Park (Snowy)) — a player reads them on the map select screen.
export const hud = {
  // events (EVENT_META, events.ts)
  evGoal: 'Goal',
  evHatTrick: 'Hat Trick',
  evAerialGoal: 'Aerial',
  evLongGoal: 'Long Range',
  evBackwardsGoal: 'Backwards',
  evOvertimeGoal: 'OT Winner',
  evTurtleGoal: 'Turtle',
  evPoolShot: 'Pool Shot',
  evBicycleGoal: 'Bicycle',
  evEpicSave: 'Epic Save',
  evSavior: 'Savior',
  evPlaymaker: 'Playmaker',
  evFlipReset: 'Flip Reset',
  evBicycleHit: 'Bicycle',
  evMVP: 'MVP',
  evSave: 'Save',
  evDemolish: 'Demo',
  evCrossbarHit: 'Crossbar',
  traveOfensiva: 'Offensive',
  traveDefensiva: 'Defensive',
  // native in-game statfeed label — invariant across all 11
  // languages, same as evMVP/rlMvpLabel. Do not translate.
  evClearBall: 'CLEAR BALL',
  // invariant across all 11 languages (native in-game statfeed label, finding 1)
  evCenterBall: 'CENTER BALL',
  evShot: 'Shot',
  evAssist: 'Assist',
  evLowFive: 'Low Five',
  // ?view=score extract label (KickoffWon). Deliberately "1st Touch", NOT "Kickoff" —
  // every other row is a thing
  // the player DID; "Kickoff" is a thing that HAPPENED (to everyone alike), so it reads
  // as nothing in a column where only one player earned it. Distinct from `kickoffLabel`
  // ("Saque"/kickoff-widget moment label) — do not harmonize the two.
  evKickoffWon: '1st Touch',

  // rotating tables (tables.ts, POOL)
  tblAssists: 'Assists',
  tblSaves: 'Saves',
  tblChutes: 'Shots',
  tblDemos: 'Demos',
  tblBatidas: 'Bumps',
  tblSavesEpicos: 'Epic Saves',
  tblGolsAereos: 'Aerial Goals',
  tblBicicletas: 'Bicycles',
  tblBoostGasto: 'Boost Used',

  // player cards (PlayerCards.tsx)
  statAssist: 'Ast.',
  statChutes: 'Shots',
  statDemol: 'Dem.',
  demolido: 'Demoed',
  jaCruzouCaminho: "you've crossed paths before",
  pontosLabel: 'Points',
  // "RL MVP" column header (podium table): RL and MVP are
  // universal terms — invariant across all 11 languages, same value everywhere.
  rlMvpLabel: 'RL MVP',
  statfeedScoreLabel: 'Statfeed Score',
  boostLabel: 'Boost',

  // timeline (TimelineBar.tsx)
  linhaDoTempo: 'Timeline',
  timelineVazia: 'the match will tell its story here…',
  otLabel: 'OT',
  // VIEW toggle (A3): label on the pill that hides CENTER+CLEAR
  // together. Combines two already-invariant terms — invariant across all 11
  // languages.
  viewCenterClearLabel: 'CENTER/CLEAR',

  // moment board (MomentBoard.tsx)
  assistMin: 'assist',
  posseDeBola: 'Ball Possession',
  bolaMin: 'ball',
  momentoContagem: '{rotulo} #{n} of the match',
  momentoTop: '(TOP {rank})',

  // goal screen (GoalReplay.tsx)
  chuteLabel: 'shot',
  cartaAltura: 'Height',
  cartaDistancia: 'Dist.',
  cartaEntradaLabel: 'Entry',
  cartaNaPartida: 'In the match',
  cartaGolGenerico: 'Goal',
  cartaCelulaVirada: 'COMEBACK',
  cartaCelulaBotouNaFrente: 'GO-AHEAD',
  cartaCelulaEmpatou: 'EQUALIZER',
  cartaCelulaNoEstouro: 'BUZZER',
  cartaFaixaVirada: 'COMEBACK GOAL',
  cartaFaixaBotouNaFrente: 'GO-AHEAD GOAL',
  cartaFaixaEmpatou: 'EQUALIZER GOAL',
  cartaFaixaNoEstouro: 'BUZZER-BEATER GOAL',
  cartaFaixaClutch: 'CLUTCH GOAL',
  cartaFaixaOvertime: 'OVERTIME GOAL',
  cartaLinha2Carreira: 'of the career',
  cartaLinha2Partida: 'of the match',
  // NOT actually read for 'en' (goalCard.ts#ordinalDaCarreira uses a real
  // Intl.PluralRules ordinal suffix for English) — kept for dictionary parity.
  cartaOrdinalGenerico: '{n}th',

  // MOMENT chip on the goal screen (goalMoment.ts) — final
  // taxonomy from a review:
  // the situation names it, the clock weighs it. `evOvertimeGoal`/`evHatTrick`
  // above are REUSED (OT and personal feat), not duplicated here. "ZERO SECOND
  // GOAL" not "buzzer beater": Rocket League has no buzzer — the clock hits
  // zero and the goal lands AFTER, the opposite of basketball's buzzer beater.
  momentoVirada: 'COMEBACK GOAL',
  momentoBotouNaFrente: 'TAKES THE LEAD',
  momentoEmpatou: 'EQUALIZER',
  momentoNoEstouro: 'ZERO SECOND GOAL',
  // invariant across all 11 languages — "nobody translates it", same
  // treatment as rlMvpLabel/viewCenterClearLabel above.
  momentoClutch: 'CLUTCH',

  // live dashboards (Dashboard.tsx)
  dashboardLabel: 'Dashboard',
  progressoRecorde: 'Progress toward the record',
  partidaAtual: 'current match',
  semRecordesAindaJogueAPrimeira: 'no records yet — play your first match',
  // Statfeed Score Live (?view=score) empty column state (first 30s, nobody scored yet).
  semLancesAinda: 'no plays yet',

  // OBS overlay (Overlay.tsx)
  sessaoLabel: 'Session',
  seguidaSing: 'in a row',
  seguidaPlural: 'in a row',
  poweredBy: 'powered by',

  // Hud.tsx — between-match screens (idle/free play/intro/postgame) + live
  ariaPartidaNumero: 'Match number {n}',
  partidaNumeroLabel: 'Match #',
  qualJogadorVoce: 'Which player are you?',
  // Hud.tsx#OwnerQuestion — "is this profile also you?" (between matches only; dono-multiperfil T3)
  ownerAskOne: 'Is this profile also you?',
  ownerAskMany: 'Which of these is you?',
  ownerMine: 'It\'s mine',
  ownerNotMe: 'Not me',
  ownerNoneOfThese: 'None of these',
  ownerNoOtherAccount: 'I have no other account',
  ownerNotNow: 'Not now',
  ownerPortalLine: 'Profiles to confirm: Settings › Your profiles',
  ownerConfirmedUndo: '{name} is now your profile. To undo: Settings › Your profiles',
  ownerMatchesOne: '{n} match',
  ownerMatchesMany: '{n} matches',
  ownerErrFailed: 'That didn\'t work. Try again.',
  ownerErrPortal: 'This profile has already played with one of yours: confirm it in Settings › Your profiles.',
  tiltAviso: '{n} losses in a row — breathe',
  pausaLabel: 'Paused',
  timeAzul: 'Blue',
  timeLaranja: 'Orange',
  sessaoAtualLabel: 'Current session',
  saldoLabel: 'goal diff',
  mvpLabel: 'MVP',
  vitoriaLabel_one: 'win',
  vitoriaLabel_other: 'wins',
  derrotaLabel_one: 'loss',
  derrotaLabel_other: 'losses',
  logoTagline: 'your matches, on air',
  statusConectado: 'connected — waiting for a match',
  portalLinkLabel: 'Portal',
  treinoStatusPill: 'free play — does not count as a match',
  treinoLivreKicker: 'Free Play',
  ultimoGolKmh: 'last goal · km/h',
  melhorTreinoKmh: 'best in free play · km/h',
  golNoTreino_one: 'goal in free play',
  golNoTreino_other: 'goals in free play',
  golMaisForteCarreira: 'hardest goal of your career:',
  recordeBatidoHoje_one: 'Record broken today',
  recordeBatidoHoje_other: 'Records broken today',
  proximasMetas: 'Next milestones',
  formaLabel: 'Form',
  vdCurto: 'W–L',
  winPercentLabel: 'Win%',
  statfeedScoreMed: 'Avg. Statfeed Score',
  ultimasLabel: 'last',
  recordePessoal: 'Personal record',
  sequenciaLabel: 'Streak',
  sequenciaCarreiraLabel: 'Career streak',
  partidaEncontrada: 'Match found',
  vsLabel: 'VS',
  xContra: '{n}x against',
  xNoSeuTime: '{n}x on your team',
  xEncontros: '{n}x',
  voceLabel: 'you',
  fimDeJogo: 'Game Over',
  mapaDeToques: 'Touch map',
  sessaoDoisPontos: 'Session:',
  sessaoTitulo: 'Session',
  desdeSufixo: ' · {e} ago',

  // kickoff widget (E10, kickoff.ts) — recaps the kickoff that just happened;
  // kickoffGolContagem counts BOTH teams (how many goals the MATCH has had so
  // far), unlike GoalReplay.tsx's own match-goal stat cell (just the scorer's own goals)
  kickoffLabel: 'Kickoff',
  kickoffGolContagem: '#{n} of the match',

  // waiting-screen targets (goals.ts)
  facaLabel: 'reach {n}',
  partidaNumeroMeta: 'Match #{n}',
  proximaPartidaJa: "it's next!",
  emNJogos: 'in {n} matches',

  // format.ts — arena environment (arena PROPER NAME never translates) + rematch storyline
  envNight: 'Night',
  envRainy: 'Rainy',
  envStormy: 'Stormy',
  envSnowy: 'Snowy',
  envDusk: 'Dusk',
  envDawn: 'Dawn',
  envDay: 'Day',
  envFoggy: 'Foggy',
  agoraLabel: 'now',
  reencontroAmigo: 'Ally',
  reencontroAdversario: 'Opponent',

  // See ../pt-BR/hud.ts for the block comment (same keys, mirrored).
  janelaHoje: 'Today',
  janelaSemana: '7 days',
  janelaMes: '30 days',
  janelaSempre: 'All time',
  recordeGoals: 'Most goals in a match',
  recordeAssists: 'Most assists',
  recordeSaves: 'Most saves',
  recordeDemos: 'Most demos',
  recordeScore: 'Highest score',
  recordeRating: 'Best rating',
  recordeRout: 'Biggest rout',
  recordeOvertime: 'Longest overtime',
  recordeGoalSpeed: 'Hardest goal',
  recordeWinStreak: 'Win streak',
  recordeKickoffsWon: 'Most kickoffs won in a match',
  // "Carried and lost" badge: a high score in a loss is the respect
  // the scoreboard denies — its own record, distinct from the general "recordeRating".
  recordeRatingLoss: 'Best score in a loss',

  // See ../pt-BR/hud.ts for the block comment (same keys, mirrored).
  recordeUnidadeGols_one: '{n} goal', recordeUnidadeGols_other: '{n} goals',
  recordeUnidadeAssists_one: '{n} assist', recordeUnidadeAssists_other: '{n} assists',
  recordeUnidadeSaves_one: '{n} save', recordeUnidadeSaves_other: '{n} saves',
  recordeUnidadeDemos_one: '{n} demo', recordeUnidadeDemos_other: '{n} demos',
  recordeUnidadeShots_one: '{n} shot', recordeUnidadeShots_other: '{n} shots',
  recordeUnidadeVitorias_one: '{n} win', recordeUnidadeVitorias_other: '{n} wins',
  recordeUnidadeKickoffs_one: '{n} kickoff', recordeUnidadeKickoffs_other: '{n} kickoffs',
  recordeUnidadeSaldo: '+{n} goal difference',

  // vitrine mode (S8): marked fake-data badge (SKINS.md rule 8).
  vitrineExemploLabel: 'Example',
  seloAoVivo: 'Live',
  seloAtraso: 'Delayed',
  seloReprise: 'Replay',

  // Simulated Tournament (T3, internal backlog item for the simulated tournament).
  // Closed vocabulary: tournament, bracket, knockout, MD3,
  // round/quarterfinal/semifinal/final, eliminated, champion, run. "Quests"
  // and "challenges" are BANNED (clash with RL's own tab / mobile-game
  // smell). "Forfeited" is the only label for MY OWN abandon — never "W.O."
  // (that would flip the blame onto the opponent).
  torneioSeloSimulado: 'Simulated Scenario',
  torneioLabel: 'Simulated Tournament',
  torneioRodadaR1: 'Round 1',
  torneioRodadaR2: 'Round 2',
  torneioRodadaQF: 'Quarterfinal',
  torneioRodadaSF: 'Semifinal',
  torneioRodadaF: 'Final',
  torneioSegundaChance: 'Second Chance',
  torneioMd3Label: 'MD3',
  torneioSerieLabel: 'Series',
  torneioJogoDaSerie: 'Game {n}',
  torneioCampeaoLabel: 'Champion',
  torneioEliminadoLabel: 'Eliminated',
  torneioAbandonouLabel: 'Forfeited',
  torneioAvancouLabel: 'Advanced',
  torneioCaminhoTitulo: 'Road to the Title',
  torneioAdversarioNaFinal: 'Final opponent',
  torneioJogosContagem_one: '{n} game',
  torneioJogosContagem_other: '{n} games',

  // HUD preset editor (E6)
  editorTitulo: 'HUD Editor',
  editorAbaEspera: 'Waiting',
  editorAbaPosJogo: 'Postgame',
  editorCatalogoTitulo: 'Widget catalog',
  editorAbrirCatalogo: 'Add widget',
  editorCriarDoZero: 'Start from scratch',
  editorPresetsCurados: 'Presets',
  // Curated-preset sidebar labels (DISPLAY only — see arrangement.ts#CURATED_PRESET_LABEL_KEY).
  editorPresetOficial: 'Official',
  editorPresetCompacto: 'Compact',
  editorPresetEssencial: 'Essentials only',
  editorLigado: 'On',
  editorDesligado: 'Off',
  editorObrigatorioNota: 'always visible',
  editorImpossivelTitulo: 'Outside the Stats API',
  editorImpossivelTexto: "MMR, minimap and continuous position don't exist in the Stats API — they won't show up here.",
  editorRankDigitado: "Rank is entered by you — the Stats API doesn't report it.",
  editorEscalaLabel: 'Size',
  editorEscalaCompacto: 'Compact',
  editorEscalaNormal: 'Normal',
  editorEscalaGrande: 'Large',
  editorOpacidadeLabel: 'Opacity',
  editorOpacidadeNormal: 'Normal',
  editorOpacidadeRecuado: 'Dimmed',
  editorColunaLabel: 'Column {n}',
  editorCalmoAoVivo: 'Calm live',
  editorCalmoAoVivoDesc: 'Freezes the entrance animation during the point',
  editorOlhoDeLonge: 'Zoom out',
  editorNomePresetPlaceholder: 'Preset name',
  editorSalvar: 'Save',
  editorSalvarComoNovo: 'Save as new',
  editorSalvo: 'Saved',
  editorErroSalvar: "Couldn't save — try again",
  editorExcluir: 'Delete',
  editorVoltarAoHud: 'Back to HUD',
  editorSemPartidaAviso: 'No real match yet — showing the example scene',
  editorCarregando: 'Loading…',
  editorPesoHeroi: 'Hero',
  editorPesoPainel: 'Panel',
  editorPesoFaixa: 'Strip',
  editorPesoPill: 'Pill',
  editorFechar: 'Close',

  // "How long ago" — see pt-BR/hud.ts for the design note.
  relativoHoje: 'today',
  relativoOntem: 'yesterday',
  relativoWrapper: '{frase} ago',
  relativoDias_one: '{n} day',
  relativoDias_other: '{n} days',
  relativoSemanas_one: '{n} week',
  relativoSemanas_other: '{n} weeks',
  relativoMeses_one: '{n} month',
  relativoMeses_other: '{n} months',
  relativoAnos_one: '{n} year',
  relativoAnos_other: '{n} years',
  relativoAnosEMeses: '{anos} and {meses}',

  // podio-v2 ("Capa do jogo"): own section at the END
  // of the object, prefix podio* (placar-v2's own session uses placar*).
  podioRecordeIgualado: 'Tied the record',
  podioMvpDaCarreira: 'career MVP',
  // placar v2 (revamp-v2, live scoreboard empty state) — see pt-BR/hud.ts.
  placarPrimeiraPartida: 'First match',
};
