// web/src/i18n/it/match.ts — Italian translation of ../pt-BR/match.ts (source
// of intent) and ../en/match.ts (register reference, post-editorial pass). The
// Cronica in particular reads as match-recap prose — sports-journalism quality,
// not a literal word-for-word translation.
export const match = {
  // shared.tsx — RL vocabulary (EventName → label) in the EXPOSITORY
  // register: this is prose, not a broadcast badge, so the terms are spelled
  // out (Parata, not Save; Demolizione, not Demo), while hud.ts keeps the
  // terse badge. Prefix `mev` (a review finding: hud.ts has its own ev*). The
  // contrast is deliberate (the per-surface vocabulary rule).
  mevGoal: 'Gol', mevShot: 'Tiro', mevSave: 'Parata', mevEpicSave: 'Parata epica',
  mevSavior: 'Salvatore', mevAssist: 'Assist', mevDemolish: 'Demolizione', mevCrossbarHit: 'Traversa',
  mevHatTrick: 'Tripletta', mevAerialGoal: 'Gol aereo', mevOvertimeGoal: 'Gol nei tempi supplementari',
  mevPoolShot: 'Tiro di sponda', mevBicycleHit: 'Rovesciata', mevBicycleGoal: 'Gol di rovesciata',
  mevFlipReset: 'Flip Reset', mevLongGoal: 'Gol da lontano', mevBackwardsGoal: 'Gol di spalle',
  mevTurtleGoal: 'Gol di tartaruga', mevPlaymaker: 'Regista', mevMVP: 'MVP', mevWin: 'Vittoria',
  // Verbatim label from the game's own popup, identical across all 11 languages.
  mevCenterBall: 'CENTER BALL', mevClearBall: 'CLEAR BALL',

  // shared.tsx — pesoDoGol/origemDoGol (short prose reused across several views)
  pesoVitoria: 'Gol decisivo.', pesoEmpata: 'Pareggia la partita.',
  pesoColoca: 'Porta la squadra {cor} in vantaggio.', pesoAmplia: 'Allunga a {s}.', pesoDiminui: 'Accorcia a {s}.',
  origemAssistencia: 'assist di {nome}', origemDesviou: 'deviato da {nome}', origemDesvio: 'deviato in rete',
  origemIndividual: 'azione individuale',

  // team colors — reused in Scorebug/MatchAggregates/MatchFlow/shared.
  mTimeAzul: 'Blu', mTimeLaranja: 'Arancione', timeAzulMaiusc: 'BLU', timeLaranjaMaiusc: 'ARANCIONE',

  // Transmissao.tsx / NoAr
  croNoAr: 'In onda', croAntesDoSaque: "Prima del calcio d'inizio",
  croAjudaPre: 'Premi ', verboReproduzir: 'Riproduci',
  croAjudaTexto: ' o clicca su un momento del nastro per rivivere la partita azione per azione.',
  croOtQuando: 'Tempi supplementari · {clock} nei supplementari', croRestantes: '{clock} rimanenti',
  subDemolido: "Avversario demolito — la Stats API non indica la vittima.",
  subTravessao: 'La palla ha colpito la traversa ed è rimbalzata via.',
  subFinalizacao: 'Tiro in porta — parato o fuori.',
  croTimeGenerico: 'Squadra {cor}',
  unidadeKmh: 'km/h', unidadeMetros: 'metri', unidadeAltura: 'di altezza',
  unidadePlacar: 'punteggio', unidadePesoRs: 'peso SFS',

  // Scorebug.tsx
  croReprise: 'Replay', croOtSuddenDeath: 'Tempi supplementari · morte improvvisa', croTempoNormal: 'Tempo regolamentare',

  // TimelineTape.tsx
  croFitaTitulo: 'Il nastro della partita — ogni segno è un evento registrato',
  croLances_one: '{n} azione', croLances_other: '{n} azioni',
  croProrrogacaoMaiusc: 'TEMPI SUPPLEMENTARI',

  // ReplayControls.tsx
  replayAnterior: '◀ Precedente', replayPausar: '❚❚ Pausa', replayReproduzir: '▶ Riproduci',
  replayProximo: 'Successivo ▶', replayInicio: 'Inizio',
  replayDica: '← → passo dopo passo · spazio riproduce/mette in pausa · clicca sul nastro per cercare',

  // GoalBook.tsx
  croLivroGols: 'Libro dei gol — {n}, con origine, fisica e peso',
  colRelogio: 'Orologio', colAutor: 'Autore', colOrigem: 'Origine', colDistancia: 'Distanza', colPesoRS: 'Peso SFS',
  notaPesoRsTexto: ' è la vera leva dello Statfeed Score: un gol vale di più se pareggia, decide o arriva nel finale. Tetto massimo 3,00.',

  // GoalLadder.tsx
  croEscadaTitulo: 'Scala del punteggio — ', croGolsTotal_one: '{n} gol', croGolsTotal_other: '{n} gol',

  // MatchAggregates.tsx
  croAgregadosTitulo: 'Totali della partita',
  croBoostGasto: 'Boost usato — solo la mia squadra', croDoSaqueAoFim: "dal calcio d'inizio al fischio finale",
  croViradaNotaPre: 'Rimonta: era ', croGolAtras_one: 'sotto di {n} gol', croGolAtras_other: 'sotto di {n} gol',
  aggBoostNotaPre: 'La Stats API ', aggBoostNotaBold: "non invia mai il boost dell'avversario",
  aggBoostNotaPos: ' — per questo qui appare solo la mia squadra.',

  // MatchFlow.tsx
  croFluxoTitulo: 'Andamento della partita — chi era in vantaggio, e cosa ha fatto ognuno, sullo stesso asse temporale',
  croEmpateEixo: 'pareggio', croVantagemL1: 'VANTAGGIO', croVantagemL2: 'DELLA MIA SQUADRA',
  legendaAzul: 'Blu in vantaggio', legendaLaranja: 'Arancione in vantaggio', legendaTraveDemolicao: 'Traversa / demolizione',

  // MatchSheet.tsx
  croFichaTitulo: 'Scheda della partita',

  // PlayerAnalysis.tsx
  croStatfeedScoreTitulo: 'Statfeed Score della partita — voto da 0 a 10, indipendente dal risultato',
  croConversaoTitulo: 'Conversione — tiri diventati gol',
  croNotaNeutraPre: 'Il voto è ', croNotaNeutraBold: 'indipendente dal risultato',
  croNotaNeutraPos: ": misura l'impatto al minuto, pesato in base a punteggio e momento della partita.",
  croNotaExcecaoPre: ' Per questo ', croNotaExcecaoPos: ' può essere il migliore in campo in una partita persa dalla sua squadra.',
  croBarraLegenda: 'Barra chiara = tiri, ambra = gol. ',
  croGolsEmFinalizacoes: '{n} gol in {m} tiri',
  croAproveitamentoPartida: ' — {pct}% di conversione nella partita.',

  // DossieKpis.tsx
  croPlacarFinal: 'Punteggio finale', croDecididoNaProrrogacao: 'decisa ai tempi supplementari',
  croMeuStatfeedScore: 'Il mio Statfeed Score', croPossePartida: 'Possesso della mia squadra',
  croPctAdversario: "{pct}% dell'avversario", croGolsNaPartida: 'Gol nella partita',
  // leading space: concatenates after croGolsTotal ("3 gol in 5:00…")
  croEmClockDeRelogio: ' in {clock} sul cronometro', croGolMaisForte: 'Gol più forte', croGolMaisDistante: 'Gol più lontano',

  // Dossie.tsx
  croMapaToques: 'Mappa dei tocchi — dove ognuno ha toccato la palla',
  croDirbar: '↑ Attacco della mia squadra · ↓ Attacco avversario',

  // Cronica.tsx — header and prose
  croFormatoEquipes: '{n}v{n}',
  croMancheteOt: '{meu}–{dele}, ai tempi supplementari.', croMancheteVirada: '{meu}–{dele}, in rimonta.',
  croMancheteFolgada: '{meu}–{dele}, senza storia.', croManchetePadrao: '{meu}–{dele}.',
  croEsteve: 'Era ', croE: ' e ', croTerminouComPre: 'ha chiuso con ',
  croComHatTrick: ', con tripletta di ', croUltimoSaiuDe: ". L'ultimo è arrivato da ",
  croComProrrogacao: ' con {clock} di supplementari', croAosClock: ' al {clock}',
  croKmhMaisForte: 'km/h nel tiro più forte', croElenco: 'Il cast', mStatfeedScoreLabel: 'Statfeed Score',

  // Cronica.tsx — play-by-play verbs (narration, present perfect). The
  // auxiliary "avere" keeps the past participle invariant for gender — no
  // agreement to break here regardless of subject.
  verboGoal: 'ha segnato', verboShot: 'ha tirato', verboSave: 'ha parato',
  verboEpicSave: 'ha fatto una parata epica', verboDemolish: 'ha demolito un avversario', verboCrossbarHit: 'ha colpito la traversa',

  // Cronica.tsx — player role in the cast
  papelDecisivoOt: 'Ha deciso ai supplementari', papelMelhorPerdeu: 'Il migliore in campo — e ha perso',
  papelMelhor: 'Il migliore in campo', papelHatTrick: 'Tripletta', papelMuralha: 'Il muro',
  papelGarcom: 'Il regista', papelDiscreto: 'Serata anonima', papelCoadjuvante: 'Comprimario',

  // cronica-model.ts — act titles. Italian doesn't capitalize every word
  // like English (Title Case isn't an editorial convention here) — these
  // titles use sentence case, like a real Italian sports headline ("La
  // rimonta decisiva", not "La Rimonta Decisiva").
  croTituloProrrogacao: 'Tempi supplementari', croTituloSegundosFinais: 'Gli ultimi secondi', croTituloSemGols: 'Senza gol',
  croTituloAbertura: 'Lo sblocco del risultato',
  croTituloGolsParaComecar_one: '{n} gol per aprire le marcature', croTituloGolsParaComecar_other: '{n} gol per aprire le marcature',
  croTituloViradaDecidiu: 'La rimonta decisiva', croTituloEmpate: 'Il pareggio',
  croTituloGolsAteEmpate_one: '{n} gol per il pareggio', croTituloGolsAteEmpate_other: '{n} gol per il pareggio',
  croTituloGolsEmSegundos_one: '{n} gol in {s} secondi', croTituloGolsEmSegundos_other: '{n} gol in {s} secondi',
  croTituloVirada: 'La rimonta', croTituloResposta: 'La risposta',
  croTituloFimPor: 'Terminata per {o}',
};
