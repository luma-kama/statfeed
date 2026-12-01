// web/src/i18n/fr/hud.ts — French mirror of ../pt-BR/hud.ts (see ../en/hud.ts for the
// parity mechanism). Vocabulary follows a per-surface rule:
// this is the TERSE broadcast badge register. The French RL community has consecrated
// terms for save, demolition, aerial and overtime, used in expository text (match.ts),
// but on quick badges it keeps the English words the same way the community does live:
// "Save", "Demo". That split is deliberate and mirrored here (see notes per key below);
// match.ts carries the fully-French expository form for the same events.
export const hud = {
  // events (EVENT_META, events.ts) — labels used in moment cards,
  // rotating tables, goal badges, and the timeline tooltip.
  evGoal: 'But',
  evHatTrick: 'Triplé',
  evAerialGoal: 'Aérien',
  evLongGoal: 'Longue distance',
  evBackwardsGoal: 'Talonnade',
  evOvertimeGoal: 'Prolongation',
  evTurtleGoal: 'Tortue',
  evPoolShot: 'Pool Shot',
  evBicycleGoal: 'Retourné',
  evEpicSave: 'Save épique',
  evSavior: 'Sauveur',
  evPlaymaker: 'Passeur',
  evFlipReset: 'Flip Reset',
  evBicycleHit: 'Retourné',
  evMVP: 'MVP',
  evSave: 'Save',
  evDemolish: 'Démo',
  evCrossbarHit: 'Barre',
  traveOfensiva: 'Offensive',
  traveDefensiva: 'Défensive',
  // invariant across all 11 languages (RL statfeed label)
  evClearBall: 'CLEAR BALL',
  // invariant across all 11 languages (native in-game statfeed label, finding 1)
  evCenterBall: 'CENTER BALL',
  evShot: 'Tir',
  evAssist: 'Passe',
  evLowFive: 'Low Five',
  // ?view=score extract row label (KickoffWon). Best-effort, flagged for native review.
  evKickoffWon: '1er touché',

  // rotating tables (tables.ts, POOL) — expository register (not a badge), translated
  tblAssists: 'Passes',
  tblSaves: 'Arrêts',
  tblChutes: 'Tirs',
  tblDemos: 'Démos',
  tblBatidas: 'Chocs',
  tblSavesEpicos: 'Arrêts épiques',
  tblGolsAereos: 'Buts aériens',
  tblBicicletas: 'Retournés',
  tblBoostGasto: 'Boost utilisé',

  // player cards (PlayerCards.tsx)
  statAssist: 'Passe',
  statChutes: 'Tirs',
  statDemol: 'Démo.',
  demolido: 'Démoli',
  jaCruzouCaminho: 'a déjà croisé votre route',
  pontosLabel: 'Points',
  rlMvpLabel: 'RL MVP', // invariant across all 11 languages (RL/MVP are universal terms)
  statfeedScoreLabel: 'Statfeed Score',
  boostLabel: 'Boost',

  // timeline (TimelineBar.tsx)
  linhaDoTempo: 'Chronologie',
  timelineVazia: 'le match racontera son histoire ici…',
  otLabel: 'OT',
  // VIEW toggle (A3): combines two already-invariant terms — invariant
  // across all 11 languages.
  viewCenterClearLabel: 'CENTER/CLEAR',

  // moment board (MomentBoard.tsx)
  assistMin: 'passe',
  posseDeBola: 'Possession de balle',
  bolaMin: 'balle',
  momentoContagem: '{rotulo} n°{n} du match',
  momentoTop: '(TOP {rank})',

  // goal screen (GoalReplay.tsx)
  chuteLabel: 'tir',
  cartaAltura: 'Hauteur',
  cartaDistancia: 'Dist.',
  cartaEntradaLabel: 'Entrée',
  cartaNaPartida: 'Dans le match',
  cartaGolGenerico: 'But',
  cartaCelulaVirada: 'RETOURNEMENT',
  cartaCelulaBotouNaFrente: 'AVANTAGE',
  cartaCelulaEmpatou: 'ÉGALISATION',
  cartaCelulaNoEstouro: 'DERNIÈRE SEC.',
  cartaFaixaVirada: 'BUT DU RETOURNEMENT',
  cartaFaixaBotouNaFrente: "BUT DE L'AVANTAGE",
  cartaFaixaEmpatou: "BUT DE L'ÉGALISATION",
  cartaFaixaNoEstouro: 'BUT À LA DERNIÈRE SECONDE',
  cartaFaixaClutch: 'BUT CLUTCH',
  cartaFaixaOvertime: 'BUT EN PROLONGATION',
  cartaLinha2Carreira: 'de la carrière',
  cartaLinha2Partida: 'du match',
  // NOT actually read for 'fr' (goalCard.ts#ordinalDaCarreira uses a real
  // Intl.PluralRules ordinal suffix: 1er/2e/3e/…) — kept for dictionary parity.
  cartaOrdinalGenerico: '{n}e',

  // MOMENT chip on the goal screen — flagged for native
  // review (5 new keys; `evOvertimeGoal`/`evHatTrick` reused).
  momentoVirada: 'BUT DU COMEBACK',
  momentoBotouNaFrente: "PREND L'AVANTAGE",
  momentoEmpatou: 'ÉGALISE',
  momentoNoEstouro: 'DERNIÈRE SECONDE',
  momentoClutch: 'CLUTCH', // invariant across all 11 languages

  // live dashboards (Dashboard.tsx)
  dashboardLabel: 'Tableau de bord',
  progressoRecorde: 'Progression vers le record',
  partidaAtual: 'match actuel',
  semRecordesAindaJogueAPrimeira: "aucun record pour l'instant — jouez votre premier match",
  semLancesAinda: "pas encore d'action",

  // OBS overlay (Overlay.tsx)
  sessaoLabel: 'Session',
  seguidaSing: 'de suite',
  seguidaPlural: 'de suite',
  poweredBy: 'powered by',

  // Hud.tsx — between-match screens (idle/free play/intro/postgame) + live
  ariaPartidaNumero: 'Match numéro {n}',
  partidaNumeroLabel: 'Match n°',
  qualJogadorVoce: 'Quel joueur êtes-vous ?',
  // Hud.tsx#OwnerQuestion — "is this profile also you?" (between matches only; dono-multiperfil T3)
  ownerAskOne: 'Ce profil est-il aussi le vôtre ?',
  ownerAskMany: 'Lequel de ceux-ci est le vôtre ?',
  ownerMine: 'C\'est le mien',
  ownerNotMe: 'Ce n\'est pas moi',
  ownerNoneOfThese: 'Aucun de ceux-ci',
  ownerNoOtherAccount: 'Je n\'ai pas d\'autre compte',
  ownerNotNow: 'Pas maintenant',
  ownerPortalLine: 'Profils à confirmer : Paramètres › Vos profils',
  ownerConfirmedUndo: '{name} est maintenant votre profil. Pour annuler : Paramètres › Vos profils',
  ownerMatchesOne: '{n} partie',
  ownerMatchesMany: '{n} parties',
  ownerErrFailed: 'Ça n\'a pas marché. Réessayez.',
  ownerErrPortal: 'Ce profil a déjà joué avec l\'un des vôtres : confirmez-le dans Paramètres › Vos profils.',
  tiltAviso: '{n} défaites de suite — respire',
  pausaLabel: 'Pause',
  timeAzul: 'Bleu',
  timeLaranja: 'Orange',
  sessaoAtualLabel: 'Session actuelle',
  saldoLabel: 'différentiel',
  mvpLabel: 'MVP',
  vitoriaLabel_one: 'victoire',
  vitoriaLabel_other: 'victoires',
  derrotaLabel_one: 'défaite',
  derrotaLabel_other: 'défaites',
  logoTagline: 'la diffusion de vos matchs',
  statusConectado: "connecté — en attente d'un match",
  portalLinkLabel: 'Portail',
  treinoStatusPill: 'entraînement libre — ne compte pas comme un match',
  treinoLivreKicker: 'Entraînement libre',
  ultimoGolKmh: 'dernier but · km/h',
  melhorTreinoKmh: "meilleur en entraînement · km/h",
  golNoTreino_one: "but à l'entraînement",
  golNoTreino_other: "buts à l'entraînement",
  golMaisForteCarreira: 'but le plus puissant de la carrière :',
  recordeBatidoHoje_one: "Record battu aujourd'hui",
  recordeBatidoHoje_other: "Records battus aujourd'hui",
  proximasMetas: 'Prochains objectifs',
  formaLabel: 'Forme',
  vdCurto: 'V–D',
  winPercentLabel: 'Win%',
  statfeedScoreMed: 'Statfeed Score moy.',
  ultimasLabel: 'dernières',
  recordePessoal: 'Record personnel',
  sequenciaLabel: 'Série',
  sequenciaCarreiraLabel: 'Série de carrière',
  partidaEncontrada: 'Match trouvé',
  vsLabel: 'VS',
  xContra: '{n}x contre',
  xNoSeuTime: '{n}x dans votre équipe',
  xEncontros: '{n}x',
  voceLabel: 'vous',
  fimDeJogo: 'Fin de partie',
  mapaDeToques: 'Carte des touches',
  sessaoDoisPontos: 'Session :',
  sessaoTitulo: 'Session',
  desdeSufixo: ' · il y a {e}',

  // kickoff widget (E10, kickoff.ts) — recaps the kickoff that just
  // happened; kickoffGolContagem counts BOTH teams (goals in the MATCH so
  // far), unlike GoalReplay.tsx's own match-goal stat cell (just the scorer's own goals)
  kickoffLabel: "Coup d'envoi",
  kickoffGolContagem: '{n}e du match',

  // waiting-screen targets (goals.ts)
  facaLabel: 'atteignez {n}',
  partidaNumeroMeta: 'MATCH N° {n}',
  proximaPartidaJa: "c'est la prochaine !",
  emNJogos: 'dans {n} matchs',

  // format.ts — arena environment (arena name NEVER translates) + reunion storyline.
  // NOTE: the weather-variant names (envNight/envStormy/etc.) are the game's OWN
  // labels on the map-select screen — the values below are the best translation
  // using French weather vocabulary, but weren't checked against the real French
  // RL client. Flagged: needs native/in-game review.
  envNight: 'Nuit',
  envRainy: 'Pluvieux',
  envStormy: 'Orageux',
  envSnowy: 'Neigeux',
  envDusk: 'Crépuscule',
  envDawn: 'Aube',
  envDay: 'Jour',
  envFoggy: 'Brumeux',
  agoraLabel: 'maintenant',
  reencontroAmigo: 'Allié',
  reencontroAdversario: 'Adversaire',

  // HudWindow.label and PersonalBest.label are born ready-made on
  // the server (server/src/stats.ts); the id is stable, the text is translated here.
  janelaHoje: "Aujourd'hui",
  janelaSemana: '7 jours',
  janelaMes: '30 jours',
  janelaSempre: 'Toujours',
  recordeGoals: 'Plus de buts dans un match',
  recordeAssists: 'Plus de passes décisives',
  recordeSaves: "Plus d'arrêts",
  recordeDemos: 'Plus de démolitions',
  recordeScore: 'Meilleur score',
  recordeRating: 'Meilleure note',
  recordeRout: 'Plus grande déroute',
  recordeOvertime: 'Plus longue prolongation',
  recordeGoalSpeed: 'But le plus puissant',
  recordeWinStreak: 'Série de victoires',
  recordeKickoffsWon: "Plus de coups d'envoi gagnés dans un match",
  // "Carried and lost" badge: a high score in a loss is the respect
  // the scoreboard denies — its own record, distinct from "recordeRating".
  recordeRatingLoss: 'Meilleure note en défaite',

  // PersonalBest.display is born formatted on the server; recordDisplay
  // (web/src/records.ts) rebuilds it by id + value, these are the units.
  recordeUnidadeGols_one: '{n} but', recordeUnidadeGols_other: '{n} buts',
  recordeUnidadeAssists_one: '{n} passe décisive', recordeUnidadeAssists_other: '{n} passes décisives',
  recordeUnidadeSaves_one: '{n} arrêt', recordeUnidadeSaves_other: '{n} arrêts',
  recordeUnidadeDemos_one: '{n} démo', recordeUnidadeDemos_other: '{n} démos',
  recordeUnidadeShots_one: '{n} tir', recordeUnidadeShots_other: '{n} tirs',
  recordeUnidadeVitorias_one: '{n} victoire', recordeUnidadeVitorias_other: '{n} victoires',
  recordeUnidadeKickoffs_one: "{n} coup d'envoi", recordeUnidadeKickoffs_other: "{n} coups d'envoi",
  recordeUnidadeSaldo: '+{n} de différentiel',

  // vitrine mode (S8): marked fake-data badge (SKINS.md rule 8).
  vitrineExemploLabel: 'Exemple',
  seloAoVivo: 'En direct',
  seloAtraso: 'En différé',
  seloReprise: 'Rediffusion',

  // Simulated Tournament (T3, internal backlog item for the simulated tournament).
  torneioSeloSimulado: 'Scénario simulé',
  torneioLabel: 'Tournoi simulé',
  torneioRodadaR1: 'Tour 1',
  torneioRodadaR2: 'Tour 2',
  torneioRodadaQF: 'Quarts de finale',
  torneioRodadaSF: 'Demi-finale',
  torneioRodadaF: 'Finale',
  torneioSegundaChance: 'Seconde chance',
  torneioMd3Label: 'MD3',
  torneioSerieLabel: 'Série',
  torneioJogoDaSerie: 'Match {n}',
  torneioCampeaoLabel: 'Champion',
  torneioEliminadoLabel: 'Éliminé',
  torneioAbandonouLabel: 'Abandonné',
  torneioAvancouLabel: 'Qualifié',
  torneioCaminhoTitulo: 'Chemin vers le titre',
  torneioAdversarioNaFinal: 'Adversaire en finale',
  torneioJogosContagem_one: '{n} match',
  torneioJogosContagem_other: '{n} matchs',

  // HUD preset editor (E6)
  editorTitulo: 'Éditeur de HUD',
  editorAbaEspera: 'Attente',
  editorAbaPosJogo: 'Après-match',
  editorCatalogoTitulo: 'Catalogue de widgets',
  editorAbrirCatalogo: 'Ajouter un widget',
  editorCriarDoZero: 'Partir de zéro',
  editorPresetsCurados: 'Préréglages',
  // Curated-preset sidebar labels (DISPLAY only — see arrangement.ts#CURATED_PRESET_LABEL_KEY).
  editorPresetOficial: 'Officiel',
  editorPresetCompacto: 'Compact',
  editorPresetEssencial: "L'essentiel",
  editorLigado: 'Activé',
  editorDesligado: 'Désactivé',
  editorObrigatorioNota: 'toujours visible',
  editorImpossivelTitulo: 'Hors de la Stats API',
  editorImpossivelTexto: "MMR, minicarte et position continue n'existent pas dans la Stats API — ils n'apparaîtront pas ici.",
  editorRankDigitado: 'Le rang est saisi par vous — la Stats API ne le fournit pas.',
  editorEscalaLabel: 'Taille',
  editorEscalaCompacto: 'Compact',
  editorEscalaNormal: 'Normal',
  editorEscalaGrande: 'Grand',
  editorOpacidadeLabel: 'Opacité',
  editorOpacidadeNormal: 'Normale',
  editorOpacidadeRecuado: 'Atténuée',
  editorColunaLabel: 'Colonne {n}',
  editorCalmoAoVivo: 'Calme en direct',
  editorCalmoAoVivoDesc: "Gèle l'animation d'entrée pendant l'action",
  editorOlhoDeLonge: 'Vue éloignée',
  editorNomePresetPlaceholder: 'Nom du préréglage',
  editorSalvar: 'Enregistrer',
  editorSalvarComoNovo: 'Enregistrer comme nouveau',
  editorSalvo: 'Enregistré',
  editorErroSalvar: "Impossible d'enregistrer — réessayez",
  editorExcluir: 'Supprimer',
  editorVoltarAoHud: 'Retour au HUD',
  editorSemPartidaAviso: "Encore aucun match réel — scène d'exemple affichée",
  editorCarregando: 'Chargement…',
  editorPesoHeroi: 'Héros',
  editorPesoPainel: 'Panneau',
  editorPesoFaixa: 'Bande',
  editorPesoPill: 'Pastille',
  editorFechar: 'Fermer',

  // "How long ago" — see pt-BR/hud.ts for the design note. "mois" is
  // invariable (same word for one/other).
  relativoHoje: "aujourd'hui",
  relativoOntem: 'hier',
  relativoWrapper: 'il y a {frase}',
  relativoDias_one: '{n} jour',
  relativoDias_other: '{n} jours',
  relativoSemanas_one: '{n} semaine',
  relativoSemanas_other: '{n} semaines',
  relativoMeses_one: '{n} mois',
  relativoMeses_other: '{n} mois',
  relativoAnos_one: '{n} an',
  relativoAnos_other: '{n} ans',
  relativoAnosEMeses: '{anos} et {meses}',

  // podio-v2 ("Capa do jogo"): own section at the END
  // of the object, prefix podio* (placar-v2's own session uses placar*).
  podioRecordeIgualado: 'A égalé le record',
  podioMvpDaCarreira: 'MVP de la carrière',
  // placar v2 (revamp-v2, live scoreboard empty state) — see pt-BR/hud.ts.
  placarPrimeiraPartida: 'Premier match',
};
