// web/src/i18n/he/err.ts — same keys as pt-BR/err.ts (parity locked in
// he/index.ts via `satisfies`).
//
// "Host", "Origin", "API", and the literal YYYY-MM-DD stay Latin: that's how
// technical text is written in Hebrew (the term in Latin, the sentence in
// Hebrew) and YYYY-MM-DD is a format spec, not a word. "פלייליסט" and "ראנק"
// are transliterated because that's what an Israeli RL player says.
export const err = {
  errHostNotAllowed: 'Host לא מורשה.',
  errOriginNotAllowed: 'Origin לא מורשה.',
  errConnectionLimitReached: 'הגעת למגבלת החיבורים.',
  errPlayerNotFound: 'השחקן לא נמצא.',
  errRouteNotFound: 'הנתיב לא נמצא.',
  errMatchNotFound: 'המשחק לא נמצא.',
  errPeriodFieldsRequired: 'שם ותאריך התחלה הם שדות חובה.',
  errInvalidId: 'מזהה שגוי.',
  errPeriodNotFound: 'התקופה לא נמצאה.',
  errRankFieldsRequired: 'פלייליסט, ראנק ותאריך הם שדות חובה.',
  errSettingValueRequired: 'ערך (טקסט) הוא שדה חובה.',
  errNameRequired: 'שם הוא שדה חובה.',
  errNameTooLong: 'השם ארוך מדי.',
  errInvalidStartsOn: 'תאריך התחלה שגוי (YYYY-MM-DD).',
  errInvalidEndsOn: 'תאריך סיום שגוי (YYYY-MM-DD) או ריק.',
  errPeriodEndBeforeStart: 'תאריך הסיום לא יכול להקדים את תאריך ההתחלה.',
  errUnknownField: 'שדה לא מוכר.',
  errInvalidPlaylist: 'פלייליסט שגוי.',
  errInvalidRank: 'ראנק שגוי.',
  errInvalidDivision: 'הדיוויזיה חייבת להיות בין 1 ל־4 או ריקה.',
  errInvalidRecordedAt: 'תאריך הרישום שגוי.',
  errTournamentAlreadyActive: 'כבר יש טורניר בעיצומו.',
  errTournamentNotActive: 'אין טורניר פעיל.',
};
