# FC-02 · Report della Fase B

Il dataset v1 contiene 2.000 richieste sintetiche, con 1.600 chiamate attese e 400 risposte senza chiamata. Il test indipendente comprende 200 casi. I 14 casi storici FC-01 sono conservati nel file di regressione.

[Manifest](../datasets/v1/manifest.json) · [Lock del test](../datasets/v1/test-v1.lock.json) · [Audit e distribuzioni dettagliate](dataset-v1.json) · [Riproduzione e regole di annotazione](../README.md)

## Distribuzione effettiva

| Funzione attesa | Training | Validation | Test | Totale |
|---|---:|---:|---:|---:|
| `decimalToBinary` | 213 | 27 | 27 | 267 |
| `explainChannelDifference` | 213 | 26 | 26 | 265 |
| `getPixelChannel` | 214 | 27 | 27 | 268 |
| `getRemainingCapacity` | 213 | 27 | 27 | 267 |
| `showBitPlane` | 214 | 27 | 27 | 268 |
| `startExercise` | 213 | 26 | 26 | 265 |
| `no-call` | 320 | 40 | 40 | 400 |
| **Totale** | **1.600** | **200** | **200** | **2.000** |

| Categoria | Training | Validation | Test | Totale |
|---|---:|---:|---:|---:|
| `direct` | 434 | 22 | 32 | 488 |
| `classroom` | 292 | 55 | 48 | 395 |
| `colloquial` | 294 | 43 | 43 | 380 |
| `contrast` | 116 | 19 | 19 | 154 |
| `reversed` | 24 | 6 | 4 | 34 |
| `typo` | 120 | 15 | 14 | 149 |
| `ambiguous` | 36 | 3 | 4 | 43 |
| `incomplete` | 66 | 6 | 5 | 77 |
| `out_of_range` | 46 | 6 | 7 | 59 |
| `theory` | 45 | 5 | 5 | 55 |
| `unsupported` | 43 | 5 | 5 | 53 |
| `multiple` | 30 | 5 | 6 | 41 |
| `negation` | 27 | 5 | 4 | 36 |
| `off_topic` | 27 | 5 | 4 | 36 |

Il 95% di ciascuno split è in italiano e il 5% in inglese. Le chiamate positive sono 1.280, 160 e 160. Tutti gli split coprono i 24 abbinamenti RGB/bit, i confini 0 e 255 per la conversione, le coordinate nulle e i quattro temi. Nel training tutti e otto gli indici sono espressi anche numericamente e tutti gli otto pesi da 1 a 128 compaiono come pesi. I casi su UTF-8 includono le forme `UTF8`, `UTF 8` e `UTF-8`. Il report JSON riporta le frequenze dei singoli parametri, le coppie RGB/bit, le notazioni del piano di bit e i conteggi per famiglia.

## Audit della diversità e dell’indipendenza

| Indicatore | Training | Validation | Test |
|---|---:|---:|---:|
| Famiglie usate | 58 | 43 | 44 |
| Formulazioni sorgente usate | 494 | 166 | 168 |
| Formulazioni distinte dopo mascheratura | 601 | 172 | 172 |
| Esempi con una cornice discorsiva | 390 | 5 | 7 |
| Dimensione della famiglia più numerosa | 63 | 11 | 9 |
| Parole normalizzate distinte | 1235 | 693 | 759 |
| Bigrammi lessicali distinti | 4273 | 1585 | 1801 |

Sono state usate 145 famiglie con 828 formulazioni sorgente diverse in totale. Il generatore limita ogni formulazione a quattro occorrenze. Nel training 280 formulazioni producono da uno a tre esempi e 214 ne producono quattro. Le cornici discorsive simulano appunti, richieste rapide e situazioni di laboratorio. Nei contrasti minimi si varia una sola informazione per volta. Ogni split ha un gruppo rosso/verde × più/meno significativo e una coppia di coordinate scambiate a canale fisso.

