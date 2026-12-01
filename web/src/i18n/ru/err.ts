// web/src/i18n/ru/err.ts — same keys as ../pt-BR/err.ts (parity locked in
// ./index.ts via `satisfies`).
// "ГГГГ-ММ-ДД" is the date mask as written in Russian; the value TYPED IN
// stays ISO (2026-08-12), which is what the server validates.
export const err = {
  errHostNotAllowed: 'Хост не разрешён.',
  errOriginNotAllowed: 'Origin не разрешён.',
  errConnectionLimitReached: 'Достигнут лимит подключений.',
  errPlayerNotFound: 'Игрок не найден.',
  errRouteNotFound: 'Маршрут не найден.',
  errMatchNotFound: 'Матч не найден.',
  errPeriodFieldsRequired: 'Название и дата начала обязательны.',
  errInvalidId: 'Неверный ID.',
  errPeriodNotFound: 'Период не найден.',
  errRankFieldsRequired: 'Плейлист, ранг и дата обязательны.',
  errSettingValueRequired: 'Значение (текст) обязательно.',
  errNameRequired: 'Название обязательно.',
  errNameTooLong: 'Слишком длинное название.',
  errInvalidStartsOn: 'Неверная дата начала (ГГГГ-ММ-ДД).',
  errInvalidEndsOn: 'Неверная дата окончания (ГГГГ-ММ-ДД) или пусто.',
  errPeriodEndBeforeStart: 'Дата окончания не может быть раньше даты начала.',
  errUnknownField: 'Неизвестное поле.',
  errInvalidPlaylist: 'Неверный плейлист.',
  errInvalidRank: 'Неверный ранг.',
  errInvalidDivision: 'Дивизион должен быть 1-4 или пустым.',
  errInvalidRecordedAt: 'Неверная дата записи.',
  errTournamentAlreadyActive: 'Турнир уже идёт.',
  errTournamentNotActive: 'Нет активного турнира.',
};
