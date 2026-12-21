# SteganoLab 1.1.0

[Apri SteganoLab online](https://steganolab.netlify.app/) · [Guida](https://steganolab.netlify.app/guide.html) · [Documentazione IA](https://steganolab.netlify.app/ai-knowledge.html)

Laboratorio didattico di steganografia, steganalisi e crittografia per studenti, anche senza programmazione. È un'app statica HTML/CSS/JavaScript: apri [index.html](index.html) in un browser moderno. Elaborazione e file restano locali; non servono account, CDN o servizi esterni.

In alternativa, dalla cartella del progetto avvia un server statico locale (necessario per caricare la galleria di esempio), per esempio con Python 3:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Apri <http://127.0.0.1:8000/> e interrompi il server con Ctrl+C. Non esporre il server a reti pubbliche o pubblicare dati degli studenti.

## Inizia

1. In **Steganalizzare**, parti da **Caricamento manuale**, selezionato all’avvio, oppure scegli Missioni e avvia una missione sintetica. Carica in Sospetta PNG l’immagine da analizzare e da cui estrarre i bit. Lo stato visibile di ciascun reperto indica se l’immagine è caricata, con nome e dimensioni. Originale PNG è il riferimento facoltativo per il confronto; per usare XOR servono entrambe, delle stesse dimensioni.
2. Confronta le immagini, osserva Differenze e piani di bit, clicca un pixel e usa le frecce. Raccogli i bit della sospetta anche quando non sono cambiati, manualmente o con l'estrazione automatica; decodifica e annota osservazioni e ipotesi nella relazione.
3. In **Steganografare** usa l'originale corrente, scegli una delle otto PNG di esempio oppure carica una copertura dal PC. Lo stato della copertura mostra nome e dimensioni, con il comando di rimozione attivo quando è presente l’immagine. Scegli canali, bit e scansione, inserisci un testo UTF-8 e genera la PNG; per una figura usa l’editor delle maschere di bit. Ricarica il risultato per controllarlo. I controlli di visualizzazione, estrazione ed encoder sono indipendenti.

La raccolta è limitata a 65.536 bit; la schermata ne mostra in anteprima i primi 512. La esploratore UTF-8 e l'esploratore RGBA aiutano a interpretare valori e bit; l'esploratore è una simulazione e non modifica il reperto.

Le icone **i** accanto ai titoli spiegano lo scopo delle sezioni e delle finestre didattiche. Passa il puntatore sull’icona, raggiungila con Tab oppure toccala sullo schermo per leggere il suggerimento. Premi Esc o seleziona un altro punto della pagina per chiuderlo.

## Crittografia — Cifrario di Cesare

All’avvio è visibile **Steganografia → Steganalizzare**. Premi **Crittografia** per aprire il banco di Cesare, anche senza immagini. Le sottoschede Cesare e Vigenère conservano ciascuna il proprio lavoro. Tornando a un laboratorio ritrovi l’ultima sottoscheda attiva e lo stato della sessione.

- L'esempio iniziale cifra `CIAO MONDO` in `FLDR PRQGR` con A–Z e chiave 3. **Usa risultato come ingresso e inverti modalità** permette di verificare la decifratura.
- Scegli un alfabeto latino, italiano, numerico, binario o alfanumerico, oppure componi una sequenza ordinata di 2–256 punti di codice distinti. Maiuscole/minuscole, ordine e spazi sono significativi. Inverti e Mescola permettono di esplorare l'effetto dell'ordine.
- La chiave decimale è un intero con segno rappresentabile esattamente da JavaScript (da −9.007.199.254.740.991 a 9.007.199.254.740.991). Gli spazi esterni sono ignorati. Slider e disco modificano la chiave effettiva modulo N; i pulsanti −1/+1 modificano quella digitata nei limiti dell'intervallo.
- Il risultato si aggiorna automaticamente, con caratteri estranei conservati per impostazione iniziale. La politica Scarta e la conversione esplicita in maiuscolo possono perdere informazione.
- Trascina l'anello interno del disco o modifica la chiave con i controlli accessibili da tastiera. La tabella e l'esplorazione mostrano coppie, indici, modulo, codici Unicode e byte UTF-8. Con più di 36 simboli il disco usa tacche e la tabella mostra tutti i dettagli.
- Il banco accetta fino a 16.384 punti di codice per messaggio ed elabora i dati localmente, in memoria nella sessione, senza persistenza. Cesare è un cifrario storico a sostituzione, inadatto a comunicazioni riservate. Le due attività didattiche sono indipendenti.

## Crittografia — Cifrario di Vigenère

Seleziona **Cifrario di Vigenère** in Crittografia. L’esempio iniziale usa A–Z, parola chiave `SOLE` e testo `CIAO MONDO`, che diventa `UWLS ECYHG`.

- L’alfabeto ordinato e i preset sono gli stessi di Cesare. La parola chiave contiene da 1 a 256 punti di codice dell’alfabeto, anche ripetuti. Uno spazio nella chiave è significativo se appartiene all’alfabeto.
- Ogni simbolo utile del messaggio consuma una posizione della chiave periodica. Gli estranei, mantenuti o scartati secondo la politica selezionata, non fanno avanzare il periodo. Con uno spazio nell’alfabeto, esso viene trasformato normalmente.
- L’allineamento mostra ingresso, chiave, spostamento e uscita. Seleziona un carattere o raggiungi una qualsiasi posizione del messaggio tramite il campo numerico. La Tabula Recta mostra la relazione fra riga della chiave, colonna in chiaro e cella cifrata, anche in decifratura. Con **Ingrandisci tavola** puoi aprire una vista a tutto schermo adattata alle dimensioni disponibili e ripristinare il pannello al termine. Sugli schermi stretti e con alfabeti ampi restano disponibili lo scorrimento locale e le finestre della matrice.
- Il disco dinamico ruota automaticamente seguendo la posizione corrente. La vista dischi multipli rappresenta ogni posizione della parola chiave, anche quando due simboli coincidono. Le posizioni sono navigabili a pagine; gli alfabeti ampi usano tacche e una tavola a finestra.
- Usa i chip, la tavola e i dischi per esplorare esempi indipendenti mantenendo l’output e la posizione salvata nel messaggio. Con **Usa risultato come ingresso e inverti modalità** verifica il round trip.

Con la chiave `D` l’algoritmo equivale a Cesare con chiave 3. Con `ALGORITMIA` e venti lettere A, si ottiene `ALGORITMIAALGORITMIA`, con dieci posizioni di disco in ciascun periodo. Vigenère è un cifrario storico a chiave periodica, inadatto alla protezione di comunicazioni riservate. Il limite del banco è 16.384 punti di codice per messaggio.

## Formati e limiti

Sono supportate PNG statiche non interlacciate **RGB (tipo 2) e RGBA (tipo 6), a 8 bit per canale**, fino a 10.000.000 pixel e 64 MiB per file. Sono rifiutati palette, scala di grigi, profondità diverse da 8, trasparenza `tRNS`, APNG e interlacciamento Adam7. Non usare JPEG o altre conversioni che modificano i pixel.

RGB ha 24 piani e nessun canale A reale; RGBA ne ha 32, anche se tutti i pixel sono opachi. A=0 è trasparente, A=255 opaco. Il codec PNG locale usa Pako 2.1.0 vendorizzato e conserva i byte dei pixel non premoltiplicati, inclusi i valori RGB sotto A=0, e il tipo RGB/RGBA nell'esportazione del reperto. Il byte A=255 nel buffer RGB è solo padding. La premoltiplicazione può invece perdere valori RGB o arrotondarli, specialmente a bassa opacità: Canvas serve solo a visualizzare, non ad acquisire o esportare i dati steganografici.

I metadati accessori, inclusi profili colore e gamma, sono ignorati e non conservati nell'output; la resa dell'anteprima può quindi differire da quella di altri visualizzatori. La conservazione riguarda i pixel, non l'identità binaria del file PNG né i suoi metadati. I piani esportati sono PNG RGBA opache.

## Protocollo

Il testo è UTF-8, senza intestazione o terminatore: conserva lunghezza in bit e parametri. Da (0,0), la scansione procede per righe da sinistra a destra e dall'alto in basso oppure per colonne dall'alto in basso e da sinistra a destra. Per ogni pixel visita i canali distinti nell'ordine scelto, usando un bit di posizione 0–7 per canale. I bit di ciascun byte sono scritti e letti dal più significativo al meno significativo (MSB-first). La capacità è `larghezza × altezza × numero_canali` bit, cioè `floor(capacità / 8)` byte completi: un carattere UTF-8 può occupare più byte.

La maschera monocromatica usa un bit per pixel: la somma dei suoi RGB grezzi ≥ 384 vale 1, altrimenti 0. **L'alfa della maschera è ignorato**, anche per pixel completamente trasparenti; il canale di destinazione A è disponibile solo con copertura RGBA.

Le missioni sono esercizi sintetici pubblici. Il protocollo LSB di SteganoLab è privo di cifratura e autenticazione. Non usare messaggi personali o riservati. Il tutor opzionale non è collegato alla UI e non vede eventi, pixel o file: bisogna descrivergli le osservazioni.

## Documentazione

Il prototipo separato [AI Playground](ai-playground.html) si apre dal server locale. Il primo caricamento del modello richiede Internet, mentre l’inferenza avviene nel browser. Usa «Interrompi caricamento» per fermare un download in corso; i file già scaricati o parziali possono restare nella cache. Su CPU (WASM) il primo testo può richiedere tempo. Per una prova breve imposta 32 token. «Interrompi» durante la generazione CPU libera il modello dalla memoria, quindi occorre caricarlo di nuovo per riprovare. La cache del browser resta disponibile.

La modalità sperimentale **Function Calling** del Playground valida chiamate simulate con FunctionGemma 270M ONNX su CPU (WASM). Include preset, un editor JSON e i risultati del singolo turno. Il modello si carica dal pulsante «Carica modello», come in modalità Conversazione. [Uso, formato e verifiche di FC-01](docs/ai/FUNCTION_CALLING.md)

Il corpus sintetico per il fine-tuning supervisionato di FunctionGemma e i comandi di verifica sono documentati in [FC-02 · Dataset](ai-training/README.md).

Su **Transformers.js · GPU** puoi scegliere la variante ONNX `q4` o `q4f16`. La seconda richiede che il modello offra quella variante e l’adattatore WebGPU supporti `shader-f16`. Se i file della variante scelta mancano dalla cache, il caricamento richiede Internet. Dopo un errore del runtime GPU, ricarica la pagina prima di provare l’altra variante.

Apri **Model Manager · Cache e memoria** per vedere i file dei modelli Hugging Face nelle cache WebLLM e Transformers.js. Il pannello somma i byte dei file leggibili, anche se il download è parziale. Le dimensioni escludono lo spazio aggiuntivo usato dal browser per la gestione della cache. Lo stato RAM o GPU si riferisce al modello caricato nella scheda corrente, senza misurarne la memoria effettiva. Scaricalo dalla memoria prima di usare **Elimina dalla cache**. L’eliminazione riguarda i file del modello selezionato. Le librerie WASM di WebLLM restano disponibili per gli altri modelli. Il pannello accede solo a Cache Storage per l’origine corrente (protocollo, host e porta) nel profilo in uso.

- [Guida per studenti](guide.html) · [Guida didattica per il docente](docs/TEACHING_GUIDE.md)
- [Dispense di steganografia e crittografia (PDF)](docs/steganografia_e_crittografia.pdf)
- [Specifica tecnica](docs/TECHNICAL_SPECIFICATION.md) · [Codec e dipendenza Pako](vendor/README.md)
- [Istruzioni per il tutor separato](agent/STEGANOLAB_AGENT.md) · [Changelog](CHANGELOG.md)

## Verifiche

Dalla cartella del progetto, con Node.js:

```sh
node tests/core.test.js
node tests/crypto-core.test.js
node tests/vigenere-core.test.js
node tests/png-codec.test.js
node tests/functiongemma.test.mjs
node tests/browser-ui.test.js
node tests/fixtures/browser-smoke.js
```

Il test codec richiede anche ImageMagick `convert` nel PATH e le fixture PNG in [tests/fixtures](tests/fixtures); confronta l'output con un decoder indipendente. Il test UI richiede Google Chrome nel PATH; per Chromium o un altro percorso compatibile usa, ad esempio, `BROWSER=/usr/bin/chromium node tests/browser-ui.test.js`. Avvia un server loopback e un profilo temporanei, con scenari automatizzati nel browser. Lo smoke test richiede Firefox nel PATH e verifica il codec. I test di Cesare e Vigenère verificano i vettori delle specifiche, le proprietà dei motori, la navigazione, mapping e tracce, la tavola canonica, la geometria dei dischi e le prestazioni nel browser. Nessuno richiede pacchetti npm.

I test automatici non sostituiscono la verifica manuale nel browser: carica RGB e RGBA, ispeziona anche pixel trasparenti, genera e scarica un reperto, ricaricalo e controlla i valori; prova anche esportazione dei piani, navigazione e visualizzazione.


L’Esploratore UTF-8 converte il testo in punti di codice Unicode e byte decimali, binari ed esadecimali, mostrando il totale di byte e bit. La tabella di riferimento comprende ASCII (0–127, un byte) e alcuni caratteri non ASCII. Un carattere visivo può comprendere più punti di codice.

## Credits

**Autore:** Stefano Leone Monni. **Licenza:** [MIT](LICENSE).

SteganoLab è stato realizzato esclusivamente a fini didattici ed educativi.


Nella scheda Steganografare, dopo la generazione del testo o della figura binaria, l’anteprima del reperto compare accanto all’originale alla stessa scala. Sostituire l’originale o il reperto azzera l’anteprima. Su schermi molto stretti le immagini sono impilate.


Nel banco di analisi, trascina con il mouse un’immagine ingrandita per spostare la vista; se originale e sospetta sono confrontabili, lo spostamento è sincronizzato. Un clic breve continua a selezionare il pixel.


Nel banco di analisi, Ctrl + rotellina ingrandisce o riduce attorno al puntatore; Shift + rotellina scorre orizzontalmente. La rotellina normale scorre le immagini confrontabili in sincronia. I riquadri mantengono un’altezza stabile al variare dello zoom.


L’Esploratore UTF-8 si apre in una finestra ampia e ridimensionabile trascinando l’angolo inferiore destro; le tabelle restano scorrevoli.


Editor multipiano: nella sezione Maschere dei piani di bit, Apri editor delle maschere di bit apre una matrice canale/bit (24 RGB, 32 RGBA). Clic per invertire un pixel, trascinamento per disegnare, Shift + trascinamento per spostare, zoom e griglia. Attivare i piani desiderati e salvare le maschere in memoria; Genera anteprima sostituisce solo i piani attivi partendo dall’originale. Le maschere hanno le dimensioni dell’originale e vengono azzerate quando cambia. Esportazione PNG per singolo piano; le maschere si creano direttamente nell’editor.


Generazione unica: selezionare esplicitamente testo UTF-8 e/o maschere dell’editor, quindi usare Genera anteprima. Il riepilogo indica i piani inclusi; i conflitti sullo stesso piano bloccano la generazione. Nell’editor Ctrl/Cmd+Z annulla, Ctrl+Y o Ctrl/Cmd+Shift+Z ripristina.


Il laboratorio Encoder si attiva dopo il caricamento di una PNG originale dal PC o dalla galleria. Le immagini sintetiche delle missioni non attivano l’encoder. Le informazioni tecniche delle immagini sono consultabili espandendo Informazioni immagine.


L’editor mostra le dimensioni della maschera, identiche all’originale, il numero totale di pixel e le coordinate X/Y e il bit sotto il puntatore. L’origine è (0,0) in alto a sinistra. La griglia è visibile da zoom 2×.


Il campo Messaggio è multilinea. Il contatore mostra capacità, byte UTF-8 utilizzati e residui in funzione di canali, dimensioni e offset. Genera anteprima mostra il reperto senza scaricarlo; Scarica PNG steganografata salva l’ultima anteprima generata.


Banco di analisi 0.7.0: Confronto immagini mostra originale e sospetta; Confronto piani di bit mostra lo stesso piano in entrambe; Mappa dei pixel alterati mostra in bianco i pixel con almeno un valore cambiato; Mappa dei bit alterati (XOR) mostra in bianco solo i bit cambiati nel piano selezionato. Nero significa invariato nelle mappe, zero nei piani. La matrice collassabile conta le alterazioni per canale e bit e apre il piano XOR selezionato. Senza coppia confrontabile si usa una vista singola; con formati diversi il confronto usa solo RGB. I parametri di estrazione restano indipendenti.
