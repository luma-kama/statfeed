// web/src/i18n/de/portal.ts — German mirror of ../pt-BR/portal.ts.
// Machine-translated, not yet reviewed by a native speaker. Parity
// checked at compile time by `satisfies Record<DictKey, string>` in ./index.ts.
//
// Vocabulary notes:
// - German sports scores use a colon ("3:1"), never a hyphen — applied
//   throughout the {meu}/{dele} scoreline templates (see match.ts too).
// - "Save"/"Demo" stay English everywhere in this file (portal stat labels
//   mirror the HUD badge register the same way pt-BR/en do): the German RL
//   community says "Save"/"Demo" in practice, not "Rettung"/"Abriss".
// - "Allzeit" is the single consistent rendering of "desde sempre"/"all time"
//   across every surface (dashboards, filters, record windows).
export const portal = {
  partidas: 'Partien', configuracoes: 'Einstellungen', idioma: 'Sprache',
  idiomaInterface: 'Sprache der Oberfläche',
  idiomaAjuda: 'Gilt für das Portal, das HUD und das Overlay.',
  vitoria: 'Sieg', derrota: 'Niederlage', prorrogacao: 'Verlängerung',
  letraVitoria: 'S', letraDerrota: 'N',
  gols: 'Tore', assistencias: 'Assists', defesas: 'Saves',
  finalizacoes: 'Schüsse', demolicoes: 'Demos', toques: 'Ballkontakte',
  posse: 'Ballbesitz', jogador: 'Spieler', duracao: 'Dauer',
  melhorGol: 'Bestes Tor', placar: 'Spielstand', arena: 'Arena', quando: 'Wann',
  salvo: 'Gespeichert.', erroSalvar: 'Konnte nicht gespeichert werden — läuft der Server?',

  // navigation / global chrome
  carregando: 'Lädt…', erro: 'Fehler', erroPrefixo: 'Fehler: ',
  navDashboard: 'Dashboard', navTemporadas: 'Saisons', navComparar: 'Vergleichen',
  navJogadores: 'Spieler', navRecordes: 'Rekorde', navRank: 'Wettkampf-Rang',
  navMensal: 'Monatsbericht', navHud: 'Live-HUD',
  ariaTrocarDashboard: 'Dashboard wechseln', ariaTrocarLeitura: 'Partienansicht wechseln',
  ariaPeriodo: 'Zeitraum', ariaArena: 'Arena',
  voltarPartidas: '← Partien', voltar: '← Zurück',
  naoEncontrada: 'Partie nicht gefunden.', jogadorNaoEncontrado: 'Spieler nicht gefunden.',

  // dashboard · Estudio
  aForma: 'Form', ultimas10: 'letzte 10 Partien', serieAberta: 'Keine aktive Serie',
  hoje: 'heute', ontemMin: 'gestern', dias7: '7 Tage', melhorSequencia: 'beste Serie',
  statfeedScoreMedio: 'Durchschnittlicher Statfeed Score', desdeSempreMin: 'Allzeit', de10: 'von 10',
  ultimos7Dias: 'letzte 7 Tage', recordeRecente: 'Jüngster Rekord', numaPartida: 'in einer Partie',
  melhorMarcaDefensiva: 'beste Abwehrleistung bisher.', oCanhao: 'Die Kanone',
  golMaisForteTemporada: 'härtestes Tor der Saison', reencontroTitulo: 'Bekanntes Gesicht',
  oRandomQueMaisCruzou: 'der Random, dem du am häufigsten begegnet bist.',
  ultimasPartidas: 'Letzte Partien', minhaLinha: 'Meine Linie', pts: 'Pkt.', rsHeader: 'SFS',
  nenhumaPartidaAinda: 'Noch keine Partien.',
  sigGols: 'T', sigAssist: 'A', sigDefesas: 'Sv', sigChutes: 'Sch', sigDemos: 'Dm',
  sigCenter: 'Ce', sigClear: 'Cl',

  // dashboard · Manchete
  semPartidasAindaMin: 'Noch keine Partien', desdeLabel: 'Seit', aproveitamentoDe: 'Erfolgsquote.',
  fichaDeRecordes: 'Rekordübersicht', temporadaPartidaAPartida: 'Die Saison, Partie für Partie — Punkte sind Spiele, die Linie ist der gleitende Durchschnitt (7)',
  zonaBoa: 'GUTE ZONE (≥7)', zonaRuim: 'SCHLECHTE ZONE (<5)', notaAMelhor: 'Bewertung {n} — die beste',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  // Review finding: "mit" governs the dative ("mit ... Toren"), but
  // recordeUnidadeGols_other/recordeUnidadeAssists_other (hud.ts, reuse-only)
  // only have the nominative/accusative form ("Tore"/"Assists") — "mit 8 Tore" reads as a
  // case error. "dabei" is an adverb, not a case-governing preposition, so the list stays
  // grammatically correct without touching hud.ts.
  mancheteDeck: 'Das sind {wins} {vitoriaPl} in {matches} {partidasPl}, dabei {goals} {golsPl}, {assists} {assistsPl} und {mvps} MVPs. Der durchschnittliche Statfeed Score der Saison liegt bei {avgRating}{bestNote}.',
  mancheteMelhorNoite: ' — und die beste Nacht endete mit einer Bewertung von {rating}',
  semPartidasNoPeriodo: 'Keine Partien in diesem Zeitraum.', mediaMovel: 'gleitender Durchschnitt',
  gpKpi: 'Tore / Partie', precisaoChute: 'Schussgenauigkeit', vd: 'S · N',

  // dashboard · Cockpit
  rs7dias: 'Statfeed Score · 7 Tage', winrate7dias: 'Erfolgsquote · 7 Tage', golsPartida7: 'Tore/Partie · 7 Tage',
  defesasPartida7: 'Saves/Partie · 7 Tage', precisao7: 'Genauigkeit · 7 Tage', partidas7: 'Partien · 7 Tage',
  vsSempre: 'vs. Allzeit', desdeSempreSufixo: 'Allzeit',
  rsTendencia: 'Statfeed Score · Saisontrend', atividadePorDia: 'Aktivität · Partien pro Tag',
  porPartida7vsSempre: 'Pro Partie · 7 Tage vs. Allzeit', semPartidas: 'Keine Partien.',
  ultimos7DiasLegenda: 'Letzte 7 Tage', minColuna: 'Min', linhaColuna: 'Linie',
  catGols: 'Tore', catAssist: 'Assists', catDefesas: 'Saves', catChutes: 'Schüsse', porPartida: 'pro Partie',

  // matches · listing
  prorrogacaoBtn: 'Verlängerung', viradaBtn: 'Comeback', hatTrickMeuBtn: 'Mein Hattrick',
  vitoriasBtn: 'Siege', derrotasBtn: 'Niederlagen', limpar: 'Zurücksetzen', todasArenas: 'Alle Arenen',
  nenhumaComFiltros: 'Keine Partien mit diesen Filtern.', nenhumaNoPeriodo: 'Keine Partien in diesem Zeitraum.',
  golsSeus: 'erzielte Tore', destaquesColuna: 'Highlights', melhorGolColuna: 'Bestes Tor', duracaoColuna: 'Dauer',
  tituloReviver: 'Zum Nacherleben', subReviver: 'Verlängerung, ein Comeback oder in der letzten Sekunde entschieden.',
  tituloMelhorFutebol: 'Deine besten Spiele', subMelhorFutebol: 'Deine drei höchsten Bewertungen des Zeitraums.',
  tituloRecordesJanela: 'Rekorde des Zeitraums', subRecordesJanela: 'Härtestes Tor, größter Kantersieg, meiste Tore.',
  nadaNoPeriodo: 'Nichts in diesem Zeitraum.', maiorNota: '{n}. höchste Bewertung', maiorGoleada: 'größter Kantersieg',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  porqueViradaRegulamento: 'Comeback in der regulären Spielzeit',
  porqueGolUnico: 'mit einem Tor entschieden', porqueJogoAberto: 'offenes Spiel',
  porqueViradaDe_one: 'Comeback von {n} Tor', porqueViradaDe_other: 'Comeback von {n} Toren',
  maisGolsPartida: 'meiste Tore in einer Partie', virada: 'Comeback', wo: 'W.O.',
  walkover: 'W.O.',
  avisoWalkover: 'Die Partie endete vorzeitig — die Tempo-Werte unten spiegeln keine vollständige Partie wider.',
  // Post-outage resume: the match the outage interrupted. Placed next to
  // avisoWalkover on purpose — both describe a match that didn't end normally.
  abandonada: 'Abgebrochen',
  avisoAbandonada: 'Partie vor dem Ende unterbrochen — sie zählt weder als Sieg noch als Niederlage und hat keinen Statfeed Score.',
  abandonadasContagem_one: '{n} abgebrochen', abandonadasContagem_other: '{n} abgebrochen',
  periodo7: 'Letzte 7 Tage', periodo15: 'Letzte 15 Tage', periodo30: 'Letzte 30 Tage', periodoSempre: 'Allzeit',

  partidasContagem_one: '{n} Partie', partidasContagem_other: '{n} Partien',

  // Matches.tsx#sinopse — see ../pt-BR/portal.ts for the block
  // comment (same keys, mirrored). German scorelines use a colon ({meu}:{dele}).
  sinopseOt: 'Nach regulärer Spielzeit unentschieden, nach {ot}s Verlängerung entschieden.',
  sinopseVirada: 'Lag mit {n} {golPl} zurück und gewann {meu}:{dele}.',
  sinopseSemDeficit: 'Lag nie im Rückstand — und verlor trotzdem.',
  sinopseGols: 'Deine {n} {golPl} bei {chutes} Schüssen.',
  sinopseGoleadaVenceu: 'Lockerer Sieg, {meu}:{dele}.',
  sinopseGoleadaPerdeu: 'Deutliche Niederlage, {dele}:{meu}.',
  sinopseDecidida: '{total} Tore in der Partie, entschieden mit {diff}.',

  // players
  todosOsJogadores_one: '{n} Spieler, dem du bisher begegnet bist.',
  todosOsJogadores_other: 'Alle {n} Spieler, denen du bisher begegnet bist.',
  partidasJuntos: 'Partien zusammen', comoAliado: 'Als Verbündeter', comoAdversario: 'Als Gegner',
  lado: 'Seite', resultado: 'Ergebnis', golsDele: 'Seine Tore', aliado: 'Verbündeter', adversario: 'Gegner',
  colunaJogador: 'Spieler', colunaPartidas: 'Partien', colunaAliado: 'Verbündeter', colunaAdversario: 'Gegner',
  vdContra: 'S/N gegen', ultimaVez: 'Zuletzt gesehen', ainguemAinda: 'Noch niemand — spiel ein paar Partien.',
  buscarJogadorPlaceholder: 'Spieler suchen…', recorrentesBtn: 'Wiederkehrend',
  nenhumJogadorFiltro: 'Kein Spieler passt zu diesem Filter.',

  // records
  recordesTitulo: 'Rekorde',
  recordesIntro: 'Aus dem Verlauf bei jeder Abfrage neu berechnet — es gibt keine gespeicherte Zahl, die veralten kann. Ein heute gebrochener Rekord erscheint auch im HUD, zwischen den Partien.',
  nenhumRecordeAinda: 'Noch keine Rekorde — spiel ein paar Partien.',
  colunaRecorde: 'Rekord', colunaMarca: 'Marke', colunaFaz: 'Wann', colunaPartida: 'Partie',
  hojeTag: 'HEUTE', varias: 'mehrere', meuPerfilToques: 'Mein Ballkontakt-Profil',
  semToquesPeriodo: 'Keine Ballkontakte in diesem Zeitraum erfasst.',

  // settings — rest of the screen (language already had keys since D3)
  mostrarSeletorDash: 'Dashboard-Umschalter oben auf dem Bildschirm anzeigen',
  mostrarSeletorDashSub: 'Wenn der Umschalter ausgeblendet ist, öffnet sich das Dashboard immer in der unten festgelegten Standardvariante.',
  dashboardPadrao: 'Standard-Dashboard',
  dashboardPadraoSub: 'Die Variante, die beim Öffnen des Portals erscheint (und die feste, wenn der Umschalter ausgeblendet ist).',
  leituraPadrao: 'Standardansicht der Partie',
  leituraPadraoSub: 'Alle drei Ansichten zeigen die gleichen Daten; das Dropdown auf der Seite wechselt jederzeit.',
  emTraducao: ' — wird übersetzt',
  notaSemTraducaoPre: 'Diese Sprache hat noch ', notaSemTraducaoBold: 'keine geprüfte Übersetzung',
  notaSemTraducaoPos: ': Die Oberfläche bleibt auf Portugiesisch, bis ein Muttersprachler sie geprüft hat. Textrichtung, Typografie und Zahlenformat reagieren aber schon auf deine Wahl.',
  notaSemGlifosPre: 'Die Hausschrift (Rajdhani) ', notaSemGlifosBold: 'hat keine Glyphen für dieses Alphabet',
  notaSemGlifosPos: ' — hier verwendet die Oberfläche die Systemschrift.',
  notaArabe: ' Arabisch ist eine verbundene Kursivschrift, daher wird der Buchstabenabstand hier auf null gesetzt, um die Ligaturen nicht zu zerstören.',

  // Compare.tsx
  cmpTitulo: 'Zeiträume vergleichen', periodoA: 'Zeitraum A', periodoB: 'Zeitraum B',
  winRatePct: 'Erfolgsquote (%)', cmpGolsPartida: 'Tore / Partie', cmpGolsTotal: 'Tore (gesamt)',
  compChutes: 'Schüsse', compRatingMedio: 'Durchschnittliche Bewertung', cmpMetrica: 'Kennzahl', cmpEvolucao: 'Veränderung',

  // Periods.tsx
  periodosTitulo: 'Saisons & Zeiträume',
  periodosIntro: 'Erstelle eigene Zeitfenster, um deinen Fortschritt zu messen und zu vergleichen.',
  novaTemporada: 'Neue Saison / neuer Zeitraum', nomeExemploPlaceholder: 'Name (z. B. Aerial-Training)',
  deLabel: 'von', ateLabel: 'bis', criarBtn: 'Erstellen', mesesAutomaticos: 'Automatische Monate',
  personalizadosTitulo: 'Eigene', nomeHeader: 'Name', fimHeader: 'Ende', abertoLabel: 'offen',
  excluirBtn: 'Löschen', nenhumPeriodoPersonalizado: 'Noch keine eigenen Zeiträume.',

  // Ranks.tsx
  ranksIntro: 'Die API zeigt deinen Wettkampf-Rang nicht an — trage ihn nach einer gewerteten Session in 2 Klicks ein.',
  divN: 'Div. {n}', nenhumRankAinda: 'Noch kein Rang eingetragen.', registrarRankAtual: 'Aktuellen Rang eintragen',
  registrarBtn: 'Eintragen', progressaoLabel: '{pl}-Fortschritt',
  progressaoSubiuDivisoes_one: 'Seit dem ersten Eintrag {n} Division aufgestiegen.',
  progressaoSubiuDivisoes_other: 'Seit dem ersten Eintrag {n} Divisionen aufgestiegen.',
  progressaoCaiuDivisoes_one: 'Seit dem ersten Eintrag {n} Division abgestiegen.',
  progressaoCaiuDivisoes_other: 'Seit dem ersten Eintrag {n} Divisionen abgestiegen.',
  progressaoEstavel: 'Keine Divisionsänderung seit dem ersten Eintrag.',
  progressaoUmRegistro: 'Erst 1 Eintrag in {pl} — trage erneut ein, um den Verlauf zu sehen.',

  // MonthlyReport.tsx
  vitoriasPorMes: 'Siege pro Monat', golsPartidaPorMes: 'Tore / Partie pro Monat',
  mesHeader: 'Monat', vdBarra: 'S/N', winRateHeader: 'Erfolgsquote', golsPtHeader: 'Tore/P', ratingHeader: 'Bewertung',
  vsMesAnterior: 'vs. Vormonat',

  // PeriodPicker.tsx
  presetHoje: 'Heute',

  // Charts.tsx
  poucosDadosGrafico: 'zu wenig Daten für das Diagramm',

  // Dashboard.tsx / Matches.tsx — variant selector labels (a review finding)
  dashVarEstudio: 'Studio', dashVarManchete: 'Schlagzeile', dashVarCockpit: 'Cockpit',
  matchVarTransmissao: 'Übertragung', matchVarDossie: 'Dossier', matchVarCronica: 'Chronik',

  // Config.tsx — Simulated Tournament start button (T4).
  torneioConfigTitulo: 'Simuliertes Turnier',
  torneioConfigDescricao: 'Eine fiktive Turnierleiter begleitet deine echte Session – gewinne echte Matches, um aufzusteigen. Geliehenes Drama, kein zusätzliches Turnier zum Organisieren.',
  torneioIniciarBotao: 'Simuliertes Turnier starten',
  torneioAbandonarBotao: 'Turnier aufgeben',
  torneioEmAndamento: 'Turnier läuft',

  // See ../pt-BR/portal.ts for the block comment (same keys).
  notaPercentilLinha: 'besser als ~{band}% dieser Basis · n={n} Einsätze',
  garbageGoalsAviso_one: 'Spiel entschieden: {n} Tor bei einem Vorsprung von 3 oder mehr zählte weniger für die Bewertung.',
  garbageGoalsAviso_other: 'Spiel entschieden: {n} Tore bei einem Vorsprung von 3 oder mehr zählten weniger für die Bewertung.',
  reciboDaNotaLink: 'Bewertungsbeleg (JSON)',
  carregouBadge: 'GETRAGEN',

  // ══ Portal sections — each section owns ONLY the keys with its own
  // prefix; never rename/delete an existing key. Markers with blank
  // lines between them keep merges conflict-free. ══

  // ── STATISTICS (est* prefix) ──
  estNav: 'Statistiken', estResumo: 'Übersicht', estProducao: 'Leistung',
  estPorModo: 'Nach Modus', estPorArena: 'Nach Arena', estModo: 'Modus',
  estLances: 'Aktionen', estGols: 'Die Tore', estExtremos: 'Spiel-Bestwerte',
  estResultados: 'Ergebnisse',
  estMinutos: 'Gespielte Minuten', estKickoffs: 'Erster Ballkontakt beim Kickoff',
  estTotal: 'Gesamt', estConversao: 'Verwertung', estScore: 'Spielpunkte', estBoost: 'Verbrauchter Boost',
  estCrossbarLados: '{off} offensiv · {def} defensiv',
  estSemLances: 'Keine weiteren Aktionen in diesem Zeitraum.',
  estGolMaisRapido: 'Schnellstes Tor', estGolMaisDevagar: 'Langsamstes Tor',
  estGolMaisLonge: 'Weitestes Tor', estGolMaisPerto: 'Nächstes Tor', estGolMaisAlto: 'Höchstes Tor',
  estGolMaisCedo: 'Frühestes Tor', estGolMaisTarde: 'Spätestes Tor',
  estGolsOt: 'Tore in der Verlängerung', estGolsAssistidos: 'Tore mit Vorlage',
  estMediaVelocidade: 'Durchschnittstempo', estMediaDistancia: 'Durchschnittsdistanz', estMediaAltura: 'Durchschnittshöhe',
  estDeNGols: 'von {n} gemessenen Toren', estDeNPartidas: 'von {n} Spielen', estOutras: 'weitere ({n})',
  estMais: 'Meiste {m}', estMelhorNota: 'Beste Bewertung', estPiorNota: 'Schlechteste Bewertung',
  estPiorDerrota: 'Schlimmste Niederlage', estPartidaMaisLonga: 'Längstes Spiel',
  estMaiorProrrogacao: 'Längste Verlängerung',
  estViradas: 'Aufholjagden', estHatTricks: 'Spiele mit 3+ Toren', estHatTrickSub: 'erzielt',
  estGolsFeitos: 'Tore meines Teams', estGolsSofridos: 'Gegentore', estSaldo: 'Tordifferenz',
  estCleanSheets: 'Ohne Gegentor', estUltimoMinuto: 'Gegentore in der letzten Minute',
  estVdProrrogacao: 'S/N in der Verlängerung', estVdUmGol: 'S/N bei 1-Tor-Spielen',
  estProrrogacoes: 'Verlängerungen', estOtSomado: '{clock} insgesamt',
  estForfeits: 'Aufgaben', estAbandonadas: 'Abgebrochen',
  estSequenciaAtual: 'Aktuelle Serie', estPiorSequencia: 'Schlechteste Niederlagenserie',


  // ── RECORDS / COMPARE / MONTHLY (vit* prefix) ──


  // ── PLAYERS / SEASONS / RANK / SETTINGS (cad* prefix) ──
  // title of the automatic-month .pill (Periods.tsx) — the link already takes the month to Compare
  cadCompararMes: '{m} vergleichen',

  // ── YOUR PROFILES (profiles* prefix) — Settings › Your profiles + Dashboard card (multi-profile owner) ──
  profilesTitle: 'Deine Profile',
  profilesIntro: 'Jedes deiner Konten (Steam, Epic…) ist ein Profil. Deine Karriere zählt alle zusammen.',
  profilesLoading: 'Deine Profile werden geladen…',
  profilesLoadError: 'Deine Profile konnten nicht geladen werden.',
  profilesRetry: 'Erneut versuchen',
  profilesEmptyTitle: 'Noch kein Profil von dir',
  profilesEmptyHint: 'Öffne das HUD während eines Spiels und wähle deinen Spieler aus der Liste. Danach zählen deine Partien hier.',
  profilesMatchCount_one: '{n} Partie',
  profilesMatchCount_other: '{n} Partien',
  profilesLastSeen: 'Zuletzt gesehen: {when}',
  profilesRemove: 'Entfernen',
  profilesRemoveTitle: '{name} entfernen?',
  profilesRemoveLeaves_one: '{n} Partie dieses Profils verlässt deine Karriere.',
  profilesRemoveLeaves_other: '{n} Partien dieses Profils verlassen deine Karriere.',
  profilesRemoveShared: 'Partien, die auch ein anderes Profil von dir gespielt hat, zählen weiter.',
  profilesRemoveNothingDeleted: 'Nichts wird gelöscht: Die Partien bleiben gespeichert. Erscheint das Profil unter {dismissed} oder {shared}, kannst du es dort wieder hinzufügen.',
  profilesRemoveLast: 'Das ist dein letztes Profil: Deine Karriere bleibt leer, bis du wieder ein Profil wählst.',
  profilesRemoveConfirm: 'Profil entfernen',
  profilesCancel: 'Abbrechen',
  profilesIsMine: 'Das bin ich',
  profilesNotMe: 'Nicht ich',
  profilesNoneOfThese: 'Keines davon',
  profilesNoOtherAccount: 'Ich habe kein weiteres Konto',
  profilesAskAgain: 'Wieder fragen',
  profilesQuestion_one: 'Ist dieses Profil auch von dir?',
  profilesQuestion_other: 'Welches davon bist du?',
  profilesPresence_one: 'War in {n} aufgezeichneten Partie ohne Profil von dir.',
  profilesPresence_other: 'War in {n} aufgezeichneten Partien ohne Profil von dir.',
  profilesOthersTitle: 'Weitere Spieler aus Partien ohne Profil von dir',
  profilesSharedTitle: 'Haben schon mit dir gespielt',
  profilesDismissedTitle: 'Abgelehnt',
  profilesDismissedHint: 'Du hast bei diesen „Das bin ich nicht“ gesagt. War das ein Irrtum, füge sie einfach wieder hinzu.',
  profilesSharedReason_one: 'Hat schon {n} Partie mit einem Profil von dir gespielt.',
  profilesSharedReason_other: 'Hat schon {n} Partien mit einem Profil von dir gespielt.',
  profilesIsMineAnyway: 'Das bin ich trotzdem',
  profilesAnywayTitle: '{name} trotzdem hinzufügen?',
  profilesAnywayText: 'Wer schon mit einem Profil von dir gespielt hat, ist meist eine andere Person. Füge nur hinzu, wenn es wirklich ein anderes Konto von dir ist: Seine Partien kommen in deine Karriere.',
  profilesAnywayConfirm: 'Trotzdem hinzufügen',
  profilesEntered_one: '{n} Partie von {name} ist in deine Karriere gekommen.',
  profilesEntered_other: '{n} Partien von {name} sind in deine Karriere gekommen.',
  profilesUndo: 'Rückgängig',
  profilesUndone: '{name} ist aus deiner Karriere raus und steht jetzt unter {where}. Nach ihm wirst du nicht mehr gefragt; zum erneuten Hinzufügen nutze dort den Button.',
  profilesUndoneShared: '{name} ist aus deiner Karriere raus und steht jetzt unter {where}. Zum erneuten Hinzufügen nutze dort den Button.',
  profilesUndoneUnlisted: '{name} ist aus deiner Karriere raus. Nichts wurde gelöscht, aber dieses Profil steht in keiner Liste dieses Bildschirms, daher kannst du es von hier aus nicht wieder hinzufügen.',
  profilesNoOtherAccountHint: 'Das schaltet die Frage dauerhaft ab. Zum Wiedereinschalten: {where} › {action}.',
  profilesRemoveNothingDeletedLast: 'Nichts wird gelöscht: Die Partien bleiben gespeichert. Um dieses Profil wieder hinzuzufügen, öffne das HUD während einer Partie und wähle deinen Spieler.',
  profilesDismissedNotice: 'Notiert: Zu diesen Profilen wirst du nicht mehr gefragt. Zum Rückgängigmachen: {where}.',
  profilesListRefreshed: 'Die Liste war veraltet und wurde neu geladen.',
  profilesClose: 'Schließen',
  profilesQuestionOff: 'Du hast gesagt, dass du kein anderes Konto hast – Statfeed fragt nicht mehr.',
  profilesOrphans_one: '{n} echte Partie ohne Profil von dir',
  profilesOrphans_other: '{n} echte Partien ohne Profil von dir',
  profilesOpen: 'Deine Profile öffnen',
};
