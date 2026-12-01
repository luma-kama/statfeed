// web/src/i18n/ru/hud.ts — Russian mirror of ../pt-BR/hud.ts.
//
// REGISTER (the per-surface vocabulary rule): this is
// the glanceable broadcast badge — it uses the SHORT term from the Russian
// Rocket League community, almost all transliterated from English ("Сейв", "Демо",
// "Аэриал", "Флип-ресет", "Хет-трик"), because that's how a Russian player speaks
// and reads on an overlay. The spelled-out form ("Голевая передача", "Демонтаж",
// "Гол с воздуха") lives in match.ts, in the expository prose — the contrast is
// deliberate.
//
// Goal seals stay ADJECTIVAL/instrumental, without repeating "Гол": "Аэриал",
// "Издалека", "Спиной", "Черепахой", "Через себя" — the badge is already attached to the goal.
//
// Arena environments: these are the game's OWN map-select-screen VARIANT
// names (Mannfield (Stormy) = Гроза, Beckwith Park (Snowy) = Снег) — the
// player reads this on the map select screen. The arena name NEVER translates.
//
// PLURAL: `_other` = the MANY form (genitive plural). See the note in ./portal.ts.
export const hud = {
  // events (EVENT_META, events.ts)
  evGoal: 'Гол',
  evHatTrick: 'Хет-трик',
  evAerialGoal: 'Аэриал',
  evLongGoal: 'Издалека',
  evBackwardsGoal: 'Спиной',
  evOvertimeGoal: 'В овертайме',
  evTurtleGoal: 'Черепахой',
  evPoolShot: 'В лузу',
  evBicycleGoal: 'Через себя',
  evEpicSave: 'Эпик-сейв',
  evSavior: 'Спаситель',
  evPlaymaker: 'Плеймейкер',
  evFlipReset: 'Флип-ресет',
  evBicycleHit: 'Через себя',
  evMVP: 'MVP',
  evSave: 'Сейв',
  evDemolish: 'Демо',
  evCrossbarHit: 'В перекладину',
  traveOfensiva: 'В атаке',
  traveDefensiva: 'В защите',
  // invariant across all 11 languages (RL statfeed label)
  evClearBall: 'CLEAR BALL',
  // invariant across all 11 languages (native in-game statfeed label, finding 1)
  evCenterBall: 'CENTER BALL',
  evShot: 'Удар',
  evAssist: 'Ассист',
  evLowFive: 'Лоу-файв',
  // ?view=score extract row label (KickoffWon). Best-effort, flagged for native review.
  evKickoffWon: '1-е касание',

  // rotating tables (tables.ts, POOL)
  tblAssists: 'Ассисты',
  tblSaves: 'Сейвы',
  tblChutes: 'Удары',
  tblDemos: 'Демо',
  tblBatidas: 'Бампы',
  tblSavesEpicos: 'Эпик-сейвы',
  tblGolsAereos: 'Аэриал-голы',
  tblBicicletas: 'Через себя',
  tblBoostGasto: 'Потрачено буста',

  // player cards (PlayerCards.tsx)
  statAssist: 'Ас.',
  statChutes: 'Уд.',
  statDemol: 'Дем.',
  demolido: 'Уничтожен',
  jaCruzouCaminho: 'уже встречался тебе',
  pontosLabel: 'Очки',
  rlMvpLabel: 'RL MVP', // invariant across all 11 languages (RL/MVP are universal terms)
  statfeedScoreLabel: 'Statfeed Score',
  boostLabel: 'Буст',

  // timeline (TimelineBar.tsx)
  linhaDoTempo: 'Хронология',
  timelineVazia: 'матч расскажет свою историю здесь…',
  otLabel: 'ОТ',
  // VIEW toggle (A3): combines two already-invariant terms — invariant
  // across all 11 languages.
  viewCenterClearLabel: 'CENTER/CLEAR',

  // moment board (MomentBoard.tsx)
  assistMin: 'ассист',
  posseDeBola: 'Владение мячом',
  bolaMin: 'мяч',
  // "{rotulo} №{n}" and not "{n}-й {rotulo}": the ordinal in Russian would need
  // to agree in gender with a noun that only exists at runtime (гол m., передача f.,
  // демо n.) — putting the number after the noun is correct in every case.
  momentoContagem: '{rotulo} №{n} в матче',
  momentoTop: '(ТОП {rank})',

  // goal screen (GoalReplay.tsx)
  chuteLabel: 'удар',
  cartaAltura: 'Высота',
  cartaDistancia: 'Дист.',
  cartaEntradaLabel: 'Вход',
  cartaNaPartida: 'В матче',
  cartaGolGenerico: 'Гол',
  cartaCelulaVirada: 'ПЕРЕЛОМ',
  cartaCelulaBotouNaFrente: 'ВПЕРЁД',
  cartaCelulaEmpatou: 'РАВНО',
  cartaCelulaNoEstouro: 'ПОСЛ. СЕК.',
  cartaFaixaVirada: 'ГОЛ ПЕРЕЛОМА',
  cartaFaixaBotouNaFrente: 'ГОЛ ВЫХОДА ВПЕРЁД',
  cartaFaixaEmpatou: 'ГОЛ РАВНОГО СЧЁТА',
  cartaFaixaNoEstouro: 'ГОЛ НА ПОСЛЕДНЕЙ СЕКУНДЕ',
  cartaFaixaClutch: 'ГОЛ CLUTCH',
  cartaFaixaOvertime: 'ГОЛ В ОВЕРТАЙМЕ',
  cartaLinha2Carreira: 'карьеры',
  cartaLinha2Partida: 'в матче',
  cartaOrdinalGenerico: '№{n}',

  // MOMENT chip on the goal screen — flagged for native
  // review (5 new keys; `evOvertimeGoal`/`evHatTrick` reused).
  momentoVirada: 'ГОЛ ПЕРЕЛОМА',
  momentoBotouNaFrente: 'ВЫХОДИТ ВПЕРЁД',
  momentoEmpatou: 'СРАВНИВАЕТ',
  momentoNoEstouro: 'ПОСЛЕДНЯЯ СЕКУНДА',
  momentoClutch: 'CLUTCH', // invariant across all 11 languages

  // live dashboards (Dashboard.tsx)
  dashboardLabel: 'Дашборд',
  progressoRecorde: 'Путь к рекорду',
  partidaAtual: 'текущий матч',
  semRecordesAindaJogueAPrimeira: 'рекордов пока нет — сыграй первый матч',
  semLancesAinda: 'пока нет действий',

  // OBS overlay (Overlay.tsx)
  sessaoLabel: 'Сессия',
  seguidaSing: 'подряд',
  seguidaPlural: 'подряд',
  poweredBy: 'powered by',

  // Hud.tsx — between-match screens (idle/free play/intro/postgame) + live
  ariaPartidaNumero: 'Матч номер {n}',
  partidaNumeroLabel: 'Матч №',
  qualJogadorVoce: 'Какой игрок — ты?',
  // Hud.tsx#OwnerQuestion — "is this profile also you?" (between matches only; dono-multiperfil T3)
  ownerAskOne: 'Этот профиль тоже ваш?',
  ownerAskMany: 'Какой из них ваш?',
  ownerMine: 'Это мой',
  ownerNotMe: 'Это не я',
  ownerNoneOfThese: 'Ни один из них',
  ownerNoOtherAccount: 'У меня нет другого аккаунта',
  ownerNotNow: 'Не сейчас',
  ownerPortalLine: 'Есть профили для подтверждения: Настройки › Ваши профили',
  ownerConfirmedUndo: '{name} теперь ваш профиль. Отменить: Настройки › Ваши профили',
  ownerMatchesOne: '{n} матч',
  ownerMatchesMany: '{n} матчей',
  ownerErrFailed: 'Не получилось. Попробуйте ещё раз.',
  ownerErrPortal: 'Этот профиль уже играл с вашим: подтвердите в Настройки › Ваши профили.',
  tiltAviso: '{n} поражений подряд — выдохни',
  pausaLabel: 'Пауза',
  timeAzul: 'Синие',
  timeLaranja: 'Оранжевые',
  sessaoAtualLabel: 'Текущая сессия',
  saldoLabel: 'разница',
  mvpLabel: 'MVP',
  vitoriaLabel_one: 'победа',
  vitoriaLabel_other: 'побед',
  derrotaLabel_one: 'поражение',
  derrotaLabel_other: 'поражений',
  logoTagline: 'трансляция твоих матчей',
  statusConectado: 'подключено — ждём матч',
  portalLinkLabel: 'Портал',
  // "Свободная игра" is the mode's name IN THE GAME ITSELF in Russian (Training →
  // Free Play) — longer than "тренировка", but it's what the player
  // recognizes in the menu.
  treinoStatusPill: 'свободная игра — не считается матчем',
  treinoLivreKicker: 'Свободная игра',
  ultimoGolKmh: 'последний гол · км/ч',
  melhorTreinoKmh: 'лучший в свободной игре · км/ч',
  golNoTreino_one: 'гол в свободной игре',
  golNoTreino_other: 'голов в свободной игре',
  golMaisForteCarreira: 'самый мощный гол в карьере:',
  recordeBatidoHoje_one: 'Рекорд побит сегодня',
  recordeBatidoHoje_other: 'Рекорды побиты сегодня',
  proximasMetas: 'Следующие цели',
  formaLabel: 'Форма',
  vdCurto: 'В–П',
  winPercentLabel: '% побед',
  statfeedScoreMed: 'Statfeed Score сред.',
  ultimasLabel: 'последние',
  recordePessoal: 'Личный рекорд',
  sequenciaLabel: 'Серия',
  sequenciaCarreiraLabel: 'Серия карьеры',
  partidaEncontrada: 'Матч найден',
  vsLabel: 'VS',
  xContra: '{n}x против',
  xNoSeuTime: '{n}x в твоей команде',
  xEncontros: '{n}x',
  voceLabel: 'ты',
  fimDeJogo: 'Матч окончен',
  mapaDeToques: 'Карта касаний',
  sessaoDoisPontos: 'Сессия:',
  sessaoTitulo: 'Сессия',
  desdeSufixo: ' · {e} назад',

  // kickoff widget (E10, kickoff.ts) — recaps the kickoff that just
  // happened; kickoffGolContagem counts BOTH teams (goals in the MATCH so
  // far), unlike GoalReplay.tsx's own match-goal stat cell (just the scorer's own goals)
  kickoffLabel: 'Начальный удар',
  kickoffGolContagem: '№{n} в матче',

  // waiting-screen targets (goals.ts)
  facaLabel: 'сделай {n}',
  partidaNumeroMeta: 'МАТЧ № {n}',
  proximaPartidaJa: 'уже следующий!',
  emNJogos: 'через {n} матчей',

  // format.ts — arena environment (arena name NEVER translates) + reunion storyline
  envNight: 'Ночь',
  envRainy: 'Дождь',
  envStormy: 'Гроза',
  envSnowy: 'Снег',
  envDusk: 'Сумерки',
  envDawn: 'Рассвет',
  envDay: 'День',
  envFoggy: 'Туман',
  agoraLabel: 'сейчас',
  reencontroAmigo: 'Союзник',
  reencontroAdversario: 'Соперник',

  // See ../pt-BR/hud.ts for the full comment (same keys).
  janelaHoje: 'Сегодня',
  janelaSemana: '7 дней',
  janelaMes: '30 дней',
  janelaSempre: 'Всё время',
  recordeGoals: 'Больше всего голов в матче',
  recordeAssists: 'Больше всего ассистов',
  recordeSaves: 'Больше всего сейвов',
  recordeDemos: 'Больше всего демо',
  recordeScore: 'Больше всего очков',
  recordeRating: 'Лучшая оценка',
  recordeRout: 'Крупнейший разгром',
  recordeOvertime: 'Самый долгий овертайм',
  recordeGoalSpeed: 'Самый мощный гол',
  recordeWinStreak: 'Серия побед',
  recordeKickoffsWon: 'Больше всего выигранных начальных ударов в матче',
  // "Carried and lost" badge: a high score in a loss is the respect
  // the scoreboard denies — its own record, distinct from "recordeRating".
  recordeRatingLoss: 'Лучшая оценка в поражении',

  // See ../pt-BR/hud.ts for the full comment (same keys).
  // "демо" doesn't decline in Russian: it's the ONLY pair here that loses
  // nothing in the engine's one/other reduction.
  recordeUnidadeGols_one: '{n} гол', recordeUnidadeGols_other: '{n} голов',
  recordeUnidadeAssists_one: '{n} ассист', recordeUnidadeAssists_other: '{n} ассистов',
  recordeUnidadeSaves_one: '{n} сейв', recordeUnidadeSaves_other: '{n} сейвов',
  recordeUnidadeDemos_one: '{n} демо', recordeUnidadeDemos_other: '{n} демо',
  recordeUnidadeShots_one: '{n} удар', recordeUnidadeShots_other: '{n} ударов',
  recordeUnidadeVitorias_one: '{n} победа', recordeUnidadeVitorias_other: '{n} побед',
  recordeUnidadeKickoffs_one: '{n} начальный удар', recordeUnidadeKickoffs_other: '{n} начальных ударов',
  recordeUnidadeSaldo: '+{n} к разнице мячей',

  // vitrine mode (S8): marked fake-data badge (SKINS.md rule 8).
  vitrineExemploLabel: 'Пример',
  seloAoVivo: 'В эфире',
  seloAtraso: 'С задержкой',
  seloReprise: 'Повтор',

  // Simulated Tournament (T3, internal backlog item for the simulated tournament).
  torneioSeloSimulado: 'Смоделированный сценарий',
  torneioLabel: 'Симулированный турнир',
  torneioRodadaR1: 'Раунд 1',
  torneioRodadaR2: 'Раунд 2',
  torneioRodadaQF: 'Четвертьфинал',
  torneioRodadaSF: 'Полуфинал',
  torneioRodadaF: 'Финал',
  torneioSegundaChance: 'Второй шанс',
  torneioMd3Label: 'MD3',
  torneioSerieLabel: 'Серия',
  torneioJogoDaSerie: 'Игра {n}',
  torneioCampeaoLabel: 'Чемпион',
  torneioEliminadoLabel: 'Выбыл',
  torneioAbandonouLabel: 'Сдался',
  torneioAvancouLabel: 'Прошёл дальше',
  torneioCaminhoTitulo: 'Путь к титулу',
  torneioAdversarioNaFinal: 'Соперник в финале',
  torneioJogosContagem_one: '{n} игра',
  torneioJogosContagem_other: '{n} игр',

  // HUD preset editor (E6)
  editorTitulo: 'Редактор HUD',
  editorAbaEspera: 'Ожидание',
  editorAbaPosJogo: 'После матча',
  editorCatalogoTitulo: 'Каталог виджетов',
  editorAbrirCatalogo: 'Добавить виджет',
  editorCriarDoZero: 'Начать с нуля',
  editorPresetsCurados: 'Пресеты',
  // Curated-preset sidebar labels (DISPLAY only — see arrangement.ts#CURATED_PRESET_LABEL_KEY).
  editorPresetOficial: 'Официальный',
  editorPresetCompacto: 'Компактный',
  editorPresetEssencial: 'Только главное',
  editorLigado: 'Включено',
  editorDesligado: 'Выключено',
  editorObrigatorioNota: 'всегда видно',
  editorImpossivelTitulo: 'Вне Stats API',
  editorImpossivelTexto: 'MMR, миникарта и точная позиция не существуют в Stats API — здесь их не будет.',
  editorRankDigitado: 'Ранг вводите вы сами — Stats API его не сообщает.',
  editorEscalaLabel: 'Размер',
  editorEscalaCompacto: 'Компактный',
  editorEscalaNormal: 'Обычный',
  editorEscalaGrande: 'Крупный',
  editorOpacidadeLabel: 'Непрозрачность',
  editorOpacidadeNormal: 'Обычная',
  editorOpacidadeRecuado: 'Приглушённая',
  editorColunaLabel: 'Колонка {n}',
  editorCalmoAoVivo: 'Спокойно в эфире',
  editorCalmoAoVivoDesc: 'Замораживает анимацию появления во время розыгрыша',
  editorOlhoDeLonge: 'Вид издалека',
  editorNomePresetPlaceholder: 'Название пресета',
  editorSalvar: 'Сохранить',
  editorSalvarComoNovo: 'Сохранить как новый',
  editorSalvo: 'Сохранено',
  editorErroSalvar: 'Не удалось сохранить — попробуйте ещё раз',
  editorExcluir: 'Удалить',
  editorVoltarAoHud: 'Вернуться к HUD',
  editorSemPartidaAviso: 'Реальных матчей пока нет — показана демо-сцена',
  editorCarregando: 'Загрузка…',
  editorPesoHeroi: 'Герой',
  editorPesoPainel: 'Панель',
  editorPesoFaixa: 'Полоса',
  editorPesoPill: 'Пилюля',
  editorFechar: 'Закрыть',

  // "How long ago" — see pt-BR/hud.ts for the design note. Same one/other
  // simplification the rest of this dictionary already uses for Russian (no few/many
  // category yet — see records.ts): the _other form is the genitive plural, closest to
  // a generic "count ≥ 2" fallback.
  relativoHoje: 'сегодня',
  relativoOntem: 'вчера',
  relativoWrapper: '{frase} назад',
  relativoDias_one: '{n} день',
  relativoDias_other: '{n} дней',
  relativoSemanas_one: '{n} неделю',
  relativoSemanas_other: '{n} недель',
  relativoMeses_one: '{n} месяц',
  relativoMeses_other: '{n} месяцев',
  relativoAnos_one: '{n} год',
  relativoAnos_other: '{n} лет',
  relativoAnosEMeses: '{anos} и {meses}',

  // podio-v2 ("Capa do jogo"): own section at the END
  // of the object, prefix podio* (placar-v2's own session uses placar*).
  podioRecordeIgualado: 'Повторил рекорд',
  podioMvpDaCarreira: 'MVP карьеры',
  // placar v2 (revamp-v2, live scoreboard empty state) — see pt-BR/hud.ts.
  placarPrimeiraPartida: 'Первый матч',
};
