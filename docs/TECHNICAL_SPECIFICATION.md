# Specifica tecnica — SteganoLab 1.1.0

## Architettura e formato

Applicazione statica HTML/CSS/JavaScript, senza servizi esterni. Il codec PNG locale usa Pako 2.1.0 vendorizzato per DEFLATE; non usa Canvas o conversioni colore. Il motore deterministico è utilizzabile anche in Node. Le missioni sono immagini sintetiche. Informazioni sul codec, licenza e test sono in [vendor/README.md](../vendor/README.md).

Il decoder accetta PNG statiche non interlacciate, tipo colore 2 RGB o 6 RGBA, a 8 bit per canale. Dimensioni positive, massimo **10.000.000 pixel**, **64 MiB** per file e 100.000 chunk. Rifiuta tipi a palette o scala di grigi, profondità diverse da 8, `tRNS`, chunk APNG e Adam7; controlla firma, struttura, ordine e CRC dei chunk, intestazione zlib, lunghezza dei dati decompressi e Adler-32. Chunk critici sconosciuti, IDAT non consecutivi e dati dopo IEND sono rifiutati. I cinque filtri PNG sono gestiti; PLTE opzionale valido in RGB/RGBA non viene usato come conversione di palette.

I chunk accessori sono ignorati e non conservati nell'output; la loro semantica interna non è interamente validata. Nessuna conversione gamma/ICC è applicata ai dati: l'anteprima può differire da visualizzatori con gestione colore. Il codec non è un validatore completo di tutti i metadati PNG.

## Buffer, alfa e rendering

Il buffer canonico contiene quattro byte per pixel RGBA **non premoltiplicati**, più dimensioni, tipo colore, profondità e stato alfa. In RGB il quarto byte è padding 255, non un canale A utilizzabile. RGBA ha A reale anche quando tutti i valori sono 255; la trasparenza effettiva richiede almeno un A diverso da 255. A=0 è trasparente, A=255 opaco. Il codec conserva anche RGB sotto A=0: premoltiplicazione e successiva divisione possono perdere tali valori o introdurre arrotondamenti.

Analisi, ispezione, estrazione, codifica ed esportazione operano sul buffer grezzo. Canvas è soltanto un'anteprima: non si legge da esso per acquisire i pixel né lo si usa per esportare i reperti. L'anteprima può rendere invisibili differenze nei pixel trasparenti. I reperti esportati mantengono il tipo nativo RGB o RGBA e la profondità 8, ma non i metadati accessori né necessariamente gli stessi byte del file originario. I piani esportati provengono dal proprio buffer RGBA opaco.

## Protocollo

Il testo è UTF-8 senza intestazione o terminatore. Ogni byte viene scritto MSB-first, dal bit 7 al bit 0. Da (0,0), `row` percorre le righe da sinistra a destra e dall'alto in basso; `col` percorre le colonne dall'alto in basso e da sinistra a destra. Per ogni pixel si visitano i canali distinti nell'ordine selezionato, usando un bit di posizione 0–7 per canale; A è disponibile solo per RGBA nativa. Anche bit invariati e pixel trasparenti partecipano. La lunghezza in bit e i parametri devono essere noti o ipotizzati.

La capacità è `larghezza × altezza × numero_canali` bit, ovvero `floor(capacità_bit / 8)` byte UTF-8 completi. La decodifica richiede gruppi completi e UTF-8 valido. L'interfaccia raccoglie al massimo 65.536 bit, manualmente o automaticamente, e ne mostra i primi 512. Il protocollo LSB è privo di cifratura e autenticazione.

Nel motore LSB, per la figura monocromatica maschera e copertura hanno dimensioni uguali. La somma RGB grezza della maschera ≥ 384 produce 1, altrimenti 0: **l'alfa della maschera è ignorato**. Un bit per pixel viene scritto nel canale e piano scelti, senza intestazione; A come destinazione richiede copertura RGBA. Il codice modifica solo il bit selezionato nelle posizioni utilizzate e mantiene gli altri valori.

## Analisi e interfaccia

Un piano mostra bianco=1 e nero=0; XOR mostra bianco=bit cambiato e nero=invariato. Differenze e XOR richiedono immagini di uguali dimensioni. Due RGBA confrontano anche A; una coppia RGB/RGBA confronta solo RGB e non consente XOR A. Le statistiche riportano pixel e valori alterati, massima variazione e conteggi per canale; la vista Differenze segnala i pixel alterati che coinvolgono A=0.

