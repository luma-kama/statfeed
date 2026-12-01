// web/src/i18n/es/err.ts — same keys as pt-BR/err.ts (parity locked in
// ./index.ts via `satisfies`). API error messages translated by stable
// `code`.
export const err = {
  errHostNotAllowed: 'Host no permitido.',
  errOriginNotAllowed: 'Origin no permitido.',
  errConnectionLimitReached: 'Límite de conexiones alcanzado.',
  errPlayerNotFound: 'Jugador no encontrado.',
  errRouteNotFound: 'Ruta no encontrada.',
  errMatchNotFound: 'Partida no encontrada.',
  errPeriodFieldsRequired: 'El nombre y la fecha de inicio son obligatorios.',
  errInvalidId: 'ID inválido.',
  errPeriodNotFound: 'Período no encontrado.',
  errRankFieldsRequired: 'La playlist, el rango y la fecha son obligatorios.',
  errSettingValueRequired: 'El valor (texto) es obligatorio.',
  errNameRequired: 'El nombre es obligatorio.',
  errNameTooLong: 'Nombre demasiado largo.',
  errInvalidStartsOn: 'Fecha de inicio inválida (AAAA-MM-DD).',
  errInvalidEndsOn: 'Fecha de fin inválida (AAAA-MM-DD) o vacía.',
  errPeriodEndBeforeStart: 'La fecha de fin no puede ser anterior a la de inicio.',
  errUnknownField: 'Campo desconocido.',
  errInvalidPlaylist: 'Playlist inválida.',
  errInvalidRank: 'Rango inválido.',
  errInvalidDivision: 'La división debe ser 1-4 o estar vacía.',
  errInvalidRecordedAt: 'Fecha registrada inválida.',
  errTournamentAlreadyActive: 'Ya hay un torneo en curso.',
  errTournamentNotActive: 'No hay ningún torneo en curso.',
};