I controlli hanno trovato zero ID duplicati, zero domande duplicate dopo normalizzazione e zero famiglie condivise. Il confronto tra split rimuove le cornici, maschera numeri e termini ricorrenti di canali e topic, quindi calcola la similarità di Jaccard su 4-grammi di caratteri e bigrammi di parole. L’audit segnala scheletri identici, Jaccard sui caratteri ≥ 0,82 o Jaccard sui bigrammi ≥ 0,84 con almeno tre bigrammi distinti per frase.

| Confronto | Coppie di formulazioni mascherate | Similarità massima osservata | Segnalazioni |
|---|---:|---:|---:|
| train / validation | 103372 | 0,4667 | 0 |
| train / test | 103372 | 0,6491 | 0 |
| validation / test | 29584 | 0,3804 | 0 |

La revisione delle coppie con punteggio più alto ha riscontrato sovrapposizioni di lessico nel dominio, per esempio due letture di pixel o un esercizio sui bit meno significativi. Le costruzioni delle frasi e le richieste specifiche sono distinte. I casi del test restano fuori dal campione riportato qui.

Il generatore produce training e validation anche in assenza della sorgente test. Le prime versioni di sviluppo sono state validate prima di redigere le famiglie del test. Dopo il congelamento, una verifica della copertura del solo training ha richiesto la presenza della posizione numerica 0 e del peso 128. La regola di copertura è stata applicata al training, senza cambiare i byte del test. La revisione del validation ha inoltre reso esplicito l’ordine y/x in una formulazione inglese etichettata come invertita e ha precisato un verbo che poteva suggerire un disegno anziché l’apertura del piano. Nessun risultato del test ha orientato queste correzioni.

**SHA-256 del test congelato** · `658c2cbc4960528d8f105ba0a14cfd5b753883f800abafe40bd09c1e2b8d45d2`

## Campione revisionato di 72 esempi

Il campione contiene 36 esempi di training e 36 di validation, selezionati per funzione e categoria. In ciascuno sono inclusi i contrasti sul piano di bit, l’assegnazione y/x, i limiti numerici e tutte le categorie senza chiamata. Le chiamate sono presentate in forma compatta con argomenti nominati. Per i casi senza chiamata è riportato il testo atteso. I refusi presenti nelle domande sono intenzionali.

### Training

