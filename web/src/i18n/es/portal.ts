// web/src/i18n/es/portal.ts
// Spanish translation of ../pt-BR/portal.ts (source of intent) with
// ../en/portal.ts as the register reference. Parity checked at compile time
// by `satisfies Record<DictKey, string>` in ./index.ts.
export const portal = {
  partidas: 'Partidas', configuracoes: 'Configuración', idioma: 'Idioma',
  idiomaInterface: 'Idioma de la interfaz',
  idiomaAjuda: 'Aplica al portal, el HUD y el overlay.',
  vitoria: 'Victoria', derrota: 'Derrota', prorrogacao: 'Prórroga',
  letraVitoria: 'V', letraDerrota: 'D',
  gols: 'Goles', assistencias: 'Asistencias', defesas: 'Paradas',
  finalizacoes: 'Tiros', demolicoes: 'Demoliciones', toques: 'Toques',
  posse: 'Posesión de balón', jogador: 'Jugador', duracao: 'Duración',
  melhorGol: 'Mejor gol', placar: 'Marcador', arena: 'Arena', quando: 'Cuándo',
  salvo: 'Guardado.', erroSalvar: 'Error al guardar — ¿el servidor está activo?',

  // navigation / global chrome
  carregando: 'Cargando…', erro: 'Error', erroPrefixo: 'Error: ',
  navDashboard: 'Dashboard', navTemporadas: 'Temporadas', navComparar: 'Comparar',
  navJogadores: 'Jugadores', navRecordes: 'Récords', navRank: 'Rango competitivo',
  navMensal: 'Informe mensual', navHud: 'HUD en vivo',
  ariaTrocarDashboard: 'Cambiar dashboard', ariaTrocarLeitura: 'Cambiar vista de la partida',
  ariaPeriodo: 'Período', ariaArena: 'Arena',
  voltarPartidas: '← Partidas', voltar: '← Volver',
  naoEncontrada: 'Partida no encontrada.', jogadorNaoEncontrado: 'Jugador no encontrado.',

  // dashboard · Estudio
  aForma: 'La forma', ultimas10: 'últimas 10 partidas', serieAberta: 'Sin racha activa',
  hoje: 'hoy', ontemMin: 'ayer', dias7: '7 días', melhorSequencia: 'mejor racha',
  statfeedScoreMedio: 'Statfeed Score promedio', desdeSempreMin: 'siempre', de10: 'de 10',
  ultimos7Dias: 'últimos 7 días', recordeRecente: 'Récord reciente', numaPartida: 'en una partida',
  melhorMarcaDefensiva: 'mejor marca defensiva hasta ahora.', oCanhao: 'El cañón',
  golMaisForteTemporada: 'gol más fuerte de la temporada', reencontroTitulo: 'Cara conocida',
  oRandomQueMaisCruzou: 'el random con quien más te has cruzado.',
  ultimasPartidas: 'Últimas partidas', minhaLinha: 'Mi línea', pts: 'Pts', rsHeader: 'SFS',
  nenhumaPartidaAinda: 'Todavía no hay partidas.',
  sigGols: 'G', sigAssist: 'A', sigDefesas: 'Pa', sigChutes: 'Ti', sigDemos: 'Dm',
  sigCenter: 'Ce', sigClear: 'Cl',

  // dashboard · Titular
  semPartidasAindaMin: 'Sin partidas todavía', desdeLabel: 'Desde', aproveitamentoDe: 'de victorias.',
  fichaDeRecordes: 'Ficha de récords', temporadaPartidaAPartida: 'La temporada, partida a partida — los puntos son partidos, la línea es la media móvil (7)',
  zonaBoa: 'ZONA BUENA (≥7)', zonaRuim: 'ZONA MALA (<5)', notaAMelhor: 'nota {n} — la mejor',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  mancheteDeck: 'Son {wins} {vitoriaPl} en {matches} {partidasPl}, con {goals} {golsPl}, {assists} {assistsPl} y {mvps} MVPs. El Statfeed Score promedio de la temporada es {avgRating}{bestNote}.',
  mancheteMelhorNoite: ' — y la mejor noche cerró con una nota de {rating}',
  semPartidasNoPeriodo: 'Sin partidas en este período.', mediaMovel: 'media móvil',
  gpKpi: 'goles / partida', precisaoChute: 'precisión de tiro', vd: 'V · D',

  // dashboard · Cockpit
  rs7dias: 'Statfeed Score · 7 días', winrate7dias: 'Win rate · 7 días', golsPartida7: 'Goles/partida · 7 días',
  defesasPartida7: 'Paradas/partida · 7 días', precisao7: 'Precisión · 7 días', partidas7: 'Partidas · 7 días',
  vsSempre: 'vs siempre', desdeSempreSufixo: 'siempre',
  rsTendencia: 'Statfeed Score · tendencia de la temporada', atividadePorDia: 'Actividad · partidas por día',
  porPartida7vsSempre: 'Por partida · 7 días vs siempre', semPartidas: 'Sin partidas.',
  ultimos7DiasLegenda: 'Últimos 7 días', minColuna: 'Mín', linhaColuna: 'Línea',
  catGols: 'Goles', catAssist: 'Asist.', catDefesas: 'Paradas', catChutes: 'Tiros', porPartida: 'por partida',

  // matches · listing
  prorrogacaoBtn: 'Prórroga', viradaBtn: 'Remontada', hatTrickMeuBtn: 'Mi hat-trick',
  vitoriasBtn: 'Victorias', derrotasBtn: 'Derrotas', limpar: 'Limpiar', todasArenas: 'Todas las arenas',
  nenhumaComFiltros: 'Ninguna partida con esos filtros.', nenhumaNoPeriodo: 'Ninguna partida en el período.',
  golsSeus: 'goles marcados', destaquesColuna: 'Destacados', melhorGolColuna: 'Mejor gol', duracaoColuna: 'Duración',
  tituloReviver: 'Para revivir', subReviver: 'Prórroga, remontada o definida en la última jugada.',
  tituloMelhorFutebol: 'Tu mejor fútbol', subMelhorFutebol: 'Tus tres mejores notas del período.',
  tituloRecordesJanela: 'Récords del período', subRecordesJanela: 'Gol más fuerte, mayor goleada, más goles.',
  nadaNoPeriodo: 'Nada en el período.', maiorNota: '{n}ª mejor nota', maiorGoleada: 'mayor goleada',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  porqueViradaRegulamento: 'remontada en el tiempo reglamentario',
  porqueGolUnico: 'decidido por un gol', porqueJogoAberto: 'partido abierto',
  porqueViradaDe_one: 'remontada de {n}', porqueViradaDe_other: 'remontada de {n}',
  maisGolsPartida: 'más goles en la partida', virada: 'Remontada', wo: 'W.O.',
  walkover: 'W.O.',
  avisoWalkover: 'La partida terminó antes de tiempo — las cifras de ritmo de abajo no reflejan una partida completa.',
  // Post-outage resume: the match the outage interrupted. Placed next to
  // avisoWalkover on purpose — both describe a match that didn't end normally.
  abandonada: 'Abandonada',
  avisoAbandonada: 'Partida interrumpida antes del final — no cuenta como victoria ni como derrota, y no tiene Statfeed Score.',
  abandonadasContagem_one: '{n} abandonada', abandonadasContagem_other: '{n} abandonadas',
  periodo7: 'Últimos 7 días', periodo15: 'Últimos 15 días', periodo30: 'Últimos 30 días', periodoSempre: 'Siempre',

  partidasContagem_one: '{n} partida', partidasContagem_other: '{n} partidas',

  // Matches.tsx#sinopse — see ../pt-BR/portal.ts for the full
  // comment (same keys, mirrored).
  sinopseOt: 'Empató en el tiempo reglamentario y se decidió con {ot}s de prórroga.',
  sinopseVirada: 'Estuvo {n} {golPl} abajo y ganó {meu}–{dele}.',
  sinopseSemDeficit: 'Nunca estuvo abajo en el marcador — y aun así perdió.',
  sinopseGols: 'Tus {n} {golPl} en {chutes} tiros.',
  sinopseGoleadaVenceu: 'Paseo de {meu}–{dele}.',
  sinopseGoleadaPerdeu: 'Goleada en contra: {dele}–{meu}.',
  sinopseDecidida: '{total} goles en la partida, decidida por {diff}.',

  // players
  todosOsJogadores_one: 'Todos los {n} jugador que ya se cruzó en tu camino.',
  todosOsJogadores_other: 'Todos los {n} jugadores que ya se cruzaron en tu camino.',
  partidasJuntos: 'Partidas juntos', comoAliado: 'Como aliado', comoAdversario: 'Como rival',
  lado: 'Lado', resultado: 'Resultado', golsDele: 'Sus goles', aliado: 'aliado', adversario: 'rival',
  colunaJogador: 'Jugador', colunaPartidas: 'Partidas', colunaAliado: 'Aliado', colunaAdversario: 'Rival',
  vdContra: 'V/D en contra', ultimaVez: 'Última vez', ainguemAinda: 'Todavía nadie — juega algunas partidas.',
  buscarJogadorPlaceholder: 'Buscar jugador…', recorrentesBtn: 'Recurrentes',
  nenhumJogadorFiltro: 'Ningún jugador coincide con este filtro.',

  // records
  recordesTitulo: 'Récords',
  recordesIntro: 'Derivados del historial en cada consulta — no hay ningún número guardado que pueda quedar obsoleto. Un récord roto hoy también aparece en el HUD, entre partidas.',
  nenhumRecordeAinda: 'Todavía no hay récords — juega algunas partidas.',
  colunaRecorde: 'Récord', colunaMarca: 'Marca', colunaFaz: 'Cuándo', colunaPartida: 'Partida',
  hojeTag: 'HOY', varias: 'varias', meuPerfilToques: 'Mi perfil de toques',
  semToquesPeriodo: 'Sin toques registrados en este período.',

  // settings — rest of the screen
  mostrarSeletorDash: 'Mostrar el selector de dashboard en la parte superior de la pantalla',
  mostrarSeletorDashSub: 'Con el selector oculto, el Dashboard siempre abre en la variante predeterminada de abajo.',
  dashboardPadrao: 'Dashboard predeterminado',
  dashboardPadraoSub: 'La variante que se abre al entrar al portal (y la fija, si el selector está oculto).',
  leituraPadrao: 'Vista predeterminada de la partida',
  leituraPadraoSub: 'Las tres vistas muestran los mismos datos; el menú desplegable de la página cambia en cualquier momento.',
  emTraducao: ' — en traducción',
  notaSemTraducaoPre: 'Este idioma todavía no tiene una ', notaSemTraducaoBold: 'traducción revisada',
  notaSemTraducaoPos: ': la interfaz permanece en portugués hasta que un hablante nativo la revise. La dirección del texto, la tipografía y el formato de números ya responden a tu elección.',
  notaSemGlifosPre: 'La fuente de la casa (Rajdhani) ', notaSemGlifosBold: 'no tiene glifos para este alfabeto',
  notaSemGlifosPos: ' — la interfaz usa la fuente del sistema aquí.',
  notaArabe: ' El árabe es cursivo y conectado, así que el espaciado entre letras se reduce a cero aquí para no romper las ligaduras.',

  // Compare.tsx
  cmpTitulo: 'Comparar períodos', periodoA: 'Período A', periodoB: 'Período B',
  winRatePct: 'Win rate (%)', cmpGolsPartida: 'Goles / partida', cmpGolsTotal: 'Goles (total)',
  compChutes: 'Tiros', compRatingMedio: 'Rating promedio', cmpMetrica: 'Métrica', cmpEvolucao: 'Evolución',

  // Periods.tsx
  periodosTitulo: 'Temporadas y Períodos',
  periodosIntro: 'Crea ventanas de tiempo personalizadas para medir y comparar tu evolución.',
  novaTemporada: 'Nueva temporada / período', nomeExemploPlaceholder: 'Nombre (ej.: Entrenamiento de aéreos)',
  deLabel: 'desde', ateLabel: 'hasta', criarBtn: 'Crear', mesesAutomaticos: 'Meses automáticos',
  personalizadosTitulo: 'Personalizados', nomeHeader: 'Nombre', fimHeader: 'Fin', abertoLabel: 'abierto',
  excluirBtn: 'Eliminar', nenhumPeriodoPersonalizado: 'Todavía no hay períodos personalizados.',

  // Ranks.tsx
  ranksIntro: 'La API no expone tu rango competitivo — regístralo en 2 clics al final de una sesión clasificatoria.',
  divN: 'Div {n}', nenhumRankAinda: 'Todavía no hay rango registrado.', registrarRankAtual: 'Registrar rango actual',
  registrarBtn: 'Registrar', progressaoLabel: 'Progresión {pl}',
  progressaoSubiuDivisoes_one: 'Subió {n} división desde el primer registro.',
  progressaoSubiuDivisoes_other: 'Subió {n} divisiones desde el primer registro.',
  progressaoCaiuDivisoes_one: 'Bajó {n} división desde el primer registro.',
  progressaoCaiuDivisoes_other: 'Bajó {n} divisiones desde el primer registro.',
  progressaoEstavel: 'Sin cambio de división desde el primer registro.',
  progressaoUmRegistro: 'Solo 1 registro en {pl} — vuelve a registrar para ver la evolución.',

  // MonthlyReport.tsx
  vitoriasPorMes: 'Victorias por mes', golsPartidaPorMes: 'Goles / partida por mes',
  mesHeader: 'Mes', vdBarra: 'V/D', winRateHeader: 'Win rate', golsPtHeader: 'Goles/p', ratingHeader: 'Rating',
  vsMesAnterior: 'vs mes anterior',

  // PeriodPicker.tsx
  presetHoje: 'Hoy',

  // Charts.tsx
  poucosDadosGrafico: 'pocos datos para el gráfico',

  // Dashboard.tsx / Matches.tsx — variant selector labels
  dashVarEstudio: 'Estudio', dashVarManchete: 'Titular', dashVarCockpit: 'Cockpit',
  matchVarTransmissao: 'Transmisión', matchVarDossie: 'Dosier', matchVarCronica: 'Crónica',

  // Config.tsx — Simulated Tournament start button (T4).
  torneioConfigTitulo: 'Torneo simulado',
  torneioConfigDescricao: 'Una llave ficticia acompaña tu sesión real — gana partidas de verdad para avanzar. Es drama prestado, no un torneo más para organizar.',
  torneioIniciarBotao: 'Iniciar torneo simulado',
  torneioAbandonarBotao: 'Abandonar torneo',
  torneioEmAndamento: 'Torneo en curso',

  // See ../pt-BR/portal.ts for the block comment (same keys).
  notaPercentilLinha: 'mejor que ~{band}% de esta base · n={n} actuaciones',
  garbageGoalsAviso_one: 'Partido decidido: {n} gol con ventaja de +3 o más valió menos en la nota.',
  garbageGoalsAviso_other: 'Partido decidido: {n} goles con ventaja de +3 o más valieron menos en la nota.',
  reciboDaNotaLink: 'Recibo de la nota (JSON)',
  carregouBadge: 'CARGÓ',

  // ══ Portal sections — each section owns ONLY the keys with its own
  // prefix; never rename/delete an existing key. Markers with blank
  // lines between them keep merges conflict-free. ══

  // ── STATISTICS (est* prefix) ──
  estNav: 'Estadísticas', estResumo: 'Resumen', estProducao: 'Producción',
  estPorModo: 'Por modo', estPorArena: 'Por arena', estModo: 'Modo',
  estLances: 'Jugadas', estGols: 'Los goles', estExtremos: 'Extremos de partido',
  estResultados: 'Resultados',
  estMinutos: 'Minutos jugados', estKickoffs: 'Primer toque en el saque',
  estTotal: 'Total', estConversao: 'Conversión', estScore: 'Puntuación del partido', estBoost: 'Boost gastado',
  estCrossbarLados: '{off} ofensivo · {def} defensivo',
  estSemLances: 'Ninguna otra jugada registrada en el período.',
  estGolMaisRapido: 'Gol más rápido', estGolMaisDevagar: 'Gol más lento',
  estGolMaisLonge: 'Gol más lejano', estGolMaisPerto: 'Gol más cercano', estGolMaisAlto: 'Gol más alto',
  estGolMaisCedo: 'Gol más temprano', estGolMaisTarde: 'Gol más tardío',
  estGolsOt: 'Goles en la prórroga', estGolsAssistidos: 'Goles con asistencia',
  estMediaVelocidade: 'Velocidad media', estMediaDistancia: 'Distancia media', estMediaAltura: 'Altura media',
  estDeNGols: 'de {n} goles medidos', estDeNPartidas: 'de {n} partidos', estOutras: 'otras ({n})',
  estMais: 'Más {m}', estMelhorNota: 'Mejor nota', estPiorNota: 'Peor nota',
  estPiorDerrota: 'Peor derrota', estPartidaMaisLonga: 'Partido más largo',
  estMaiorProrrogacao: 'Prórroga más larga',
  estViradas: 'Remontadas', estHatTricks: 'Partidos con 3+ goles', estHatTrickSub: 'marcados',
  estGolsFeitos: 'Goles de mi equipo', estGolsSofridos: 'Goles encajados', estSaldo: 'Diferencia de goles',
  estCleanSheets: 'Sin encajar', estUltimoMinuto: 'Encajados en el último minuto',
  estVdProrrogacao: 'V/D en la prórroga', estVdUmGol: 'V/D en partidos de 1 gol',
  estProrrogacoes: 'Prórrogas', estOtSomado: '{clock} en total',
  estForfeits: 'Abandonos', estAbandonadas: 'Abandonados',
  estSequenciaAtual: 'Racha actual', estPiorSequencia: 'Peor racha de derrotas',


  // ── RECORDS / COMPARE / MONTHLY (vit* prefix) ──


  // ── PLAYERS / SEASONS / RANK / SETTINGS (cad* prefix) ──
  // title of the automatic-month .pill (Periods.tsx) — the link already takes the month to Compare
  cadCompararMes: 'Comparar {m}',

  // ── YOUR PROFILES (profiles* prefix) — Settings › Your profiles + Dashboard card (multi-profile owner) ──
  profilesTitle: 'Tus perfiles',
  profilesIntro: 'Cada cuenta tuya (Steam, Epic…) es un perfil. Tu carrera los suma todos.',
  profilesLoading: 'Cargando tus perfiles…',
  profilesLoadError: 'No pude cargar tus perfiles.',
  profilesRetry: 'Reintentar',
  profilesEmptyTitle: 'Aún no tienes ningún perfil',
  profilesEmptyHint: 'Abre el HUD durante una partida y elige tu jugador en la lista que aparece. Después, tus partidas cuentan aquí.',
  profilesMatchCount_one: '{n} partida',
  profilesMatchCount_other: '{n} partidas',
  profilesLastSeen: 'Visto por última vez: {when}',
  profilesRemove: 'Quitar',
  profilesRemoveTitle: '¿Quitar a {name}?',
  profilesRemoveLeaves_one: '{n} partida de este perfil sale de tu carrera.',
  profilesRemoveLeaves_other: '{n} partidas de este perfil salen de tu carrera.',
  profilesRemoveShared: 'Las que otro perfil tuyo también jugó siguen contando.',
  profilesRemoveNothingDeleted: 'No se borra nada: las partidas siguen guardadas. Si el perfil aparece en {dismissed} o en {shared}, puedes sumarlo otra vez desde allí.',
  profilesRemoveLast: 'Este es tu último perfil: la carrera queda vacía hasta que elijas un perfil de nuevo.',
  profilesRemoveConfirm: 'Quitar perfil',
  profilesCancel: 'Cancelar',
  profilesIsMine: 'Es mío',
  profilesNotMe: 'No soy yo',
  profilesNoneOfThese: 'Ninguno de estos',
  profilesNoOtherAccount: 'No tengo otra cuenta',
  profilesAskAgain: 'Volver a preguntar',
  profilesQuestion_one: '¿Este perfil también eres tú?',
  profilesQuestion_other: '¿Cuál de estos eres tú?',
  profilesPresence_one: 'Estuvo en {n} partida grabada sin perfil tuyo.',
  profilesPresence_other: 'Estuvo en {n} partidas grabadas sin perfil tuyo.',
  profilesOthersTitle: 'Otros jugadores de partidas sin perfil tuyo',
  profilesSharedTitle: 'Ya jugaron contigo',
  profilesDismissedTitle: 'Descartados',
  profilesDismissedHint: 'Dijiste «no soy yo» a estos. Si fue un error, súmalos de nuevo.',
  profilesSharedReason_one: 'Ya jugó {n} partida con un perfil tuyo.',
  profilesSharedReason_other: 'Ya jugó {n} partidas con un perfil tuyo.',
  profilesIsMineAnyway: 'Es mío de todos modos',
  profilesAnywayTitle: '¿Sumar a {name} de todos modos?',
  profilesAnywayText: 'Quien ya jugó con un perfil tuyo suele ser otra persona. Suma solo si de verdad es otra cuenta tuya: sus partidas entran en tu carrera.',
  profilesAnywayConfirm: 'Sumar de todos modos',
  profilesEntered_one: '{n} partida de {name} entró en tu carrera.',
  profilesEntered_other: '{n} partidas de {name} entraron en tu carrera.',
  profilesUndo: 'Deshacer',
  profilesUndone: '{name} salió de tu carrera y ahora está en {where}. Ya no se te preguntará por él; para sumarlo otra vez, usa el botón de allí.',
  profilesUndoneShared: '{name} salió de tu carrera y ahora está en {where}. Para sumarlo otra vez, usa el botón de allí.',
  profilesUndoneUnlisted: '{name} salió de tu carrera. No se borró nada, pero este perfil no aparece en las listas de esta pantalla, así que desde aquí no hay forma de sumarlo otra vez.',
  profilesNoOtherAccountHint: 'Esto desactiva la pregunta para siempre. Para reactivarla: {where} › {action}.',
  profilesRemoveNothingDeletedLast: 'No se borra nada: las partidas siguen guardadas. Para sumar este perfil otra vez, abre el HUD durante una partida y elige tu jugador.',
  profilesDismissedNotice: 'Anotado: ya no se te preguntará por estos perfiles. Para rectificar: {where}.',
  profilesListRefreshed: 'La lista estaba desactualizada y se recargó.',
  profilesClose: 'Cerrar',
  profilesQuestionOff: 'Dijiste que no tienes otra cuenta, así que Statfeed deja de preguntar.',
  profilesOrphans_one: '{n} partida real sin perfil tuyo',
  profilesOrphans_other: '{n} partidas reales sin perfil tuyo',
  profilesOpen: 'Abrir Tus perfiles',
};
