// web/src/i18n/de/hud.ts — German mirror of ../pt-BR/hud.ts. Parity checked
// at compile time by `satisfies Record<DictKey, string>` in ./index.ts.
//
// Register (the per-surface vocabulary rule):
// this is the broadcast BADGE register — terse, glanceable. German RL players
// keep "Save"/"Demo"/"Aerial" in English in practice (Discord, streams,
// in-client chat) — those stay untranslated here, same call the pt-BR/en
// authors made. Goal-type badges are short adjectival/noun forms, never
// spelled-out sentences — the longer expository forms live in match.ts and
// deliberately diverge (e.g. hud "Weitschuss" vs match "Weitschusstor",
// hud "Bicycle" vs match "Fallrückzieher", the actual German football term
// for a bicycle kick). Arena environment labels are the game's own map-select
// variant names — best-effort German renderings, not independently confirmed
// against the shipped localization (flagged for native review).
export const hud = {
  // events (EVENT_META, events.ts) — badge register
  evGoal: 'Tor',
  evHatTrick: 'Hattrick',
  evAerialGoal: 'Aerial',
  evLongGoal: 'Weitschuss',
  evBackwardsGoal: 'Rückwärts',
  evOvertimeGoal: 'OT-Tor',
  evTurtleGoal: 'Turtle',
  evPoolShot: 'Pool Shot',
  evBicycleGoal: 'Bicycle',
  evEpicSave: 'Epic Save',
  evSavior: 'Retter',
  evPlaymaker: 'Playmaker',
  evFlipReset: 'Flip Reset',
  evBicycleHit: 'Bicycle',
  evMVP: 'MVP',
  evSave: 'Save',
  evDemolish: 'Demo',
  evCrossbarHit: 'Latte',
  traveOfensiva: 'Offensiv',
  traveDefensiva: 'Defensiv',
  // invariant across all 11 languages (RL statfeed label)
  evClearBall: 'CLEAR BALL',
  // invariant across all 11 languages (native in-game statfeed label, finding 1)
  evCenterBall: 'CENTER BALL',
  evShot: 'Schuss',
  evAssist: 'Assist',
  evLowFive: 'Low Five',
  // ?view=score extract row label (KickoffWon) — deliberately "who got 1st touch",
  // not "Anstoß"/"Kickoff" (that names the restart, not the player's action; see
  // en/hud.ts for the full rationale). Best-effort, flagged
  // for native review like the rest of this file.
  evKickoffWon: '1. Berührung',

  // rotating tables (tables.ts, POOL)
  tblAssists: 'Assists',
  tblSaves: 'Saves',
  tblChutes: 'Schüsse',
  tblDemos: 'Demos',
  tblBatidas: 'Rempler',
  tblSavesEpicos: 'Epic Saves',
  tblGolsAereos: 'Aerial-Tore',
  tblBicicletas: 'Bicycles',
  tblBoostGasto: 'Boost verbraucht',

  // player cards (PlayerCards.tsx)
  statAssist: 'Ast.',
  statChutes: 'Sch.',
  statDemol: 'Dem.',
  demolido: 'Demoliert',
  jaCruzouCaminho: 'schon mal aufeinandergetroffen',
  pontosLabel: 'Punkte',
  rlMvpLabel: 'RL MVP', // invariant across all 11 languages (RL/MVP are universal terms)
  statfeedScoreLabel: 'Statfeed Score',
  boostLabel: 'Boost',

  // timeline (TimelineBar.tsx)
  linhaDoTempo: 'Timeline',
  timelineVazia: 'die Partie erzählt hier ihre Geschichte…',
  otLabel: 'OT',
  // VIEW toggle (A3): combines two already-invariant terms — invariant
  // across all 11 languages.
  viewCenterClearLabel: 'CENTER/CLEAR',

  // moment board (MomentBoard.tsx)
  assistMin: 'Assist',
  posseDeBola: 'Ballbesitz',
  bolaMin: 'Ball',
  momentoContagem: '{rotulo} Nr. {n} der Partie',
  momentoTop: '(TOP {rank})',

  // goal screen (GoalReplay.tsx)
  chuteLabel: 'Schuss',
  cartaAltura: 'Höhe',
  cartaDistancia: 'Dist.',
  cartaEntradaLabel: 'Eintritt',
  cartaNaPartida: 'Im Spiel',
  cartaGolGenerico: 'Tor',
  cartaCelulaVirada: 'COMEBACK',
  cartaCelulaBotouNaFrente: 'FÜHRUNG',
  cartaCelulaEmpatou: 'AUSGLEICH',
  cartaCelulaNoEstouro: 'SCHLUSS',
  cartaFaixaVirada: 'COMEBACK-TOR',
  cartaFaixaBotouNaFrente: 'FÜHRUNGSTOR',
  cartaFaixaEmpatou: 'AUSGLEICHSTOR',
  cartaFaixaNoEstouro: 'TOR IN LETZTER SEKUNDE',
  cartaFaixaClutch: 'CLUTCH-TOR',
  cartaFaixaOvertime: 'TOR IN DER VERLÄNGERUNG',
  cartaLinha2Carreira: 'der Karriere',
  cartaLinha2Partida: 'im Spiel',
  cartaOrdinalGenerico: '{n}.',

  // MOMENT chip on the goal screen — still flagged for native
  // review (5 new keys; `evOvertimeGoal`/`evHatTrick` reused).
  momentoVirada: 'COMEBACK-TOR',
  momentoBotouNaFrente: 'GEHT IN FÜHRUNG',
  momentoEmpatou: 'AUSGLEICH',
  momentoNoEstouro: 'LETZTE SEKUNDE',
  momentoClutch: 'CLUTCH', // invariant in allen 11 Sprachen

  // live dashboards (Dashboard.tsx)
  dashboardLabel: 'Dashboard',
  progressoRecorde: 'Fortschritt zum Rekord',
  partidaAtual: 'aktuelle Partie',
  semRecordesAindaJogueAPrimeira: 'noch keine Rekorde — spiel deine erste Partie',
  semLancesAinda: 'noch keine Spielzüge',

  // OBS overlay (Overlay.tsx)
  sessaoLabel: 'Session',
  seguidaSing: 'in Folge',
  seguidaPlural: 'in Folge',
  poweredBy: 'powered by',

  // Hud.tsx — between-match screens (idle/free play/intro/postgame) + live
  ariaPartidaNumero: 'Partie Nummer {n}',
  partidaNumeroLabel: 'Partie Nr.',
  qualJogadorVoce: 'Welcher Spieler bist du?',
  // Hud.tsx#OwnerQuestion — "is this profile also you?" (between matches only; dono-multiperfil T3)
  ownerAskOne: 'Ist dieses Profil auch von dir?',
  ownerAskMany: 'Welches davon bist du?',
  ownerMine: 'Das bin ich',
  ownerNotMe: 'Nicht ich',
  ownerNoneOfThese: 'Keines davon',
  ownerNoOtherAccount: 'Ich habe kein weiteres Konto',
  ownerNotNow: 'Jetzt nicht',
  ownerPortalLine: 'Profile zu bestätigen: Einstellungen › Deine Profile',
  ownerConfirmedUndo: '{name} ist jetzt dein Profil. Rückgängig: Einstellungen › Deine Profile',
  ownerMatchesOne: '{n} Spiel',
  ownerMatchesMany: '{n} Spiele',
  ownerErrFailed: 'Das hat nicht geklappt. Versuch es erneut.',
  ownerErrPortal: 'Dieses Profil hat schon mit einem deiner Profile gespielt: bestätige es unter Einstellungen › Deine Profile.',
  tiltAviso: '{n} Niederlagen in Folge — durchatmen',
  pausaLabel: 'Pausiert',
  timeAzul: 'Blau',
  timeLaranja: 'Orange',
  sessaoAtualLabel: 'Aktuelle Session',
  saldoLabel: 'Tordifferenz',
  mvpLabel: 'MVP',
  vitoriaLabel_one: 'Sieg',
  vitoriaLabel_other: 'Siege',
  derrotaLabel_one: 'Niederlage',
  derrotaLabel_other: 'Niederlagen',
  logoTagline: 'deine Partien, live auf Sendung',
  statusConectado: 'verbunden — wartet auf eine Partie',
  portalLinkLabel: 'Portal',
  treinoStatusPill: 'freies Spiel — zählt nicht als Partie',
  treinoLivreKicker: 'Freies Spiel',
  ultimoGolKmh: 'letztes Tor · km/h',
  melhorTreinoKmh: 'bester Wert im freien Spiel · km/h',
  golNoTreino_one: 'Tor im freien Spiel',
  golNoTreino_other: 'Tore im freien Spiel',
  golMaisForteCarreira: 'härtestes Tor deiner Karriere:',
  recordeBatidoHoje_one: 'Rekord heute gebrochen',
  recordeBatidoHoje_other: 'Rekorde heute gebrochen',
  proximasMetas: 'Nächste Ziele',
  formaLabel: 'Form',
  vdCurto: 'S–N',
  winPercentLabel: 'Sieg%',
  statfeedScoreMed: 'Ø Statfeed Score',
  ultimasLabel: 'letzte',
  recordePessoal: 'Persönlicher Rekord',
  sequenciaLabel: 'Serie',
  sequenciaCarreiraLabel: 'Karriere-Serie',
  partidaEncontrada: 'Partie gefunden',
  vsLabel: 'VS',
  xContra: '{n}x dagegen',
  xNoSeuTime: '{n}x im eigenen Team',
  xEncontros: '{n}x',
  voceLabel: 'du',
  fimDeJogo: 'Game Over',
  mapaDeToques: 'Ballkontakte',
  sessaoDoisPontos: 'Session:',
  sessaoTitulo: 'Session',
  desdeSufixo: ' · vor {e}',

  // kickoff widget (E10, kickoff.ts) — recaps the kickoff that just happened;
  // kickoffGolContagem counts BOTH teams (goals in the MATCH so far),
  // unlike GoalReplay.tsx's own match-goal stat cell (just the scorer's own goals)
  kickoffLabel: 'Anstoß',
  kickoffGolContagem: 'Nr. {n} der Partie',

  // waiting-screen targets (goals.ts)
  facaLabel: 'erreiche {n}',
  partidaNumeroMeta: 'Partie #{n}',
  proximaPartidaJa: 'kommt als Nächstes!',
  emNJogos: 'in {n} Partien',

  // format.ts — arena environment (arena name NEVER translates) + reunion storyline
  envNight: 'Nacht',
  envRainy: 'Regnerisch',
  envStormy: 'Stürmisch',
  envSnowy: 'Verschneit',
  envDusk: 'Abenddämmerung',
  envDawn: 'Morgendämmerung',
  envDay: 'Tag',
  envFoggy: 'Neblig',
  agoraLabel: 'jetzt',
  reencontroAmigo: 'Verbündeter',
  reencontroAdversario: 'Gegner',

  // HudWindow.label and PersonalBest.label are born ready-made on
  // the server; the id is stable, the text is translated here. "Verlängerung"
  // (spelled out) is reserved for the record label — the live badge uses
  // "OT" (otLabel/evOvertimeGoal above), same logic as the rest of this file.
  janelaHoje: 'Heute',
  janelaSemana: '7 Tage',
  janelaMes: '30 Tage',
  janelaSempre: 'Allzeit',
  recordeGoals: 'Meiste Tore in einer Partie',
  recordeAssists: 'Meiste Assists',
  recordeSaves: 'Meiste Saves',
  recordeDemos: 'Meiste Demos',
  recordeScore: 'Höchste Punktzahl',
  recordeRating: 'Beste Bewertung',
  recordeRout: 'Größter Kantersieg',
  recordeOvertime: 'Längste Verlängerung',
  recordeGoalSpeed: 'Härtestes Tor',
  recordeWinStreak: 'Siegesserie',
  recordeKickoffsWon: 'Meiste gewonnene Anstöße in einer Partie',
  // "Carried and lost" badge: a high score in a loss is the respect
  // the result denies — its own record, distinct from "recordeRating".
  recordeRatingLoss: 'Beste Bewertung bei einer Niederlage',

  // PersonalBest.display is born formatted on the server; recordDisplay
  // rebuilds it by id + value, these are the units. Plural en/de match
  // (one=1, other=everything else) — no degradation here.
  recordeUnidadeGols_one: '{n} Tor', recordeUnidadeGols_other: '{n} Tore',
  recordeUnidadeAssists_one: '{n} Assist', recordeUnidadeAssists_other: '{n} Assists',
  recordeUnidadeSaves_one: '{n} Save', recordeUnidadeSaves_other: '{n} Saves',
  recordeUnidadeDemos_one: '{n} Demo', recordeUnidadeDemos_other: '{n} Demos',
  recordeUnidadeShots_one: '{n} Schuss', recordeUnidadeShots_other: '{n} Schüsse',
  recordeUnidadeVitorias_one: '{n} Sieg', recordeUnidadeVitorias_other: '{n} Siege',
  recordeUnidadeKickoffs_one: '{n} Anstoß', recordeUnidadeKickoffs_other: '{n} Anstöße',
  recordeUnidadeSaldo: '+{n} Tordifferenz',

  // vitrine mode (S8): marked fake example-data badge (SKINS.md rule 8).
  vitrineExemploLabel: 'Beispiel',
  seloAoVivo: 'Live',
  seloAtraso: 'Verzögert',
  seloReprise: 'Wiederholung',

  // Simulated Tournament (T3, internal backlog item for the simulated tournament).
  torneioSeloSimulado: 'Simuliertes Szenario',
  torneioLabel: 'Simuliertes Turnier',
  torneioRodadaR1: 'Runde 1',
  torneioRodadaR2: 'Runde 2',
  torneioRodadaQF: 'Viertelfinale',
  torneioRodadaSF: 'Halbfinale',
  torneioRodadaF: 'Finale',
  torneioSegundaChance: 'Zweite Chance',
  torneioMd3Label: 'MD3',
  torneioSerieLabel: 'Serie',
  torneioJogoDaSerie: 'Spiel {n}',
  torneioCampeaoLabel: 'Meister',
  torneioEliminadoLabel: 'Ausgeschieden',
  torneioAbandonouLabel: 'Aufgegeben',
  torneioAvancouLabel: 'Weitergekommen',
  torneioCaminhoTitulo: 'Weg zum Titel',
  torneioAdversarioNaFinal: 'Gegner im Finale',
  torneioJogosContagem_one: '{n} Spiel',
  torneioJogosContagem_other: '{n} Spiele',

  // HUD preset editor (E6)
  editorTitulo: 'HUD-Editor',
  editorAbaEspera: 'Wartebildschirm',
  editorAbaPosJogo: 'Nachspiel',
  editorCatalogoTitulo: 'Widget-Katalog',
  editorAbrirCatalogo: 'Widget hinzufügen',
  editorCriarDoZero: 'Von vorn beginnen',
  editorPresetsCurados: 'Voreinstellungen',
  // Curated-preset sidebar labels (DISPLAY only — see arrangement.ts#CURATED_PRESET_LABEL_KEY).
  editorPresetOficial: 'Offiziell',
  editorPresetCompacto: 'Kompakt',
  editorPresetEssencial: 'Nur das Wesentliche',
  editorLigado: 'An',
  editorDesligado: 'Aus',
  editorObrigatorioNota: 'immer sichtbar',
  editorImpossivelTitulo: 'Außerhalb der Stats API',
  editorImpossivelTexto: 'MMR, Minimap und kontinuierliche Position gibt es nicht in der Stats API — sie erscheinen hier nicht.',
  editorRankDigitado: 'Der Rang wird von dir eingegeben — die Stats API liefert ihn nicht.',
  editorEscalaLabel: 'Größe',
  editorEscalaCompacto: 'Kompakt',
  editorEscalaNormal: 'Normal',
  editorEscalaGrande: 'Groß',
  editorOpacidadeLabel: 'Deckkraft',
  editorOpacidadeNormal: 'Normal',
  editorOpacidadeRecuado: 'Abgeblendet',
  editorColunaLabel: 'Spalte {n}',
  editorCalmoAoVivo: 'Ruhig live',
  editorCalmoAoVivoDesc: 'Friert die Eingangsanimation während des Punktes ein',
  editorOlhoDeLonge: 'Fernansicht',
  editorNomePresetPlaceholder: 'Name der Voreinstellung',
  editorSalvar: 'Speichern',
  editorSalvarComoNovo: 'Als neu speichern',
  editorSalvo: 'Gespeichert',
  editorErroSalvar: 'Konnte nicht gespeichert werden — nochmal versuchen',
  editorExcluir: 'Löschen',
  editorVoltarAoHud: 'Zurück zum HUD',
  editorSemPartidaAviso: 'Noch kein echtes Match — zeigt die Beispielszene',
  editorCarregando: 'Lädt…',
  editorPesoHeroi: 'Held',
  editorPesoPainel: 'Panel',
  editorPesoFaixa: 'Leiste',
  editorPesoPill: 'Pill',
  editorFechar: 'Schließen',

  // "How long ago" — see pt-BR/hud.ts for the design note. Dative plural
  // ("vor 3 Tagen") in the _other forms, since the wrapper is always "vor {frase}".
  relativoHoje: 'heute',
  relativoOntem: 'gestern',
  relativoWrapper: 'vor {frase}',
  relativoDias_one: '{n} Tag',
  relativoDias_other: '{n} Tagen',
  relativoSemanas_one: '{n} Woche',
  relativoSemanas_other: '{n} Wochen',
  relativoMeses_one: '{n} Monat',
  relativoMeses_other: '{n} Monaten',
  relativoAnos_one: '{n} Jahr',
  relativoAnos_other: '{n} Jahren',
  relativoAnosEMeses: '{anos} und {meses}',

  // podio-v2 ("Capa do jogo"): own section at the END
  // of the object, prefix podio* (placar-v2's own session uses placar*).
  podioRecordeIgualado: 'Rekord egalisiert',
  podioMvpDaCarreira: 'Karriere-MVP',
  // placar v2 (revamp-v2, live scoreboard empty state) — see pt-BR/hud.ts.
  placarPrimeiraPartida: 'Erstes Spiel',
};
