// web/src/i18n/fr/match.ts — French mirror of ../pt-BR/match.ts. Not a literal
// translation: the Cronica templates read as match-recap prose (papier sportif), not
// machine-translated Portuguese — matching the editorial bar set by en/match.ts.
//
// GENDER NOTE (native review flag): the app never carries player gender, so every
// narration verb/epithet below was deliberately built to avoid French gender agreement
// — avoir-auxiliary compound tenses (the "has scored" / "has finished" forms) instead of
// the be-auxiliary ones or bare adjectives (the "was trailing" form, which agrees in gender),
// and epithets phrased as invariant noun phrases ("Le meilleur sur le terrain") rather than
// agreement-sensitive clauses. This is a systemic choice, not a per-key one — flagging once here.
export const match = {
  // shared.tsx — game vocabulary (EventName → human label), EXPOSITORY register:
  // spelled-out form (the full names of demolition and overtime goal), never the HUD's terse
  // badge ("Demo", "OT"). The per-surface vocabulary rule is stated in hud.ts's header.
  mevGoal: 'But', mevShot: 'Tir', mevSave: 'Arrêt', mevEpicSave: 'Arrêt épique',
  mevSavior: 'Sauveur', mevAssist: 'Passe décisive', mevDemolish: 'Démolition', mevCrossbarHit: 'Barre transversale',
  mevHatTrick: 'Triplé', mevAerialGoal: 'But aérien', mevOvertimeGoal: 'But en prolongation',
  mevPoolShot: 'Pool Shot', mevBicycleHit: 'Retourné', mevBicycleGoal: 'But en retourné',
  mevFlipReset: 'Flip Reset', mevLongGoal: 'But de loin', mevBackwardsGoal: 'But en talonnade',
  mevTurtleGoal: 'But en tortue', mevPlaymaker: 'Passeur', mevMVP: 'MVP', mevWin: 'Victoire',
  // Verbatim label from the game's own popup, identical across all 11 languages.
  mevCenterBall: 'CENTER BALL', mevClearBall: 'CLEAR BALL',

  // shared.tsx — pesoDoGol/origemDoGol (short prose reused across several views)
  pesoVitoria: 'But de la victoire.', pesoEmpata: 'Égalise le match.',
  pesoColoca: "Met l'équipe {cor} devant.", pesoAmplia: 'Porte le score à {s}.', pesoDiminui: "Réduit l'écart à {s}.",
  origemAssistencia: 'passe décisive de {nome}', origemDesviou: 'dévié par {nome}', origemDesvio: 'déviation au passage',
  origemIndividual: 'action individuelle',

  // team colors — reused in Scorebug/MatchAggregates/MatchFlow/shared.
  mTimeAzul: 'Bleu', mTimeLaranja: 'Orange', timeAzulMaiusc: 'BLEU', timeLaranjaMaiusc: 'ORANGE',

  // Transmissao.tsx / NoAr
  croNoAr: "À l'antenne", croAntesDoSaque: "Avant le coup d'envoi",
  croAjudaPre: 'Utilisez ', verboReproduzir: 'Lire',
  croAjudaTexto: ' ou cliquez sur une action de la bande pour revivre le match action par action.',
  croOtQuando: 'Prolongation · {clock} de prolongation', croRestantes: '{clock} restantes',
  subDemolido: "Adversaire démoli — la Stats API n'indique pas la victime.",
  subTravessao: 'La balle a heurté la barre transversale et est repartie.',
  subFinalizacao: 'Tir cadré — arrêté ou à côté.',
  croTimeGenerico: 'Équipe {cor}',
  unidadeKmh: 'km/h', unidadeMetros: 'mètres', unidadeAltura: 'de hauteur',
  unidadePlacar: 'score', unidadePesoRs: 'poids SFS',

  // Scorebug.tsx
  croReprise: 'Reprise', croOtSuddenDeath: 'Prolongation · mort subite', croTempoNormal: 'Temps réglementaire',

  // TimelineTape.tsx
  croFitaTitulo: 'La bande du match — chaque repère est un événement enregistré',
  croLances_one: '{n} action', croLances_other: '{n} actions',
  croProrrogacaoMaiusc: 'PROLONGATION',

  // ReplayControls.tsx
  replayAnterior: '◀ Précédent', replayPausar: '❚❚ Pause', replayReproduzir: '▶ Lire',
  replayProximo: 'Suivant ▶', replayInicio: 'Début',
  replayDica: '← → étape par étape · espace pour lire/pause · cliquez sur la bande pour naviguer',

  // GoalBook.tsx
  croLivroGols: 'Le livre des buts — {n}, avec origine, physique et poids',
  colRelogio: 'Horloge', colAutor: 'Buteur', colOrigem: 'Origine', colDistancia: 'Distance', colPesoRS: 'Poids SFS',
  notaPesoRsTexto: " est le vrai levier du Statfeed Score : un but vaut plus s'il égalise, fait la différence ou survient en fin de match. Plafonné à 3,00.",

  // GoalLadder.tsx
  croEscadaTitulo: "L'échelle du score — ", croGolsTotal_one: '{n} but', croGolsTotal_other: '{n} buts',

  // MatchAggregates.tsx
  croAgregadosTitulo: 'Totaux du match',
  croBoostGasto: 'Boost utilisé — mon équipe uniquement', croDoSaqueAoFim: "du coup d'envoi au coup de sifflet final",
  croViradaNotaPre: 'Retournement : accusait ', croGolAtras_one: '{n} but de retard', croGolAtras_other: '{n} buts de retard',
  aggBoostNotaPre: 'La Stats API ', aggBoostNotaBold: "n'envoie pas le boost de l'adversaire",
  aggBoostNotaPos: ' — c\'est pourquoi seule mon équipe apparaît ici.',

  // MatchFlow.tsx
  croFluxoTitulo: 'Le déroulé du match — qui menait, et ce que chacun a fait, sur le même axe temporel',
  croEmpateEixo: 'égalité', croVantagemL1: 'AVANTAGE', croVantagemL2: 'DE MON ÉQUIPE',
  legendaAzul: 'Bleu devant', legendaLaranja: 'Orange devant', legendaTraveDemolicao: 'Barre / démolition',

  // MatchSheet.tsx
  croFichaTitulo: 'Fiche du match',

  // PlayerAnalysis.tsx
  croStatfeedScoreTitulo: 'Statfeed Score du match — note de 0 à 10, indépendante du résultat',
  croConversaoTitulo: 'Conversion — tirs transformés en but',
  croNotaNeutraPre: 'La note est ', croNotaNeutraBold: 'indépendante du résultat',
  croNotaNeutraPos: " : elle mesure l'impact par minute, pondéré par la situation au score et au chronomètre.",
  croNotaExcecaoPre: " C'est pourquoi ", croNotaExcecaoPos: " peut être le meilleur sur le terrain d'un match que son équipe a perdu.",
  croBarraLegenda: 'Barre claire = tirs, ambre = buts. ',
  croGolsEmFinalizacoes: '{n} buts en {m} tirs',
  croAproveitamentoPartida: ' — {pct}% de réussite dans le match.',

  // DossieKpis.tsx
  croPlacarFinal: 'Score final', croDecididoNaProrrogacao: 'décidé en prolongation',
  croMeuStatfeedScore: 'Mon Statfeed Score', croPossePartida: 'Possession de mon équipe',
  croPctAdversario: "{pct}% pour l'adversaire", croGolsNaPartida: 'Buts dans le match',
  // leading space: concatenates after croGolsTotal ("3 buts en 5:00…") — a review finding
  croEmClockDeRelogio: ' en {clock} de jeu', croGolMaisForte: 'But le plus puissant', croGolMaisDistante: 'But le plus loin',

  // Dossie.tsx
  croMapaToques: 'Carte des touches — où chacun a touché la balle',
  croDirbar: "↑ Attaque de mon équipe · ↓ Attaque de l'adversaire",

  // Cronica.tsx — header and prose
  croFormatoEquipes: '{n}v{n}',
  croMancheteOt: '{meu}–{dele}, en prolongation.', croMancheteVirada: '{meu}–{dele}, après un retournement.',
  croMancheteFolgada: '{meu}–{dele}, sans trembler.', croManchetePadrao: '{meu}–{dele}.',
  croEsteve: 'Accusait ', croE: ' et ', croTerminouComPre: 'a terminé avec ',
  croComHatTrick: ', avec un triplé de ', croUltimoSaiuDe: '. Le dernier but est venu de ',
  croComProrrogacao: ', à {clock} de la prolongation', croAosClock: ' à {clock}',
  croKmhMaisForte: 'km/h sur le tir le plus puissant', croElenco: 'Le Casting', mStatfeedScoreLabel: 'Statfeed Score',

  // Cronica.tsx — play-by-play verbs (narration). Tenses with the "avoir" auxiliary
  // (gender-invariant) on purpose — see the gender note at the top of the file.
  verboGoal: 'a marqué', verboShot: 'a tiré', verboSave: 'a arrêté',
  verboEpicSave: 'a réalisé un arrêt épique', verboDemolish: 'a démoli un adversaire', verboCrossbarHit: 'a fait trembler la barre transversale',

  // Cronica.tsx — player role in the cast
  papelDecisivoOt: 'A conclu en prolongation', papelMelhorPerdeu: 'Le meilleur sur le terrain — mais son équipe a perdu',
  papelMelhor: 'Le meilleur sur le terrain', papelHatTrick: 'Triplé', papelMuralha: 'Le Mur',
  papelGarcom: 'Le Serveur', papelDiscreto: 'Soirée tranquille', papelCoadjuvante: 'Second rôle',

  // cronica-model.ts — act titles. French-style capitalization (only the
  // first word + proper nouns) — English Title Case doesn't exist in French
  // headlines, so this does NOT mirror en/match.ts letter for letter here.
  croTituloProrrogacao: 'La prolongation', croTituloSegundosFinais: 'Les dernières secondes', croTituloSemGols: 'Sans but',
  croTituloAbertura: "L'ouverture du score",
  croTituloGolsParaComecar_one: '{n} but pour ouvrir le score', croTituloGolsParaComecar_other: '{n} buts pour ouvrir le score',
  croTituloViradaDecidiu: 'Le retournement décisif', croTituloEmpate: "L'égalisation",
  croTituloGolsAteEmpate_one: '{n} but pour égaliser', croTituloGolsAteEmpate_other: '{n} buts pour égaliser',
  croTituloGolsEmSegundos_one: '{n} but en {s} secondes', croTituloGolsEmSegundos_other: '{n} buts en {s} secondes',
  croTituloVirada: 'Le retournement', croTituloResposta: 'La réplique',
  croTituloFimPor: 'Terminé par {o}',
};
