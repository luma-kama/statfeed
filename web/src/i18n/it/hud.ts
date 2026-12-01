// web/src/i18n/it/hud.ts — Italian translation of ../pt-BR/hud.ts (source of
// intent) and ../en/hud.ts (register reference, post-editorial pass). Vocabulary:
// official terms from the localized Italian Rocket League (Parata, Demolizione,
// Aereo, Tempi supplementari, 1v1/2v2/3v3…) plus the anglicisms the Italian
// community keeps in badge context (Save/Demo/Assist/MVP/Flip Reset/Low Five) —
// the per-surface vocabulary rule: this file is
// the terse broadcast-badge register; the expository prose lives in
// match.ts with spelled-out terms (Parata, not Save; Demolizione, not Demo).
export const hud = {
  // events (EVENT_META, events.ts) — badges for moment cards, rotating
  // tables, goal badges, and the timeline tooltip.
  evGoal: 'Gol',
  evHatTrick: 'Tripletta',
  evAerialGoal: 'Aereo',
  evLongGoal: 'Da lontano',
  evBackwardsGoal: 'Di spalle',
  evOvertimeGoal: 'Ai supplementari',
  evTurtleGoal: 'Di tartaruga',
  evPoolShot: 'Di sponda',
  evBicycleGoal: 'Di rovesciata',
  evEpicSave: 'Save epico',
  evSavior: 'Salvatore',
  evPlaymaker: 'Regista',
  evFlipReset: 'Flip Reset',
  evBicycleHit: 'Rovesciata',
  evMVP: 'MVP',
  evSave: 'Save',
  evDemolish: 'Demo',
  evCrossbarHit: 'Traversa',
  traveOfensiva: 'Offensiva',
  traveDefensiva: 'Difensiva',
  // invariant across all 11 languages (RL statfeed label)
  evClearBall: 'CLEAR BALL',
  // invariant across all 11 languages (native in-game statfeed label, finding 1)
  evCenterBall: 'CENTER BALL',
  evShot: 'Tiro',
  evAssist: 'Assist',
  evLowFive: 'Low Five',
  // ?view=score extract row label (KickoffWon). Best-effort, flagged for native review.
  evKickoffWon: 'Primo tocco',

  // rotating tables (tables.ts, POOL) — goals/touches reuse the portal's gol/tocchi
  tblAssists: 'Assist',
  tblSaves: 'Parate',
  tblChutes: 'Tiri',
  tblDemos: 'Demo',
  tblBatidas: 'Speronate',
  tblSavesEpicos: 'Save epici',
  tblGolsAereos: 'Gol aerei',
  tblBicicletas: 'Rovesciate',
  tblBoostGasto: 'Boost usato',

  // player card (PlayerCards.tsx) — statAssist/statChutes/statDemol are the
  // card's abbreviated columns (goals/saves/touches reuse gol/parate/tocchi)
  statAssist: 'Ast.',
  statChutes: 'Tiri',
  statDemol: 'Dem.',
  demolido: 'Demolito',
  jaCruzouCaminho: 'hai già incrociato il suo cammino',
  pontosLabel: 'Punti',
  rlMvpLabel: 'RL MVP', // invariant across all 11 languages (RL/MVP are universal terms)
  statfeedScoreLabel: 'Statfeed Score',
  boostLabel: 'Boost',

  // timeline (TimelineBar.tsx)
  linhaDoTempo: 'Timeline',
  timelineVazia: 'la partita racconterà la sua storia qui…',
  otLabel: 'OT',
  // VIEW toggle (A3): combines two already-invariant terms — invariant
  // across all 11 languages.
  viewCenterClearLabel: 'CENTER/CLEAR',

  // moment board (MomentBoard.tsx)
  assistMin: 'assist',
  posseDeBola: 'Possesso palla',
  bolaMin: 'palla',
  momentoContagem: '{n}° {rotulo} della partita',
  momentoTop: '(TOP {rank})',

  // goal screen (GoalReplay.tsx)
  chuteLabel: 'tiro',
  cartaAltura: 'Altezza',
  cartaDistancia: 'Dist.',
  cartaEntradaLabel: 'Ingresso',
  cartaNaPartida: 'Nella partita',
  cartaGolGenerico: 'Gol',
  cartaCelulaVirada: 'SORPASSO',
  cartaCelulaBotouNaFrente: 'VANTAGGIO',
  cartaCelulaEmpatou: 'PAREGGIO',
  cartaCelulaNoEstouro: 'SCADERE',
  cartaFaixaVirada: 'GOL DEL SORPASSO',
  cartaFaixaBotouNaFrente: 'GOL DEL VANTAGGIO',
  cartaFaixaEmpatou: 'GOL DEL PAREGGIO',
  cartaFaixaNoEstouro: 'GOL ALLO SCADERE',
  cartaFaixaClutch: 'GOL CLUTCH',
  cartaFaixaOvertime: 'GOL AI SUPPLEMENTARI',
  cartaLinha2Carreira: 'della carriera',
  cartaLinha2Partida: 'della partita',
  cartaOrdinalGenerico: '{n}°',

  // MOMENT chip on the goal screen — flagged for native
  // review (5 new keys; `evOvertimeGoal`/`evHatTrick` reused).
  momentoVirada: 'GOL DEL SORPASSO',
  momentoBotouNaFrente: 'IN VANTAGGIO',
  momentoEmpatou: 'PAREGGIA',
  momentoNoEstouro: 'GOL ALLO SCADERE',
  momentoClutch: 'CLUTCH', // invariant across all 11 languages

  // live dashboard (Dashboard.tsx)
  dashboardLabel: 'Dashboard',
  progressoRecorde: 'Progresso verso il record',
  partidaAtual: 'partita attuale',
  semRecordesAindaJogueAPrimeira: 'nessun record ancora — gioca la tua prima partita',
  semLancesAinda: 'ancora nessuna azione',

  // OBS overlay (Overlay.tsx) — statfeedScoreLabel/letraVitoria/letraDerrota reused
  sessaoLabel: 'Sessione',
  seguidaSing: 'di fila',
  seguidaPlural: 'di fila',
  poweredBy: 'powered by',

  // Hud.tsx — between-match screens (idle/free play/intro/postgame) + live
  ariaPartidaNumero: 'Partita numero {n}',
  partidaNumeroLabel: 'Partita N°',
  qualJogadorVoce: 'Quale giocatore sei?',
  // Hud.tsx#OwnerQuestion — "is this profile also you?" (between matches only; dono-multiperfil T3)
  ownerAskOne: 'Anche questo profilo è tuo?',
  ownerAskMany: 'Quale di questi sei tu?',
  ownerMine: 'È mio',
  ownerNotMe: 'Non sono io',
  ownerNoneOfThese: 'Nessuno di questi',
  ownerNoOtherAccount: 'Non ho un altro account',
  ownerNotNow: 'Non ora',
  ownerPortalLine: 'Profili da confermare: Impostazioni › I tuoi profili',
  ownerConfirmedUndo: '{name} ora è un tuo profilo. Per annullare: Impostazioni › I tuoi profili',
  ownerMatchesOne: '{n} partita',
  ownerMatchesMany: '{n} partite',
  ownerErrFailed: 'Non ha funzionato. Riprova.',
  ownerErrPortal: 'Questo profilo ha già giocato con uno dei tuoi: confermalo in Impostazioni › I tuoi profili.',
  tiltAviso: '{n} sconfitte di fila — respira',
  pausaLabel: 'In pausa',
  timeAzul: 'Blu',
  timeLaranja: 'Arancione',
  sessaoAtualLabel: 'Sessione attuale',
  saldoLabel: 'differenza reti',
  mvpLabel: 'MVP',
  vitoriaLabel_one: 'vittoria',
  vitoriaLabel_other: 'vittorie',
  derrotaLabel_one: 'sconfitta',
  derrotaLabel_other: 'sconfitte',
  logoTagline: 'le tue partite, in diretta',
  statusConectado: 'connesso — in attesa di una partita',
  portalLinkLabel: 'Portale',
  treinoStatusPill: 'allenamento libero — non conta come partita',
  treinoLivreKicker: 'Allenamento libero',
  ultimoGolKmh: 'ultimo gol · km/h',
  melhorTreinoKmh: 'migliore in allenamento libero · km/h',
  golNoTreino_one: 'gol in allenamento libero',
  golNoTreino_other: 'gol in allenamento libero',
  golMaisForteCarreira: 'gol più forte della tua carriera:',
  recordeBatidoHoje_one: 'Record battuto oggi',
  recordeBatidoHoje_other: 'Record battuti oggi',
  proximasMetas: 'Prossimi obiettivi',
  formaLabel: 'Forma',
  vdCurto: 'V–S',
  winPercentLabel: 'Win%',
  statfeedScoreMed: 'Statfeed Score medio',
  ultimasLabel: 'ultime',
  recordePessoal: 'Record personale',
  sequenciaLabel: 'Serie',
  sequenciaCarreiraLabel: 'Serie della carriera',
  partidaEncontrada: 'Partita trovata',
  vsLabel: 'VS',
  xContra: '{n}x contro',
  xNoSeuTime: '{n}x nella tua squadra',
  xEncontros: '{n}x',
  voceLabel: 'tu',
  fimDeJogo: 'Fine partita',
  mapaDeToques: 'Mappa dei tocchi',
  sessaoDoisPontos: 'Sessione:',
  sessaoTitulo: 'Sessione',
  desdeSufixo: ' · {e} fa',

  // kickoff widget (E10, kickoff.ts) — recaps the kickoff that just
  // happened; kickoffGolContagem counts BOTH teams (goals in the MATCH so
  // far), unlike GoalReplay.tsx's own match-goal stat cell (just the scorer's own goals)
  kickoffLabel: "Calcio d'inizio",
  kickoffGolContagem: 'n° {n} della partita',

  // waiting-screen targets (goals.ts)
  facaLabel: 'raggiungi {n}',
  partidaNumeroMeta: 'Partita n°{n}',
  proximaPartidaJa: 'è la prossima!',
  emNJogos: 'tra {n} partite',

  // format.ts — arena environment (arena name NEVER translates) + reunion storyline
  envNight: 'Notte',
  envRainy: 'Piovoso',
  envStormy: 'Tempestoso',
  envSnowy: 'Nevoso',
  envDusk: 'Crepuscolo',
  envDawn: 'Alba',
  envDay: 'Giorno',
  envFoggy: 'Nebbioso',
  agoraLabel: 'ora',
  reencontroAmigo: 'Alleato',
  reencontroAdversario: 'Avversario',

  // HudWindow.label and PersonalBest.label are born ready-made on
  // the server (server/src/stats.ts); see ../pt-BR/hud.ts for the full comment.
  janelaHoje: 'Oggi',
  janelaSemana: '7 giorni',
  janelaMes: '30 giorni',
  janelaSempre: 'Sempre',
  recordeGoals: 'Più gol in una partita',
  recordeAssists: 'Più assist',
  recordeSaves: 'Più parate',
  recordeDemos: 'Più demolizioni',
  recordeScore: 'Punteggio più alto',
  recordeRating: 'Voto migliore',
  recordeRout: 'Goleada più larga',
  recordeOvertime: 'Supplementari più lunghi',
  recordeGoalSpeed: 'Gol più forte',
  recordeWinStreak: 'Serie di vittorie',
  recordeKickoffsWon: "Più calci d'inizio vinti in una partita",
  // "Carried and lost" badge: a high score in a loss is the respect
  // the scoreboard denies — its own record, distinct from "recordeRating".
  recordeRatingLoss: 'Voto migliore in una sconfitta',

  // PersonalBest.display is born formatted on the server; see
  // ../pt-BR/hud.ts for the full comment. gol/assist don't inflect for
  // plural in Italian ("un gol"/"due gol", "un assist"/"due assist") — the
  // _one/_other forms collapse into the same text (a registered degradation,
  // not a bug: Italian simply doesn't inflect here).
  recordeUnidadeGols_one: '{n} gol', recordeUnidadeGols_other: '{n} gol',
  recordeUnidadeAssists_one: '{n} assist', recordeUnidadeAssists_other: '{n} assist',
  recordeUnidadeSaves_one: '{n} parata', recordeUnidadeSaves_other: '{n} parate',
  recordeUnidadeDemos_one: '{n} demolizione', recordeUnidadeDemos_other: '{n} demolizioni',
  recordeUnidadeShots_one: '{n} tiro', recordeUnidadeShots_other: '{n} tiri',
  recordeUnidadeVitorias_one: '{n} vittoria', recordeUnidadeVitorias_other: '{n} vittorie',
  recordeUnidadeKickoffs_one: "{n} calcio d'inizio", recordeUnidadeKickoffs_other: "{n} calci d'inizio",
  recordeUnidadeSaldo: '+{n} di differenza reti',

  // vitrine mode (S8): marked fake-data badge (SKINS.md rule 8).
  vitrineExemploLabel: 'Esempio',
  seloAoVivo: 'In diretta',
  seloAtraso: 'In ritardo',
  seloReprise: 'Replay',

  // Simulated Tournament (T3, internal backlog item for the simulated tournament).
  torneioSeloSimulado: 'Scenario simulato',
  torneioLabel: 'Torneo simulato',
  torneioRodadaR1: 'Turno 1',
  torneioRodadaR2: 'Turno 2',
  torneioRodadaQF: 'Quarti di finale',
  torneioRodadaSF: 'Semifinale',
  torneioRodadaF: 'Finale',
  torneioSegundaChance: 'Seconda chance',
  torneioMd3Label: 'MD3',
  torneioSerieLabel: 'Serie',
  torneioJogoDaSerie: 'Partita {n}',
  torneioCampeaoLabel: 'Campione',
  torneioEliminadoLabel: 'Eliminato',
  torneioAbandonouLabel: 'Ritirato',
  torneioAvancouLabel: 'Avanzato',
  torneioCaminhoTitulo: 'Percorso verso il titolo',
  torneioAdversarioNaFinal: 'Avversario in finale',
  torneioJogosContagem_one: '{n} partita',
  torneioJogosContagem_other: '{n} partite',

  // HUD preset editor (E6)
  editorTitulo: 'Editor HUD',
  editorAbaEspera: 'Attesa',
  editorAbaPosJogo: 'Post-partita',
  editorCatalogoTitulo: 'Catalogo widget',
  editorAbrirCatalogo: 'Aggiungi widget',
  editorCriarDoZero: 'Crea da zero',
  editorPresetsCurados: 'Preset',
  // Curated-preset sidebar labels (DISPLAY only — see arrangement.ts#CURATED_PRESET_LABEL_KEY).
  editorPresetOficial: 'Ufficiale',
  editorPresetCompacto: 'Compatto',
  editorPresetEssencial: 'Solo l\'essenziale',
  editorLigado: 'Attivo',
  editorDesligado: 'Disattivo',
  editorObrigatorioNota: 'sempre visibile',
  editorImpossivelTitulo: 'Fuori dalla Stats API',
  editorImpossivelTexto: 'MMR, minimappa e posizione continua non esistono nella Stats API — non compariranno qui.',
  editorRankDigitado: 'Il rank lo inserisci tu — la Stats API non lo fornisce.',
  editorEscalaLabel: 'Dimensione',
  editorEscalaCompacto: 'Compatto',
  editorEscalaNormal: 'Normale',
  editorEscalaGrande: 'Grande',
  editorOpacidadeLabel: 'Opacità',
  editorOpacidadeNormal: 'Normale',
  editorOpacidadeRecuado: 'Attenuata',
  editorColunaLabel: 'Colonna {n}',
  editorCalmoAoVivo: 'Calmo dal vivo',
  editorCalmoAoVivoDesc: "Blocca l'animazione d'ingresso durante l'azione",
  editorOlhoDeLonge: 'Vista da lontano',
  editorNomePresetPlaceholder: 'Nome del preset',
  editorSalvar: 'Salva',
  editorSalvarComoNovo: 'Salva come nuovo',
  editorSalvo: 'Salvato',
  editorErroSalvar: 'Impossibile salvare — riprova',
  editorExcluir: 'Elimina',
  editorVoltarAoHud: "Torna all'HUD",
  editorSemPartidaAviso: 'Ancora nessuna partita reale — mostrando la scena di esempio',
  editorCarregando: 'Caricamento…',
  editorPesoHeroi: 'Eroe',
  editorPesoPainel: 'Pannello',
  editorPesoFaixa: 'Fascia',
  editorPesoPill: 'Pill',
  editorFechar: 'Chiudi',

  // "How long ago" — see pt-BR/hud.ts for the design note. "fa" is a SUFFIX
  // of the whole phrase in Italian, same reason the wrapper exists.
  relativoHoje: 'oggi',
  relativoOntem: 'ieri',
  relativoWrapper: '{frase} fa',
  relativoDias_one: '{n} giorno',
  relativoDias_other: '{n} giorni',
  relativoSemanas_one: '{n} settimana',
  relativoSemanas_other: '{n} settimane',
  relativoMeses_one: '{n} mese',
  relativoMeses_other: '{n} mesi',
  relativoAnos_one: '{n} anno',
  relativoAnos_other: '{n} anni',
  relativoAnosEMeses: '{anos} e {meses}',

  // podio-v2 ("Capa do jogo"): own section at the END
  // of the object, prefix podio* (placar-v2's own session uses placar*).
  podioRecordeIgualado: 'Ha eguagliato il record',
  podioMvpDaCarreira: 'MVP della carriera',
  // placar v2 (revamp-v2, live scoreboard empty state) — see pt-BR/hud.ts.
  placarPrimeiraPartida: 'Prima partita',
};
