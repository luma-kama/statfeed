// web/src/i18n/pt-BR/portal.ts
// Portal keys (dashboard, matches, players, records, settings).
// Source of truth: web/src/i18n/index.ts derives DictKey from here.
export const portal = {
  partidas: 'Partidas', configuracoes: 'Configurações', idioma: 'Idioma',
  idiomaInterface: 'Idioma da interface',
  idiomaAjuda: 'Vale para o portal, o HUD e o overlay.',
  vitoria: 'Vitória', derrota: 'Derrota', prorrogacao: 'Prorrogação',
  letraVitoria: 'V', letraDerrota: 'D',
  gols: 'Gols', assistencias: 'Assistências', defesas: 'Defesas',
  finalizacoes: 'Finalizações', demolicoes: 'Demolições', toques: 'Toques',
  posse: 'Posse de bola', jogador: 'Jogador', duracao: 'Duração',
  melhorGol: 'Melhor gol', placar: 'Placar', arena: 'Arena', quando: 'Quando',
  salvo: 'Salvo.', erroSalvar: 'Erro ao salvar — o servidor está no ar?',

  // navigation / global chrome
  carregando: 'Carregando…', erro: 'Erro', erroPrefixo: 'Erro: ',
  navDashboard: 'Dashboard', navTemporadas: 'Temporadas', navComparar: 'Comparar',
  navJogadores: 'Jogadores', navRecordes: 'Recordes', navRank: 'Rank oficial',
  navMensal: 'Relatório mensal', navHud: 'HUD ao vivo',
  ariaTrocarDashboard: 'Trocar dashboard', ariaTrocarLeitura: 'Trocar leitura da partida',
  ariaPeriodo: 'Período', ariaArena: 'Arena',
  voltarPartidas: '← Partidas', voltar: '← Voltar',
  naoEncontrada: 'Partida não encontrada.', jogadorNaoEncontrado: 'Jogador não encontrado.',

  // dashboard · Estudio
  aForma: 'A forma', ultimas10: 'últimas 10 partidas', serieAberta: 'Nenhuma sequência ativa',
  hoje: 'hoje', ontemMin: 'ontem', dias7: '7 dias', melhorSequencia: 'melhor sequência',
  statfeedScoreMedio: 'Statfeed Score médio', desdeSempreMin: 'desde sempre', de10: 'de 10',
  ultimos7Dias: 'últimos 7 dias', recordeRecente: 'Recorde recente', numaPartida: 'numa partida',
  melhorMarcaDefensiva: 'melhor marca defensiva até aqui.', oCanhao: 'O canhão',
  golMaisForteTemporada: 'gol mais forte da temporada', reencontroTitulo: 'Reencontro',
  oRandomQueMaisCruzou: 'o random que mais cruzou o seu caminho.',
  ultimasPartidas: 'Últimas partidas', minhaLinha: 'Minha linha', pts: 'Pts', rsHeader: 'SFS',
  nenhumaPartidaAinda: 'Nenhuma partida ainda.',
  sigGols: 'G', sigAssist: 'A', sigDefesas: 'Df', sigChutes: 'Ch', sigDemos: 'Dm',
  // Tier-2 acronym (CENTER/CLEAR) — same abbreviation across all 11 languages
  // (jargon, not prose; see mevCenterBall/mevClearBall in match.ts).
  sigCenter: 'Ce', sigClear: 'Cl',

  // dashboard · Manchete
  semPartidasAindaMin: 'Sem partidas ainda', desdeLabel: 'Desde', aproveitamentoDe: 'de aproveitamento.',
  fichaDeRecordes: 'Ficha de recordes', temporadaPartidaAPartida: 'A temporada, partida a partida — pontos são jogos, a linha é a média móvel (7)',
  zonaBoa: 'ZONA BOA (≥7)', zonaRuim: 'ZONA RUIM (<5)', notaAMelhor: 'nota {n} — a melhor',
  semPartidasNoPeriodo: 'Sem partidas neste período.', mediaMovel: 'média móvel',
  gpKpi: 'gols / partida', precisaoChute: 'precisão de chute', vd: 'V · D',
  // Manchete.tsx#deck — the paragraph's frame, promoted from an
  // `if (lang === 'en')` branch to a real template. {vitoriaPl}/{partidasPl}/{golsPl}/
  // {assistsPl} come from w() (reused vitoriaLabel_*/partidasContagem_*/
  // recordeUnidadeGols_*/recordeUnidadeAssists_* keys, already pluralized); {bestNote} is
  // '' or mancheteMelhorNoite filled in.
  mancheteDeck: 'São {wins} {vitoriaPl} em {matches} {partidasPl}, com {goals} {golsPl}, {assists} {assistsPl} e {mvps} MVPs. O Statfeed Score médio da temporada é {avgRating}{bestNote}.',
  mancheteMelhorNoite: ' — e a melhor noite terminou com nota {rating}',

  // dashboard · Cockpit
  rs7dias: 'Statfeed Score · 7 dias', winrate7dias: 'Win rate · 7 dias', golsPartida7: 'Gols/partida · 7 dias',
  defesasPartida7: 'Defesas/partida · 7 dias', precisao7: 'Precisão · 7 dias', partidas7: 'Partidas · 7 dias',
  vsSempre: 'vs sempre', desdeSempreSufixo: 'desde sempre',
  rsTendencia: 'Statfeed Score · tendência da temporada', atividadePorDia: 'Atividade · partidas por dia',
  porPartida7vsSempre: 'Por partida · 7 dias vs sempre', semPartidas: 'Sem partidas.',
  ultimos7DiasLegenda: 'Últimos 7 dias', minColuna: 'Min', linhaColuna: 'Linha',
  catGols: 'Gols', catAssist: 'Assist.', catDefesas: 'Defesas', catChutes: 'Chutes', porPartida: 'por partida',

  // matches · listing
  prorrogacaoBtn: 'Prorrogação', viradaBtn: 'Virada', hatTrickMeuBtn: 'Hat-trick meu',
  vitoriasBtn: 'Vitórias', derrotasBtn: 'Derrotas', limpar: 'Limpar', todasArenas: 'Todas as arenas',
  nenhumaComFiltros: 'Nenhuma partida com esses filtros.', nenhumaNoPeriodo: 'Nenhuma partida no período.',
  golsSeus: 'gols seus', destaquesColuna: 'Destaques', melhorGolColuna: 'Melhor gol', duracaoColuna: 'Duração',
  tituloReviver: 'Para reviver', subReviver: 'Prorrogação, virada ou decisão no último lance.',
  tituloMelhorFutebol: 'Seu melhor futebol', subMelhorFutebol: 'Suas três maiores notas do período.',
  tituloRecordesJanela: 'Recordes da janela', subRecordesJanela: 'Gol mais forte, maior goleada, mais gols.',
  nadaNoPeriodo: 'Nada no período.', maiorNota: '{n}ª maior nota', maiorGoleada: 'maior goleada',
  maisGolsPartida: 'mais gols na partida', virada: 'Virada', wo: 'W.O.',
  // Matches.tsx#Destaques "reviver" whys — used to be an
  // `if (lang === 'en')` branch (the other 9 languages fell back to pt-BR forever).
  porqueViradaRegulamento: 'virada no tempo normal',
  porqueGolUnico: 'decidida por um gol', porqueJogoAberto: 'jogo aberto',
  porqueViradaDe_one: 'virada de {n}', porqueViradaDe_other: 'virada de {n}',
  // A badge distinct from "wo"/Forfeit above — same "W.O." text, the
  // `walkover` field is optional (the server side of this merge isn't final yet).
  walkover: 'W.O.',
  avisoWalkover: 'Partida encerrada antecipadamente — os números de ritmo abaixo não refletem uma partida completa.',
  // Post-outage resume: the match the outage interrupted. Placed next to
  // avisoWalkover on purpose — both describe a match that didn't end normally.
  abandonada: 'Abandonada',
  avisoAbandonada: 'Partida interrompida antes do fim — não conta como vitória nem derrota, e não tem Statfeed Score.',
  abandonadasContagem_one: '{n} abandonada', abandonadasContagem_other: '{n} abandonadas',
  periodo7: 'Últimos 7 dias', periodo15: 'Últimos 15 dias', periodo30: 'Últimos 30 dias', periodoSempre: 'Desde sempre',

  partidasContagem_one: '{n} partida', partidasContagem_other: '{n} partidas',

  // Matches.tsx#sinopse — the 6 rules of the listing's deterministic
  // synopsis, previously hardcoded with an `if (lang === 'en')` branch (sinopseEn) that
  // the 9 other languages would have silently fallen through to pt-BR on. {golPl} comes
  // from golPl() (Matches.tsx, Intl.PluralRules) — the other keys ({n}/{meu}/{dele}/
  // {chutes}/{total}/{diff}/{ot}) are simple placeholders via fmt() (match/shared.tsx).
  sinopseOt: 'Empatou no tempo normal e se decidiu com {ot}s de prorrogação.',
  sinopseVirada: 'Esteve {n} {golPl} atrás e venceu por {meu}–{dele}.',
  sinopseSemDeficit: 'Nunca esteve atrás no placar — e mesmo assim perdeu.',
  sinopseGols: 'Seus {n} {golPl} em {chutes} finalizações.',
  sinopseGoleadaVenceu: 'Passeio de {meu}–{dele}.',
  sinopseGoleadaPerdeu: 'Atropelo: {dele}–{meu} contra.',
  sinopseDecidida: '{total} gols na partida, decidida por {diff}.',

  // players
  todosOsJogadores_one: 'Todos os {n} jogador que já cruzou seu caminho.',
  todosOsJogadores_other: 'Todos os {n} jogadores que já cruzaram seu caminho.',
  partidasJuntos: 'Partidas juntos', comoAliado: 'Como aliado', comoAdversario: 'Como adversário',
  lado: 'Lado', resultado: 'Resultado', golsDele: 'Gols dele', aliado: 'aliado', adversario: 'adversário',
  colunaJogador: 'Jogador', colunaPartidas: 'Partidas', colunaAliado: 'Aliado', colunaAdversario: 'Adversário',
  vdContra: 'V/D contra', ultimaVez: 'Última vez', ainguemAinda: 'Ainda ninguém — jogue algumas partidas.',
  // "recorrentes" filter (08/17): 354 of 745 players have just 1 match — the
  // "Recorrentes" pill starts on (hides one-match players); clicking turns it off
  // and reveals the long tail.
  buscarJogadorPlaceholder: 'Buscar jogador…', recorrentesBtn: 'Recorrentes',
  nenhumJogadorFiltro: 'Nenhum jogador bate com esse filtro.',

  // records
  recordesTitulo: 'Recordes',
  recordesIntro: 'Derivados do histórico a cada consulta — não há número guardado que possa envelhecer. Recorde batido hoje também aparece no HUD, entre partidas.',
  nenhumRecordeAinda: 'Nenhum recorde ainda — jogue algumas partidas.',
  colunaRecorde: 'Recorde', colunaMarca: 'Marca', colunaFaz: 'Faz', colunaPartida: 'Partida',
  hojeTag: 'HOJE', varias: 'várias', meuPerfilToques: 'Meu perfil de toques',
  semToquesPeriodo: 'Sem toques mapeados neste período.',

  // settings — rest of the screen (language already had keys since D3)
  mostrarSeletorDash: 'Mostrar o seletor de dashboard no topo da tela',
  mostrarSeletorDashSub: 'Com o seletor oculto, o Dashboard abre sempre na variante padrão abaixo.',
  dashboardPadrao: 'Dashboard padrão',
  dashboardPadraoSub: 'A variante aberta ao entrar no portal (e a fixa, se o seletor estiver oculto).',
  leituraPadrao: 'Leitura padrão da partida',
  leituraPadraoSub: 'As três leituras mostram os mesmos dados; o dropdown na página troca a qualquer momento.',
  emTraducao: ' — em tradução',
  notaSemTraducaoPre: 'Este idioma ainda ', notaSemTraducaoBold: 'não tem tradução revisada',
  notaSemTraducaoPos: ': a interface segue em português até um falante nativo revisar. A direção do texto, a tipografia e o formato de números já respondem à escolha.',
  notaSemGlifosPre: 'A fonte da casa (Rajdhani) ', notaSemGlifosBold: 'não tem glifos para este alfabeto',
  notaSemGlifosPos: ' — a interface usa a fonte do sistema aqui.',
  notaArabe: ' O árabe é cursivo conectado, então o espaçamento entre letras vai a zero para não quebrar as ligaduras.',

  // Compare.tsx
  cmpTitulo: 'Comparar períodos', periodoA: 'Período A', periodoB: 'Período B',
  winRatePct: 'Win rate (%)', cmpGolsPartida: 'Gols / partida', cmpGolsTotal: 'Gols (total)',
  compChutes: 'Chutes', compRatingMedio: 'Rating médio', cmpMetrica: 'Métrica', cmpEvolucao: 'Evolução',

  // Periods.tsx
  periodosTitulo: 'Temporadas & Períodos',
  periodosIntro: 'Crie janelas de tempo personalizadas para medir e comparar sua evolução.',
  novaTemporada: 'Nova temporada / período', nomeExemploPlaceholder: 'Nome (ex.: Treino de aéreo)',
  deLabel: 'de', ateLabel: 'até', criarBtn: 'Criar', mesesAutomaticos: 'Meses automáticos',
  personalizadosTitulo: 'Personalizados', nomeHeader: 'Nome', fimHeader: 'Fim', abertoLabel: 'aberto',
  excluirBtn: 'Excluir', nenhumPeriodoPersonalizado: 'Nenhum período personalizado ainda.',

  // Ranks.tsx
  ranksIntro: 'A API não expõe o rank competitivo — registre em 2 cliques ao fim de uma sessão ranqueada.',
  divN: 'Div {n}', nenhumRankAinda: 'Nenhum rank registrado ainda.', registrarRankAtual: 'Registrar rank atual',
  registrarBtn: 'Registrar', progressaoLabel: 'Progressão {pl}',
  // rank-name axis (08/17, from the Competitive Rank spec) — a summary phrase in the
  // style of the Manchete's deck(), but as a dictionary template (not `if lang==='en'`):
  // all 11 languages need the real phrase, not just pt-BR/en.
  progressaoSubiuDivisoes_one: 'Subiu {n} divisão desde o primeiro registro.',
  progressaoSubiuDivisoes_other: 'Subiu {n} divisões desde o primeiro registro.',
  progressaoCaiuDivisoes_one: 'Caiu {n} divisão desde o primeiro registro.',
  progressaoCaiuDivisoes_other: 'Caiu {n} divisões desde o primeiro registro.',
  progressaoEstavel: 'Sem mudança de divisão desde o primeiro registro.',
  progressaoUmRegistro: 'Só 1 registro em {pl} — registre de novo pra ver a evolução.',

  // MonthlyReport.tsx
  vitoriasPorMes: 'Vitórias por mês', golsPartidaPorMes: 'Gols / partida por mês',
  mesHeader: 'Mês', vdBarra: 'V/D', winRateHeader: 'Win rate', golsPtHeader: 'Gols/pt', ratingHeader: 'Rating',
  vsMesAnterior: 'vs mês anterior',

  // PeriodPicker.tsx
  presetHoje: 'Hoje',

  // Charts.tsx
  poucosDadosGrafico: 'poucos dados para o gráfico',

  // Dashboard.tsx / Matches.tsx — variant-selector labels (a review finding)
  dashVarEstudio: 'Estúdio', dashVarManchete: 'Manchete', dashVarCockpit: 'Cockpit',
  matchVarTransmissao: 'Transmissão', matchVarDossie: 'Dossiê', matchVarCronica: 'Crônica',

  // Config.tsx — Simulated Tournament start button (T4).
  // The opt-in lives in the PORTAL, never the HUD ("the HUD never prompts").
  torneioConfigTitulo: 'Torneio simulado',
  torneioConfigDescricao: 'Uma chave fictícia acompanha sua sessão real — vença partidas de verdade para avançar. É drama emprestado, não mais um torneio pra organizar.',
  torneioIniciarBotao: 'Iniciar torneio simulado',
  torneioAbandonarBotao: 'Abandonar torneio',
  torneioEmAndamento: 'Torneio em andamento',

  // Statfeed Score: attached percentile, garbage-time cutoff, score receipt,
  // "carried the team and still lost". notaPercentilLinha: {band} and {n} come from
  // PeriodStats.notaPercentil/MatchDetail.notaPercentil (band = 5pp bucket,
  // n = sample size) — same line in the Dashboard's gauge and the Dossie's KPI.
  notaPercentilLinha: 'melhor que ~{band}% desta base · n={n} atuações',
  garbageGoalsAviso_one: 'Jogo decidido: {n} gol em vantagem de +3 ou mais valeu menos na nota.',
  garbageGoalsAviso_other: 'Jogo decidido: {n} gols em vantagem de +3 ou mais valeram menos na nota.',
  reciboDaNotaLink: 'Recibo da nota (JSON)',
  carregouBadge: 'CARREGOU',

  // ══ Portal sections — each section owns ONLY the keys with its own
  // prefix; never rename/delete an existing key. Markers with blank
  // lines between them keep merges conflict-free. ══

  // ── STATISTICS (est* prefix) ──
  // Vocabulary review: the pt-BR labels say "conversion" instead of "accuracy" —
  // every Shot in RL already goes toward a goal —, "first touch on kickoff"
  // instead of "kickoffs won" (winning the kickoff, to the community, means
  // keeping the ball), and "match score" instead of "points" (collided with
  // Statfeed Score). estMais is a template with the already-existing label inside it
  // ({m}): .eyebrow is uppercased via CSS, so the case of the embedded word
  // doesn't matter in any of the 11 scripts.
  estNav: 'Estatísticas', estResumo: 'Resumo', estProducao: 'Produção',
  estPorModo: 'Por modo', estPorArena: 'Por arena', estModo: 'Modo',
  estLances: 'Lances', estGols: 'Os gols', estExtremos: 'Extremos de partida',
  estResultados: 'Resultados',
  estMinutos: 'Minutos jogados', estKickoffs: 'Primeiro toque no kickoff',
  estTotal: 'Total', estConversao: 'Conversão', estScore: 'Score da partida', estBoost: 'Boost gasto',
  estCrossbarLados: '{off} ofensiva · {def} defensiva',
  estSemLances: 'Nenhum outro lance registrado no período.',
  estGolMaisRapido: 'Gol mais rápido', estGolMaisDevagar: 'Gol mais devagar',
  estGolMaisLonge: 'Gol mais longe', estGolMaisPerto: 'Gol mais perto', estGolMaisAlto: 'Gol mais alto',
  estGolMaisCedo: 'Gol mais cedo', estGolMaisTarde: 'Gol mais tarde',
  estGolsOt: 'Gols na prorrogação', estGolsAssistidos: 'Gols com assistência',
  estMediaVelocidade: 'Velocidade média', estMediaDistancia: 'Distância média', estMediaAltura: 'Altura média',
  estDeNGols: 'de {n} gols medidos', estDeNPartidas: 'de {n} partidas', estOutras: 'outras ({n})',
  estMais: 'Mais {m}', estMelhorNota: 'Melhor nota', estPiorNota: 'Pior nota',
  estPiorDerrota: 'Pior derrota', estPartidaMaisLonga: 'Partida mais longa',
  estMaiorProrrogacao: 'Maior prorrogação',
  estViradas: 'Viradas', estHatTricks: 'Partidas com 3+ gols', estHatTrickSub: 'marcados',
  estGolsFeitos: 'Gols do meu time', estGolsSofridos: 'Gols sofridos', estSaldo: 'Saldo de gols',
  estCleanSheets: 'Sem sofrer gol', estUltimoMinuto: 'Sofridos no último minuto',
  estVdProrrogacao: 'V/D na prorrogação', estVdUmGol: 'V/D em jogo de 1 gol',
  estProrrogacoes: 'Prorrogações', estOtSomado: '{clock} somados',
  estForfeits: 'Desistências', estAbandonadas: 'Abandonadas',
  estSequenciaAtual: 'Sequência atual', estPiorSequencia: 'Pior sequência de derrotas',


  // ── RECORDS / COMPARE / MONTHLY (vit* prefix) ──


  // ── PLAYERS / SEASONS / RANK / SETTINGS (cad* prefix) ──
  // title of the automatic-month .pill (Periods.tsx) — the link already takes the month to Compare
  cadCompararMes: 'Comparar {m}',

  // ── YOUR PROFILES (profiles* prefix) — Settings › Your profiles + Dashboard card (multi-profile owner) ──
  profilesTitle: 'Seus perfis',
  profilesIntro: 'Cada conta sua (Steam, Epic…) é um perfil. A carreira soma todos eles.',
  profilesLoading: 'Carregando seus perfis…',
  profilesLoadError: 'Não consegui carregar seus perfis.',
  profilesRetry: 'Tentar de novo',
  profilesEmptyTitle: 'Nenhum perfil seu ainda',
  profilesEmptyHint: 'Abra o HUD durante uma partida e escolha o seu jogador na lista que aparece. Depois disso, suas partidas passam a contar aqui.',
  profilesMatchCount_one: '{n} partida',
  profilesMatchCount_other: '{n} partidas',
  profilesLastSeen: 'Visto por último: {when}',
  profilesRemove: 'Remover',
  profilesRemoveTitle: 'Remover {name}?',
  profilesRemoveLeaves_one: '{n} partida deste perfil sai da sua carreira.',
  profilesRemoveLeaves_other: '{n} partidas deste perfil saem da sua carreira.',
  profilesRemoveShared: 'As que outro perfil seu também jogou continuam contadas.',
  profilesRemoveNothingDeleted: 'Nada é apagado: as partidas continuam guardadas. Se o perfil aparecer em {dismissed} ou em {shared}, dá para somá-lo de novo por lá.',
  profilesRemoveLast: 'Este é o seu último perfil: a carreira fica vazia até você escolher um perfil de novo.',
  profilesRemoveConfirm: 'Remover perfil',
  profilesCancel: 'Cancelar',
  profilesIsMine: 'É meu',
  profilesNotMe: 'Não sou eu',
  profilesNoneOfThese: 'Nenhum destes',
  profilesNoOtherAccount: 'Não tenho outra conta',
  profilesAskAgain: 'Voltar a perguntar',
  profilesQuestion_one: 'Este perfil também é você?',
  profilesQuestion_other: 'Qual destes é você?',
  profilesPresence_one: 'Esteve em {n} partida gravada sem perfil seu.',
  profilesPresence_other: 'Esteve em {n} partidas gravadas sem perfil seu.',
  profilesOthersTitle: 'Outros jogadores das partidas sem perfil seu',
  profilesSharedTitle: 'Já jogaram com você',
  profilesDismissedTitle: 'Dispensados',
  profilesDismissedHint: 'Você disse “não sou eu” para estes. Se foi engano, é só somar de novo.',
  profilesSharedReason_one: 'Já jogou {n} partida com um perfil seu.',
  profilesSharedReason_other: 'Já jogou {n} partidas com um perfil seu.',
  profilesIsMineAnyway: 'É meu mesmo assim',
  profilesAnywayTitle: 'Somar {name} mesmo assim?',
  profilesAnywayText: 'Quem já jogou com um perfil seu costuma ser outra pessoa. Some só se for mesmo outra conta sua: as partidas dele entram na sua carreira.',
  profilesAnywayConfirm: 'Somar mesmo assim',
  profilesEntered_one: '{n} partida de {name} entrou na sua carreira.',
  profilesEntered_other: '{n} partidas de {name} entraram na sua carreira.',
  profilesUndo: 'Desfazer',
  profilesUndone: '{name} saiu da sua carreira e agora está em {where}. Você não será mais perguntado sobre ele; para somar de novo, use o botão lá.',
  profilesUndoneShared: '{name} saiu da sua carreira e agora está em {where}. Para somar de novo, use o botão lá.',
  profilesUndoneUnlisted: '{name} saiu da sua carreira. Nada foi apagado, mas este perfil não aparece nas listas desta tela, então por aqui não há como somá-lo de novo.',
  profilesNoOtherAccountHint: 'Isto desliga a pergunta de vez. Para religar: {where} › {action}.',
  profilesRemoveNothingDeletedLast: 'Nada é apagado: as partidas continuam guardadas. Para somar este perfil de novo, abra o HUD numa partida e escolha seu jogador.',
  profilesDismissedNotice: 'Anotado: você não será mais perguntado sobre esses perfis. Para voltar atrás: {where}.',
  profilesListRefreshed: 'A lista estava desatualizada e foi recarregada.',
  profilesClose: 'Fechar',
  profilesQuestionOff: 'Você disse que não tem outra conta, então o Statfeed não pergunta mais.',
  profilesOrphans_one: '{n} partida real sem perfil seu',
  profilesOrphans_other: '{n} partidas reais sem perfil seu',
  profilesOpen: 'Abrir Seus perfis',
};
