// web/src/i18n/en/portal.ts
// English mirror of ../pt-BR/portal.ts. Parity is checked at compile time by
// `satisfies Record<DictKey, string>` on the composed dict in ./index.ts —
// dropping a key here fails `tsc` there.
export const portal = {
  partidas: 'Matches', configuracoes: 'Settings', idioma: 'Language',
  idiomaInterface: 'Interface language',
  idiomaAjuda: 'Applies to the portal, the HUD and the overlay.',
  vitoria: 'Win', derrota: 'Loss', prorrogacao: 'Overtime',
  letraVitoria: 'W', letraDerrota: 'L',
  gols: 'Goals', assistencias: 'Assists', defesas: 'Saves',
  finalizacoes: 'Shots', demolicoes: 'Demos', toques: 'Touches',
  posse: 'Possession', jogador: 'Player', duracao: 'Duration',
  melhorGol: 'Best goal', placar: 'Score', arena: 'Arena', quando: 'When',
  salvo: 'Saved.', erroSalvar: 'Could not save — is the server running?',

  carregando: 'Loading…', erro: 'Error', erroPrefixo: 'Error: ',
  navDashboard: 'Dashboard', navTemporadas: 'Seasons', navComparar: 'Compare',
  navJogadores: 'Players', navRecordes: 'Records', navRank: 'Competitive rank',
  navMensal: 'Monthly report', navHud: 'Live HUD',
  ariaTrocarDashboard: 'Switch dashboard', ariaTrocarLeitura: 'Switch match view',
  ariaPeriodo: 'Period', ariaArena: 'Arena',
  voltarPartidas: '← Matches', voltar: '← Back',
  naoEncontrada: 'Match not found.', jogadorNaoEncontrado: 'Player not found.',

  aForma: 'Form', ultimas10: 'last 10 matches', serieAberta: 'No active streak',
  hoje: 'today', ontemMin: 'yesterday', dias7: '7 days', melhorSequencia: 'best streak',
  statfeedScoreMedio: 'Average Statfeed Score', desdeSempreMin: 'all time', de10: 'of 10',
  ultimos7Dias: 'last 7 days', recordeRecente: 'Recent record', numaPartida: 'in one match',
  melhorMarcaDefensiva: 'best defensive game so far.', oCanhao: 'The cannon',
  golMaisForteTemporada: 'hardest goal of the season', reencontroTitulo: 'Familiar face',
  oRandomQueMaisCruzou: "the random you've crossed paths with the most.",
  ultimasPartidas: 'Latest matches', minhaLinha: 'My line', pts: 'Pts', rsHeader: 'SFS',
  nenhumaPartidaAinda: 'No matches yet.',
  sigGols: 'G', sigAssist: 'A', sigDefesas: 'Sv', sigChutes: 'Sh', sigDemos: 'Dm',
  sigCenter: 'Ce', sigClear: 'Cl',

  semPartidasAindaMin: 'No matches yet', desdeLabel: 'Since', aproveitamentoDe: 'win rate.',
  fichaDeRecordes: 'Record sheet', temporadaPartidaAPartida: 'The season, match by match — dots are matches, the line is the moving average (7)',
  zonaBoa: 'GOOD ZONE (≥7)', zonaRuim: 'BAD ZONE (<5)', notaAMelhor: 'rating {n} — the best',
  semPartidasNoPeriodo: 'No matches in this period.', mediaMovel: 'moving average',
  gpKpi: 'goals / match', precisaoChute: 'shot accuracy', vd: 'W · L',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  mancheteDeck: "That's {wins} {vitoriaPl} in {matches} {partidasPl}, with {goals} {golsPl}, {assists} {assistsPl} and {mvps} MVPs. Season average Statfeed Score is {avgRating}{bestNote}.",
  mancheteMelhorNoite: ' — and the best night closed with a {rating} rating',

  rs7dias: 'Statfeed Score · 7 days', winrate7dias: 'Win rate · 7 days', golsPartida7: 'Goals/match · 7 days',
  defesasPartida7: 'Saves/match · 7 days', precisao7: 'Accuracy · 7 days', partidas7: 'Matches · 7 days',
  vsSempre: 'vs all time', desdeSempreSufixo: 'all time',
  rsTendencia: 'Statfeed Score · season trend', atividadePorDia: 'Activity · matches per day',
  porPartida7vsSempre: 'Per match · 7 days vs all time', semPartidas: 'No matches.',
  ultimos7DiasLegenda: 'Last 7 days', minColuna: 'Min', linhaColuna: 'Line',
  catGols: 'Goals', catAssist: 'Assists', catDefesas: 'Saves', catChutes: 'Shots', porPartida: 'per match',

  prorrogacaoBtn: 'Overtime', viradaBtn: 'Comeback', hatTrickMeuBtn: 'My hat trick',
  vitoriasBtn: 'Wins', derrotasBtn: 'Losses', limpar: 'Clear', todasArenas: 'All arenas',
  nenhumaComFiltros: 'No matches with these filters.', nenhumaNoPeriodo: 'No matches in this period.',
  golsSeus: 'goals scored', destaquesColuna: 'Highlights', melhorGolColuna: 'Best goal', duracaoColuna: 'Duration',
  tituloReviver: 'Worth reliving', subReviver: 'Overtime, a comeback, or decided on the last play.',
  tituloMelhorFutebol: 'Your best games', subMelhorFutebol: 'Your three highest ratings of the period.',
  tituloRecordesJanela: 'Period records', subRecordesJanela: 'Hardest goal, biggest blowout, most goals.',
  nadaNoPeriodo: 'Nothing in this period.', maiorNota: '{n} highest rating', maiorGoleada: 'biggest blowout',
  maisGolsPartida: 'most goals in a match', virada: 'Comeback', wo: 'Forfeit',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  porqueViradaRegulamento: 'comeback in regulation',
  porqueGolUnico: 'decided by one goal', porqueJogoAberto: 'open game',
  porqueViradaDe_one: '{n}-goal comeback', porqueViradaDe_other: '{n}-goal comeback',
  // A badge distinct from "wo"/Forfeit above — "W.O." is the
  // chosen label (walkover borrowed as-is, same as several other dicts already
  // do for "wo" itself). `walkover` field is optional (server merge pending).
  walkover: 'W.O.',
  avisoWalkover: "Match ended early — the pace numbers below don't reflect a full match.",
  // Post-outage resume: the match the outage interrupted. Placed next to
  // avisoWalkover on purpose — both describe a match that didn't end normally.
  abandonada: 'Abandoned',
  avisoAbandonada: 'Match interrupted before the end — it counts as neither a win nor a loss, and has no Statfeed Score.',
  abandonadasContagem_one: '{n} abandoned', abandonadasContagem_other: '{n} abandoned',
  periodo7: 'Last 7 days', periodo15: 'Last 15 days', periodo30: 'Last 30 days', periodoSempre: 'All time',

  partidasContagem_one: '{n} match', partidasContagem_other: '{n} matches',

  // Matches.tsx#sinopse — see ../pt-BR/portal.ts for the block comment
  // (same keys, mirrored; the base text here is the former sinopseEn).
  sinopseOt: 'Tied in regulation, decided by {ot}s of overtime.',
  sinopseVirada: 'Was down by {n} {golPl} and won {meu}–{dele}.',
  sinopseSemDeficit: 'Was never behind on the scoreboard — and still lost.',
  sinopseGols: 'Your {n} {golPl} in {chutes} shots.',
  sinopseGoleadaVenceu: 'Cruised {meu}–{dele}.',
  sinopseGoleadaPerdeu: 'Blown out {dele}–{meu}.',
  sinopseDecidida: '{total} goals in the match, decided by {diff}.',

  todosOsJogadores_one: 'All {n} player who has crossed your path.',
  todosOsJogadores_other: 'All {n} players who have crossed your path.',
  partidasJuntos: 'Matches together', comoAliado: 'As ally', comoAdversario: 'As opponent',
  lado: 'Side', resultado: 'Result', golsDele: 'Their goals', aliado: 'ally', adversario: 'opponent',
  colunaJogador: 'Player', colunaPartidas: 'Matches', colunaAliado: 'Ally', colunaAdversario: 'Opponent',
  vdContra: 'W/L against', ultimaVez: 'Last seen', ainguemAinda: 'Nobody yet — play a few matches.',
  buscarJogadorPlaceholder: 'Search player…', recorrentesBtn: 'Recurring',
  nenhumJogadorFiltro: 'No player matches this filter.',

  recordesTitulo: 'Records',
  recordesIntro: 'Derived from the history on every query — no stored number can go stale. A record broken today also shows up in the HUD, between matches.',
  nenhumRecordeAinda: 'No records yet — play a few matches.',
  colunaRecorde: 'Record', colunaMarca: 'Mark', colunaFaz: 'When', colunaPartida: 'Match',
  hojeTag: 'TODAY', varias: 'several', meuPerfilToques: 'My touch profile',
  semToquesPeriodo: 'No touches mapped in this period.',

  mostrarSeletorDash: 'Show the dashboard switcher at the top of the screen',
  mostrarSeletorDashSub: 'With the switcher hidden, the Dashboard always opens on the default variant below.',
  dashboardPadrao: 'Default dashboard',
  dashboardPadraoSub: 'The variant opened when entering the portal (and the fixed one, if the switcher is hidden).',
  leituraPadrao: 'Default match view',
  leituraPadraoSub: 'All three views show the same data; the dropdown on the page switches at any time.',
  emTraducao: ' — being translated',
  notaSemTraducaoPre: "This language doesn't have a ", notaSemTraducaoBold: 'reviewed translation yet',
  notaSemTraducaoPos: ': the interface stays in Portuguese until a native speaker reviews it. Text direction, typography and number formatting already respond to your choice.',
  notaSemGlifosPre: 'The house font (Rajdhani) ', notaSemGlifosBold: 'has no glyphs for this alphabet',
  notaSemGlifosPos: ' — the interface uses the system font here.',
  notaArabe: ' Arabic is cursive and connected, so letter spacing drops to zero here to avoid breaking the ligatures.',

  // Compare.tsx
  cmpTitulo: 'Compare periods', periodoA: 'Period A', periodoB: 'Period B',
  winRatePct: 'Win rate (%)', cmpGolsPartida: 'Goals / match', cmpGolsTotal: 'Goals (total)',
  compChutes: 'Shots', compRatingMedio: 'Average rating', cmpMetrica: 'Metric', cmpEvolucao: 'Change',

  // Periods.tsx
  periodosTitulo: 'Seasons & Periods',
  periodosIntro: 'Create custom time windows to measure and compare your progress.',
  novaTemporada: 'New season / period', nomeExemploPlaceholder: 'Name (e.g. Aerial training)',
  deLabel: 'from', ateLabel: 'to', criarBtn: 'Create', mesesAutomaticos: 'Automatic months',
  personalizadosTitulo: 'Custom', nomeHeader: 'Name', fimHeader: 'End', abertoLabel: 'open',
  excluirBtn: 'Delete', nenhumPeriodoPersonalizado: 'No custom periods yet.',

  // Ranks.tsx
  ranksIntro: "The API doesn't expose your competitive rank — log it in 2 clicks at the end of a ranked session.",
  divN: 'Div {n}', nenhumRankAinda: 'No rank logged yet.', registrarRankAtual: 'Log current rank',
  registrarBtn: 'Log', progressaoLabel: '{pl} progression',
  progressaoSubiuDivisoes_one: 'Climbed {n} division since the first record.',
  progressaoSubiuDivisoes_other: 'Climbed {n} divisions since the first record.',
  progressaoCaiuDivisoes_one: 'Dropped {n} division since the first record.',
  progressaoCaiuDivisoes_other: 'Dropped {n} divisions since the first record.',
  progressaoEstavel: 'No division change since the first record.',
  progressaoUmRegistro: 'Only 1 record in {pl} — log again to see the trend.',

  // MonthlyReport.tsx
  vitoriasPorMes: 'Wins per month', golsPartidaPorMes: 'Goals / match per month',
  mesHeader: 'Month', vdBarra: 'W/L', winRateHeader: 'Win rate', golsPtHeader: 'Goals/m', ratingHeader: 'Rating',
  vsMesAnterior: 'vs previous month',

  // PeriodPicker.tsx
  presetHoje: 'Today',

  // Charts.tsx
  poucosDadosGrafico: 'not enough data for the chart',

  // Dashboard.tsx / Matches.tsx — variant selector labels (a review finding)
  dashVarEstudio: 'Studio', dashVarManchete: 'Headline', dashVarCockpit: 'Cockpit',
  matchVarTransmissao: 'Broadcast', matchVarDossie: 'Dossier', matchVarCronica: 'Chronicle',

  // Config.tsx — Simulated Tournament start button (T4). The bet
  // lives on the PORTAL, never the HUD (the HUD never calls players in).
  torneioConfigTitulo: 'Simulated Tournament',
  torneioConfigDescricao: "A fictional bracket rides along with your real session — win real matches to advance. It's borrowed drama, not one more tournament to organize.",
  torneioIniciarBotao: 'Start simulated tournament',
  torneioAbandonarBotao: 'Abandon tournament',
  torneioEmAndamento: 'Tournament in progress',

  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  notaPercentilLinha: 'better than ~{band}% of this base · n={n} appearances',
  garbageGoalsAviso_one: 'Game decided: {n} goal scored while up by 3 or more counted less toward the score.',
  garbageGoalsAviso_other: 'Game decided: {n} goals scored while up by 3 or more counted less toward the score.',
  reciboDaNotaLink: 'Score receipt (JSON)',
  carregouBadge: 'CARRIED',

  // ══ Portal sections — each section owns ONLY the keys with its own
  // prefix; never rename/delete an existing key. Markers with blank
  // lines between them keep merges conflict-free. ══

  // ── STATISTICS (est* prefix) ──
  estNav: 'Statistics', estResumo: 'Summary', estProducao: 'Output',
  estPorModo: 'By mode', estPorArena: 'By arena', estModo: 'Mode',
  estLances: 'Plays', estGols: 'The goals', estExtremos: 'Match extremes',
  estResultados: 'Results',
  estMinutos: 'Minutes played', estKickoffs: 'First touch on kickoff',
  estTotal: 'Total', estConversao: 'Conversion', estScore: 'Match score', estBoost: 'Boost spent',
  estCrossbarLados: '{off} offensive · {def} defensive',
  estSemLances: 'No other plays recorded in this period.',
  estGolMaisRapido: 'Fastest goal', estGolMaisDevagar: 'Slowest goal',
  estGolMaisLonge: 'Longest goal', estGolMaisPerto: 'Closest goal', estGolMaisAlto: 'Highest goal',
  estGolMaisCedo: 'Earliest goal', estGolMaisTarde: 'Latest goal',
  estGolsOt: 'Overtime goals', estGolsAssistidos: 'Assisted goals',
  estMediaVelocidade: 'Average speed', estMediaDistancia: 'Average distance', estMediaAltura: 'Average height',
  estDeNGols: 'of {n} measured goals', estDeNPartidas: 'of {n} matches', estOutras: 'others ({n})',
  estMais: 'Most {m}', estMelhorNota: 'Best rating', estPiorNota: 'Worst rating',
  estPiorDerrota: 'Worst loss', estPartidaMaisLonga: 'Longest match',
  estMaiorProrrogacao: 'Longest overtime',
  estViradas: 'Comebacks', estHatTricks: 'Games with 3+ goals', estHatTrickSub: 'scored',
  estGolsFeitos: 'Team goals', estGolsSofridos: 'Goals against', estSaldo: 'Goal difference',
  estCleanSheets: 'Clean sheets', estUltimoMinuto: 'Conceded in the last minute',
  estVdProrrogacao: 'W/L in overtime', estVdUmGol: 'W/L in one-goal games',
  estProrrogacoes: 'Overtimes', estOtSomado: '{clock} in total',
  estForfeits: 'Forfeits', estAbandonadas: 'Abandoned',
  estSequenciaAtual: 'Current streak', estPiorSequencia: 'Worst losing streak',


  // ── RECORDS / COMPARE / MONTHLY (vit* prefix) ──


  // ── PLAYERS / SEASONS / RANK / SETTINGS (cad* prefix) ──
  // title of the automatic-month .pill (Periods.tsx) — the link already takes the month to Compare
  cadCompararMes: 'Compare {m}',

  // ── YOUR PROFILES (profiles* prefix) — Settings › Your profiles + Dashboard card (multi-profile owner) ──
  profilesTitle: 'Your profiles',
  profilesIntro: 'Each account of yours (Steam, Epic…) is a profile. Your career adds them all up.',
  profilesLoading: 'Loading your profiles…',
  profilesLoadError: 'Couldn’t load your profiles.',
  profilesRetry: 'Try again',
  profilesEmptyTitle: 'No profile of yours yet',
  profilesEmptyHint: 'Open the HUD during a match and pick your player from the list that shows up. After that, your matches count here.',
  profilesMatchCount_one: '{n} match',
  profilesMatchCount_other: '{n} matches',
  profilesLastSeen: 'Last seen: {when}',
  profilesRemove: 'Remove',
  profilesRemoveTitle: 'Remove {name}?',
  profilesRemoveLeaves_one: '{n} match of this profile leaves your career.',
  profilesRemoveLeaves_other: '{n} matches of this profile leave your career.',
  profilesRemoveShared: 'Matches another profile of yours also played stay counted.',
  profilesRemoveNothingDeleted: 'Nothing is deleted: the matches stay stored. If the profile shows up under {dismissed} or {shared}, you can add it back from there.',
  profilesRemoveLast: 'This is your last profile: your career stays empty until you pick a profile again.',
  profilesRemoveConfirm: 'Remove profile',
  profilesCancel: 'Cancel',
  profilesIsMine: 'It\'s mine',
  profilesNotMe: 'Not me',
  profilesNoneOfThese: 'None of these',
  profilesNoOtherAccount: 'I have no other account',
  profilesAskAgain: 'Ask again',
  profilesQuestion_one: 'Is this profile also you?',
  profilesQuestion_other: 'Which of these is you?',
  profilesPresence_one: 'Was in {n} recorded match with no profile of yours.',
  profilesPresence_other: 'Was in {n} recorded matches with no profile of yours.',
  profilesOthersTitle: 'Other players from matches with no profile of yours',
  profilesSharedTitle: 'Already played with you',
  profilesDismissedTitle: 'Dismissed',
  profilesDismissedHint: 'You said “that’s not me” to these. If that was a mistake, just add them again.',
  profilesSharedReason_one: 'Already played {n} match with a profile of yours.',
  profilesSharedReason_other: 'Already played {n} matches with a profile of yours.',
  profilesIsMineAnyway: 'That’s me anyway',
  profilesAnywayTitle: 'Add {name} anyway?',
  profilesAnywayText: 'Someone who already played with a profile of yours is usually another person. Only add if it really is another account of yours: their matches join your career.',
  profilesAnywayConfirm: 'Add anyway',
  profilesEntered_one: '{n} match of {name} joined your career.',
  profilesEntered_other: '{n} matches of {name} joined your career.',
  profilesUndo: 'Undo',
  profilesUndone: '{name} left your career and is now under {where}. You won’t be asked about them again; to add them back, use the button there.',
  profilesUndoneShared: '{name} left your career and is now under {where}. To add them back, use the button there.',
  profilesUndoneUnlisted: '{name} left your career. Nothing was deleted, but this profile is not listed on this screen, so there is no way to add it back from here.',
  profilesNoOtherAccountHint: 'This turns the question off for good. To turn it back on: {where} › {action}.',
  profilesRemoveNothingDeletedLast: 'Nothing is deleted: the matches stay stored. To add this profile again, open the HUD during a match and pick your player.',
  profilesDismissedNotice: 'Noted: you won’t be asked about these profiles again. To change your mind: {where}.',
  profilesListRefreshed: 'The list was out of date and has been reloaded.',
  profilesClose: 'Close',
  profilesQuestionOff: 'You said you have no other account, so Statfeed stops asking.',
  profilesOrphans_one: '{n} real match with no profile of yours',
  profilesOrphans_other: '{n} real matches with no profile of yours',
  profilesOpen: 'Open Your profiles',
};
