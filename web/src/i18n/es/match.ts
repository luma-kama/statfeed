// web/src/i18n/es/match.ts — Spanish translation of ../pt-BR/match.ts:
// the three match-detail views and their components. Sports-recap prose —
// not a literal translation — keeping the expository register in deliberate
// contrast with hud.ts's terse jargon (the per-surface vocabulary rule is
// stated in hud.ts's header).
export const match = {
  // shared.tsx — game vocabulary (EventName → human label), EXPOSITORY
  // register: terms spelled out as the game itself names them (mevDemolish,
  // mevOvertimeGoal below), in contrast with hud.ts's terse badge ("Demo" and a
  // short overtime label). Prefix `mev` (a name collision between domains).
  mevGoal: 'Gol', mevShot: 'Tiro', mevSave: 'Parada', mevEpicSave: 'Parada épica',
  mevSavior: 'Salvador', mevAssist: 'Asistencia', mevDemolish: 'Demolición', mevCrossbarHit: 'Travesaño',
  mevHatTrick: 'Hat-trick', mevAerialGoal: 'Gol aéreo', mevOvertimeGoal: 'Gol en la prórroga',
  mevPoolShot: 'Pool Shot', mevBicycleHit: 'Golpe de bicicleta', mevBicycleGoal: 'Gol de bicicleta',
  mevFlipReset: 'Flip reset', mevLongGoal: 'Gol de larga distancia', mevBackwardsGoal: 'Gol de espaldas',
  mevTurtleGoal: 'Gol de tortuga', mevPlaymaker: 'Armador', mevMVP: 'MVP', mevWin: 'Victoria',
  // Verbatim label from the game's own popup, identical across all 11 languages.
  mevCenterBall: 'CENTER BALL', mevClearBall: 'CLEAR BALL',

  // shared.tsx — pesoDoGol/origemDoGol (short prose reused across several views)
  pesoVitoria: 'Gol de la victoria.', pesoEmpata: 'Empata la partida.',
  pesoColoca: 'Pone al equipo {cor} en ventaja.', pesoAmplia: 'Amplía a {s}.', pesoDiminui: 'Reduce a {s}.',
  origemAssistencia: 'asistencia de {nome}', origemDesviou: 'desviado por {nome}', origemDesvio: 'desvío en el camino',
  origemIndividual: 'jugada individual',

  // team colors
  mTimeAzul: 'Azul', mTimeLaranja: 'Naranja', timeAzulMaiusc: 'AZUL', timeLaranjaMaiusc: 'NARANJA',

  // Transmissao.tsx / NoAr
  croNoAr: 'Al aire', croAntesDoSaque: 'Antes del saque',
  croAjudaPre: 'Usa ', verboReproduzir: 'Reproducir',
  croAjudaTexto: ' o haz clic en una jugada de la cinta para revivir la partida jugada a jugada.',
  croOtQuando: 'Prórroga · {clock} de prórroga', croRestantes: '{clock} restantes',
  subDemolido: 'Rival demolido — la Stats API no informa quién fue la víctima.',
  subTravessao: 'El balón dio en el travesaño y rebotó.',
  subFinalizacao: 'Tiro a puerta — parado o desviado.',
  croTimeGenerico: 'Equipo {cor}',
  unidadeKmh: 'km/h', unidadeMetros: 'metros', unidadeAltura: 'de altura',
  unidadePlacar: 'marcador', unidadePesoRs: 'peso SFS',

  // Scorebug.tsx
  croReprise: 'Repetición', croOtSuddenDeath: 'Prórroga · muerte súbita', croTempoNormal: 'Tiempo reglamentario',

  // TimelineTape.tsx
  croFitaTitulo: 'La cinta de la partida — cada marca es un evento grabado',
  croLances_one: '{n} jugada', croLances_other: '{n} jugadas',
  croProrrogacaoMaiusc: 'PRÓRROGA',

  // ReplayControls.tsx
  replayAnterior: '◀ Anterior', replayPausar: '❚❚ Pausar', replayReproduzir: '▶ Reproducir',
  replayProximo: 'Siguiente ▶', replayInicio: 'Inicio',
  replayDica: '← → paso a paso · espacio reproduce/pausa · clic en la cinta para buscar',

  // GoalBook.tsx
  croLivroGols: 'Libro de goles — {n}, con origen, física y peso',
  colRelogio: 'Reloj', colAutor: 'Autor', colOrigem: 'Origen', colDistancia: 'Distancia', colPesoRS: 'Peso SFS',
  notaPesoRsTexto: ' es la palanca real del Statfeed Score: un gol vale más si empata, desempata o llega al final. Tope 3,00.',

  // GoalLadder.tsx
  croEscadaTitulo: 'Escalera del marcador — ', croGolsTotal_one: '{n} gol', croGolsTotal_other: '{n} goles',

  // MatchAggregates.tsx
  croAgregadosTitulo: 'Totales de la partida',
  croBoostGasto: 'Impulso usado — solo mi equipo', croDoSaqueAoFim: 'del saque inicial al final',
  croViradaNotaPre: 'Remontada: estuvo ', croGolAtras_one: '{n} gol abajo', croGolAtras_other: '{n} goles abajo',
  aggBoostNotaPre: 'La Stats API ', aggBoostNotaBold: 'no envía el impulso del rival',
  aggBoostNotaPos: ' — por eso solo aparece mi equipo.',

  // MatchFlow.tsx
  croFluxoTitulo: 'Flujo de la partida — quién estuvo al frente, y qué hizo cada uno, en el mismo eje de tiempo',
  croEmpateEixo: 'empate', croVantagemL1: 'VENTAJA', croVantagemL2: 'DE MI EQUIPO',
  legendaAzul: 'Azul al frente', legendaLaranja: 'Naranja al frente', legendaTraveDemolicao: 'Travesaño / demolición',

  // MatchSheet.tsx
  croFichaTitulo: 'Ficha de la partida',

  // PlayerAnalysis.tsx
  croStatfeedScoreTitulo: 'Statfeed Score de la partida — nota de 0 a 10, neutral al resultado',
  croConversaoTitulo: 'Conversión — tiros que se convirtieron en gol',
  croNotaNeutraPre: 'La nota es ', croNotaNeutraBold: 'neutral al resultado',
  croNotaNeutraPos: ': mide el impacto por minuto, con un peso según la situación del marcador y el reloj.',
  croNotaExcecaoPre: ' Por eso ', croNotaExcecaoPos: ' puede ser el mejor en cancha en una partida que su equipo perdió.',
  croBarraLegenda: 'Barra clara = tiros, ámbar = goles. ',
  croGolsEmFinalizacoes: '{n} goles en {m} tiros',
  croAproveitamentoPartida: ' — {pct}% de efectividad en la partida.',

  // DossieKpis.tsx
  croPlacarFinal: 'Marcador final', croDecididoNaProrrogacao: 'decidido en la prórroga',
  croMeuStatfeedScore: 'Mi Statfeed Score', croPossePartida: 'Posesión de mi equipo',
  croPctAdversario: '{pct}% del rival', croGolsNaPartida: 'Goles en la partida',
  croEmClockDeRelogio: ' en {clock} de reloj', croGolMaisForte: 'Gol más fuerte', croGolMaisDistante: 'Gol más lejano',

  // Dossie.tsx
  croMapaToques: 'Mapa de toques — dónde tocó el balón cada uno',
  croDirbar: '↑ Ataque de mi equipo · ↓ Ataque del rival',

  // Cronica.tsx — header and prose
  croFormatoEquipes: '{n}v{n}',
  croMancheteOt: '{meu}–{dele}, en la prórroga.', croMancheteVirada: '{meu}–{dele}, de remontada.',
  croMancheteFolgada: '{meu}–{dele}, sin sobresaltos.', croManchetePadrao: '{meu}–{dele}.',
  croEsteve: 'Estuvo ', croE: ' y ', croTerminouComPre: 'terminó con ',
  croComHatTrick: ', con hat-trick de ', croUltimoSaiuDe: '. El último llegó de ',
  croComProrrogacao: ' con {clock} de prórroga', croAosClock: ' a los {clock}',
  croKmhMaisForte: 'km/h en el más fuerte', croElenco: 'El elenco', mStatfeedScoreLabel: 'Statfeed Score',

  // Cronica.tsx — play-by-play verbs (narration, simple past). Vivid,
  // not literal.
  verboGoal: 'marcó', verboShot: 'disparó', verboSave: 'atajó',
  verboEpicSave: 'hizo una parada épica', verboDemolish: 'demolió a un rival', verboCrossbarHit: 'sacudió el travesaño',

  // Cronica.tsx — player role in the cast
  papelDecisivoOt: 'Selló la victoria en la prórroga', papelMelhorPerdeu: 'El mejor en cancha — y aun así perdió',
  papelMelhor: 'El mejor en cancha', papelHatTrick: 'Hat-trick', papelMuralha: 'La muralla',
  papelGarcom: 'El armador', papelDiscreto: 'Noche discreta', papelCoadjuvante: 'Reparto secundario',

  // cronica-model.ts — act titles (the generator builds them from templates, not code)
  croTituloProrrogacao: 'La prórroga', croTituloSegundosFinais: 'Los segundos finales', croTituloSemGols: 'Sin goles',
  croTituloAbertura: 'Abriendo el marcador',
  croTituloGolsParaComecar_one: '{n} gol para empezar', croTituloGolsParaComecar_other: '{n} goles para empezar',
  croTituloViradaDecidiu: 'La remontada que selló todo', croTituloEmpate: 'El empate',
  croTituloGolsAteEmpate_one: '{n} gol hasta el empate', croTituloGolsAteEmpate_other: '{n} goles hasta el empate',
  croTituloGolsEmSegundos_one: '{n} gol en {s} segundos', croTituloGolsEmSegundos_other: '{n} goles en {s} segundos',
  croTituloVirada: 'La remontada', croTituloResposta: 'La respuesta',
  croTituloFimPor: 'Terminó por {o}',
};
