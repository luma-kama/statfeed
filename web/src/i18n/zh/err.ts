// web/src/i18n/zh/err.ts — Simplified Chinese, same keys as ../pt-BR/err.ts
// (parity locked in ./index.ts via `satisfies`).
// `Host`, `Origin`, `ID`, `Stats API`, and the YYYY-MM-DD format stay as-is:
// they're technical terms the user sees the same way throughout the rest of the system.
export const err = {
  errHostNotAllowed: '不允许的 Host。',
  errOriginNotAllowed: '不允许的 Origin。',
  errConnectionLimitReached: '已达到连接数上限。',
  errPlayerNotFound: '未找到该球员。',
  errRouteNotFound: '未找到该路由。',
  errMatchNotFound: '未找到该场比赛。',
  errPeriodFieldsRequired: '名称和开始日期为必填项。',
  errInvalidId: 'ID 无效。',
  errPeriodNotFound: '未找到该时间段。',
  errRankFieldsRequired: '游戏模式、段位和日期为必填项。',
  errSettingValueRequired: '值（文本）为必填项。',
  errNameRequired: '名称为必填项。',
  errNameTooLong: '名称过长。',
  errInvalidStartsOn: '开始日期无效（YYYY-MM-DD）。',
  errInvalidEndsOn: '结束日期无效（YYYY-MM-DD）或为空。',
  errPeriodEndBeforeStart: '结束日期不能早于开始日期。',
  errUnknownField: '未知字段。',
  errInvalidPlaylist: '游戏模式无效。',
  errInvalidRank: '段位无效。',
  errInvalidDivision: '级别必须为 1-4 或留空。',
  errInvalidRecordedAt: '记录日期无效。',
  errTournamentAlreadyActive: '已有一个进行中的锦标赛。',
  errTournamentNotActive: '没有进行中的锦标赛。',
};
