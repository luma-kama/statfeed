// web/src/i18n/fr/portal.ts — French mirror of ../pt-BR/portal.ts (see ../en/portal.ts
// for the parity mechanism). pt-BR is the source of intent; en is the register
// reference (post-editorial pass). Vocabulary: "match(s)" for partida (not "partie"),
// "But" for gol and the localized save term for defesa — the French Rocket League
// community's own terms, not literal dictionary translations.
export const portal = {
  partidas: 'Matchs', configuracoes: 'Paramètres', idioma: 'Langue',
  idiomaInterface: "Langue de l'interface",
  idiomaAjuda: "S'applique au portail, au HUD et à l'overlay.",
  vitoria: 'Victoire', derrota: 'Défaite', prorrogacao: 'Prolongation',
  letraVitoria: 'V', letraDerrota: 'D',
  gols: 'Buts', assistencias: 'Passes décisives', defesas: 'Arrêts',
  finalizacoes: 'Tirs', demolicoes: 'Démolitions', toques: 'Touches',
  posse: 'Possession de balle', jogador: 'Joueur', duracao: 'Durée',
  melhorGol: 'Meilleur but', placar: 'Score', arena: 'Arène', quando: 'Quand',
  salvo: 'Enregistré.', erroSalvar: "Erreur lors de l'enregistrement — le serveur est-il actif ?",

  // navigation / global chrome
  carregando: 'Chargement…', erro: 'Erreur', erroPrefixo: 'Erreur : ',
  navDashboard: 'Tableau de bord', navTemporadas: 'Saisons', navComparar: 'Comparer',
  navJogadores: 'Joueurs', navRecordes: 'Records', navRank: 'Rang compétitif',
  navMensal: 'Rapport mensuel', navHud: 'HUD en direct',
  ariaTrocarDashboard: 'Changer de tableau de bord', ariaTrocarLeitura: 'Changer la vue du match',
  ariaPeriodo: 'Période', ariaArena: 'Arène',
  voltarPartidas: '← Matchs', voltar: '← Retour',
  naoEncontrada: 'Match introuvable.', jogadorNaoEncontrado: 'Joueur introuvable.',

  // dashboard · Estudio
  aForma: 'La forme', ultimas10: '10 derniers matchs', serieAberta: 'Aucune série en cours',
  hoje: "aujourd'hui", ontemMin: 'hier', dias7: '7 jours', melhorSequencia: 'meilleure série',
  statfeedScoreMedio: 'Statfeed Score moyen', desdeSempreMin: 'depuis toujours', de10: 'sur 10',
  ultimos7Dias: '7 derniers jours', recordeRecente: 'Record récent', numaPartida: 'en un match',
  melhorMarcaDefensiva: 'meilleure performance défensive à ce jour.', oCanhao: 'Le canon',
  golMaisForteTemporada: 'but le plus puissant de la saison', reencontroTitulo: 'Retrouvailles',
  oRandomQueMaisCruzou: 'le random qui a le plus croisé votre route.',
  ultimasPartidas: 'Derniers matchs', minhaLinha: 'Ma ligne', pts: 'Pts', rsHeader: 'SFS',
  nenhumaPartidaAinda: "Aucun match pour l'instant.",
  sigGols: 'B', sigAssist: 'P', sigDefesas: 'A', sigChutes: 'T', sigDemos: 'D',
  sigCenter: 'Ce', sigClear: 'Cl',

  // dashboard · Manchete
  semPartidasAindaMin: "Aucun match pour l'instant", desdeLabel: 'Depuis', aproveitamentoDe: 'de victoires.',
  fichaDeRecordes: 'Fiche de records', temporadaPartidaAPartida: 'La saison, match par match — les points sont des matchs, la ligne est la moyenne mobile (7)',
  zonaBoa: 'BONNE ZONE (≥7)', zonaRuim: 'ZONE FAIBLE (<5)', notaAMelhor: 'note {n} — la meilleure',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  mancheteDeck: "Ça fait {wins} {vitoriaPl} en {matches} {partidasPl}, avec {goals} {golsPl}, {assists} {assistsPl} et {mvps} MVP. Le Statfeed Score moyen de la saison est de {avgRating}{bestNote}.",
  mancheteMelhorNoite: " — et la meilleure soirée s'est terminée avec une note de {rating}",
  semPartidasNoPeriodo: 'Aucun match sur cette période.', mediaMovel: 'moyenne mobile',
  gpKpi: 'buts / match', precisaoChute: 'précision de tir', vd: 'V · D',

  // dashboard · Cockpit
  rs7dias: 'Statfeed Score · 7 jours', winrate7dias: 'Taux de victoire · 7 jours', golsPartida7: 'Buts/match · 7 jours',
  defesasPartida7: 'Arrêts/match · 7 jours', precisao7: 'Précision · 7 jours', partidas7: 'Matchs · 7 jours',
  vsSempre: 'vs total', desdeSempreSufixo: 'depuis toujours',
  rsTendencia: 'Statfeed Score · tendance de la saison', atividadePorDia: 'Activité · matchs par jour',
  porPartida7vsSempre: 'Par match · 7 jours vs total', semPartidas: 'Aucun match.',
  ultimos7DiasLegenda: '7 derniers jours', minColuna: 'Min', linhaColuna: 'Ligne',
  catGols: 'Buts', catAssist: 'Passes', catDefesas: 'Arrêts', catChutes: 'Tirs', porPartida: 'par match',

  // matches · listing
  prorrogacaoBtn: 'Prolongation', viradaBtn: 'Retournement', hatTrickMeuBtn: 'Mon triplé',
  vitoriasBtn: 'Victoires', derrotasBtn: 'Défaites', limpar: 'Effacer', todasArenas: 'Toutes les arènes',
  nenhumaComFiltros: 'Aucun match avec ces filtres.', nenhumaNoPeriodo: 'Aucun match sur cette période.',
  golsSeus: 'buts marqués', destaquesColuna: 'Temps forts', melhorGolColuna: 'Meilleur but', duracaoColuna: 'Durée',
  tituloReviver: 'À revivre', subReviver: 'Prolongation, retournement ou décision sur la dernière action.',
  tituloMelhorFutebol: 'Vos meilleurs matchs', subMelhorFutebol: 'Vos trois meilleures notes de la période.',
  tituloRecordesJanela: 'Records de la période', subRecordesJanela: 'But le plus puissant, plus grande déroute, plus de buts.',
  nadaNoPeriodo: 'Rien sur cette période.', maiorNota: '{n}e meilleure note', maiorGoleada: 'plus grande déroute',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  porqueViradaRegulamento: 'retournement dans le temps réglementaire',
  porqueGolUnico: 'décidé par un but', porqueJogoAberto: 'match ouvert',
  porqueViradaDe_one: 'retournement de {n} but', porqueViradaDe_other: 'retournement de {n} buts',
  maisGolsPartida: 'plus de buts dans un match', virada: 'Retournement', wo: 'W.O.',
  walkover: 'W.O.',
  avisoWalkover: "Le match s'est terminé de façon anticipée — les chiffres de rythme ci-dessous ne reflètent pas un match complet.",
  // Post-outage resume: the match the outage interrupted. Placed next to
  // avisoWalkover on purpose — both describe a match that didn't end normally.
  abandonada: 'Abandonné',
  avisoAbandonada: "Match interrompu avant la fin — il ne compte ni comme victoire ni comme défaite, et n'a pas de Statfeed Score.",
  abandonadasContagem_one: '{n} abandonné', abandonadasContagem_other: '{n} abandonnés',
  periodo7: '7 derniers jours', periodo15: '15 derniers jours', periodo30: '30 derniers jours', periodoSempre: 'Depuis toujours',

  partidasContagem_one: '{n} match', partidasContagem_other: '{n} matchs',

  // Matches.tsx#sinopse — see ../pt-BR/portal.ts for the block comment
  // (same keys, same logic). NOTE: {golPl} is computed by golPl() in
  // Matches.tsx, which is hardcoded to pt/en ('gol'/'goal') — no 'fr' branch.
  // Until that file (outside web/src/i18n/fr/) is fixed, {golPl} will show
  // "gol"/"gols" in Portuguese even in French. Registered bug, not fixed (outside this folder).
  sinopseOt: 'Match nul dans le temps réglementaire, décidé après {ot}s de prolongation.',
  sinopseVirada: "Mené {n} {golPl}, avant de s'imposer {meu}–{dele}.",
  sinopseSemDeficit: 'Jamais mené au score — et pourtant battu.',
  sinopseGols: 'Vos {n} {golPl} en {chutes} tirs.',
  sinopseGoleadaVenceu: 'Balade, {meu}–{dele}.',
  sinopseGoleadaPerdeu: 'Débâcle, {dele}–{meu} contre.',
  sinopseDecidida: '{total} buts dans le match, décidé par {diff}.',

  // players
  todosOsJogadores_one: '{n} joueur a croisé votre route.',
  todosOsJogadores_other: 'Tous les {n} joueurs qui ont croisé votre route.',
  partidasJuntos: 'Matchs ensemble', comoAliado: 'Comme allié', comoAdversario: 'Comme adversaire',
  lado: 'Côté', resultado: 'Résultat', golsDele: 'Ses buts', aliado: 'allié', adversario: 'adversaire',
  colunaJogador: 'Joueur', colunaPartidas: 'Matchs', colunaAliado: 'Allié', colunaAdversario: 'Adversaire',
  vdContra: 'V/D contre', ultimaVez: 'Dernière fois', ainguemAinda: "Personne pour l'instant — jouez quelques matchs.",
  buscarJogadorPlaceholder: 'Rechercher un joueur…', recorrentesBtn: 'Récurrents',
  nenhumJogadorFiltro: 'Aucun joueur ne correspond à ce filtre.',

  // records
  recordesTitulo: 'Records',
  recordesIntro: "Calculés à partir de l'historique à chaque consultation — aucun chiffre stocké ne peut devenir obsolète. Un record battu aujourd'hui apparaît aussi dans le HUD, entre deux matchs.",
  nenhumRecordeAinda: "Aucun record pour l'instant — jouez quelques matchs.",
  colunaRecorde: 'Record', colunaMarca: 'Marque', colunaFaz: 'Quand', colunaPartida: 'Match',
  hojeTag: "AUJOURD'HUI", varias: 'plusieurs', meuPerfilToques: 'Mon profil de touches',
  semToquesPeriodo: 'Aucune touche cartographiée sur cette période.',

  // settings — rest of the screen (language already had keys since D3)
  mostrarSeletorDash: "Afficher le sélecteur de tableau de bord en haut de l'écran",
  mostrarSeletorDashSub: "Sélecteur masqué, le tableau de bord s'ouvre toujours sur la variante par défaut ci-dessous.",
  dashboardPadrao: 'Tableau de bord par défaut',
  dashboardPadraoSub: "La variante ouverte à l'entrée dans le portail (et la seule, si le sélecteur est masqué).",
  leituraPadrao: 'Vue par défaut du match',
  leituraPadraoSub: 'Les trois vues affichent les mêmes données ; le menu déroulant sur la page permet de changer à tout moment.',
  emTraducao: ' — en cours de traduction',
  notaSemTraducaoPre: "Cette langue n'a pas encore de ", notaSemTraducaoBold: 'traduction relue',
  notaSemTraducaoPos: " : l'interface reste en portugais jusqu'à la relecture par un locuteur natif. Le sens de lecture, la typographie et le format des nombres répondent déjà à votre choix.",
  notaSemGlifosPre: 'La police maison (Rajdhani) ', notaSemGlifosBold: "n'a pas de glyphes pour cet alphabet",
  notaSemGlifosPos: " — l'interface utilise ici la police du système.",
  notaArabe: " L'arabe est une écriture cursive connectée : l'espacement entre les lettres est donc ramené à zéro pour ne pas casser les ligatures.",

  // Compare.tsx
  cmpTitulo: 'Comparer les périodes', periodoA: 'Période A', periodoB: 'Période B',
  winRatePct: 'Taux de victoire (%)', cmpGolsPartida: 'Buts / match', cmpGolsTotal: 'Buts (total)',
  compChutes: 'Tirs', compRatingMedio: 'Note moyenne', cmpMetrica: 'Métrique', cmpEvolucao: 'Évolution',

  // Periods.tsx
  periodosTitulo: 'Saisons et périodes',
  periodosIntro: 'Créez des fenêtres temporelles personnalisées pour mesurer et comparer votre progression.',
  novaTemporada: 'Nouvelle saison / période', nomeExemploPlaceholder: 'Nom (ex. : entraînement aérien)',
  deLabel: 'du', ateLabel: 'au', criarBtn: 'Créer', mesesAutomaticos: 'Mois automatiques',
  personalizadosTitulo: 'Personnalisées', nomeHeader: 'Nom', fimHeader: 'Fin', abertoLabel: 'ouvert',
  excluirBtn: 'Supprimer', nenhumPeriodoPersonalizado: "Aucune période personnalisée pour l'instant.",

  // Ranks.tsx
  ranksIntro: "L'API n'expose pas le rang compétitif — enregistrez-le en 2 clics à la fin d'une session classée.",
  divN: 'Div {n}', nenhumRankAinda: "Aucun rang enregistré pour l'instant.", registrarRankAtual: 'Enregistrer le rang actuel',
  registrarBtn: 'Enregistrer', progressaoLabel: 'Progression {pl}',
  progressaoSubiuDivisoes_one: 'A grimpé {n} division depuis le premier relevé.',
  progressaoSubiuDivisoes_other: 'A grimpé {n} divisions depuis le premier relevé.',
  progressaoCaiuDivisoes_one: 'A chuté de {n} division depuis le premier relevé.',
  progressaoCaiuDivisoes_other: 'A chuté de {n} divisions depuis le premier relevé.',
  progressaoEstavel: 'Aucun changement de division depuis le premier relevé.',
  progressaoUmRegistro: "Un seul relevé en {pl} — enregistrez à nouveau pour voir l'évolution.",

  // MonthlyReport.tsx
  vitoriasPorMes: 'Victoires par mois', golsPartidaPorMes: 'Buts / match par mois',
  mesHeader: 'Mois', vdBarra: 'V/D', winRateHeader: 'Taux de victoire', golsPtHeader: 'Buts/m', ratingHeader: 'Note',
  vsMesAnterior: 'vs mois précédent',

  // PeriodPicker.tsx
  presetHoje: "Aujourd'hui",

  // Charts.tsx
  poucosDadosGrafico: 'trop peu de données pour le graphique',

  // Dashboard.tsx / Matches.tsx — variant selector labels (a review finding)
  dashVarEstudio: 'Studio', dashVarManchete: 'Manchette', dashVarCockpit: 'Cockpit',
  matchVarTransmissao: 'Retransmission', matchVarDossie: 'Dossier', matchVarCronica: 'Chronique',

  // Config.tsx — Simulated Tournament start button (T4).
  torneioConfigTitulo: 'Tournoi simulé',
  torneioConfigDescricao: "Un tableau fictif accompagne votre session réelle — gagnez de vrais matchs pour avancer. C'est du drame emprunté, pas un tournoi de plus à organiser.",
  torneioIniciarBotao: 'Démarrer le tournoi simulé',
  torneioAbandonarBotao: 'Abandonner le tournoi',
  torneioEmAndamento: 'Tournoi en cours',

  // See ../pt-BR/portal.ts for the block comment (same keys).
  notaPercentilLinha: 'meilleur que ~{band}% de cette base · n={n} apparitions',
  garbageGoalsAviso_one: "Match décidé : {n} but marqué avec 3 buts d'avance ou plus a compté moins dans la note.",
  garbageGoalsAviso_other: "Match décidé : {n} buts marqués avec 3 buts d'avance ou plus ont compté moins dans la note.",
  reciboDaNotaLink: 'Reçu de la note (JSON)',
  carregouBadge: 'PORTÉ',

  // ══ Portal sections — each section owns ONLY the keys with its own
  // prefix; never rename/delete an existing key. Markers with blank
  // lines between them keep merges conflict-free. ══

  // ── STATISTICS (est* prefix) ──
  estNav: 'Statistiques', estResumo: 'Résumé', estProducao: 'Production',
  estPorModo: 'Par mode', estPorArena: 'Par arène', estModo: 'Mode',
  estLances: 'Actions', estGols: 'Les buts', estExtremos: 'Extrêmes de match',
  estResultados: 'Résultats',
  estMinutos: 'Minutes jouées', estKickoffs: 'Première touche à l\'engagement',
  estTotal: 'Total', estConversao: 'Conversion', estScore: 'Score du match', estBoost: 'Boost dépensé',
  estCrossbarLados: '{off} offensif · {def} défensif',
  estSemLances: 'Aucune autre action enregistrée sur la période.',
  estGolMaisRapido: 'But le plus rapide', estGolMaisDevagar: 'But le plus lent',
  estGolMaisLonge: 'But le plus lointain', estGolMaisPerto: 'But le plus proche', estGolMaisAlto: 'But le plus haut',
  estGolMaisCedo: 'But le plus tôt', estGolMaisTarde: 'But le plus tardif',
  estGolsOt: 'Buts en prolongation', estGolsAssistidos: 'Buts sur passe décisive',
  estMediaVelocidade: 'Vitesse moyenne', estMediaDistancia: 'Distance moyenne', estMediaAltura: 'Hauteur moyenne',
  estDeNGols: 'sur {n} buts mesurés', estDeNPartidas: 'sur {n} matchs', estOutras: 'autres ({n})',
  estMais: 'Plus de {m}', estMelhorNota: 'Meilleure note', estPiorNota: 'Pire note',
  estPiorDerrota: 'Pire défaite', estPartidaMaisLonga: 'Match le plus long',
  estMaiorProrrogacao: 'Plus longue prolongation',
  estViradas: 'Renversements', estHatTricks: 'Matchs avec 3+ buts', estHatTrickSub: 'inscrits',
  estGolsFeitos: 'Buts de mon équipe', estGolsSofridos: 'Buts encaissés', estSaldo: 'Différence de buts',
  estCleanSheets: 'Sans encaisser', estUltimoMinuto: 'Encaissés dans la dernière minute',
  estVdProrrogacao: 'V/D en prolongation', estVdUmGol: 'V/D dans les matchs à 1 but',
  estProrrogacoes: 'Prolongations', estOtSomado: '{clock} au total',
  estForfeits: 'Forfaits', estAbandonadas: 'Abandonnés',
  estSequenciaAtual: 'Série actuelle', estPiorSequencia: 'Pire série de défaites',


  // ── RECORDS / COMPARE / MONTHLY (vit* prefix) ──


  // ── PLAYERS / SEASONS / RANK / SETTINGS (cad* prefix) ──
  // title of the automatic-month .pill (Periods.tsx) — the link already takes the month to Compare
  cadCompararMes: 'Comparer {m}',

  // ── YOUR PROFILES (profiles* prefix) — Settings › Your profiles + Dashboard card (multi-profile owner) ──
  profilesTitle: 'Vos profils',
  profilesIntro: 'Chacun de vos comptes (Steam, Epic…) est un profil. Votre carrière les additionne tous.',
  profilesLoading: 'Chargement de vos profils…',
  profilesLoadError: 'Impossible de charger vos profils.',
  profilesRetry: 'Réessayer',
  profilesEmptyTitle: 'Aucun profil à vous pour l’instant',
  profilesEmptyHint: 'Ouvrez le HUD pendant une partie et choisissez votre joueur dans la liste. Ensuite, vos parties comptent ici.',
  profilesMatchCount_one: '{n} partie',
  profilesMatchCount_other: '{n} parties',
  profilesLastSeen: 'Vu pour la dernière fois : {when}',
  profilesRemove: 'Retirer',
  profilesRemoveTitle: 'Retirer {name} ?',
  profilesRemoveLeaves_one: '{n} partie de ce profil sort de votre carrière.',
  profilesRemoveLeaves_other: '{n} parties de ce profil sortent de votre carrière.',
  profilesRemoveShared: 'Celles qu’un autre profil à vous a aussi jouées restent comptées.',
  profilesRemoveNothingDeleted: 'Rien n’est supprimé : les parties restent stockées. Si le profil apparaît dans {dismissed} ou dans {shared}, vous pouvez le rajouter depuis là.',
  profilesRemoveLast: 'C’est votre dernier profil : la carrière reste vide jusqu’à ce que vous choisissiez de nouveau un profil.',
  profilesRemoveConfirm: 'Retirer le profil',
  profilesCancel: 'Annuler',
  profilesIsMine: 'C\'est le mien',
  profilesNotMe: 'Ce n\'est pas moi',
  profilesNoneOfThese: 'Aucun de ceux-ci',
  profilesNoOtherAccount: 'Je n\'ai pas d\'autre compte',
  profilesAskAgain: 'Redemander',
  profilesQuestion_one: 'Ce profil est-il aussi le vôtre ?',
  profilesQuestion_other: 'Lequel de ceux-ci est le vôtre ?',
  profilesPresence_one: 'Était dans {n} partie enregistrée sans profil à vous.',
  profilesPresence_other: 'Était dans {n} parties enregistrées sans profil à vous.',
  profilesOthersTitle: 'Autres joueurs des parties sans profil à vous',
  profilesSharedTitle: 'Ont déjà joué avec vous',
  profilesDismissedTitle: 'Écartés',
  profilesDismissedHint: 'Vous avez répondu « ce n’est pas moi » pour ceux-ci. Si c’était une erreur, ajoutez-les de nouveau.',
  profilesSharedReason_one: 'A déjà joué {n} partie avec un profil à vous.',
  profilesSharedReason_other: 'A déjà joué {n} parties avec un profil à vous.',
  profilesIsMineAnyway: 'C’est moi quand même',
  profilesAnywayTitle: 'Ajouter {name} quand même ?',
  profilesAnywayText: 'Quelqu’un qui a déjà joué avec un profil à vous est en général une autre personne. N’ajoutez que si c’est vraiment un autre compte à vous : ses parties entrent dans votre carrière.',
  profilesAnywayConfirm: 'Ajouter quand même',
  profilesEntered_one: '{n} partie de {name} est entrée dans votre carrière.',
  profilesEntered_other: '{n} parties de {name} sont entrées dans votre carrière.',
  profilesUndo: 'Annuler',
  profilesUndone: '{name} est sorti de votre carrière et se trouve maintenant dans {where}. On ne vous posera plus la question à son sujet ; pour le rajouter, utilisez le bouton là-bas.',
  profilesUndoneShared: '{name} est sorti de votre carrière et se trouve maintenant dans {where}. Pour le rajouter, utilisez le bouton là-bas.',
  profilesUndoneUnlisted: '{name} est sorti de votre carrière. Rien n’a été supprimé, mais ce profil ne figure dans aucune liste de cet écran : d’ici, il n’y a pas moyen de le rajouter.',
  profilesNoOtherAccountHint: 'Cela désactive la question pour de bon. Pour la réactiver : {where} › {action}.',
  profilesRemoveNothingDeletedLast: 'Rien n’est supprimé : les parties restent stockées. Pour ajouter de nouveau ce profil, ouvrez le HUD pendant une partie et choisissez votre joueur.',
  profilesDismissedNotice: 'Noté : on ne vous posera plus la question pour ces profils. Pour revenir en arrière : {where}.',
  profilesListRefreshed: 'La liste était périmée et a été rechargée.',
  profilesClose: 'Fermer',
  profilesQuestionOff: 'Vous avez dit ne pas avoir d’autre compte : Statfeed ne pose plus la question.',
  profilesOrphans_one: '{n} partie réelle sans profil à vous',
  profilesOrphans_other: '{n} parties réelles sans profil à vous',
  profilesOpen: 'Ouvrir Vos profils',
};
