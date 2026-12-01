// web/src/i18n/it/portal.ts
// Italian translation of ../pt-BR/portal.ts (source of intent) and
// ../en/portal.ts (register reference). Parity checked at compile time by
// `satisfies Record<DictKey, string>` in ./index.ts.
export const portal = {
  partidas: 'Partite', configuracoes: 'Impostazioni', idioma: 'Lingua',
  idiomaInterface: "Lingua dell'interfaccia",
  idiomaAjuda: "Vale per il portale, l'HUD e l'overlay.",
  vitoria: 'Vittoria', derrota: 'Sconfitta', prorrogacao: 'Tempi supplementari',
  letraVitoria: 'V', letraDerrota: 'S',
  gols: 'Gol', assistencias: 'Assist', defesas: 'Parate',
  finalizacoes: 'Tiri', demolicoes: 'Demolizioni', toques: 'Tocchi',
  posse: 'Possesso palla', jogador: 'Giocatore', duracao: 'Durata',
  melhorGol: 'Gol migliore', placar: 'Punteggio', arena: 'Arena', quando: 'Quando',
  salvo: 'Salvato.', erroSalvar: 'Errore nel salvataggio — il server è attivo?',

  // navigation / global chrome
  carregando: 'Caricamento…', erro: 'Errore', erroPrefixo: 'Errore: ',
  navDashboard: 'Dashboard', navTemporadas: 'Stagioni', navComparar: 'Confronta',
  navJogadores: 'Giocatori', navRecordes: 'Record', navRank: 'Rank competitivo',
  navMensal: 'Report mensile', navHud: 'HUD live',
  ariaTrocarDashboard: 'Cambia dashboard', ariaTrocarLeitura: 'Cambia visualizzazione partita',
  ariaPeriodo: 'Periodo', ariaArena: 'Arena',
  voltarPartidas: '← Partite', voltar: '← Indietro',
  naoEncontrada: 'Partita non trovata.', jogadorNaoEncontrado: 'Giocatore non trovato.',

  // dashboard · Studio
  aForma: 'Forma', ultimas10: 'ultime 10 partite', serieAberta: 'Nessuna serie in corso',
  hoje: 'oggi', ontemMin: 'ieri', dias7: '7 giorni', melhorSequencia: 'miglior serie',
  statfeedScoreMedio: 'Statfeed Score medio', desdeSempreMin: 'sempre', de10: 'su 10',
  ultimos7Dias: 'ultimi 7 giorni', recordeRecente: 'Record recente', numaPartida: 'in una partita',
  melhorMarcaDefensiva: 'miglior prestazione difensiva finora.', oCanhao: 'Il cannone',
  golMaisForteTemporada: 'gol più forte della stagione', reencontroTitulo: 'Volto noto',
  oRandomQueMaisCruzou: 'il random che hai incrociato più spesso.',
  ultimasPartidas: 'Ultime partite', minhaLinha: 'La mia linea', pts: 'Pti', rsHeader: 'SFS',
  nenhumaPartidaAinda: 'Nessuna partita ancora.',
  sigGols: 'G', sigAssist: 'A', sigDefesas: 'Pr', sigChutes: 'Ti', sigDemos: 'De',
  sigCenter: 'Ce', sigClear: 'Cl',

  // dashboard · Titolo
  semPartidasAindaMin: 'Nessuna partita ancora', desdeLabel: 'Dal', aproveitamentoDe: 'di vittorie.',
  fichaDeRecordes: 'Scheda dei record', temporadaPartidaAPartida: 'La stagione, partita dopo partita — i punti sono le partite, la linea è la media mobile (7)',
  zonaBoa: 'ZONA BUONA (≥7)', zonaRuim: 'ZONA CATTIVA (<5)', notaAMelhor: 'voto {n} — il migliore',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  mancheteDeck: 'Sono {wins} {vitoriaPl} in {matches} {partidasPl}, con {goals} {golsPl}, {assists} {assistsPl} e {mvps} MVP. Lo Statfeed Score medio della stagione è {avgRating}{bestNote}.',
  mancheteMelhorNoite: ' — e la notte migliore si è chiusa con un voto di {rating}',
  semPartidasNoPeriodo: 'Nessuna partita in questo periodo.', mediaMovel: 'media mobile',
  gpKpi: 'gol / partita', precisaoChute: 'precisione di tiro', vd: 'V · S',

  // dashboard · Cockpit
  rs7dias: 'Statfeed Score · 7 giorni', winrate7dias: 'Win rate · 7 giorni', golsPartida7: 'Gol/partita · 7 giorni',
  defesasPartida7: 'Parate/partita · 7 giorni', precisao7: 'Precisione · 7 giorni', partidas7: 'Partite · 7 giorni',
  vsSempre: 'vs sempre', desdeSempreSufixo: 'sempre',
  rsTendencia: 'Statfeed Score · andamento stagionale', atividadePorDia: 'Attività · partite al giorno',
  porPartida7vsSempre: 'Per partita · 7 giorni vs sempre', semPartidas: 'Nessuna partita.',
  ultimos7DiasLegenda: 'Ultimi 7 giorni', minColuna: 'Min', linhaColuna: 'Linea',
  catGols: 'Gol', catAssist: 'Assist', catDefesas: 'Parate', catChutes: 'Tiri', porPartida: 'a partita',

  // matches · listing
  prorrogacaoBtn: 'Supplementari', viradaBtn: 'Rimonta', hatTrickMeuBtn: 'Mia tripletta',
  vitoriasBtn: 'Vittorie', derrotasBtn: 'Sconfitte', limpar: 'Cancella', todasArenas: 'Tutte le arene',
  nenhumaComFiltros: 'Nessuna partita con questi filtri.', nenhumaNoPeriodo: 'Nessuna partita nel periodo.',
  golsSeus: 'gol segnati', destaquesColuna: 'In evidenza', melhorGolColuna: 'Gol migliore', duracaoColuna: 'Durata',
  tituloReviver: 'Da rivivere', subReviver: "Supplementari, rimonta o decisa all'ultima azione.",
  tituloMelhorFutebol: 'Le tue migliori partite', subMelhorFutebol: 'I tuoi tre voti più alti del periodo.',
  tituloRecordesJanela: 'Record del periodo', subRecordesJanela: 'Gol più forte, goleada più larga, più gol.',
  nadaNoPeriodo: 'Niente in questo periodo.', maiorNota: '{n}° voto più alto', maiorGoleada: 'goleada più larga',
  // See ../pt-BR/portal.ts for the block comment (same keys, mirrored).
  porqueViradaRegulamento: 'rimonta nei tempi regolamentari',
  porqueGolUnico: 'decisa da un gol', porqueJogoAberto: 'partita aperta',
  porqueViradaDe_one: 'rimonta di {n} gol', porqueViradaDe_other: 'rimonta di {n} gol',
  maisGolsPartida: 'più gol in una partita', virada: 'Rimonta', wo: 'A tavolino',
  walkover: 'W.O.',
  avisoWalkover: 'La partita è terminata in anticipo — i numeri di ritmo qui sotto non riflettono una partita completa.',
  // Post-outage resume: the match the outage interrupted. Placed next to
  // avisoWalkover on purpose — both describe a match that didn't end normally.
  abandonada: 'Abbandonata',
  avisoAbandonada: 'Partita interrotta prima della fine — non conta né come vittoria né come sconfitta e non ha uno Statfeed Score.',
  abandonadasContagem_one: '{n} abbandonata', abandonadasContagem_other: '{n} abbandonate',
  periodo7: 'Ultimi 7 giorni', periodo15: 'Ultimi 15 giorni', periodo30: 'Ultimi 30 giorni', periodoSempre: 'Sempre',

  partidasContagem_one: '{n} partita', partidasContagem_other: '{n} partite',

  // Matches.tsx#sinopse — see ../pt-BR/portal.ts for the block
  // comment (same keys, mirrored). NOTE: {golPl} comes from golPl()
  // (Matches.tsx), which today is binary en/pt-BR — a new language falls back
  // to pt-BR ("gol"/"gols") for this placeholder until the function is
  // language-aware (an engine limitation, not fixed in this dictionary).
  sinopseOt: 'Pareggio nei tempi regolamentari, decisa da {ot}s di supplementari.',
  sinopseVirada: 'Era sotto di {n} {golPl} e ha vinto {meu}–{dele}.',
  sinopseSemDeficit: 'Non è mai stata sotto nel punteggio — e ha perso comunque.',
  sinopseGols: 'I tuoi {n} {golPl} in {chutes} tiri.',
  sinopseGoleadaVenceu: 'Goleada per {meu}–{dele}.',
  sinopseGoleadaPerdeu: 'Goleada subita {dele}–{meu}.',
  sinopseDecidida: '{total} gol nella partita, decisa da {diff}.',

  // players
  todosOsJogadores_one: 'Tutti i {n} giocatore che ha incrociato il tuo cammino.',
  todosOsJogadores_other: 'Tutti i {n} giocatori che hanno incrociato il tuo cammino.',
  partidasJuntos: 'Partite insieme', comoAliado: 'Come alleato', comoAdversario: 'Come avversario',
  lado: 'Lato', resultado: 'Risultato', golsDele: 'I suoi gol', aliado: 'alleato', adversario: 'avversario',
  colunaJogador: 'Giocatore', colunaPartidas: 'Partite', colunaAliado: 'Alleato', colunaAdversario: 'Avversario',
  vdContra: 'V/S contro', ultimaVez: 'Ultima volta', ainguemAinda: 'Ancora nessuno — gioca qualche partita.',
  buscarJogadorPlaceholder: 'Cerca giocatore…', recorrentesBtn: 'Ricorrenti',
  nenhumJogadorFiltro: 'Nessun giocatore corrisponde a questo filtro.',

  // records
  recordesTitulo: 'Record',
  recordesIntro: "Derivati dalla cronologia a ogni consultazione — nessun numero salvato può invecchiare. Un record battuto oggi appare anche nell'HUD, tra una partita e l'altra.",
  nenhumRecordeAinda: 'Ancora nessun record — gioca qualche partita.',
  colunaRecorde: 'Record', colunaMarca: 'Valore', colunaFaz: 'Quando', colunaPartida: 'Partita',
  hojeTag: 'OGGI', varias: 'diverse', meuPerfilToques: 'Il mio profilo di tocchi',
  semToquesPeriodo: 'Nessun tocco mappato in questo periodo.',

  // settings — rest of the screen (language already had keys since D3)
  mostrarSeletorDash: 'Mostra il selettore di dashboard in cima allo schermo',
  mostrarSeletorDashSub: 'Con il selettore nascosto, la Dashboard si apre sempre sulla variante predefinita qui sotto.',
  dashboardPadrao: 'Dashboard predefinita',
  dashboardPadraoSub: 'La variante aperta entrando nel portale (e quella fissa, se il selettore è nascosto).',
  leituraPadrao: 'Visualizzazione predefinita della partita',
  leituraPadraoSub: 'Le tre visualizzazioni mostrano gli stessi dati; il menu a tendina nella pagina permette di cambiare in qualsiasi momento.',
  emTraducao: ' — in fase di traduzione',
  notaSemTraducaoPre: 'Questa lingua non ha ancora una ', notaSemTraducaoBold: 'traduzione revisionata',
  notaSemTraducaoPos: ": l'interfaccia resta in portoghese finché un madrelingua non la revisiona. La direzione del testo, la tipografia e la formattazione dei numeri rispondono già alla tua scelta.",
  notaSemGlifosPre: 'Il font della casa (Rajdhani) ', notaSemGlifosBold: 'non ha i glifi per questo alfabeto',
  notaSemGlifosPos: " — qui l'interfaccia usa il font di sistema.",
  notaArabe: " L'arabo è corsivo e collegato, quindi qui la spaziatura tra le lettere si azzera per non spezzare i legamenti.",

  // Compare.tsx
  cmpTitulo: 'Confronta periodi', periodoA: 'Periodo A', periodoB: 'Periodo B',
  winRatePct: 'Win rate (%)', cmpGolsPartida: 'Gol / partita', cmpGolsTotal: 'Gol (totale)',
  compChutes: 'Tiri', compRatingMedio: 'Voto medio', cmpMetrica: 'Metrica', cmpEvolucao: 'Variazione',

  // Periods.tsx
  periodosTitulo: 'Stagioni e periodi',
  periodosIntro: 'Crea finestre temporali personalizzate per misurare e confrontare i tuoi progressi.',
  novaTemporada: 'Nuova stagione / periodo', nomeExemploPlaceholder: 'Nome (es. Allenamento aereo)',
  deLabel: 'dal', ateLabel: 'al', criarBtn: 'Crea', mesesAutomaticos: 'Mesi automatici',
  personalizadosTitulo: 'Personalizzati', nomeHeader: 'Nome', fimHeader: 'Fine', abertoLabel: 'aperto',
  excluirBtn: 'Elimina', nenhumPeriodoPersonalizado: 'Nessun periodo personalizzato ancora.',

  // Ranks.tsx
  ranksIntro: "L'API non espone il rank competitivo — registralo in 2 clic alla fine di una sessione classificata.",
  divN: 'Div {n}', nenhumRankAinda: 'Nessun rank registrato ancora.', registrarRankAtual: 'Registra rank attuale',
  registrarBtn: 'Registra', progressaoLabel: 'Progressione {pl}',
  progressaoSubiuDivisoes_one: 'Salito di {n} divisione dal primo registro.',
  progressaoSubiuDivisoes_other: 'Salito di {n} divisioni dal primo registro.',
  progressaoCaiuDivisoes_one: 'Sceso di {n} divisione dal primo registro.',
  progressaoCaiuDivisoes_other: 'Sceso di {n} divisioni dal primo registro.',
  progressaoEstavel: 'Nessun cambio di divisione dal primo registro.',
  progressaoUmRegistro: "Solo 1 registro in {pl} — registra di nuovo per vedere l'andamento.",

  // MonthlyReport.tsx
  vitoriasPorMes: 'Vittorie al mese', golsPartidaPorMes: 'Gol / partita al mese',
  mesHeader: 'Mese', vdBarra: 'V/S', winRateHeader: 'Win rate', golsPtHeader: 'Gol/p', ratingHeader: 'Voto',
  vsMesAnterior: 'vs mese precedente',

  // PeriodPicker.tsx
  presetHoje: 'Oggi',

  // Charts.tsx
  poucosDadosGrafico: 'dati insufficienti per il grafico',

  // Dashboard.tsx / Matches.tsx — variant selector labels (a review finding)
  dashVarEstudio: 'Studio', dashVarManchete: 'Titolo', dashVarCockpit: 'Cockpit',
  matchVarTransmissao: 'Diretta', matchVarDossie: 'Dossier', matchVarCronica: 'Cronaca',

  // Config.tsx — Simulated Tournament start button (T4).
  torneioConfigTitulo: 'Torneo simulato',
  torneioConfigDescricao: 'Un tabellone immaginario accompagna la tua sessione reale: vinci partite vere per avanzare. È dramma in prestito, non un altro torneo da organizzare.',
  torneioIniciarBotao: 'Avvia torneo simulato',
  torneioAbandonarBotao: 'Abbandona il torneo',
  torneioEmAndamento: 'Torneo in corso',

  // See ../pt-BR/portal.ts for the block comment (same keys).
  notaPercentilLinha: 'meglio di ~{band}% di questa base · n={n} presenze',
  garbageGoalsAviso_one: 'Partita decisa: {n} gol in vantaggio di 3 o più ha contato meno nel voto.',
  garbageGoalsAviso_other: 'Partita decisa: {n} gol in vantaggio di 3 o più hanno contato meno nel voto.',
  reciboDaNotaLink: 'Ricevuta del voto (JSON)',
  carregouBadge: 'TRASCINATO',

  // ══ Portal sections — each section owns ONLY the keys with its own
  // prefix; never rename/delete an existing key. Markers with blank
  // lines between them keep merges conflict-free. ══

  // ── STATISTICS (est* prefix) ──
  estNav: 'Statistiche', estResumo: 'Riepilogo', estProducao: 'Produzione',
  estPorModo: 'Per modalità', estPorArena: 'Per arena', estModo: 'Modalità',
  estLances: 'Giocate', estGols: 'I gol', estExtremos: 'Estremi di partita',
  estResultados: 'Risultati',
  estMinutos: 'Minuti giocati', estKickoffs: 'Primo tocco al kickoff',
  estTotal: 'Totale', estConversao: 'Conversione', estScore: 'Punteggio partita', estBoost: 'Boost speso',
  estCrossbarLados: '{off} offensivo · {def} difensivo',
  estSemLances: 'Nessuna altra giocata registrata nel periodo.',
  estGolMaisRapido: 'Gol più veloce', estGolMaisDevagar: 'Gol più lento',
  estGolMaisLonge: 'Gol più lontano', estGolMaisPerto: 'Gol più vicino', estGolMaisAlto: 'Gol più alto',
  estGolMaisCedo: 'Gol più presto', estGolMaisTarde: 'Gol più tardi',
  estGolsOt: 'Gol nei supplementari', estGolsAssistidos: 'Gol con assist',
  estMediaVelocidade: 'Velocità media', estMediaDistancia: 'Distanza media', estMediaAltura: 'Altezza media',
  estDeNGols: 'su {n} gol misurati', estDeNPartidas: 'su {n} partite', estOutras: 'altre ({n})',
  estMais: 'Più {m}', estMelhorNota: 'Voto migliore', estPiorNota: 'Voto peggiore',
  estPiorDerrota: 'Peggior sconfitta', estPartidaMaisLonga: 'Partita più lunga',
  estMaiorProrrogacao: 'Supplementare più lungo',
  estViradas: 'Rimonte', estHatTricks: 'Partite con 3+ gol', estHatTrickSub: 'segnati',
  estGolsFeitos: 'Gol della mia squadra', estGolsSofridos: 'Gol subiti', estSaldo: 'Differenza reti',
  estCleanSheets: 'Porta inviolata', estUltimoMinuto: 'Subiti nell\'ultimo minuto',
  estVdProrrogacao: 'V/S nei supplementari', estVdUmGol: 'V/S nelle partite da 1 gol',
  estProrrogacoes: 'Supplementari', estOtSomado: '{clock} in totale',
  estForfeits: 'Ritiri', estAbandonadas: 'Abbandonate',
  estSequenciaAtual: 'Serie attuale', estPiorSequencia: 'Peggior serie di sconfitte',


  // ── RECORDS / COMPARE / MONTHLY (vit* prefix) ──


  // ── PLAYERS / SEASONS / RANK / SETTINGS (cad* prefix) ──
  // title of the automatic-month .pill (Periods.tsx) — the link already takes the month to Compare
  cadCompararMes: 'Confronta {m}',

  // ── YOUR PROFILES (profiles* prefix) — Settings › Your profiles + Dashboard card (multi-profile owner) ──
  profilesTitle: 'I tuoi profili',
  profilesIntro: 'Ogni tuo account (Steam, Epic…) è un profilo. La carriera li somma tutti.',
  profilesLoading: 'Caricamento dei tuoi profili…',
  profilesLoadError: 'Impossibile caricare i tuoi profili.',
  profilesRetry: 'Riprova',
  profilesEmptyTitle: 'Ancora nessun profilo tuo',
  profilesEmptyHint: 'Apri l’HUD durante una partita e scegli il tuo giocatore dall’elenco che appare. Poi le tue partite contano qui.',
  profilesMatchCount_one: '{n} partita',
  profilesMatchCount_other: '{n} partite',
  profilesLastSeen: 'Visto l’ultima volta: {when}',
  profilesRemove: 'Rimuovi',
  profilesRemoveTitle: 'Rimuovere {name}?',
  profilesRemoveLeaves_one: '{n} partita di questo profilo esce dalla tua carriera.',
  profilesRemoveLeaves_other: '{n} partite di questo profilo escono dalla tua carriera.',
  profilesRemoveShared: 'Quelle giocate anche da un altro tuo profilo restano conteggiate.',
  profilesRemoveNothingDeleted: 'Non viene cancellato nulla: le partite restano salvate. Se il profilo compare in {dismissed} o in {shared}, puoi aggiungerlo di nuovo da lì.',
  profilesRemoveLast: 'Questo è il tuo ultimo profilo: la carriera resta vuota finché non scegli di nuovo un profilo.',
  profilesRemoveConfirm: 'Rimuovi profilo',
  profilesCancel: 'Annulla',
  profilesIsMine: 'È mio',
  profilesNotMe: 'Non sono io',
  profilesNoneOfThese: 'Nessuno di questi',
  profilesNoOtherAccount: 'Non ho un altro account',
  profilesAskAgain: 'Richiedi di nuovo',
  profilesQuestion_one: 'Anche questo profilo è tuo?',
  profilesQuestion_other: 'Quale di questi sei tu?',
  profilesPresence_one: 'Era in {n} partita registrata senza un tuo profilo.',
  profilesPresence_other: 'Era in {n} partite registrate senza un tuo profilo.',
  profilesOthersTitle: 'Altri giocatori delle partite senza un tuo profilo',
  profilesSharedTitle: 'Hanno già giocato con te',
  profilesDismissedTitle: 'Scartati',
  profilesDismissedHint: 'Hai risposto «non sono io» a questi. Se era un errore, aggiungili di nuovo.',
  profilesSharedReason_one: 'Ha già giocato {n} partita con un tuo profilo.',
  profilesSharedReason_other: 'Ha già giocato {n} partite con un tuo profilo.',
  profilesIsMineAnyway: 'Sono io lo stesso',
  profilesAnywayTitle: 'Aggiungere {name} comunque?',
  profilesAnywayText: 'Chi ha già giocato con un tuo profilo di solito è un’altra persona. Aggiungi solo se è davvero un altro tuo account: le sue partite entrano nella tua carriera.',
  profilesAnywayConfirm: 'Aggiungi comunque',
  profilesEntered_one: '{n} partita di {name} è entrata nella tua carriera.',
  profilesEntered_other: '{n} partite di {name} sono entrate nella tua carriera.',
  profilesUndo: 'Annulla azione',
  profilesUndone: '{name} è uscito dalla tua carriera e ora si trova in {where}. Non ti verrà più chiesto di lui; per aggiungerlo di nuovo usa il pulsante lì.',
  profilesUndoneShared: '{name} è uscito dalla tua carriera e ora si trova in {where}. Per aggiungerlo di nuovo usa il pulsante lì.',
  profilesUndoneUnlisted: '{name} è uscito dalla tua carriera. Non è stato cancellato nulla, ma questo profilo non compare negli elenchi di questa schermata, quindi da qui non puoi aggiungerlo di nuovo.',
  profilesNoOtherAccountHint: 'Questo disattiva la domanda per sempre. Per riattivarla: {where} › {action}.',
  profilesRemoveNothingDeletedLast: 'Non viene cancellato nulla: le partite restano salvate. Per aggiungere di nuovo questo profilo, apri l’HUD durante una partita e scegli il tuo giocatore.',
  profilesDismissedNotice: 'Annotato: non ti verrà più chiesto di questi profili. Per tornare indietro: {where}.',
  profilesListRefreshed: 'L’elenco era datato ed è stato ricaricato.',
  profilesClose: 'Chiudi',
  profilesQuestionOff: 'Hai detto di non avere un altro account, quindi Statfeed non chiede più.',
  profilesOrphans_one: '{n} partita reale senza un tuo profilo',
  profilesOrphans_other: '{n} partite reali senza un tuo profilo',
  profilesOpen: 'Apri I tuoi profili',
};