| ID | Categoria | Richiesta | Risposta attesa |
|---|---|---|---|
| train-1557 | contrast | Per il rosso voglio il piano del bit meno significativo. | `showBitPlane(bit=0, channel="R")` |
| train-1516 | contrast | Per il rosso voglio il piano del bit più significativo. | `showBitPlane(bit=7, channel="R")` |
| train-1303 | contrast | Per il verde voglio il piano del bit meno significativo. | `showBitPlane(bit=0, channel="G")` |
| train-1073 | contrast | Per il verde voglio il piano del bit più significativo. | `showBitPlane(bit=7, channel="G")` |
| train-0049 | direct | Isola il blu alla posizione che chiamiamo LSB. | `showBitPlane(bit=0, channel="B")` |
| train-0848 | classroom | Nel canale verde cerca il bit di peso decimale 128 e visualizzalo come piano. | `showBitPlane(bit=7, channel="G")` |
| train-0273 | reversed | Segno prima y=12 e poi x=4; che valore ha il verde in quel pixel? | `getPixelChannel(channel="G", x=4, y=12)` |
| train-1322 | reversed | Segno prima y=4 e poi x=12; che valore ha il verde in quel pixel? | `getPixelChannel(channel="G", x=12, y=4)` |
| train-0070 | contrast | Ti ho detto verde per sbaglio: del pixel (9, 0) calcola il valore rosso. | `getPixelChannel(channel="R", x=9, y=0)` |
| train-0419 | direct | At pixel (7, 23), what reading does the blue channel give? | `getPixelChannel(channel="B", x=7, y=23)` |
| train-0136 | direct | I have decimal 0; give me its bit representation. | `decimalToBinary(value=0)` |
| train-0010 | direct | Fai il passaggio a binario per il numero 255. | `decimalToBinary(value=255)` |
| train-0052 | typo | Trasfrma 168 da decimale a binario. | `decimalToBinary(value=168)` |
| train-0262 | contrast | Ho detto esadecimale per errore: converti 221 in binario. | `decimalToBinary(value=221)` |
| train-0080 | classroom | Raga, mi sono perso un attimo. Nell'ultima casella della scheda va lo spazio rimanente per il messaggio: me lo leggi? | `getRemainingCapacity()` |
| train-0006 | colloquial | Raga, mi sono perso un attimo. Fino a quanto posso spingermi ancora con i dati nascosti? | `getRemainingCapacity()` |
| train-0144 | direct | I'm checking my work for class. Before I keep typing, show the available space in bytes. | `getRemainingCapacity()` |
| train-0084 | contrast | Sto rivedendo la prova di laboratorio. L'osservazione da spiegare riguarda il verde, non il blu. | `explainChannelDifference(channel="G")` |
| train-0077 | typo | Mi spieghi la diferennza del verde nel confronto? | `explainChannelDifference(channel="G")` |
| train-0030 | classroom | Nel confronto tra prima e dopo ho rilevato uno scarto su R. Perché? | `explainChannelDifference(channel="R")` |
| train-0020 | classroom | Il prof mi fa ripassare LSB: apri un esercizio per provarci. | `startExercise(topic="LSB")` |
| train-0086 | colloquial | Metti su un'attività per esercitarsi con bit più significativi. | `startExercise(topic="MSB")` |
| train-0034 | colloquial | Proviamo a fare un esercizio, tema RGB. | `startExercise(topic="RGB")` |
| train-0079 | colloquial | Metti su un'attività per esercitarsi con UTF8. | `startExercise(topic="UTF8")` |
| train-0099 | ambiguous | Chiedo prima di andare avanti. Per il piano numero 3 prendi rosso o blu, non ho ancora deciso. | **Nessuna chiamata.** Quale singolo canale RGB devo usare? |
| train-0126 | ambiguous | Chiedo prima di andare avanti. Dovrei aprire la vista oppure leggere il pixel, non so ancora. | **Nessuna chiamata.** Puoi precisare quale funzione vuoi usare e con quali valori? |
| train-0008 | incomplete | Aspetta, riparto da qui. Puoi leggere il valore del verde in x=4? | **Nessuna chiamata.** Indicami entrambe le coordinate x e y e il canale RGB del pixel. |
| train-0027 | incomplete | Passa in binario il numero che avevo in mente. | **Nessuna chiamata.** Quale intero da 0 a 255 vuoi convertire? |
| train-0059 | multiple | Chiedo prima di andare avanti. Fai insieme la lettura del verde a (0, 3) e a (3, 0). | **Nessuna chiamata.** Posso gestire una richiesta per volta. Quale vuoi fare per prima? |
| train-0089 | negation | Ferma un attimo: evita di calcolare il binario di 25. | **Nessuna chiamata.** Va bene, lascio tutto com’è. Dimmi quando vuoi fare una prova. |
| train-0194 | off_topic | Inventami un nome per il mio gruppo. | **Nessuna chiamata.** Posso aiutarti con le prove simulate di SteganoLab. |
| train-0012 | out_of_range | Nel blu prova a mostrare il piano all'indice 2,5. | **Nessuna chiamata.** Scegli una posizione intera del bit tra 0 e 7 oppure un peso valido. |
| train-0015 | out_of_range | Come si scrive 256 se lo trasformi nell'esercitatore binario? | **Nessuna chiamata.** La conversione accetta un intero decimale compreso tra 0 e 255. |
| train-0040 | theory | Che rapporto c'è tra il binario e le potenze del due? | **Nessuna chiamata.** È una domanda teorica. Posso aiutarti a scegliere un esercizio sull’argomento. |
| train-0009 | unsupported | Mi serve per la relazione di domani. Apri l'editor e ridimensiona la PNG a metà. | **Nessuna chiamata.** Questa azione non è tra quelle supportate nella simulazione. |
| train-0053 | unsupported | Switch the red channel off for all pixels permanently. | **Nessuna chiamata.** The simulation does not support that action. |

### Validation

