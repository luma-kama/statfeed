// web/src/i18n/ja/err.ts — API error messages by stable `code`
// (same keys as ../pt-BR/err.ts; parity locked in ./index.ts).
// Register: system message, short ですます — the error tone a Japanese
// user expects from a desktop app.
export const err = {
  errHostNotAllowed: '許可されていないホストです。',
  errOriginNotAllowed: '許可されていないオリジンです。',
  errConnectionLimitReached: '接続数の上限に達しました。',
  errPlayerNotFound: 'プレイヤーが見つかりません。',
  errRouteNotFound: 'ルートが見つかりません。',
  errMatchNotFound: '試合が見つかりません。',
  errPeriodFieldsRequired: '名前と開始日は必須です。',
  errInvalidId: 'IDが不正です。',
  errPeriodNotFound: '期間が見つかりません。',
  errRankFieldsRequired: 'プレイリスト、ランク、日付は必須です。',
  errSettingValueRequired: '値（テキスト）は必須です。',
  errNameRequired: '名前は必須です。',
  errNameTooLong: '名前が長すぎます。',
  errInvalidStartsOn: '開始日が不正です（YYYY-MM-DD）。',
  errInvalidEndsOn: '終了日が不正です（YYYY-MM-DD）、または空です。',
  errPeriodEndBeforeStart: '終了日を開始日より前にはできません。',
  errUnknownField: '不明なフィールドです。',
  errInvalidPlaylist: 'プレイリストが不正です。',
  errInvalidRank: 'ランクが不正です。',
  errInvalidDivision: 'ディビジョンは1〜4、または空にしてください。',
  errInvalidRecordedAt: '記録日が不正です。',
  errTournamentAlreadyActive: 'すでにトーナメントが進行中です。',
  errTournamentNotActive: '進行中のトーナメントはありません。',
};
