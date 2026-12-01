// web/src/i18n/he/portal.ts — Hebrew mirror of ../pt-BR/portal.ts. Parity is
// checked at compile time by `satisfies Record<DictKey, string>` in the
// composed dictionary in ./index.ts — dropping a key here breaks `tsc` there.
//
// REGISTER (a deliberate contrast, the per-surface vocabulary
// rule): the portal and HUD speak the language of the Israeli RL
// COMMUNITY — the game is NOT localized into Hebrew, so the player reads
// "Save"/"Demo"/"Assist" on the RL screen itself and says the anglicisms out
// loud. Here they enter transliterated (סייב, אסיסט, דמו, קאמבק, רנדום). The
// match-detail expository prose (match.ts) uses full Hebrew sports-journalism
// wording (שער, הצלה, בישול). Same pair pt-BR makes with "Save"/"Defesa" —
// preserved, not converged.
//
// RTL: everything written in logical order; the browser's bidi resolves the
// Latin chunks ("Statfeed Score", "HUD", "SFS"). ZERO control marks (LRM/RLM)
// in this file — I measured the risk cases in Chrome before writing.
// · Arrows are NOT mirrored by Chrome (measured): that's why `voltar`/
//   `voltarPartidas` use "→", which is the BACK arrow in RTL, not "←".
// · zonaBoa/zonaRuim swapped the ≥/< symbols for words ("7 ומעלה",
//   "מתחת ל־5"): ≥ gets mirrored by the bidi and turns into ≤ on screen —
//   the text would lie.
// Uppercase: Hebrew has no capitals. pt-BR's "shouted" keys
// (ZONA BOA, HOJE) become normal text — the emphasis is CSS's job.
export const portal = {
  partidas: 'משחקים', configuracoes: 'הגדרות', idioma: 'שפה',
  idiomaInterface: 'שפת הממשק',
  idiomaAjuda: 'חל על הפורטל, ה־HUD והאוברליי.',
  vitoria: 'ניצחון', derrota: 'הפסד', prorrogacao: 'הארכה',
  letraVitoria: 'נ', letraDerrota: 'ה',
  gols: 'גולים', assistencias: 'אסיסטים', defesas: 'סייבים',
  finalizacoes: 'בעיטות', demolicoes: 'דמואים', toques: 'נגיעות',
  posse: 'החזקת כדור', jogador: 'שחקן', duracao: 'משך',
  melhorGol: 'הגול הטוב ביותר', placar: 'תוצאה', arena: 'ארנה', quando: 'מתי',
  salvo: 'נשמר.', erroSalvar: 'שגיאה בשמירה — האם השרת פועל?',

  // navigation / global chrome
  carregando: 'טוען…', erro: 'שגיאה', erroPrefixo: 'שגיאה: ',
  navDashboard: 'דאשבורד', navTemporadas: 'עונות', navComparar: 'השוואה',
  navJogadores: 'שחקנים', navRecordes: 'שיאים', navRank: 'ראנק תחרותי',
  navMensal: 'דוח חודשי', navHud: 'HUD בשידור חי',
  ariaTrocarDashboard: 'החלפת דאשבורד', ariaTrocarLeitura: 'החלפת תצוגת המשחק',
  ariaPeriodo: 'תקופה', ariaArena: 'ארנה',
  voltarPartidas: '→ משחקים', voltar: '→ חזרה',
  naoEncontrada: 'המשחק לא נמצא.', jogadorNaoEncontrado: 'השחקן לא נמצא.',

  // dashboard · Estudio
  aForma: 'הכושר', ultimas10: '10 המשחקים האחרונים', serieAberta: 'אין רצף פעיל',
  hoje: 'היום', ontemMin: 'אתמול', dias7: '7 ימים', melhorSequencia: 'הרצף הטוב ביותר',
  statfeedScoreMedio: 'Statfeed Score ממוצע', desdeSempreMin: 'כל הזמנים', de10: 'מתוך 10',
  ultimos7Dias: '7 הימים האחרונים', recordeRecente: 'שיא טרי', numaPartida: 'במשחק אחד',
  melhorMarcaDefensiva: 'ההישג ההגנתי הטוב ביותר עד כה.', oCanhao: 'התותח',
  golMaisForteTemporada: 'הגול החזק ביותר בעונה', reencontroTitulo: 'פנים מוכרות',
  oRandomQueMaisCruzou: 'הרנדום שהכי הרבה חצה את דרכך.',
  ultimasPartidas: 'המשחקים האחרונים', minhaLinha: 'הקו שלי', pts: 'נק׳', rsHeader: 'SFS',
  nenhumaPartidaAinda: 'עדיין אין משחקים.',
  sigGols: 'ג', sigAssist: 'א', sigDefesas: 'סב', sigChutes: 'בע', sigDemos: 'דמ',
  sigCenter: 'Ce', sigClear: 'Cl',

  // dashboard · Manchete
  semPartidasAindaMin: 'עדיין אין משחקים', desdeLabel: 'מאז', aproveitamentoDe: 'ניצחונות.',
  fichaDeRecordes: 'דף השיאים', temporadaPartidaAPartida: 'העונה, משחק אחר משחק — הנקודות הן משחקים, הקו הוא הממוצע הנע (7)',
  zonaBoa: 'אזור טוב (7 ומעלה)', zonaRuim: 'אזור חלש (מתחת ל־5)', notaAMelhor: 'ציון {n} — הגבוה ביותר',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  mancheteDeck: 'אלה {wins} {vitoriaPl} ב-{matches} {partidasPl}, עם {goals} {golsPl}, {assists} {assistsPl} ו-{mvps} MVP. ה-Statfeed Score הממוצע לעונה הוא {avgRating}{bestNote}.',
  mancheteMelhorNoite: ' — והלילה הכי טוב הסתיים עם ציון {rating}',
  semPartidasNoPeriodo: 'אין משחקים בתקופה הזו.', mediaMovel: 'ממוצע נע',
  gpKpi: 'גולים / משחק', precisaoChute: 'דיוק בעיטה', vd: 'נ · ה',

  // dashboard · Cockpit
  rs7dias: 'Statfeed Score · 7 ימים', winrate7dias: 'אחוז ניצחונות · 7 ימים', golsPartida7: 'גולים/משחק · 7 ימים',
  defesasPartida7: 'סייבים/משחק · 7 ימים', precisao7: 'דיוק · 7 ימים', partidas7: 'משחקים · 7 ימים',
  vsSempre: 'מול כל הזמנים', desdeSempreSufixo: 'כל הזמנים',
  rsTendencia: 'Statfeed Score · מגמת העונה', atividadePorDia: 'פעילות · משחקים ליום',
  porPartida7vsSempre: 'למשחק · 7 ימים מול כל הזמנים', semPartidas: 'אין משחקים.',
  ultimos7DiasLegenda: '7 הימים האחרונים', minColuna: 'מינ׳', linhaColuna: 'קו',
  catGols: 'גולים', catAssist: 'אסיסטים', catDefesas: 'סייבים', catChutes: 'בעיטות', porPartida: 'למשחק',

  // matches · listing
  prorrogacaoBtn: 'הארכה', viradaBtn: 'קאמבק', hatTrickMeuBtn: 'האט־טריק שלי',
  vitoriasBtn: 'ניצחונות', derrotasBtn: 'הפסדים', limpar: 'ניקוי', todasArenas: 'כל הארנות',
  nenhumaComFiltros: 'אין משחקים עם הסינון הזה.', nenhumaNoPeriodo: 'אין משחקים בתקופה הזו.',
  golsSeus: 'גולים שלך', destaquesColuna: 'היילייטס', melhorGolColuna: 'הגול הטוב ביותר', duracaoColuna: 'משך',
  tituloReviver: 'שווה לחזור', subReviver: 'הארכה, קאמבק, או הכרעה במהלך האחרון.',
  tituloMelhorFutebol: 'המשחקים הטובים שלך', subMelhorFutebol: 'שלושת הציונים הגבוהים שלך בתקופה.',
  tituloRecordesJanela: 'שיאי התקופה', subRecordesJanela: 'הגול החזק ביותר, הניצחון הסוחף ביותר, הכי הרבה גולים.',
  nadaNoPeriodo: 'אין כלום בתקופה הזו.', maiorNota: 'מקום {n} בציונים', maiorGoleada: 'הניצחון הסוחף ביותר',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  porqueViradaRegulamento: 'קאמבק בזמן הרגיל',
  porqueGolUnico: 'הוכרע בגול אחד', porqueJogoAberto: 'משחק פתוח',
  porqueViradaDe_one: 'קאמבק של {n} גול', porqueViradaDe_other: 'קאמבק של {n} גולים',
  maisGolsPartida: 'הכי הרבה גולים במשחק', virada: 'קאמבק', wo: 'טכני',
  walkover: 'W.O.',
  avisoWalkover: 'המשחק הסתיים מוקדם — נתוני הקצב למטה אינם משקפים משחק מלא.',
  // Post-outage resume: the match the outage interrupted. Placed next to
  // avisoWalkover on purpose — both describe a match that didn't end normally.
  abandonada: 'הופסק',
  avisoAbandonada: 'המשחק הופסק לפני הסיום — הוא אינו נחשב לניצחון ולא להפסד, ואין לו Statfeed Score.',
  abandonadasContagem_one: '{n} הופסק', abandonadasContagem_other: '{n} הופסקו',
  periodo7: '7 הימים האחרונים', periodo15: '15 הימים האחרונים', periodo30: '30 הימים האחרונים', periodoSempre: 'כל הזמנים',

  // DEGRADED DUAL (registered): Hebrew has a dual, but it's lexical
  // (יומיים/שבועיים) and is NOT used after a numeral — "2 משחקים" takes the
  // plural, same as 3+. So `_other` covers dual, plural, and CLDR's `many`
  // category (20, 30, 100…) with no grammatical loss. The one/other engine
  // is enough here.
  partidasContagem_one: '{n} משחק', partidasContagem_other: '{n} משחקים',

  // Matches.tsx#sinopse — see ../pt-BR/portal.ts for the block
  // comment. NOTE / REGISTERED FINDING: `{golPl}` does NOT exist in these two
  // Hebrew sentences, on purpose. `golPl()` (Matches.tsx:252) is hardcoded as
  // `lang === 'en' ? goal/goals : gol/gols` — in he (and the 8 other languages)
  // it would inject the PORTUGUESE word "gols" into the middle
  // of the Hebrew sentence. Not fixed there: instead both
  // sentences are written so they don't depend on it.
  // · sinopseGols: the caller only fires with `m.goals >= 2` (Matches.tsx:343),
  //   so the plural "הגולים" is always correct — no inflection needed.
  // · sinopseVirada: `maxDeficit` can be 1, so the noun is elided
  //   ("בפיגור של {n}") — correct form for 1 and for 2+.
  // Once golPl comes from the dictionary, these sentences stay correct.
  sinopseOt: 'הסתיים בשוויון בזמן הרגיל והוכרע ב־{ot} שניות של הארכה.',
  sinopseVirada: 'היה בפיגור של {n} וניצח {meu} ל־{dele}.',
  sinopseSemDeficit: 'אף פעם לא היה מאחור בתוצאה — ובכל זאת הפסיד.',
  sinopseGols: '{n} הגולים שלך מתוך {chutes} בעיטות.',
  sinopseGoleadaVenceu: 'טיול של {meu} ל־{dele}.',
  sinopseGoleadaPerdeu: 'מחיקה: {dele} ל־{meu} נגדך.',
  sinopseDecidida: '{total} גולים במשחק, הוכרע בהפרש של {diff}.',

  // players
  todosOsJogadores_one: '{n} שחקן שחצה את דרכך.',
  todosOsJogadores_other: 'כל {n} השחקנים שחצו את דרכך.',
  partidasJuntos: 'משחקים משותפים', comoAliado: 'כחבר לקבוצה', comoAdversario: 'כיריב',
  lado: 'צד', resultado: 'תוצאה', golsDele: 'הגולים שלו', aliado: 'חבר לקבוצה', adversario: 'יריב',
  colunaJogador: 'שחקן', colunaPartidas: 'משחקים', colunaAliado: 'חבר לקבוצה', colunaAdversario: 'יריב',
  vdContra: 'נ/ה מולו', ultimaVez: 'לאחרונה', ainguemAinda: 'עדיין אף אחד — שחק כמה משחקים.',
  buscarJogadorPlaceholder: 'חיפוש שחקן…', recorrentesBtn: 'קבועים',
  nenhumJogadorFiltro: 'אף שחקן לא תואם את הסינון הזה.',

  // records
  recordesTitulo: 'שיאים',
  recordesIntro: 'נגזרים מההיסטוריה בכל שאילתה — אין מספר שמור שיכול להתיישן. שיא שנשבר היום מופיע גם ב־HUD, בין משחקים.',
  nenhumRecordeAinda: 'עדיין אין שיאים — שחק כמה משחקים.',
  colunaRecorde: 'שיא', colunaMarca: 'הישג', colunaFaz: 'מתי', colunaPartida: 'משחק',
  hojeTag: 'היום', varias: 'כמה', meuPerfilToques: 'פרופיל הנגיעות שלי',
  semToquesPeriodo: 'לא מופו נגיעות בתקופה הזו.',

  // settings — rest of the screen
  mostrarSeletorDash: 'הצג את בורר הדאשבורד בראש המסך',
  mostrarSeletorDashSub: 'כשהבורר מוסתר, הדאשבורד נפתח תמיד בגרסת ברירת המחדל שלמטה.',
  dashboardPadrao: 'דאשבורד ברירת מחדל',
  dashboardPadraoSub: 'הגרסה שנפתחת בכניסה לפורטל (והקבועה, אם הבורר מוסתר).',
  leituraPadrao: 'תצוגת ברירת המחדל של המשחק',
  leituraPadraoSub: 'שלוש התצוגות מציגות את אותם נתונים; התפריט בעמוד מחליף בכל רגע.',
  emTraducao: ' — בתרגום',
  notaSemTraducaoPre: 'לשפה הזו עדיין ', notaSemTraducaoBold: 'אין תרגום מוגה',
  notaSemTraducaoPos: ': הממשק יישאר בפורטוגזית עד שדובר שפת אם יגיה אותו. כיוון הטקסט, הטיפוגרפיה ופורמט המספרים כבר מגיבים לבחירה.',
  notaSemGlifosPre: 'לגופן הבית (Rajdhani) ', notaSemGlifosBold: 'אין גליפים לאלפבית הזה',
  notaSemGlifosPos: ' — הממשק משתמש כאן בגופן המערכת.',
  notaArabe: ' הערבית היא כתב מחובר, ולכן המרווח בין האותיות יורד לאפס כדי לא לשבור את הליגטורות.',

  // Compare.tsx — א׳/ב׳ are the Hebrew ordinal letters (the
  // natural equivalent of A/B); geresh ׳ instead of an ASCII quote, no escape.
  cmpTitulo: 'השוואת תקופות', periodoA: 'תקופה א׳', periodoB: 'תקופה ב׳',
  winRatePct: 'אחוז ניצחונות (%)', cmpGolsPartida: 'גולים / משחק', cmpGolsTotal: 'גולים (סה״כ)',
  compChutes: 'בעיטות', compRatingMedio: 'ציון ממוצע', cmpMetrica: 'מדד', cmpEvolucao: 'שינוי',

  // Periods.tsx
  periodosTitulo: 'עונות ותקופות',
  periodosIntro: 'צור חלונות זמן מותאמים אישית כדי למדוד ולהשוות את ההתקדמות שלך.',
  novaTemporada: 'עונה / תקופה חדשה', nomeExemploPlaceholder: 'שם (למשל: אימון אווירי)',
  deLabel: 'מתאריך', ateLabel: 'עד', criarBtn: 'צור', mesesAutomaticos: 'חודשים אוטומטיים',
  personalizadosTitulo: 'מותאמים אישית', nomeHeader: 'שם', fimHeader: 'סיום', abertoLabel: 'פתוח',
  excluirBtn: 'מחק', nenhumPeriodoPersonalizado: 'עדיין אין תקופות מותאמות אישית.',

  // Ranks.tsx — "ראנק" transliterated: no Israeli player says
  // "דרגה" for RL's competitive rank.
  ranksIntro: 'ה־API לא חושף את הראנק התחרותי — רשום אותו בשתי לחיצות בסוף סשן מדורג.',
  divN: 'דיב {n}', nenhumRankAinda: 'עדיין לא נרשם ראנק.', registrarRankAtual: 'רשום את הראנק הנוכחי',
  registrarBtn: 'רשום', progressaoLabel: 'התקדמות ב־{pl}',
  progressaoSubiuDivisoes_one: 'עלה {n} דרגה מאז הרישום הראשון.',
  progressaoSubiuDivisoes_other: 'עלה {n} דרגות מאז הרישום הראשון.',
  progressaoCaiuDivisoes_one: 'ירד {n} דרגה מאז הרישום הראשון.',
  progressaoCaiuDivisoes_other: 'ירד {n} דרגות מאז הרישום הראשון.',
  progressaoEstavel: 'אין שינוי בדרגה מאז הרישום הראשון.',
  progressaoUmRegistro: 'רק רישום אחד ב-{pl} — רשום שוב כדי לראות את המגמה.',

  // MonthlyReport.tsx
  vitoriasPorMes: 'ניצחונות לפי חודש', golsPartidaPorMes: 'גולים / משחק לפי חודש',
  mesHeader: 'חודש', vdBarra: 'נ/ה', winRateHeader: 'אחוז ניצחונות', golsPtHeader: 'גולים/מש׳', ratingHeader: 'ציון',
  vsMesAnterior: 'מול החודש הקודם',

  // PeriodPicker.tsx
  presetHoje: 'היום',

  // Charts.tsx
  poucosDadosGrafico: 'אין מספיק נתונים לגרף',

  // Dashboard.tsx / Matches.tsx — variant selector labels
  dashVarEstudio: 'אולפן', dashVarManchete: 'כותרת', dashVarCockpit: 'קוקפיט',
  matchVarTransmissao: 'שידור', matchVarDossie: 'תיק', matchVarCronica: 'כרוניקה',

  // Config.tsx — Simulated Tournament start button (T4).
  torneioConfigTitulo: 'טורניר מדומה',
  torneioConfigDescricao: 'טבלת פלייאוף בדיונית מלווה את הסשן האמיתי שלך — נצח משחקים אמיתיים כדי להתקדם. זו דרמה שאולה, לא עוד טורניר לארגן.',
  torneioIniciarBotao: 'התחל טורניר מדומה',
  torneioAbandonarBotao: 'נטוש את הטורניר',
  torneioEmAndamento: 'טורניר בעיצומו',

  // See ../pt-BR/portal.ts for the block comment (same keys).
  notaPercentilLinha: 'טוב יותר מ-~{band}% מהבסיס הזה · n={n} מופעים',
  garbageGoalsAviso_one: 'המשחק הוכרע: {n} שער ביתרון של 3 ומעלה נספר פחות בציון.',
  garbageGoalsAviso_other: 'המשחק הוכרע: {n} שערים ביתרון של 3 ומעלה נספרו פחות בציון.',
  reciboDaNotaLink: 'קבלת הציון (JSON)',
  carregouBadge: 'נשא',

  // ══ Portal sections — each section owns ONLY the keys with its own
  // prefix; never rename/delete an existing key. Markers with blank
  // lines between them keep merges conflict-free. ══

  // ── STATISTICS (est* prefix) ──
  estNav: 'סטטיסטיקה', estResumo: 'סיכום', estProducao: 'תפוקה',
  estPorModo: 'לפי מצב', estPorArena: 'לפי זירה', estModo: 'מצב',
  estLances: 'אירועים', estGols: 'השערים', estExtremos: 'שיאי משחק',
  estResultados: 'תוצאות',
  estMinutos: 'דקות משחק', estKickoffs: 'נגיעה ראשונה בפתיחה',
  estTotal: 'סך הכול', estConversao: 'אחוז המרה', estScore: 'ניקוד המשחק', estBoost: 'בוסט שנוצל',
  estCrossbarLados: '{off} בהתקפה · {def} בהגנה',
  estSemLances: 'אין אירועים נוספים בתקופה זו.',
  estGolMaisRapido: 'השער המהיר ביותר', estGolMaisDevagar: 'השער האיטי ביותר',
  estGolMaisLonge: 'השער הרחוק ביותר', estGolMaisPerto: 'השער הקרוב ביותר', estGolMaisAlto: 'השער הגבוה ביותר',
  estGolMaisCedo: 'השער המוקדם ביותר', estGolMaisTarde: 'השער המאוחר ביותר',
  estGolsOt: 'שערים בהארכה', estGolsAssistidos: 'שערים עם בישול',
  estMediaVelocidade: 'מהירות ממוצעת', estMediaDistancia: 'מרחק ממוצע', estMediaAltura: 'גובה ממוצע',
  estDeNGols: 'מתוך {n} שערים שנמדדו', estDeNPartidas: 'מתוך {n} משחקים', estOutras: 'אחרות ({n})',
  estMais: 'הכי הרבה {m}', estMelhorNota: 'הציון הטוב ביותר', estPiorNota: 'הציון הגרוע ביותר',
  estPiorDerrota: 'ההפסד הגרוע ביותר', estPartidaMaisLonga: 'המשחק הארוך ביותר',
  estMaiorProrrogacao: 'ההארכה הארוכה ביותר',
  estViradas: 'קאמבקים', estHatTricks: 'משחקים עם 3+ שערים', estHatTrickSub: 'שהובקעו',
  estGolsFeitos: 'שערי הקבוצה שלי', estGolsSofridos: 'שערים שספגתי', estSaldo: 'הפרש שערים',
  estCleanSheets: 'ללא ספיגה', estUltimoMinuto: 'ספיגות בדקה האחרונה',
  estVdProrrogacao: 'נ/ה בהארכה', estVdUmGol: 'נ/ה במשחקי שער אחד',
  estProrrogacoes: 'הארכות', estOtSomado: '{clock} בסך הכול',
  estForfeits: 'פרישות', estAbandonadas: 'ננטשו',
  estSequenciaAtual: 'רצף נוכחי', estPiorSequencia: 'רצף ההפסדים הגרוע ביותר',


  // ── RECORDS / COMPARE / MONTHLY (vit* prefix) ──


  // ── PLAYERS / SEASONS / RANK / SETTINGS (cad* prefix) ──
  // title of the automatic-month .pill (Periods.tsx) — the link already takes the month to Compare
  cadCompararMes: 'השוואת {m}',

  // ── YOUR PROFILES (profiles* prefix) — Settings › Your profiles + Dashboard card (multi-profile owner) ──
  profilesTitle: 'הפרופילים שלך',
  profilesIntro: 'כל חשבון שלך (Steam, Epic…) הוא פרופיל. הקריירה מסכמת את כולם.',
  profilesLoading: 'טוען את הפרופילים שלך…',
  profilesLoadError: 'לא הצלחתי לטעון את הפרופילים שלך.',
  profilesRetry: 'נסה שוב',
  profilesEmptyTitle: 'עדיין אין לך פרופיל',
  profilesEmptyHint: 'פתח את ה-HUD באמצע משחק ובחר את השחקן שלך מהרשימה שמופיעה. אחר כך המשחקים שלך נספרים כאן.',
  profilesMatchCount_one: 'משחק {n}',
  profilesMatchCount_other: '{n} משחקים',
  profilesLastSeen: 'נראה לאחרונה: {when}',
  profilesRemove: 'הסר',
  profilesRemoveTitle: 'להסיר את {name}?',
  profilesRemoveLeaves_one: 'משחק {n} של הפרופיל הזה יוצא מהקריירה שלך.',
  profilesRemoveLeaves_other: '{n} משחקים של הפרופיל הזה יוצאים מהקריירה שלך.',
  profilesRemoveShared: 'משחקים ששיחק גם פרופיל אחר שלך ממשיכים להיספר.',
  profilesRemoveNothingDeleted: 'שום דבר לא נמחק: המשחקים נשארים שמורים. אם הפרופיל יופיע תחת {dismissed} או {shared}, אפשר להוסיף אותו שוב משם.',
  profilesRemoveLast: 'זה הפרופיל האחרון שלך: הקריירה נשארת ריקה עד שתבחר פרופיל שוב.',
  profilesRemoveConfirm: 'הסר פרופיל',
  profilesCancel: 'ביטול',
  profilesIsMine: 'זה שלי',
  profilesNotMe: 'זה לא אני',
  profilesNoneOfThese: 'אף אחד מאלה',
  profilesNoOtherAccount: 'אין לי חשבון נוסף',
  profilesAskAgain: 'שאל שוב',
  profilesQuestion_one: 'האם הפרופיל הזה גם שלך?',
  profilesQuestion_other: 'איזה מאלה הוא שלך?',
  profilesPresence_one: 'היה במשחק מוקלט {n} בלי פרופיל שלך.',
  profilesPresence_other: 'היה ב-{n} משחקים מוקלטים בלי פרופיל שלך.',
  profilesOthersTitle: 'שחקנים אחרים ממשחקים בלי פרופיל שלך',
  profilesSharedTitle: 'כבר שיחקו איתך',
  profilesDismissedTitle: 'נדחו',
  profilesDismissedHint: 'ענית "זה לא אני" על אלה. אם זו הייתה טעות, פשוט הוסף אותם שוב.',
  profilesSharedReason_one: 'כבר שיחק משחק {n} עם פרופיל שלך.',
  profilesSharedReason_other: 'כבר שיחק {n} משחקים עם פרופיל שלך.',
  profilesIsMineAnyway: 'זה אני בכל זאת',
  profilesAnywayTitle: 'להוסיף את {name} בכל זאת?',
  profilesAnywayText: 'מי ששיחק כבר עם פרופיל שלך הוא בדרך כלל אדם אחר. הוסף רק אם זה באמת חשבון אחר שלך: המשחקים שלו נכנסים לקריירה שלך.',
  profilesAnywayConfirm: 'הוסף בכל זאת',
  profilesEntered_one: 'משחק {n} של {name} נכנס לקריירה שלך.',
  profilesEntered_other: '{n} משחקים של {name} נכנסו לקריירה שלך.',
  profilesUndo: 'בטל',
  profilesUndone: '{name} יצא מהקריירה שלך ועכשיו נמצא ב-{where}. לא תישאל עליו שוב; כדי להוסיף אותו שוב, השתמש שם בכפתור.',
  profilesUndoneShared: '{name} יצא מהקריירה שלך ועכשיו נמצא ב-{where}. כדי להוסיף אותו שוב, השתמש שם בכפתור.',
  profilesUndoneUnlisted: '{name} יצא מהקריירה שלך. שום דבר לא נמחק, אבל הפרופיל הזה לא מופיע ברשימות במסך הזה, ולכן אי אפשר להוסיף אותו שוב מכאן.',
  profilesNoOtherAccountHint: 'זה מכבה את השאלה לצמיתות. להפעלה מחדש: {where} › {action}.',
  profilesRemoveNothingDeletedLast: 'שום דבר לא נמחק: המשחקים נשארים שמורים. כדי להוסיף את הפרופיל הזה שוב, פתח את ה-HUD באמצע משחק ובחר את השחקן שלך.',
  profilesDismissedNotice: 'נרשם: לא תישאל שוב על הפרופילים האלה. כדי לחזור בך: {where}.',
  profilesListRefreshed: 'הרשימה הייתה מיושנת ונטענה מחדש.',
  profilesClose: 'סגור',
  profilesQuestionOff: 'אמרת שאין לך חשבון אחר, ולכן Statfeed מפסיק לשאול.',
  profilesOrphans_one: 'משחק אמיתי {n} בלי פרופיל שלך',
  profilesOrphans_other: '{n} משחקים אמיתיים בלי פרופיל שלך',
  profilesOpen: 'פתח את "הפרופילים שלך"',
};