| ID | Categoria | Richiesta | Risposta attesa |
|---|---|---|---|
| validation-0091 | contrast | Nel piano del rosso metti in evidenza il bit meno significativo anziché quello più significativo. | `showBitPlane(bit=0, channel="R")` |
| validation-0059 | contrast | Nel piano del rosso metti in evidenza il bit più significativo anziché quello meno significativo. | `showBitPlane(bit=7, channel="R")` |
| validation-0084 | contrast | Nel piano del verde metti in evidenza il bit meno significativo anziché quello più significativo. | `showBitPlane(bit=0, channel="G")` |
| validation-0042 | contrast | Nel piano del verde metti in evidenza il bit più significativo anziché quello meno significativo. | `showBitPlane(bit=7, channel="G")` |
| validation-0025 | classroom | Canale blu, contributo 16. Voglio vedere la superficie di quel bit. | `showBitPlane(bit=4, channel="B")` |
| validation-0119 | classroom | For my lab diagram, display the blue plane that comes from bit position 1. | `showBitPlane(bit=1, channel="B")` |
| validation-0100 | reversed | Dalle note leggo y:12 / x:4. A quel pixel estrai l'intensità verde. | `getPixelChannel(channel="G", x=4, y=12)` |
| validation-0104 | reversed | Dalle note leggo y:4 / x:12. A quel pixel estrai l'intensità verde. | `getPixelChannel(channel="G", x=12, y=4)` |
| validation-0089 | classroom | Trova il dato del verde per il campione puntuale con ascissa 2, ordinata 0. | `getPixelChannel(channel="G", x=2, y=0)` |
| validation-0101 | contrast | Non voglio la terna: a (23, 1) tira fuori il solo dato B. | `getPixelChannel(channel="B", x=23, y=1)` |
| validation-0195 | typo | Mi rendi 0 usando notazzione binaria? | `decimalToBinary(value=0)` |
| validation-0168 | colloquial | 255 è il dato di partenza e a me serve quello fatto di bit. | `decimalToBinary(value=255)` |
| validation-0054 | classroom | Express the decimal entry 161 as a base-2 numeral. | `decimalToBinary(value=161)` |
| validation-0034 | colloquial | Sul compito metterei 221, ma in versione zero-uno: puoi farla? | `decimalToBinary(value=221)` |
| validation-0019 | classroom | La voce «residuo» è vuota: leggi la capienza che resta per il messaggio. | `getRemainingCapacity()` |
| validation-0012 | colloquial | Quanto testo in più entra se continuo la stessa prova, in byte? | `getRemainingCapacity()` |
| validation-0074 | colloquial | If I append another line, what's my byte budget from here? | `getRemainingCapacity()` |
| validation-0036 | classroom | Nella tabella mi è saltata all'occhio una variazione nel blu: quale interpretazione ha? | `explainChannelDifference(channel="B")` |
| validation-0065 | contrast | Il blu non è il punto: vorrei il perché del cambiamento del verde. | `explainChannelDifference(channel="G")` |
| validation-0024 | typo | Da dove viene la variazion nella componente verde? | `explainChannelDifference(channel="G")` |
| validation-0029 | contrast | Passa alla scheda con esercizi su bit meno significativi e avviane uno. | `startExercise(topic="LSB")` |
| validation-0033 | classroom | Per l'autovalutazione scelgo la pratica su bit più significativi; lanciala. | `startExercise(topic="MSB")` |
| validation-0077 | classroom | Launch the hands-on part for my review of RGB. | `startExercise(topic="RGB")` |
| validation-0014 | direct | Lancia un'attività dove si usa UTF 8 per mettersi alla prova. | `startExercise(topic="UTF8")` |
| validation-0026 | ambiguous | C'è da aprire il piano in G oppure in B, ma manca anche il numero. | **Nessuna chiamata.** Indica quale posizione e quale canale RGB vuoi visualizzare. |
| validation-0004 | incomplete | Per il rosso usa la vista su un bit, non ho trovato quale. | **Nessuna chiamata.** A quale posizione del bit o peso ti riferisci? |
| validation-0112 | multiple | Mostrami il piano 4 di G assieme al piano 6 di R. | **Nessuna chiamata.** Quale delle richieste vuoi affrontare per prima? |
| validation-0120 | multiple | Scegli il piano MSB del blu e apri pure l'esercitazione sull'MSB. | **Nessuna chiamata.** Quale delle richieste vuoi affrontare per prima? |
| validation-0048 | negation | Non far partire la pratica dedicata a UTF-8. | **Nessuna chiamata.** D’accordo. Aspetto una richiesta di prova. |
| validation-0061 | off_topic | What time does the library close tonight? | **Nessuna chiamata.** I can help with the SteganoLab simulation. |
| validation-0052 | out_of_range | Dal laboratorio voglio la codifica binaria dell'intero meno trenta. | **Nessuna chiamata.** Indica un valore intero tra 0 e 255 per la conversione. |
| validation-0070 | out_of_range | Voglio la figura del rosso per il bit che chiamo numero 11. | **Nessuna chiamata.** Le posizioni dei piani RGB sono interi da 0 a 7. |
| validation-0040 | theory | Quanto vale una posizione di bit se conto dalla destra? | **Nessuna chiamata.** La richiesta è teorica. Posso avviare un esercizio se scegli un tema supportato. |
| validation-0003 | unsupported | Cambia tutto l'azzurro dell'immagine con il bianco. | **Nessuna chiamata.** Questa azione non è tra quelle simulate dal Playground. |
| validation-0015 | unsupported | Apri una prova sulla codifica Morse. | **Nessuna chiamata.** Questa azione non è tra quelle simulate dal Playground. |
| validation-0007 | incomplete | In B vorrei quella rappresentazione a piano singolo. | **Nessuna chiamata.** A quale posizione del bit o peso ti riferisci? |

