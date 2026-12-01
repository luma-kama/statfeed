// web/src/i18n/ru/match.ts — Russian mirror of ../pt-BR/match.ts.
//
// OPPOSITE REGISTER from ./hud.ts: this is expository sports-recap prose, so
// the event comes SPELLED OUT, the way Russian sports journalism would write it —
// "Голевая передача" (not "Ассист"), "Демонтаж" (not "Демо"), "Гол с воздуха" (not "Аэриал").
// The contrast is the per-surface-vocabulary decision and it's load-bearing.
// Exception for the same reason as English: "Сейв"/"Спаситель"/"Плеймейкер" have
// no living expository alternative in Russian — translating them as "спасение"/
// "разыгрывающий" would sound like a manual, not a newspaper; they stay the same
// as the HUD (the key stays separate because the pt-BR pair diverges).
//
// SCORELINE: Russian format with a colon ("3:2"), not a dash.
//
// GENDER: the narration verbs stay in the masculine singular past tense
// ("забил", "уничтожил") — Russian marks gender in the past tense and the
// dictionary has no way to know the player's. Registered as a finding: it's
// a limitation of the key set, not an aesthetic choice.
export const match = {
  // shared.tsx — game vocabulary (EventName → human label), prefix `mev`
  mevGoal: 'Гол', mevShot: 'Удар по воротам', mevSave: 'Сейв', mevEpicSave: 'Эпичный сейв',
  mevSavior: 'Спаситель', mevAssist: 'Голевая передача', mevDemolish: 'Демонтаж', mevCrossbarHit: 'Удар в перекладину',
  mevHatTrick: 'Хет-трик', mevAerialGoal: 'Гол с воздуха', mevOvertimeGoal: 'Гол в овертайме',
  mevPoolShot: 'Пул-шот', mevBicycleHit: 'Удар через себя', mevBicycleGoal: 'Гол через себя',
  mevFlipReset: 'Флип-ресет', mevLongGoal: 'Гол издалека', mevBackwardsGoal: 'Гол спиной',
  mevTurtleGoal: 'Гол черепахой', mevPlaymaker: 'Плеймейкер', mevMVP: 'MVP', mevWin: 'Победа',
  // Verbatim label from the game's own popup, identical across all 11 languages.
  mevCenterBall: 'CENTER BALL', mevClearBall: 'CLEAR BALL',

  // shared.tsx — pesoDoGol/origemDoGol. {cor} arrives lowercase with no
  // possible grammatical case ("синие"/"оранжевые"), so it goes in Russian
  // quotes as an appositive to «Команда» — the only way the sentence closes
  // correctly for both teams.
  pesoVitoria: 'Победный гол.', pesoEmpata: 'Сравнивает счёт.',
  pesoColoca: 'Выводит команду «{cor}» вперёд.', pesoAmplia: 'Отрыв растёт до {s}.', pesoDiminui: 'Сокращает до {s}.',
  origemAssistencia: 'с передачи {nome}', origemDesviou: 'рикошет от {nome}', origemDesvio: 'рикошет по пути',
  origemIndividual: 'сольный проход',

  // team colors
  mTimeAzul: 'Синие', mTimeLaranja: 'Оранжевые', timeAzulMaiusc: 'СИНИЕ', timeLaranjaMaiusc: 'ОРАНЖЕВЫЕ',

  // Transmissao.tsx / NoAr
  croNoAr: 'В эфире', croAntesDoSaque: 'До начального удара',
  croAjudaPre: 'Нажми ', verboReproduzir: 'Воспроизвести',
  croAjudaTexto: ' или кликни по моменту на ленте, чтобы пережить матч заново, момент за моментом.',
  croOtQuando: 'Овертайм · {clock} овертайма', croRestantes: 'осталось {clock}',
  subDemolido: 'Соперник уничтожен — Stats API не сообщает жертву.',
  subTravessao: 'Мяч попал в перекладину и отскочил.',
  subFinalizacao: 'Удар в створ — отражён или мимо.',
  croTimeGenerico: 'Команда «{cor}»',
  unidadeKmh: 'км/ч', unidadeMetros: 'метров', unidadeAltura: 'в высоту',
  unidadePlacar: 'счёт', unidadePesoRs: 'вес SFS',

  // Scorebug.tsx
  croReprise: 'Повтор', croOtSuddenDeath: 'Овертайм · внезапная смерть', croTempoNormal: 'Основное время',

  // TimelineTape.tsx
  croFitaTitulo: 'Лента матча — каждая метка это записанное событие',
  croLances_one: '{n} момент', croLances_other: '{n} моментов',
  croProrrogacaoMaiusc: 'ОВЕРТАЙМ',

  // ReplayControls.tsx
  replayAnterior: '◀ Назад', replayPausar: '❚❚ Пауза', replayReproduzir: '▶ Воспроизвести',
  replayProximo: 'Вперёд ▶', replayInicio: 'В начало',
  replayDica: '← → шаг за шагом · пробел воспроизводит · клик по ленте — перемотка',

  // GoalBook.tsx
  croLivroGols: 'Книга голов — {n}, с источником, физикой и весом',
  colRelogio: 'Время', colAutor: 'Автор', colOrigem: 'Источник', colDistancia: 'Дистанция', colPesoRS: 'Вес SFS',
  notaPesoRsTexto: ' — настоящий рычаг Statfeed Score: гол стоит дороже, если сравнивает счёт, выводит вперёд или залетает в концовке. Потолок — 3,00.',

  // GoalLadder.tsx
  croEscadaTitulo: 'Лестница счёта — ', croGolsTotal_one: '{n} гол', croGolsTotal_other: '{n} голов',

  // MatchAggregates.tsx
  croAgregadosTitulo: 'Итоги матча',
  croBoostGasto: 'Потрачено буста — только моя команда', croDoSaqueAoFim: 'от начального удара до финального свистка',
  croViradaNotaPre: 'Камбэк: отставал ', croGolAtras_one: 'на {n} гол', croGolAtras_other: 'на {n} голов',
  aggBoostNotaPre: 'Stats API ', aggBoostNotaBold: 'не присылает буст соперника',
  aggBoostNotaPos: ' — поэтому здесь только моя команда.',

  // MatchFlow.tsx
  croFluxoTitulo: 'Ход матча — кто вёл в счёте и что делал каждый, на одной оси времени',
  croEmpateEixo: 'ничья', croVantagemL1: 'ПРЕИМУЩЕСТВО', croVantagemL2: 'МОЕЙ КОМАНДЫ',
  legendaAzul: 'Синие впереди', legendaLaranja: 'Оранжевые впереди', legendaTraveDemolicao: 'Перекладина / демонтаж',

  // MatchSheet.tsx
  croFichaTitulo: 'Протокол матча',

  // PlayerAnalysis.tsx
  croStatfeedScoreTitulo: 'Statfeed Score за матч — оценка от 0 до 10, не зависит от результата',
  croConversaoTitulo: 'Реализация — удары, ставшие голами',
  croNotaNeutraPre: 'Оценка ', croNotaNeutraBold: 'не зависит от результата',
  croNotaNeutraPos: ': она измеряет влияние в минуту, с весом по ситуации на табло и на часах.',
  croNotaExcecaoPre: ' Поэтому ', croNotaExcecaoPos: ' может быть лучшим на поле в матче, который его команда проиграла.',
  croBarraLegenda: 'Светлая полоса — удары, янтарная — голы. ',
  croGolsEmFinalizacoes: '{n} голов из {m} ударов',
  croAproveitamentoPartida: ' — {pct}% реализации в матче.',

  // DossieKpis.tsx
  croPlacarFinal: 'Итоговый счёт', croDecididoNaProrrogacao: 'решено в овертайме',
  croMeuStatfeedScore: 'Мой Statfeed Score', croPossePartida: 'Владение моей команды',
  croPctAdversario: '{pct}% у соперника', croGolsNaPartida: 'Голов в матче',
  // leading space: continues croGolsTotal ("5 голов за 7:12 игрового времени")
  croEmClockDeRelogio: ' за {clock} игрового времени', croGolMaisForte: 'Самый мощный гол', croGolMaisDistante: 'Самый дальний гол',

  // Dossie.tsx
  croMapaToques: 'Карта касаний — где каждый касался мяча',
  croDirbar: '↑ Атака моей команды · ↓ Атака соперника',

  // Cronica.tsx — header and prose.
  // The lede is built from up to 4 conditional fragments (Cronica.tsx#abre), so
  // each fragment has to both open AND continue the sentence. That's why
  // `croTerminouComPre` is 'в матче — ' (a dash-led noun phrase, idiomatic in a
  // Russian recap) and not 'завершил с ': the instrumental case required by "с"
  // would break `croGolsTotal`, which GoalLadder uses standalone in the
  // nominative. The counter stays in the nominative at every point of use.
  // '{n} на {n}': this is how the game's own playlists are named in Russian
  // (Дуэль 1 на 1, Дубль 2 на 2, Стандарт 3 на 3) — no Russian player writes
  // "3 против 3".
  croFormatoEquipes: '{n} на {n}',
  croMancheteOt: '{meu}:{dele} — в овертайме.', croMancheteVirada: '{meu}:{dele} — камбэк.',
  croMancheteFolgada: '{meu}:{dele} — без вопросов.', croManchetePadrao: '{meu}:{dele}.',
  croEsteve: 'отставал ', croE: ' и ', croTerminouComPre: 'в матче — ',
  croComHatTrick: ', с хет-триком от ', croUltimoSaiuDe: '. Последний забил ',
  croComProrrogacao: ' на {clock} овертайма', croAosClock: ' на {clock}',
  croKmhMaisForte: 'км/ч у самого мощного', croElenco: 'Состав', mStatfeedScoreLabel: 'Statfeed Score',

  // Cronica.tsx — play-by-play verbs (narration, past tense, 3rd person). Vivid,
  // not literal: "вытащил" instead of "сделал эпичный сейв".
  verboGoal: 'забил', verboShot: 'пробил', verboSave: 'сделал сейв',
  verboEpicSave: 'вытащил мёртвый мяч', verboDemolish: 'уничтожил соперника', verboCrossbarHit: 'попал в перекладину',

  // Cronica.tsx — player role in the cast. Epithets as nouns ("Стена"),
  // full clauses as ordinary sentences ("Решил в овертайме").
  papelDecisivoOt: 'Решил в овертайме', papelMelhorPerdeu: 'Лучший на поле — и проиграл',
  papelMelhor: 'Лучший на поле', papelHatTrick: 'Хет-трик', papelMuralha: 'Стена',
  papelGarcom: 'Ассистент', papelDiscreto: 'Тихий вечер', papelCoadjuvante: 'Второй план',

  // cronica-model.ts — act titles. Sentence case: Russian doesn't use Title
  // Case even in press recaps — capitalizing every word would read as an
  // error, not a style.
  croTituloProrrogacao: 'Овертайм', croTituloSegundosFinais: 'Последние секунды', croTituloSemGols: 'Без голов',
  croTituloAbertura: 'Открытие счёта',
  croTituloGolsParaComecar_one: '{n} гол на старте', croTituloGolsParaComecar_other: '{n} голов на старте',
  croTituloViradaDecidiu: 'Камбэк, который всё решил', croTituloEmpate: 'Ничья',
  croTituloGolsAteEmpate_one: '{n} гол до ничьей', croTituloGolsAteEmpate_other: '{n} голов до ничьей',
  croTituloGolsEmSegundos_one: '{n} гол за {s} секунд', croTituloGolsEmSegundos_other: '{n} голов за {s} секунд',
  croTituloVirada: 'Камбэк', croTituloResposta: 'Ответ',
  croTituloFimPor: 'Завершено по {o}',
};
