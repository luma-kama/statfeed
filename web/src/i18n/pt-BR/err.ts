// web/src/i18n/pt-BR/err.ts — API error messages translated by stable `code`
// Key = `err` + PascalCase(code) — a convention
// fixed in web/src/portal/api.ts (the single point of translation). The text here
// mirrors the `error` the server sends today (server/src/api.ts,
// server/src/server.ts, server/src/periods.ts, server/src/ranks.ts) — it doesn't
// have to stay identical (the client only uses the key), but keeping it the same
// avoids two sources of truth for the same sentence.
export const err = {
  errHostNotAllowed: 'Host não permitido.',
  errOriginNotAllowed: 'Origin não permitida.',
  errConnectionLimitReached: 'Limite de conexões atingido.',
  errPlayerNotFound: 'Jogador não encontrado.',
  errRouteNotFound: 'Rota não encontrada.',
  errMatchNotFound: 'Partida não encontrada.',
  errPeriodFieldsRequired: 'Nome e data de início são obrigatórios.',
  errInvalidId: 'ID inválido.',
  errPeriodNotFound: 'Período não encontrado.',
  errRankFieldsRequired: 'Playlist, rank e data são obrigatórios.',
  errSettingValueRequired: 'Valor (texto) é obrigatório.',
  errNameRequired: 'Nome é obrigatório.',
  errNameTooLong: 'Nome muito longo.',
  errInvalidStartsOn: 'Data de início inválida (AAAA-MM-DD).',
  errInvalidEndsOn: 'Data de fim inválida (AAAA-MM-DD) ou vazia.',
  errPeriodEndBeforeStart: 'Data de fim não pode ser anterior à de início.',
  errUnknownField: 'Campo desconhecido.',
  errInvalidPlaylist: 'Playlist inválida.',
  errInvalidRank: 'Rank inválido.',
  errInvalidDivision: 'Divisão deve ser 1-4 ou vazia.',
  errInvalidRecordedAt: 'Data registrada inválida.',
  // Simulated Tournament (T3): errors from server/src/tournament.ts (start/abandon).
  errTournamentAlreadyActive: 'Já existe um torneio em andamento.',
  errTournamentNotActive: 'Nenhum torneio em andamento.',
};
