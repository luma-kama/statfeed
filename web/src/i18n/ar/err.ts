// web/src/i18n/ar/err.ts — Arabic mirror of ../pt-BR/err.ts.
// Parity is locked at compile time by
// `satisfies Record<DictKey, string>` in ./index.ts.
//
// Register (translation phase):
// · The date pattern stays in LATIN ('YYYY-MM-DD'): it's the format the user
//   TYPES into the field, not prose — translating the letters ('سسسس-شش-يي')
//   would end up describing a format the input doesn't accept.
// · 'Playlist' → 'قائمة اللعب' (MSA). Playlist NAMES stay in Latin (proper
//   nouns), only the generic noun translates.
export const err = {
  errHostNotAllowed: 'المضيف غير مسموح به.',
  errOriginNotAllowed: 'المصدر (Origin) غير مسموح به.',
  errConnectionLimitReached: 'تم بلوغ الحد الأقصى للاتصالات.',
  errPlayerNotFound: 'لم يتم العثور على اللاعب.',
  errRouteNotFound: 'المسار غير موجود.',
  errMatchNotFound: 'لم يتم العثور على المباراة.',
  errPeriodFieldsRequired: 'الاسم وتاريخ البداية مطلوبان.',
  errInvalidId: 'المعرّف غير صالح.',
  errPeriodNotFound: 'الفترة غير موجودة.',
  errRankFieldsRequired: 'قائمة اللعب والرتبة والتاريخ مطلوبة.',
  errSettingValueRequired: 'القيمة (نص) مطلوبة.',
  errNameRequired: 'الاسم مطلوب.',
  errNameTooLong: 'الاسم طويل جدًا.',
  errInvalidStartsOn: 'تاريخ البداية غير صالح (YYYY-MM-DD).',
  errInvalidEndsOn: 'تاريخ النهاية غير صالح (YYYY-MM-DD) أو فارغ.',
  errPeriodEndBeforeStart: 'لا يمكن أن يسبق تاريخ النهاية تاريخ البداية.',
  errUnknownField: 'حقل غير معروف.',
  errInvalidPlaylist: 'قائمة اللعب غير صالحة.',
  errInvalidRank: 'الرتبة غير صالحة.',
  errInvalidDivision: 'القسم يجب أن يكون من 1 إلى 4 أو فارغًا.',
  errInvalidRecordedAt: 'تاريخ التسجيل غير صالح.',
  errTournamentAlreadyActive: 'توجد بالفعل بطولة قيد التقدم.',
  errTournamentNotActive: 'لا توجد بطولة نشطة.',
};
