// web/src/i18n/de/match.ts — German mirror of ../pt-BR/match.ts. Not a literal
// translation of the Portuguese: the Cronica templates read as match-recap
// prose in German sports-journalism register, same brief the en/match.ts
// editorial pass followed.
//
// Register contrast with hud.ts is deliberate and preserved
// (the per-surface vocabulary rule): this file
// spells events out the way German football/hockey commentary would
// ("Parade" for a save, "Vorlage" for an assist, "Fallrückzieher" — the real
// German term for a bicycle kick) while hud.ts keeps the terse English badge
// ("Save", "Assist", "Bicycle"). Where RL has no football analogue (Aerial,
// Turtle, Pool Shot, Flip Reset — cars flying is not a thing in football),
// the English mechanic name is kept as the root and only the "-Tor" suffix
// localizes the fact that a goal resulted.
// Scorelines use a colon ({meu}:{dele}), the German sports-score convention
// ("3:1"), not a hyphen.
export const match = {
  // shared.tsx — game vocabulary (EventName → human label), expository register
  mevGoal: 'Tor', mevShot: 'Schuss', mevSave: 'Parade', mevEpicSave: 'Weltklasse-Parade',
  mevSavior: 'Retter', mevAssist: 'Vorlage', mevDemolish: 'Demolierung', mevCrossbarHit: 'Latte',
  mevHatTrick: 'Hattrick', mevAerialGoal: 'Aerial-Tor', mevOvertimeGoal: 'Tor in der Verlängerung',
  mevPoolShot: 'Pool Shot', mevBicycleHit: 'Fallrückzieher', mevBicycleGoal: 'Tor per Fallrückzieher',
  mevFlipReset: 'Flip Reset', mevLongGoal: 'Weitschusstor', mevBackwardsGoal: 'Rückwärtstor',
  mevTurtleGoal: 'Turtle-Tor', mevPlaymaker: 'Spielmacher', mevMVP: 'MVP', mevWin: 'Sieg',
  // Verbatim label from the game's own popup, identical across all 11 languages.
  mevCenterBall: 'CENTER BALL', mevClearBall: 'CLEAR BALL',

  // shared.tsx — pesoDoGol/origemDoGol
  pesoVitoria: 'Siegtor.', pesoEmpata: 'Gleicht aus.',
  pesoColoca: 'Bringt Team {cor} in Führung.', pesoAmplia: 'Baut aus auf {s}.', pesoDiminui: 'Verkürzt auf {s}.',
  origemAssistencia: 'Vorlage von {nome}', origemDesviou: 'abgefälscht von {nome}', origemDesvio: 'abgefälscht',
  origemIndividual: 'im Alleingang',

  // team colors
  mTimeAzul: 'Blau', mTimeLaranja: 'Orange', timeAzulMaiusc: 'BLAU', timeLaranjaMaiusc: 'ORANGE',

  // Transmissao.tsx / NoAr
  croNoAr: 'Auf Sendung', croAntesDoSaque: 'Vor dem Anstoß',
  croAjudaPre: 'Drück ', verboReproduzir: 'Abspielen',
  croAjudaTexto: ' oder klick auf einen Moment auf dem Band, um die Partie Zug um Zug nachzuerleben.',
  croOtQuando: 'Verlängerung · {clock} in der Verlängerung', croRestantes: 'noch {clock}',
  subDemolido: 'Gegner demoliert — die Stats API nennt das Opfer nicht.',
  subTravessao: 'Der Ball traf die Latte und sprang zurück.',
  subFinalizacao: 'Schuss aufs Tor — gehalten oder daneben.',
  croTimeGenerico: 'Team {cor}',
  unidadeKmh: 'km/h', unidadeMetros: 'Meter', unidadeAltura: 'Höhe',
  unidadePlacar: 'Spielstand', unidadePesoRs: 'SFS-Gewicht',

  // Scorebug.tsx
  croReprise: 'Wiederholung', croOtSuddenDeath: 'Verlängerung · Sudden Death', croTempoNormal: 'Reguläre Spielzeit',

  // TimelineTape.tsx
  croFitaTitulo: 'Das Partienband — jede Markierung ist ein aufgezeichnetes Ereignis',
  croLances_one: '{n} Aktion', croLances_other: '{n} Aktionen',
  croProrrogacaoMaiusc: 'VERLÄNGERUNG',

  // ReplayControls.tsx
  replayAnterior: '◀ Zurück', replayPausar: '❚❚ Pause', replayReproduzir: '▶ Abspielen',
  replayProximo: 'Weiter ▶', replayInicio: 'Anfang',
  replayDica: '← → Schritt für Schritt · Leertaste spielt ab/pausiert · Klick aufs Band zum Springen',

  // GoalBook.tsx
  croLivroGols: 'Torbuch — {n}, mit Ursprung, Physik und Gewicht',
  colRelogio: 'Uhr', colAutor: 'Torschütze', colOrigem: 'Ursprung', colDistancia: 'Distanz', colPesoRS: 'SFS-Gewicht',
  notaPesoRsTexto: ' ist der eigentliche Hebel des Statfeed Score: Ein Tor zählt mehr, wenn es ausgleicht, die Führung bringt oder spät fällt. Deckel bei 3,00.',

  // GoalLadder.tsx
  croEscadaTitulo: 'Torleiter — ', croGolsTotal_one: '{n} Tor', croGolsTotal_other: '{n} Tore',

  // MatchAggregates.tsx
  croAgregadosTitulo: 'Gesamtwerte der Partie',
  croBoostGasto: 'Verbrauchter Boost — nur mein Team', croDoSaqueAoFim: 'vom Anstoß bis zum Abpfiff',
  croViradaNotaPre: 'Comeback: von ', croGolAtras_one: '{n} Tor Rückstand', croGolAtras_other: '{n} Tore Rückstand',
  aggBoostNotaPre: 'Die Stats API ', aggBoostNotaBold: 'sendet den Boost des Gegners nie',
  aggBoostNotaPos: ' — deshalb wird hier nur mein Team angezeigt.',

  // MatchFlow.tsx
  croFluxoTitulo: 'Partienverlauf — wer vorne lag und was jeder tat, auf derselben Zeitachse',
  croEmpateEixo: 'unentschieden', croVantagemL1: 'VORSPRUNG', croVantagemL2: 'FÜR MEIN TEAM',
  legendaAzul: 'Blau vorn', legendaLaranja: 'Orange vorn', legendaTraveDemolicao: 'Latte / Demo',

  // MatchSheet.tsx
  croFichaTitulo: 'Partienübersicht',

  // PlayerAnalysis.tsx — "Feld" (not "Platz"): same choice as en (field, not
  // pitch) — RL's own vocabulary, doesn't borrow the football register.
  croStatfeedScoreTitulo: 'Statfeed Score der Partie — Bewertung 0–10, unabhängig vom Ergebnis',
  croConversaoTitulo: 'Verwertung — Schüsse, die zu Toren wurden',
  croNotaNeutraPre: 'Die Bewertung ist ', croNotaNeutraBold: 'unabhängig vom Ergebnis',
  croNotaNeutraPos: ': sie misst den Einfluss pro Minute, gewichtet nach Spielstand und Spielzeit.',
  croNotaExcecaoPre: ' Deshalb kann ', croNotaExcecaoPos: ' der beste Spieler auf dem Feld sein — in einer Partie, die sein Team verloren hat.',
  croBarraLegenda: 'Helle Leiste = Schüsse, Bernstein = Tore. ',
  croGolsEmFinalizacoes: '{n} Tore bei {m} Schüssen',
  croAproveitamentoPartida: ' — {pct}% Verwertung in der Partie.',

  // DossieKpis.tsx
  croPlacarFinal: 'Endstand', croDecididoNaProrrogacao: 'in der Verlängerung entschieden',
  croMeuStatfeedScore: 'Mein Statfeed Score', croPossePartida: 'Ballbesitz meines Teams',
  croPctAdversario: '{pct}% für den Gegner', croGolsNaPartida: 'Tore in der Partie',
  croEmClockDeRelogio: ' bei {clock} auf der Uhr', croGolMaisForte: 'Härtestes Tor', croGolMaisDistante: 'Weitestes Tor',

  // Dossie.tsx
  croMapaToques: 'Ballkontakt-Karte — wo jeder den Ball berührt hat',
  croDirbar: '↑ Angriff meines Teams · ↓ Angriff des Gegners',

  // Cronica.tsx — header and prose. Concatenated fragments (croEsteve +
  // croE + croTerminouComPre, etc.): only the FIRST in the chain (croEsteve)
  // is capitalized — the rest stay lowercase on purpose (same rule as en).
  croFormatoEquipes: '{n}v{n}',
  croMancheteOt: '{meu}:{dele}, nach Verlängerung.', croMancheteVirada: '{meu}:{dele}, nach starkem Comeback.',
  croMancheteFolgada: '{meu}:{dele}, nie gefährdet.', croManchetePadrao: '{meu}:{dele}.',
  croEsteve: 'Lag ', croE: ' und ', croTerminouComPre: 'beendete mit ',
  croComHatTrick: ', mit einem Hattrick von ', croUltimoSaiuDe: '. Das letzte kam von ',
  croComProrrogacao: ', {clock} in der Verlängerung', croAosClock: ' bei {clock}',
  croKmhMaisForte: 'km/h beim härtesten Schuss', croElenco: 'Die Besetzung', mStatfeedScoreLabel: 'Statfeed Score',

  // Cronica.tsx — play-by-play verbs (narration, simple past). "parierte" echoes
  // "Parade" (mevSave); "demolierte" echoes "Demolierung" (mevDemolish).
  verboGoal: 'traf', verboShot: 'schoss', verboSave: 'parierte',
  verboEpicSave: 'zeigte eine Weltklasse-Parade', verboDemolish: 'demolierte einen Gegner', verboCrossbarHit: 'traf die Latte',

  // Cronica.tsx — player role in the cast
  papelDecisivoOt: 'Entschied es in der Verlängerung', papelMelhorPerdeu: 'Bester auf dem Feld — und trotzdem verloren',
  papelMelhor: 'Bester auf dem Feld', papelHatTrick: 'Hattrick', papelMuralha: 'Die Mauer',
  papelGarcom: 'Der Spielmacher', papelDiscreto: 'Unauffälliger Abend', papelCoadjuvante: 'Nebendarsteller',

  // cronica-model.ts — act titles. German doesn't use English "Title Case" —
  // capitalizing every noun already gives the headline effect without needing
  // to capitalize every word (which would read as a translation error here).
  croTituloProrrogacao: 'Die Verlängerung', croTituloSegundosFinais: 'Die letzten Sekunden', croTituloSemGols: 'Keine Tore',
  croTituloAbertura: 'Der erste Treffer',
  croTituloGolsParaComecar_one: '{n} Tor zum Auftakt', croTituloGolsParaComecar_other: '{n} Tore zum Auftakt',
  croTituloViradaDecidiu: 'Das Comeback, das alles entschied', croTituloEmpate: 'Der Ausgleich',
  croTituloGolsAteEmpate_one: '{n} Tor zum Ausgleich', croTituloGolsAteEmpate_other: '{n} Tore zum Ausgleich',
  croTituloGolsEmSegundos_one: '{n} Tor in {s} Sekunden', croTituloGolsEmSegundos_other: '{n} Tore in {s} Sekunden',
  croTituloVirada: 'Das Comeback', croTituloResposta: 'Die Antwort',
  croTituloFimPor: 'Beendet durch {o}',
};