Le modalità Missioni e Caricamento manuale sono separate. Passando dall'una all'altra si azzerano reperti e stato investigativo; si può analizzare un singolo reperto. Il caricamento gestisce errori e selezioni concorrenti; l'annullamento non sostituisce i reperti correnti. Visualizzazione, estrazione ed encoder hanno parametri indipendenti. Il microscopio legge valori grezzi; zoom, griglia e navigazione non li alterano. L'esploratore RGBA è una simulazione separata; su RGB il suo A è soltanto simulato.

## Verifiche

Dal progetto: `node tests/core.test.js` per protocollo, RGBA e regressioni; `node tests/png-codec.test.js` per fixture, filtri, controlli e confronto con ImageMagick `convert`, richiesto nel PATH. `node tests/browser-ui.test.js` usa Chrome headless, un server loopback e un profilo temporanei; `BROWSER` consente di specificare un altro eseguibile compatibile. `node tests/fixtures/browser-smoke.js` usa Firefox headless e verifica il solo codec. Sono necessarie le fixture PNG presenti in `tests/fixtures`; non servono pacchetti npm. Questi comandi descrivono le verifiche disponibili, non attestano una loro esecuzione.

Verificare anche manualmente nel browser caricamento RGB/RGBA, ispezione dei pixel, esportazione e ricaricamento dei reperti e dei piani, navigazione e resa. Il tutor è separato e non riceve automaticamente eventi, pixel o file della UI.
## Offset testuale (v0.5.1)
Coordinate X,Y intere, origine (0,0). Scansione per righe: indice y*w+x; per colonne: x*h+y. Capacità residua (w*h-indice)*numero canali. Encoder ed estrazione automatica usano lo stesso offset; raccolta manuale libera. Nessuna intestazione aggiunta. Le immagini binarie e le missioni esistenti restano invariate.


## Laboratorio di crittografia

La navigazione primaria offre Steganografia e Crittografia. La prima conserva le due sottoschede storiche; il ritorno ripristina la sottoscheda precedentemente attiva. Le operazioni LSB asincrone possono completarsi in memoria durante la visualizzazione di Cesare. Il rendering LSB viene sospeso finché la relativa area è nascosta e riprende al ritorno con zoom e posizioni di scorrimento preservati, compatibilmente con le dimensioni della finestra e dei reperti.

Il file `crypto-core.js` espone `SteganoCrypto` nel browser e tramite CommonJS in Node. `validateAlphabet(raw)` valida una sequenza ordinata di 2–256 punti di codice Unicode distinti e restituisce simboli immutabili e N; gli errori riportano un codice e i dati diagnostici. Sono rifiutati controlli C0/C1, proprietà Unicode Bidi_Control e surrogate isolate. Lo spazio U+0020 è ammesso. La chiave testuale è analizzata da `parseKey` dopo la rimozione degli spazi esterni, con sintassi decimale intera e `Number.isSafeInteger`.

`createCaesar({alphabet, key, operation, outsidePolicy})` restituisce un contesto immutabile con la permutazione `mapping`, `transform(text)` e `inspect(symbol)`. Si calcola k = ((chiave % N) + N) % N, poi s = k in cifratura e s = −k in decifratura, j = ((i + s) % N + N) % N. Normalizzare prima della somma mantiene il calcolo esatto. La mappa dei simboli in ingresso è costruita una volta con Map; la complessità di costruzione e trasformazione è O(N+L), con L numero di punti di codice. La politica preserve conserva esattamente i punti di codice estranei e garantisce il round trip sul testo Unicode ben formato, con stesso alfabeto ordinato e chiave. La politica drop perde i simboli estranei. Il motore elabora interamente il testo; l’interfaccia limita i messaggi a 16.384 punti di codice e mostra errori senza troncare o conservare risultati obsoleti.

`crypto-ui.js` mantiene lo stato della sessione e coordina risultato, contatori, mapping e traccia selezionata. Il mapping crea al massimo 256 coppie e il navigatore mostra una finestra di 80 caratteri. Tabella, disco, tastiera e input operano sul medesimo contesto. La geometria SVG usa indice zero in alto, settori orari di ampiezza Δ = 360/N e rotazione interna −s × Δ. Pointer Events con coordinate convertite tramite inverse CTM e delta angolare normalizzato tra −180° e +180° permettono drag, snap e wrap; gli eventi ad alta frequenza sono raggruppati con requestAnimationFrame. Gli aggiornamenti discreti usano transizioni di 150 ms, disabilitate con prefers-reduced-motion. Tra 37 e 256 simboli il disco mostra tacche e la coppia selezionata, mentre la tabella conserva ogni simbolo. `crypto.css` contiene le regole circoscritte alla navigazione e al pannello.

Nessun dato viene trasferito automaticamente al protocollo LSB, al tutor o al playground. Non vengono aggiunte dipendenze, richieste esterne, persistenza o telemetria. Il modello lavora sui punti di codice, con confronto esatto e senza NFC implicito; un grafema composto può comprendere più simboli. I campi multilinea nativi del browser rappresentano i fine riga come LF; il motore puro conserva esattamente il testo ricevuto.