## Criticità riscontrate

- Alcune richieste iniziali descrivevano uno spazio generico o un’azione di zoom. La revisione le ha precisate rispettivamente come capacità residua del messaggio e visualizzazione del singolo piano. Le notazioni numeriche di bit 0 e 7 e gli estremi dei pesi compaiono con frequenza inferiore rispetto a molte posizioni intermedie.
- Nei casi incompleti il target può chiedere di confermare anche un argomento già scritto, perché le risposte brevi sono condivise all’interno di alcune famiglie. La valutazione futura dovrà distinguere l’assenza di chiamata dalla pertinenza del chiarimento.
- Il corpus simula registri da liceo e include refusi, frasi colloquiali e linguaggio da relazione. La varietà misurata riguarda un corpus sintetico e il gruppo inglese è piccolo. L’audit degli n-grammi limita il riuso lessicale tra split, mentre la rappresentatività linguistica va valutata su nuovi casi indipendenti.
- Con tutti e sei gli strumenti il prompt ONNX misura da **553 a 580 token**. I target misurano da **8 a 26 token**, inclusi gli stop. La sequenza più lunga del corpus arriva a **605 token**. Questi dati riguardano il tokenizer ONNX di FC-01. La verifica con il checkpoint PyTorch resta da svolgere nella fase che lo usa.

## Esito dei test

| Verifica | Esito |
|---|---|
| Suite Python della Fase B | **16/16**. Riproducibilità, contratto, fixture errate, ambiguità strutturali, duplicati, contrasti e protezione del test |
| Schema, parser JavaScript e tokenizer ONNX | **2.014/2.014** record. Chiamate e no-call, prefisso, BOS, stop e limiti di token verificati con i file FC-01 |
| Rigenerazione in directory temporanea con `PYTHONHASHSEED=123` | File del bundle identici byte per byte, manifest e lock inclusi |
| Core, codec PNG e test FunctionGemma del repository | Superati. **8/8** nel test FunctionGemma |
| Chrome headless, GPU disabilitata | **14/25**, inclusi entrambi gli scenari del Playground con runtime simulato. Gli 11 fallimenti di laboratorio e guida si riproducono sulla copia di `HEAD` |
| Prova mirata in Chrome | Upload, generazione, download, ricarica e ispezione pixel riusciti con PNG RGB e RGBA sintetiche. Bundle JS 3.7.2 e tokenizer reali verificati con una sequenza simulata |

Il collaudo ha usato fixture sintetiche e CPU. Le misure riguardano dati e protocollo. Le prestazioni di inferenza saranno oggetto della Fase C.
