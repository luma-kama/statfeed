// web/src/i18n/pt-BR/match.ts — match-detail keys: Transmissao,
// Dossie, Cronica, and their components.
export const match = {
  // shared.tsx — game vocabulary (EventName → human label). `mev` prefix
  // (match event vocabulary): its own namespace, a review finding — the HUD
  // (hud.ts) has its OWN ev* with deliberately different text (terse badge
  // "Save"/"Demo" vs. this file's spelled-out prose names for those two events;
  // a per-surface vocabulary rule). The same key in
  // two domains collided silently in the aggregator's spread.
  mevGoal: 'Gol', mevShot: 'Finalização', mevSave: 'Defesa', mevEpicSave: 'Defesa épica',
  mevSavior: 'Salvador', mevAssist: 'Assistência', mevDemolish: 'Demolição', mevCrossbarHit: 'Na trave',
  mevHatTrick: 'Hat-trick', mevAerialGoal: 'Gol aéreo', mevOvertimeGoal: 'Gol na prorrogação',
  mevPoolShot: 'Pool shot', mevBicycleHit: 'Bicicleta', mevBicycleGoal: 'Gol de bicicleta',
  mevFlipReset: 'Flip reset', mevLongGoal: 'Gol de longe', mevBackwardsGoal: 'Gol de costas',
  mevTurtleGoal: 'Gol de tartaruga', mevPlaymaker: 'Armador', mevMVP: 'MVP', mevWin: 'Vitória',
  // Verbatim label from the game's own popup,
  // identical across all 11 languages — same treatment as MVP (a decision on
  // CLEAR/CENTER vocabulary, English vs. Portuguese).
  mevCenterBall: 'CENTER BALL', mevClearBall: 'CLEAR BALL',

  // shared.tsx — pesoDoGol/origemDoGol (short prose reused across several views)
  pesoVitoria: 'Gol da vitória.', pesoEmpata: 'Empata a partida.',
  pesoColoca: 'Coloca o time {cor} à frente.', pesoAmplia: 'Amplia para {s}.', pesoDiminui: 'Diminui para {s}.',
  origemAssistencia: 'assistência de {nome}', origemDesviou: 'desviou em {nome}', origemDesvio: 'desvio no caminho',
  origemIndividual: 'jogada individual',

  // team colors — reused in Scorebug/MatchAggregates/MatchFlow/shared.
  // mTime* was also renamed (same mev* collision); Maiusc didn't collide (stays).
  mTimeAzul: 'Azul', mTimeLaranja: 'Laranja', timeAzulMaiusc: 'AZUL', timeLaranjaMaiusc: 'LARANJA',

  // Transmissao.tsx / NoAr
  croNoAr: 'No ar', croAntesDoSaque: 'Antes do saque',
  croAjudaPre: 'Use ', verboReproduzir: 'Reproduzir',
  croAjudaTexto: ' ou clique num lance da fita para reviver a partida momento a momento.',
  croOtQuando: 'Prorrogação · {clock} de prorrogação', croRestantes: '{clock} restantes',
  subDemolido: 'Adversário demolido — a Stats API não informa a vítima.',
  subTravessao: 'A bola bateu no travessão e voltou.',
  subFinalizacao: 'Finalização no gol — defendida ou para fora.',
  croTimeGenerico: 'Time {cor}',
  unidadeKmh: 'km/h', unidadeMetros: 'metros', unidadeAltura: 'de altura',
  unidadePlacar: 'placar', unidadePesoRs: 'peso SFS',

  // Scorebug.tsx
  croReprise: 'Reprise', croOtSuddenDeath: 'Prorrogação · morte súbita', croTempoNormal: 'Tempo normal',

  // TimelineTape.tsx
  croFitaTitulo: 'A fita da partida — cada marca é um evento gravado',
  croLances_one: '{n} lance', croLances_other: '{n} lances',
  croProrrogacaoMaiusc: 'PRORROGAÇÃO',

  // ReplayControls.tsx
  replayAnterior: '◀ Anterior', replayPausar: '❚❚ Pausar', replayReproduzir: '▶ Reproduzir',
  replayProximo: 'Próximo ▶', replayInicio: 'Início',
  replayDica: '← → passo a passo · espaço reproduz · clique na fita para buscar',

  // GoalBook.tsx
  croLivroGols: 'Livro dos gols — {n}, com origem, física e peso',
  colRelogio: 'Relógio', colAutor: 'Autor', colOrigem: 'Origem', colDistancia: 'Distância', colPesoRS: 'Peso SFS',
  notaPesoRsTexto: ' é a alavanca real do Statfeed Score: um gol vale mais se empata, desempata ou sai no fim. Teto 3,00.',

  // GoalLadder.tsx
  croEscadaTitulo: 'Escada do placar — ', croGolsTotal_one: '{n} gol', croGolsTotal_other: '{n} gols',

  // MatchAggregates.tsx
  croAgregadosTitulo: 'Agregados da partida',
  croBoostGasto: 'Boost gasto — só o meu time', croDoSaqueAoFim: 'do saque ao fim',
  croViradaNotaPre: 'Virada: esteve ', croGolAtras_one: '{n} gol atrás', croGolAtras_other: '{n} gols atrás',
  aggBoostNotaPre: 'A Stats API ', aggBoostNotaBold: 'não envia boost do adversário',
  aggBoostNotaPos: ' — por isso só o meu time aparece.',

  // MatchFlow.tsx
  croFluxoTitulo: 'Fluxo da partida — quem esteve à frente, e o que cada um fez, no mesmo eixo de tempo',
  croEmpateEixo: 'empate', croVantagemL1: 'VANTAGEM', croVantagemL2: 'DO MEU TIME',
  legendaAzul: 'Azul à frente', legendaLaranja: 'Laranja à frente', legendaTraveDemolicao: 'Trave / demolição',

  // MatchSheet.tsx
  croFichaTitulo: 'Ficha da partida',

  // PlayerAnalysis.tsx
  croStatfeedScoreTitulo: 'Statfeed Score da partida — nota 0 a 10, neutra ao resultado',
  croConversaoTitulo: 'Conversão — finalizações que viraram gol',
  croNotaNeutraPre: 'A nota é ', croNotaNeutraBold: 'neutra ao resultado',
  croNotaNeutraPos: ': mede impacto por minuto, com peso por situação de placar e relógio.',
  croNotaExcecaoPre: ' Por isso ', croNotaExcecaoPos: ' pode ser o melhor em campo de uma partida que o time dele perdeu.',
  croBarraLegenda: 'Barra clara = finalizações, âmbar = gols. ',
  croGolsEmFinalizacoes: '{n} gols em {m} finalizações',
  croAproveitamentoPartida: ' — {pct}% de aproveitamento na partida.',

  // DossieKpis.tsx
  croPlacarFinal: 'Placar final', croDecididoNaProrrogacao: 'decidido na prorrogação',
  croMeuStatfeedScore: 'Meu Statfeed Score', croPossePartida: 'Posse do meu time',
  croPctAdversario: '{pct}% do adversário', croGolsNaPartida: 'Gols na partida',
  // leading space: concatenates after croGolsTotal ("3 gols em 5:00…") — a review finding
  croEmClockDeRelogio: ' em {clock} de relógio', croGolMaisForte: 'Gol mais forte', croGolMaisDistante: 'Gol mais distante',

  // Dossie.tsx
  croMapaToques: 'Mapa de toques — onde cada um tocou na bola',
  croDirbar: '↑ Ataque do meu time · ↓ Ataque do adversário',

  // Cronica.tsx — header and prose
  croFormatoEquipes: '{n} contra {n}',
  croMancheteOt: '{meu} a {dele}, na prorrogação.', croMancheteVirada: '{meu} a {dele}, de virada.',
  croMancheteFolgada: '{meu} a {dele}, sem sustos.', croManchetePadrao: '{meu} a {dele}.',
  croEsteve: 'Esteve ', croE: ' e ', croTerminouComPre: 'terminou com ',
  croComHatTrick: ', com hat-trick de ', croUltimoSaiuDe: '. O último saiu de ',
  croComProrrogacao: ' com {clock} de prorrogação', croAosClock: ' aos {clock}',
  croKmhMaisForte: 'km/h no mais forte', croElenco: 'O elenco', mStatfeedScoreLabel: 'Statfeed Score',

  // Cronica.tsx — play-by-play verbs (narration, simple past)
  verboGoal: 'marcou', verboShot: 'finalizou', verboSave: 'defendeu',
  verboEpicSave: 'fez uma defesa épica', verboDemolish: 'demoliu um adversário', verboCrossbarHit: 'acertou o travessão',

  // Cronica.tsx — player role in the cast
  papelDecisivoOt: 'Decidiu na prorrogação', papelMelhorPerdeu: 'O melhor em campo — e perdeu',
  papelMelhor: 'O melhor em campo', papelHatTrick: 'Hat-trick', papelMuralha: 'A muralha',
  papelGarcom: 'O garçom', papelDiscreto: 'O mais discreto', papelCoadjuvante: 'Coadjuvante',

  // cronica-model.ts — act titles (the generator builds them from templates, not code)
  croTituloProrrogacao: 'A prorrogação', croTituloSegundosFinais: 'Os segundos finais', croTituloSemGols: 'Sem gols',
  croTituloAbertura: 'A abertura do placar',
  croTituloGolsParaComecar_one: '{n} gol para começar', croTituloGolsParaComecar_other: '{n} gols para começar',
  croTituloViradaDecidiu: 'A virada que decidiu', croTituloEmpate: 'O empate',
  croTituloGolsAteEmpate_one: '{n} gol até o empate', croTituloGolsAteEmpate_other: '{n} gols até o empate',
  croTituloGolsEmSegundos_one: '{n} gol em {s} segundos', croTituloGolsEmSegundos_other: '{n} gols em {s} segundos',
  croTituloVirada: 'A virada', croTituloResposta: 'A resposta',
  // Title of the final act when the match ends in a W.O. (badge, the
  // count doesn't change). {o} receives the already-translated label (t('walkover')).
  croTituloFimPor: 'Fim por {o}',
};