Eseguire `node tests/crypto-core.test.js` per i vettori T01–T20, gli errori e le proprietà deterministiche. La suite UI esercita gli ingressi integrati, la geometria del disco, le selezioni, la gestione dei messaggi e misura l’aggiornamento con N = 256 e L = 16.384 dopo cinque variazioni di warm-up e per venti campioni.

## Laboratorio Vigenère

Il contenitore Crittografia ospita i pannelli Cesare e Vigenère con navigazione a schede; ciascun controllore conserva il suo stato. Gli eventi di ciclo vita `labshow` e `labhide` gestiscono la sospensione delle animazioni e il ripristino delle viste. I componenti condivisi in `crypto-shared-ui.js` comprendono etichette Unicode, riordino dell’alfabeto, copia, geometria e rendering dei settori, evidenziazione e animazione della rotazione. Cesare conserva i propri gesti di drag; Vigenère seleziona esempi e posizioni della chiave.

`crypto-core.js` estende l’API con `validateVigenereKey(raw, alphabet)` e `createVigenere({alphabet, keyword, operation, outsidePolicy})`. La chiave ha 1–256 punti di codice appartenenti all’alfabeto, con duplicati ammessi. L’alfabeto ha 2–256 simboli distinti. Non si applicano trim, normalizzazione o conversioni implicite alla parola chiave.

Per ogni simbolo utile, q indica il numero di simboli già trasformati. Il periodo è m, la posizione nella chiave è r = q mod m e k è l’indice di K[r] nell’alfabeto. La trasformazione usa j = (i + k) mod N in cifratura e j = (i − k) mod N in decifratura. Gli estranei mantengono q invariato: preserve li conserva, drop li scarta. Se lo spazio è nell’alfabeto partecipa alla trasformazione. Il round trip conserva il testo Unicode ben formato con preserve; il core rifiuta surrogate isolate.

Il contesto immutabile fornisce `period`, `keySymbols`, `keyIndices`, `transform`, `inspect`, `mappingForKeyPosition`, `inspectShift` e `tableCell`. `transform` restituisce output, conteggi e passi immutabili in tempo e spazio O(N+m+L). Ciascun passo usa indici da zero e riporta `inputPosition`, `mappedPosition`, `keyPosition`, `keySymbol`, `keyIndex`, `shift`, `rawIndex`, `inIndex`, `outIndex`, `output`, `status` e `nextKeyPosition`. Per gli estranei, gli indici di sostituzione e la posizione di chiave sono null; nextKeyPosition indica la prossima posizione non consumata. `inspectShift` consente un esempio con indice chiave generico, senza attribuzione a uno slot della parola chiave. La Tabula Recta mantiene la relazione canonica cella = (colonna + riga) mod N in entrambi i versi.

`vigenere-ui.js` distingue posizione salvata del testo ed esempio indipendente. La selezione di un passo accede alla traccia senza ripetere la trasformazione. Il cambio di alfabeto, chiave, testo, verso o politica ripristina l’esplorazione del testo e convalida la posizione; a testo vuoto viene proposto un esempio. I limiti dei campi sono 256 punti di codice per alfabeto e chiave e 16.384 per messaggio. Come in Cesare, i campi multilinea del browser rappresentano i fine riga come LF; il motore puro conserva esattamente il testo ricevuto.

L’allineamento mostra al massimo 80 colonne per volta (32 per alfabeti oltre 36 simboli). La tavola mostra N×N fino a 36 simboli, poi finestre 16×16 con selettori per raggiungere ogni coordinata. Le celle sono riutilizzate al cambio pagina. La vista estesa sposta temporaneamente lo stesso pannello della tavola in un dialog nativo e adatta le celle alle dimensioni disponibili, mantenendo selezione, semantica e paginazione. Sugli schermi troppo piccoli è disponibile lo scorrimento interno. Il disco dinamico allinea la rotazione interna −s × 360/N, con s = k o −k; i dischi multipli materializzano al massimo otto posizioni per volta, due per alfabeti ampi. In tale caso le tacche sono un path SVG condiviso per anello, con marcatori selezionati separatamente. Le ripetizioni della chiave restano posizioni distinte. Le transizioni usano 150 ms e rispettano prefers-reduced-motion. Le viste derivano dalla traccia e dal contesto; il cambio di selezione non altera chiave o output.

Eseguire `node tests/vigenere-core.test.js` per V01–V20, proprietà, validazione e coerenza di tavola e traccia. La suite browser misura separatamente le due modalità del disco al carico massimo e verifica la conservazione dei flussi LSB e Cesare.
