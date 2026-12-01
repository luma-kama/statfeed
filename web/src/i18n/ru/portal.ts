// web/src/i18n/ru/portal.ts — Russian mirror of ../pt-BR/portal.ts. Parity
// checked at compile time by `satisfies Record<DictKey, string>` in ./index.ts.
//
// Vocabulary: score/stats follow the lexicon a Russian player reads on the
// Rocket League screen itself and in Russian sports scoreboards —
// Голы / Ассисты / Сейвы / Удары / Касания, В (win) and П (loss) in the
// win/loss columns. "Демо" (invariant) instead of "демонтажи": that's what
// the community says, and "демонтаж"'s plural doesn't fit a column.
//
// PLURAL: the engine reduces Intl.PluralRules to one/other, but Russian has
// one/few/many. Every `_other` here uses the MANY form (genitive plural) —
// wrong for 2–4 ("3 матчей" instead of "3 матча") and right for 5–20 and 0.
// The affected pairs are an engine limitation (the plural rule lives in code).
export const portal = {
  partidas: 'Матчи', configuracoes: 'Настройки', idioma: 'Язык',
  idiomaInterface: 'Язык интерфейса',
  idiomaAjuda: 'Действует для портала, HUD и оверлея.',
  vitoria: 'Победа', derrota: 'Поражение', prorrogacao: 'Овертайм',
  letraVitoria: 'В', letraDerrota: 'П',
  gols: 'Голы', assistencias: 'Ассисты', defesas: 'Сейвы',
  finalizacoes: 'Удары', demolicoes: 'Демо', toques: 'Касания',
  posse: 'Владение мячом', jogador: 'Игрок', duracao: 'Длительность',
  melhorGol: 'Лучший гол', placar: 'Счёт', arena: 'Арена', quando: 'Когда',
  salvo: 'Сохранено.', erroSalvar: 'Не удалось сохранить — сервер запущен?',

  // navigation / global chrome
  carregando: 'Загрузка…', erro: 'Ошибка', erroPrefixo: 'Ошибка: ',
  navDashboard: 'Дашборд', navTemporadas: 'Сезоны', navComparar: 'Сравнение',
  navJogadores: 'Игроки', navRecordes: 'Рекорды', navRank: 'Рейтинговый ранг',
  navMensal: 'Отчёт за месяц', navHud: 'HUD в эфире',
  ariaTrocarDashboard: 'Сменить дашборд', ariaTrocarLeitura: 'Сменить вид матча',
  ariaPeriodo: 'Период', ariaArena: 'Арена',
  voltarPartidas: '← Матчи', voltar: '← Назад',
  naoEncontrada: 'Матч не найден.', jogadorNaoEncontrado: 'Игрок не найден.',

  // dashboard · Студия
  aForma: 'Форма', ultimas10: 'последние 10 матчей', serieAberta: 'Серии нет',
  hoje: 'сегодня', ontemMin: 'вчера', dias7: '7 дней', melhorSequencia: 'лучшая серия',
  statfeedScoreMedio: 'Средний Statfeed Score', desdeSempreMin: 'за всё время', de10: 'из 10',
  ultimos7Dias: 'последние 7 дней', recordeRecente: 'Свежий рекорд', numaPartida: 'в одном матче',
  melhorMarcaDefensiva: 'лучшая игра в защите на сегодня.', oCanhao: 'Пушка',
  golMaisForteTemporada: 'самый мощный гол сезона', reencontroTitulo: 'Старый знакомый',
  oRandomQueMaisCruzou: 'рандом, который чаще всех попадался на твоём пути.',
  ultimasPartidas: 'Последние матчи', minhaLinha: 'Моя строка', pts: 'Очк.', rsHeader: 'SFS',
  nenhumaPartidaAinda: 'Матчей пока нет.',
  sigGols: 'Г', sigAssist: 'А', sigDefesas: 'Св', sigChutes: 'Уд', sigDemos: 'Дм',
  sigCenter: 'Ce', sigClear: 'Cl',

  // dashboard · Заголовок
  semPartidasAindaMin: 'Матчей пока нет', desdeLabel: 'С', aproveitamentoDe: 'побед.',
  fichaDeRecordes: 'Карточка рекордов', temporadaPartidaAPartida: 'Сезон, матч за матчем — точки это матчи, линия — скользящее среднее (7)',
  zonaBoa: 'ХОРОШАЯ ЗОНА (≥7)', zonaRuim: 'ПЛОХАЯ ЗОНА (<5)', notaAMelhor: 'оценка {n} — лучшая',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  mancheteDeck: '{wins} {vitoriaPl} за {matches} {partidasPl}, {goals} {golsPl}, {assists} {assistsPl} и {mvps} MVP. Средний Statfeed Score за сезон — {avgRating}{bestNote}.',
  mancheteMelhorNoite: ' — а лучший вечер завершился с оценкой {rating}',
  semPartidasNoPeriodo: 'В этом периоде матчей нет.', mediaMovel: 'скользящее среднее',
  gpKpi: 'голы / матч', precisaoChute: 'точность ударов', vd: 'В · П',

  // dashboard · Кокпит
  rs7dias: 'Statfeed Score · 7 дней', winrate7dias: 'Винрейт · 7 дней', golsPartida7: 'Голы/матч · 7 дней',
  defesasPartida7: 'Сейвы/матч · 7 дней', precisao7: 'Точность · 7 дней', partidas7: 'Матчи · 7 дней',
  vsSempre: 'против всего времени', desdeSempreSufixo: 'за всё время',
  rsTendencia: 'Statfeed Score · тренд сезона', atividadePorDia: 'Активность · матчей в день',
  porPartida7vsSempre: 'За матч · 7 дней против всего времени', semPartidas: 'Матчей нет.',
  ultimos7DiasLegenda: 'Последние 7 дней', minColuna: 'Мин', linhaColuna: 'Линия',
  catGols: 'Голы', catAssist: 'Ассисты', catDefesas: 'Сейвы', catChutes: 'Удары', porPartida: 'за матч',

  // matches · listing
  prorrogacaoBtn: 'Овертайм', viradaBtn: 'Камбэк', hatTrickMeuBtn: 'Мой хет-трик',
  vitoriasBtn: 'Победы', derrotasBtn: 'Поражения', limpar: 'Сбросить', todasArenas: 'Все арены',
  nenhumaComFiltros: 'Нет матчей с такими фильтрами.', nenhumaNoPeriodo: 'В этом периоде матчей нет.',
  golsSeus: 'твоих голов', destaquesColuna: 'Моменты', melhorGolColuna: 'Лучший гол', duracaoColuna: 'Длительность',
  tituloReviver: 'Пересмотреть стоит', subReviver: 'Овертайм, камбэк или развязка на последней секунде.',
  tituloMelhorFutebol: 'Твоя лучшая игра', subMelhorFutebol: 'Три высшие оценки периода.',
  tituloRecordesJanela: 'Рекорды периода', subRecordesJanela: 'Самый мощный гол, крупнейший разгром, больше всего голов.',
  nadaNoPeriodo: 'В этом периоде ничего.', maiorNota: '{n}-е место по оценке', maiorGoleada: 'крупнейший разгром',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  porqueViradaRegulamento: 'камбэк в основное время',
  porqueGolUnico: 'решено одним голом', porqueJogoAberto: 'открытая игра',
  porqueViradaDe_one: 'камбэк на {n} гол', porqueViradaDe_other: 'камбэк на {n} голов',
  maisGolsPartida: 'больше всего голов в матче', virada: 'Камбэк', wo: 'Форфейт',
  walkover: 'W.O.',
  avisoWalkover: 'Матч завершился досрочно — показатели темпа ниже не отражают полный матч.',
  // Post-outage resume: the match the outage interrupted. Placed next to
  // avisoWalkover on purpose — both describe a match that didn't end normally.
  abandonada: 'Прерван',
  avisoAbandonada: 'Матч прерван до конца — он не засчитывается ни как победа, ни как поражение и не имеет Statfeed Score.',
  abandonadasContagem_one: '{n} прерванный', abandonadasContagem_other: '{n} прерванных',
  periodo7: 'Последние 7 дней', periodo15: 'Последние 15 дней', periodo30: 'Последние 30 дней', periodoSempre: 'За всё время',

  partidasContagem_one: '{n} матч', partidasContagem_other: '{n} матчей',

  // Matches.tsx#sinopse — see ../pt-BR/portal.ts for the block
  // comment. {golPl} still comes from golPl() (Matches.tsx), which is binary
  // en/pt and falls back to Portuguese for `ru` until it becomes language-aware — that's why
  // the goal noun was left IN the placeholder (and not written out here):
  // once the engine knows Russian, the sentence closes on its own. Scoreline
  // in Russian format ("3:2", not "3–2").
  sinopseOt: 'Ничья в основное время, всё решили {ot} сек. овертайма.',
  sinopseVirada: 'Отставал на {n} {golPl} и победил {meu}:{dele}.',
  sinopseSemDeficit: 'Ни разу не уступал по счёту — и всё равно проиграл.',
  sinopseGols: 'Твои {n} {golPl} из {chutes} ударов.',
  sinopseGoleadaVenceu: 'Прогулка — {meu}:{dele}.',
  sinopseGoleadaPerdeu: 'Разгром: {dele}:{meu} не в твою пользу.',
  sinopseDecidida: '{total} голов в матче, решила разница в {diff}.',

  // players
  todosOsJogadores_one: 'Всего {n} игрок, который встретился тебе на пути.',
  todosOsJogadores_other: 'Всего {n} игроков, которые встретились тебе на пути.',
  partidasJuntos: 'Матчей вместе', comoAliado: 'В союзниках', comoAdversario: 'В соперниках',
  lado: 'Сторона', resultado: 'Результат', golsDele: 'Его голы', aliado: 'союзник', adversario: 'соперник',
  colunaJogador: 'Игрок', colunaPartidas: 'Матчи', colunaAliado: 'Союзник', colunaAdversario: 'Соперник',
  vdContra: 'В/П против', ultimaVez: 'Последний раз', ainguemAinda: 'Пока никого — сыграй несколько матчей.',
  buscarJogadorPlaceholder: 'Поиск игрока…', recorrentesBtn: 'Постоянные',
  nenhumJogadorFiltro: 'Ни один игрок не подходит под этот фильтр.',

  // records
  recordesTitulo: 'Рекорды',
  recordesIntro: 'Считаются из истории при каждом запросе — нет сохранённого числа, которое могло бы устареть. Рекорд, побитый сегодня, появится и в HUD, между матчами.',
  nenhumRecordeAinda: 'Рекордов пока нет — сыграй несколько матчей.',
  colunaRecorde: 'Рекорд', colunaMarca: 'Результат', colunaFaz: 'Когда', colunaPartida: 'Матч',
  hojeTag: 'СЕГОДНЯ', varias: 'несколько', meuPerfilToques: 'Мой профиль касаний',
  semToquesPeriodo: 'В этом периоде касания не размечены.',

  // settings — rest of the screen
  mostrarSeletorDash: 'Показывать переключатель дашборда вверху экрана',
  mostrarSeletorDashSub: 'Если переключатель скрыт, дашборд всегда открывается в варианте по умолчанию (ниже).',
  dashboardPadrao: 'Дашборд по умолчанию',
  dashboardPadraoSub: 'Вариант, который открывается при входе в портал (и закреплённый, если переключатель скрыт).',
  leituraPadrao: 'Вид матча по умолчанию',
  leituraPadraoSub: 'Все три вида показывают одни и те же данные; выпадающий список на странице переключает их в любой момент.',
  emTraducao: ' — в переводе',
  notaSemTraducaoPre: 'У этого языка пока ', notaSemTraducaoBold: 'нет проверенного перевода',
  notaSemTraducaoPos: ': интерфейс останется на португальском, пока его не проверит носитель языка. Направление текста, типографика и формат чисел уже подчиняются выбору.',
  notaSemGlifosPre: 'В фирменном шрифте (Rajdhani) ', notaSemGlifosBold: 'нет глифов для этого алфавита',
  notaSemGlifosPos: ' — здесь интерфейс использует системный шрифт.',
  notaArabe: ' Арабское письмо связное и курсивное, поэтому межбуквенный интервал здесь равен нулю, чтобы не разрывать лигатуры.',

  // Compare.tsx
  cmpTitulo: 'Сравнение периодов', periodoA: 'Период А', periodoB: 'Период Б',
  winRatePct: 'Винрейт (%)', cmpGolsPartida: 'Голы / матч', cmpGolsTotal: 'Голы (всего)',
  compChutes: 'Удары', compRatingMedio: 'Средняя оценка', cmpMetrica: 'Метрика', cmpEvolucao: 'Динамика',

  // Periods.tsx
  periodosTitulo: 'Сезоны и периоды',
  periodosIntro: 'Создавай свои временные окна, чтобы измерять и сравнивать прогресс.',
  novaTemporada: 'Новый сезон / период', nomeExemploPlaceholder: 'Название (напр.: Тренировка аэриалов)',
  deLabel: 'с', ateLabel: 'по', criarBtn: 'Создать', mesesAutomaticos: 'Автоматические месяцы',
  personalizadosTitulo: 'Свои периоды', nomeHeader: 'Название', fimHeader: 'Конец', abertoLabel: 'открыт',
  excluirBtn: 'Удалить', nenhumPeriodoPersonalizado: 'Своих периодов пока нет.',

  // Ranks.tsx
  ranksIntro: 'API не отдаёт рейтинговый ранг — записывай его в 2 клика в конце рейтинговой сессии.',
  divN: 'Див. {n}', nenhumRankAinda: 'Ранг пока не записан.', registrarRankAtual: 'Записать текущий ранг',
  registrarBtn: 'Записать', progressaoLabel: 'Прогресс: {pl}',
  progressaoSubiuDivisoes_one: 'Поднялся на {n} дивизион с первой записи.',
  progressaoSubiuDivisoes_other: 'Поднялся на {n} дивизионов с первой записи.',
  progressaoCaiuDivisoes_one: 'Опустился на {n} дивизион с первой записи.',
  progressaoCaiuDivisoes_other: 'Опустился на {n} дивизионов с первой записи.',
  progressaoEstavel: 'Без изменений дивизиона с первой записи.',
  progressaoUmRegistro: 'Пока только 1 запись в {pl} — запишите ещё раз, чтобы увидеть динамику.',

  // MonthlyReport.tsx
  vitoriasPorMes: 'Победы по месяцам', golsPartidaPorMes: 'Голы / матч по месяцам',
  mesHeader: 'Месяц', vdBarra: 'В/П', winRateHeader: 'Винрейт', golsPtHeader: 'Голы/м', ratingHeader: 'Оценка',
  vsMesAnterior: 'к прошлому месяцу',

  // PeriodPicker.tsx
  presetHoje: 'Сегодня',

  // Charts.tsx
  poucosDadosGrafico: 'мало данных для графика',

  // Dashboard.tsx / Matches.tsx — variant selector labels
  dashVarEstudio: 'Студия', dashVarManchete: 'Заголовок', dashVarCockpit: 'Кокпит',
  matchVarTransmissao: 'Эфир', matchVarDossie: 'Досье', matchVarCronica: 'Хроника',

  // Config.tsx — Simulated Tournament start button (T4).
  torneioConfigTitulo: 'Симулированный турнир',
  torneioConfigDescricao: 'Вымышленная турнирная сетка сопровождает вашу реальную сессию — побеждайте в настоящих матчах, чтобы продвигаться. Это одолженная драма, а не ещё один турнир для организации.',
  torneioIniciarBotao: 'Начать симулированный турнир',
  torneioAbandonarBotao: 'Покинуть турнир',
  torneioEmAndamento: 'Турнир идёт',

  // See ../pt-BR/portal.ts for the same block comment (same keys).
  notaPercentilLinha: 'лучше, чем ~{band}% этой базы · n={n} матчей',
  garbageGoalsAviso_one: 'Матч решён: {n} гол с преимуществом +3 или больше стоил меньше в оценке.',
  garbageGoalsAviso_other: 'Матч решён: {n} голов с преимуществом +3 или больше стоили меньше в оценке.',
  reciboDaNotaLink: 'Квитанция оценки (JSON)',
  carregouBadge: 'ВЫНЕС',

  // ══ Portal sections — each section owns ONLY the keys with its own
  // prefix; never rename/delete an existing key. Markers with blank
  // lines between them keep merges conflict-free. ══

  // ── STATISTICS (est* prefix) ──
  estNav: 'Статистика', estResumo: 'Сводка', estProducao: 'Результативность',
  estPorModo: 'По режиму', estPorArena: 'По арене', estModo: 'Режим',
  estLances: 'Моменты', estGols: 'Голы', estExtremos: 'Рекорды матчей',
  estResultados: 'Итоги',
  estMinutos: 'Сыграно минут', estKickoffs: 'Первое касание на розыгрыше',
  estTotal: 'Всего', estConversao: 'Реализация', estScore: 'Очки за матч', estBoost: 'Потрачено ускорения',
  estCrossbarLados: '{off} в атаке · {def} в обороне',
  estSemLances: 'Других моментов за этот период нет.',
  estGolMaisRapido: 'Самый быстрый гол', estGolMaisDevagar: 'Самый медленный гол',
  estGolMaisLonge: 'Самый дальний гол', estGolMaisPerto: 'Самый ближний гол', estGolMaisAlto: 'Самый высокий гол',
  estGolMaisCedo: 'Самый ранний гол', estGolMaisTarde: 'Самый поздний гол',
  estGolsOt: 'Голы в овертайме', estGolsAssistidos: 'Голы с передачи',
  estMediaVelocidade: 'Средняя скорость', estMediaDistancia: 'Средняя дистанция', estMediaAltura: 'Средняя высота',
  estDeNGols: 'из {n} измеренных голов', estDeNPartidas: 'из {n} матчей', estOutras: 'другие ({n})',
  estMais: 'Больше всего: {m}', estMelhorNota: 'Лучшая оценка', estPiorNota: 'Худшая оценка',
  estPiorDerrota: 'Худшее поражение', estPartidaMaisLonga: 'Самый долгий матч',
  estMaiorProrrogacao: 'Самый долгий овертайм',
  estViradas: 'Камбэки', estHatTricks: 'Матчи с 3+ голами', estHatTrickSub: 'оформлено',
  estGolsFeitos: 'Голы моей команды', estGolsSofridos: 'Пропущено голов', estSaldo: 'Разница голов',
  estCleanSheets: 'Матчи на ноль', estUltimoMinuto: 'Пропущено на последней минуте',
  estVdProrrogacao: 'В/П в овертайме', estVdUmGol: 'В/П в матчах с разницей в 1 гол',
  estProrrogacoes: 'Овертаймы', estOtSomado: 'всего {clock}',
  estForfeits: 'Сдачи', estAbandonadas: 'Прерванные',
  estSequenciaAtual: 'Текущая серия', estPiorSequencia: 'Худшая серия поражений',


  // ── RECORDS / COMPARE / MONTHLY (vit* prefix) ──


  // ── PLAYERS / SEASONS / RANK / SETTINGS (cad* prefix) ──
  // title of the automatic-month .pill (Periods.tsx) — the link already takes the month to Compare
  cadCompararMes: 'Сравнить {m}',

  // ── YOUR PROFILES (profiles* prefix) — Settings › Your profiles + Dashboard card (multi-profile owner) ──
  profilesTitle: 'Ваши профили',
  profilesIntro: 'Каждый ваш аккаунт (Steam, Epic…) — это профиль. Карьера суммирует их все.',
  profilesLoading: 'Загрузка ваших профилей…',
  profilesLoadError: 'Не удалось загрузить ваши профили.',
  profilesRetry: 'Повторить',
  profilesEmptyTitle: 'У вас пока нет профиля',
  profilesEmptyHint: 'Откройте HUD во время матча и выберите своего игрока в появившемся списке. После этого ваши матчи будут учитываться здесь.',
  profilesMatchCount_one: '{n} матч',
  profilesMatchCount_other: '{n} матчей',
  profilesLastSeen: 'Последний раз замечен: {when}',
  profilesRemove: 'Убрать',
  profilesRemoveTitle: 'Убрать {name}?',
  profilesRemoveLeaves_one: '{n} матч этого профиля уйдёт из вашей карьеры.',
  profilesRemoveLeaves_other: 'Матчи этого профиля ({n}) уйдут из вашей карьеры.',
  profilesRemoveShared: 'Матчи, в которых играл и другой ваш профиль, остаются в зачёте.',
  profilesRemoveNothingDeleted: 'Ничего не удаляется: матчи остаются сохранёнными. Если профиль появится в разделе {dismissed} или {shared}, его можно добавить снова оттуда.',
  profilesRemoveLast: 'Это ваш последний профиль: карьера останется пустой, пока вы снова не выберете профиль.',
  profilesRemoveConfirm: 'Убрать профиль',
  profilesCancel: 'Отмена',
  profilesIsMine: 'Это мой',
  profilesNotMe: 'Это не я',
  profilesNoneOfThese: 'Ни один из них',
  profilesNoOtherAccount: 'У меня нет другого аккаунта',
  profilesAskAgain: 'Спрашивать снова',
  profilesQuestion_one: 'Этот профиль тоже ваш?',
  profilesQuestion_other: 'Какой из них ваш?',
  profilesPresence_one: 'Был в {n} записанном матче без вашего профиля.',
  profilesPresence_other: 'Был в записанных матчах без вашего профиля: {n}.',
  profilesOthersTitle: 'Другие игроки из матчей без вашего профиля',
  profilesSharedTitle: 'Уже играли с вами',
  profilesDismissedTitle: 'Отклонённые',
  profilesDismissedHint: 'Вы ответили «это не я» для этих игроков. Если это ошибка, просто добавьте их снова.',
  profilesSharedReason_one: 'Уже играл {n} матч с вашим профилем.',
  profilesSharedReason_other: 'Уже играл с вашим профилем матчей: {n}.',
  profilesIsMineAnyway: 'Это я, всё равно',
  profilesAnywayTitle: 'Всё равно добавить {name}?',
  profilesAnywayText: 'Тот, кто уже играл с вашим профилем, обычно другой человек. Добавляйте, только если это действительно ваш другой аккаунт: его матчи попадут в вашу карьеру.',
  profilesAnywayConfirm: 'Всё равно добавить',
  profilesEntered_one: '{n} матч игрока {name} вошёл в вашу карьеру.',
  profilesEntered_other: 'Матчи игрока {name} вошли в вашу карьеру: {n}.',
  profilesUndo: 'Отменить',
  profilesUndone: '{name} вышел из вашей карьеры и теперь находится в разделе {where}. О нём вас больше не спросят; чтобы добавить снова, нажмите кнопку там.',
  profilesUndoneShared: '{name} вышел из вашей карьеры и теперь находится в разделе {where}. Чтобы добавить снова, нажмите кнопку там.',
  profilesUndoneUnlisted: '{name} вышел из вашей карьеры. Ничего не удалено, но этого профиля нет в списках на этом экране, поэтому добавить его снова отсюда нельзя.',
  profilesNoOtherAccountHint: 'Это навсегда отключает вопрос. Чтобы включить снова: {where} › {action}.',
  profilesRemoveNothingDeletedLast: 'Ничего не удаляется: матчи остаются сохранёнными. Чтобы снова добавить этот профиль, откройте HUD во время матча и выберите своего игрока.',
  profilesDismissedNotice: 'Принято: об этих профилях вас больше не спросят. Чтобы передумать: {where}.',
  profilesListRefreshed: 'Список устарел и был перезагружен.',
  profilesClose: 'Закрыть',
  profilesQuestionOff: 'Вы сказали, что другого аккаунта нет, поэтому Statfeed больше не спрашивает.',
  profilesOrphans_one: '{n} реальный матч без вашего профиля',
  profilesOrphans_other: 'Реальных матчей без вашего профиля: {n}',
  profilesOpen: 'Открыть «Ваши профили»',
};
