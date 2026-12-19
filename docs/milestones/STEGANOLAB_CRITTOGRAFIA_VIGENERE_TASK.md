# SteganoLab — Laboratorio di crittografia: cifrario di Vigenère

**Specifica operativa per Codex — 19 dicembre 2026**  
Repository: [slm1977/steganolab](https://github.com/slm1977/steganolab).  
Baseline remota ispezionata: [main @ 778a7289222df115266f540070461177b4dbe98b](https://github.com/slm1977/steganolab/commit/778a7289222df115266f540070461177b4dbe98b), versione 1.0.0.  
Prerequisito: laboratorio di Cesare già implementato. Riferimenti: [specifica Cesare](STEGANOLAB_CRITTOGRAFIA_CESARE_TASK.md), [rapporto Cesare](STEGANOLAB_CRITTOGRAFIA_CESARE_REPORT.md), AGENTS.md nella root.  
Stato: proposta di implementazione; nessun codice applicativo modificato da questa specifica. Versione candidata 1.1.0, da concordare.

## Indice

1. Obiettivi e perimetro
2. Baseline e strategia di integrazione
3. Contratto matematico e motore
4. Configurazione e interfaccia
5. Allineamento messaggio/chiave e traccia
6. Tabula Recta interattiva
7. Dischi cifranti: dinamico e multipli
8. Accessibilità, prestazioni e privacy
9. Milestone e procedura operativa
10. Piano di test
11. Criteri di accettazione
12. Documentazione e sviluppi successivi

## 1. Obiettivi e perimetro

Aggiungere **Cifrario di Vigenère** al laboratorio Crittografia, accanto a Cesare. Il progetto mantiene la finalità didattica per studenti di liceo, la tecnologia HTML/CSS/JavaScript nativa, l'elaborazione nel browser e tutte le funzionalità esistenti di SteganoLab.

Lo studente potrà:
- impostare un alfabeto ordinato e una chiave costituita da una sequenza di simboli dell'alfabeto;
- cifrare e decifrare messaggi in tempo reale, osservando la ripetizione ciclica della chiave e l'indice numerico di ciascun suo simbolo;
- esaminare la formula modulare, la tavola di Vigenère e il disco cifrante associato alla posizione corrente;
- confrontare **un disco dinamico** con **più dischi, uno per posizione della chiave**, anche se alcuni simboli si ripetono;
- scoprire che Vigenère alterna cifrari di Cesare e che, con una chiave di un solo simbolo, coincide con Cesare;
- distinguere sostituzione monoalfabetica e polialfabetica; riconoscere il limite di sicurezza di un cifrario con chiave periodica. Non utilizzarlo per comunicazioni riservate reali.

Perimetro obbligatorio: navigazione, motore, preset e alfabeti personalizzati, chiave testuale, cifratura/decifratura, allineamento e traccia, Tabula Recta, entrambe le rappresentazioni dei dischi con sincronizzazione, test, documentazione. Nessuna crittoanalisi automatica, RSA, Vernam, modifica del protocollo LSB o del tutor/FunctionGemma in questa milestone.

## 2. Baseline e strategia di integrazione

Ispezione remota in sola lettura dei file al commit sopra indicato. Non sono stati eseguiti i test della baseline in questa attività di redazione; Codex dovrà eseguirli sul clone locale.

| File / componente effettivo | Stato osservato e intervento proposto |
|---|---|
| index.html | v1.0.0 con nav primaria lab-steganography/lab-cryptography, sottoschede stegano-tabs e main#cryptography con titolo Cesare, markup crypto-*. Inserire sottoschede Cesare/Vigenère dentro Crittografia, preservando gli ID di Cesare. |
| app.js | showLaboratory(lab, tab = activeTab) gestisce visibilità, memorizza scroll analisi, ripristina stato e invia evento labhide a #cryptography quando si esce. switchTab usa nomi analysis/encoder. Non duplicare il router né cambiare la semantica dei PNG: integrare gli eventi di ciclo vita del nuovo sottolaboratorio. |
| crypto-core.js | IIFE, namespace browser SteganoCrypto ed export Node, API Object.freeze. Esiste validateAlphabet(raw), parseKey(raw), normalizeKey(key,size), createCaesar({alphabet,key,operation,outsidePolicy}), context.mapping/inspect/transform. Estendere l'API con Vigenère; mantenere invariata API e semantica Cesare. |
| crypto-ui.js | IIFE di Cesare, el(name) cerca #crypto-* nel pannello #cryptography. Stato, update(), renderMapping(), renderSelection(), renderTrace(), buildRing()/buildDisk(), alignDisk(), bindDisk(), gestione labhide, drag e prefers-reduced-motion. Estrarre solo le parti effettivamente condivisibili con un'interfaccia parametrizzata, mantenendo wrapper e test Cesare. |
| crypto.css | Stile scuro, turchese, focus giallo; molte regole circoscritte a #cryptography, alcune a ID di Cesare. Estendere con selettori scoped alle viste Vigenère e componenti riutilizzati; no override globale. |
| tests/crypto-core.test.js | Vettori Cesare T01–T20, test proprietà e invalidità. Conservare. |
| tests/browser-ui.harness.js | Scenari Cesare, rotazione e snap, unicode, 375px, N ampi, traccia, cambio laboratorio e performance, oltre a PNG, guida e playground IA. Aggiungere prove Vigenère senza rimuovere o indebolire le precedenti. |
| README.md, guide.html, docs/TECHNICAL_SPECIFICATION.md, docs/TEACHING_GUIDE.md, CHANGELOG.md | Versione 1.0.0 già documentata; changelog con sezione In sviluppo. Aggiornare solo dopo completamento e approvazione della release. |

Fonti: [core](https://github.com/slm1977/steganolab/blob/778a7289222df115266f540070461177b4dbe98b/crypto-core.js), [UI](https://github.com/slm1977/steganolab/blob/778a7289222df115266f540070461177b4dbe98b/crypto-ui.js), [app](https://github.com/slm1977/steganolab/blob/778a7289222df115266f540070461177b4dbe98b/app.js), [harness](https://github.com/slm1977/steganolab/blob/778a7289222df115266f540070461177b4dbe98b/tests/browser-ui.harness.js).

### 2.1 Navigazione e stato

- Avvio applicazione invariato: Steganografia → Steganalizzare, missione iniziale.
- Primo accesso a Crittografia: Cesare (come oggi). Sottoschede **Cifrario di Cesare** e **Cifrario di Vigenère**, accessibili da tastiera, con aria-selected/tabindex/aria-controls/aria-labelledby e hidden coerenti.
- Un solo sottopannello crittografico visibile; il main #cryptography resta il contenitore. Non introdurre main annidati; usare pannelli semantici con ID distinti e mantenere tutti gli ID crypto-* di Cesare. Usare prefisso vigenere-* per nuovi controlli.
- Conservare stato **indipendente** dei due algoritmi (alfabeto, chiave, messaggio, policy, verso, selezione, scroll utili, modalità disco), anche passando a LSB e tornando. Ripristinare l'ultima sottoscheda attiva di Crittografia. Reset locale al solo algoritmo; refresh completo ripristina i default.
- All'uscita da una sottoscheda, emettere evento di sospensione nel pannello pertinente; annullare drag/animazioni/timer/frame pendenti e rilasciare capture. All'ingresso ricalcolare solo geometrie necessarie. Non interferire con app.js, canvas, gestione scroll, analysecreated o caricamento PNG asincrono.
- Non introdurre route HTTP, backend, librerie, CDN, React, npm o bundler; asset relativi e compatibilità apertura file:// ove supportata. Inizializzazione Vigenère indipendente dal playground IA.

### 2.2 Organizzazione del codice

Proposta da verificare in M0:
- crypto-core.js: validazione, costanti, modularità, motori Cesare e Vigenère.
- crypto-ui.js: mantenere controllore di Cesare; eventuale estrazione mirata di componenti senza riscrittura totale.
- crypto-shared-ui.js (eventuale): helpers di etichette Unicode, editor/preset, policy, copia/transfer, geometria e renderer del disco SVG riutilizzabile, gestione lifecycle. Esporre namespace piccolo, senza stato globale dei laboratori né ID hardcoded; passare contenitore, parametri e callback. Se un'estrazione è troppo rischiosa, proporre refactoring incrementale verificato o condividere almeno la geometria, non duplicare algoritmi o intere implementazioni.
- vigenere-ui.js (nuovo): orchestrazione dello stato Vigenère, allineamento, matrice e istanze del renderer. IIFE/classic script, inizializzato dopo core e shared helpers; non introdurre conflitti con $, mode, render o state di app.js.
- crypto.css (o vigenere.css separato): mantenere identità visiva e scope.
- tests/vigenere-core.test.js e scenari aggiuntivi nel browser harness esistente.

## 3. Contratto matematico e motore

### 3.1 Alfabeto e chiave

A = sequenza ordinata di N punti di codice distinti. Riutilizzare esattamente validateAlphabet e PRESETS di Cesare: latino internazionale (A–Z, default), italiano (21), numerico, binario, alfanumerico, personalizzato 2–256. Ordine significativo; confronto esatto e case-sensitive; nessuna normalizzazione, trim o conversione implicita. Spazio U+0020 ammesso se presente esplicitamente; caratteri di controllo, Bidi_Control e surrogate isolate nell'alfabeto rifiutati come oggi. Emoji singole e lettere accentate precomposte ammesse; cluster multicodepoint contano più simboli.

La chiave K è una stringa non vuota di m punti di codice, **tutti presenti nell'alfabeto**, in quell'ordine. Duplicati ammessi: BABA, AAA ecc. sono validi. Non scartare caratteri estranei dalla chiave, neppure con policy drop per il messaggio. Non applicare trim: un eventuale spazio nella chiave è significativo solo se appartiene all'alfabeto. Indicazione esplicita di simbolo estraneo e posizione 1-based; rispettare code point Unicode, non indici UTF-16. Se cambia alfabeto, rivalidare la chiave senza modificarla silenziosamente.

Limite iniziale proposto **1–256 punti di codice per la chiave**, indipendente da N; ammettere chiavi più lunghe del messaggio e di N. Default SOLE, messaggio CIAO MONDO, modalità encrypt, policy preserve. Limite testo UI 16.384 punti di codice come Cesare. I limiti dei campi si applicano senza troncamenti silenziosi. Input vuoto valido con chiave/alfabeto validi.

### 3.2 Algoritmo

Sia q il numero di caratteri appartenenti all'alfabeto già incontrati nel messaggio (inizia da 0). Per ogni simbolo x appartenente ad A:
- i = indice di x in A, a partire da zero;
- r = q mod m, indice della posizione di chiave attiva;
- k = indice di K[r] in A;
- s = k in cifratura, s = −k in decifratura;
- j = mod(i + s, N), con modulo sempre non negativo, riusando normalizeKey;
- emettere A[j] e incrementare q.

Formula: C_q = (P_q + k_(q mod m)) mod N; P_q = (C_q − k_(q mod m)) mod N.

**I caratteri estranei al messaggio NON fanno avanzare la chiave**, in entrambe le direzioni e in entrambe le policy. Preserve (default): simbolo invariato, inclusi spazi, punteggiatura, newline, minuscole fuori A; drop: simbolo scartato, conteggio e avviso di perdita irreversibile. Se lo spazio appartiene ad A, invece, consuma un simbolo di chiave e viene trasformato normalmente. Rifiutare surrogate isolate nel messaggio, come oggi. Usare Array.from o iterazione Unicode.

Esempio default, A–Z:
```text
Messaggio   C I A O   M O N D O
Chiave      S O L E – S O L E S
Shift      18 14 11 4 – 18 14 11 4 18
Cifrato     U W L S   E C Y H G
```
Risultato: UWLS ECYHG. Lo spazio non avanza SOLE.

Caso limite: chiave D (indice 3) equivale esattamente a Cesare k=3 per ogni messaggio, policy e operazione. Con chiave esclusivamente di simboli uguali al simbolo di indice 0, la trasformazione sui simboli dell'alfabeto è identità. Il round-trip con preserve recupera la stringa originale; con drop recupera solo la sottosequenza di simboli appartenenti ad A.

### 3.3 API proposta

```js
SteganoCrypto.validateVigenereKey(raw, alphabet)
// -> {symbols, size, indices} immutabili; errore ValidationError strutturato

SteganoCrypto.createVigenere({alphabet, keyword, operation, outsidePolicy})
// -> contesto immutabile {symbols, size, keyword, keySymbols, keyIndices,
//     operation, outsidePolicy, transform, inspect, mappingForKeyPosition}

context.transform(text)
// -> {output, total, mapped, preserved, dropped, steps}

context.inspect(symbol, keyPosition)
// -> dettaglio della sostituzione per quella posizione (0-based)

context.mappingForKeyPosition(r)
// -> N coppie ingresso/uscita, equivalente a createCaesar con k=keyIndices[r]
```

Definire esattamente l'API dopo confronto con il core effettivo, documentando le eventuali differenze. Errore strutturato se tipo, operation, outsidePolicy o keyPosition non validi. La validazione della chiave non deve mutare l'alfabeto. Nessuna dipendenza DOM nel core.

La traccia per ogni posizione fisica p del messaggio deve permettere accesso O(1) almeno ai campi: input, inputPosition, inIndex, keyPosition, keySymbol, keyIndex, mappedPosition, shift, rawIndex, outIndex, output, status. Per caratteri estranei: keyPosition/keySymbol/keyIndex/mappedPosition/shift/indici null, nessun consumo chiave; output invariato o vuoto. Distinguere keyPosition (posizione nel periodo) e keyIndex (indice nell'alfabeto). Righe/simboli estranei restano nella traccia anche se scartati. Usare un singolo passaggio lineare per costruire output e traccia; ammissibile un array di passi O(L) oppure strutture compatte, senza ricomputare q per ogni click.

Usare Map per gli indici e la stessa aritmetica di Cesare. Non istanziare un contesto Cesare per ogni carattere: calcolare il mapping della posizione su richiesta, eventualmente cache limitata per shift distinti; nessuna matrice N×N necessaria al motore. Contesti e API indipendenti, test di proprietà e immutabilità. Non modificare la funzione inspect di Cesare (per gli estranei ha semantica preesistente diversa).

## 4. Configurazione e interfaccia

Layout coerente con Cesare v1.0.0. Evitare sovrabbondanza di controlli, modali iniziali e duplicazione di spiegazioni. Desktop:

```text
SteganoLab
[ Steganografia ] [ Crittografia ]         UTF-8 / RGBA / Guida / Credits
                  [ Cesare ] [ Vigenère ]

┌ Configurazione ──────────────────────────────────────────────────┐
│ Alfabeto [Latino ▼] [ABCDEFGHIJKLMNOPQRSTUVWXYZ]       N=26       │
│ [Ripristina A-Z] [Inverti] [Mescola]                               │
│ Chiave [SOLE_______________]     m=4                              │
│        S:18  O:14  L:11  E:4                                     │
│ [Cifrare ●] [Decifrare]  [Mantieni caratteri estranei ▼]           │
└───────────────────────────────────────────────────────────────────┘
┌ Messaggio in chiaro ─────────┬ Messaggio cifrato ─────────────────┐
│ CIAO MONDO                   │ UWLS ECYHG                         │
│ Svuota / Esempio             │ Copia / Usa risultato e inverti    │
└──────────────────────────────┴────────────────────────────────────┘
┌ Allineamento messaggio e chiave ──────────────────────────────────┐
│ Ingresso: C I A O ␣ M O N D O                                     │
│ Chiave:   S O L E – S O L E S                                     │
│ Shift:   18 14 11 4 – 18 14 11 4 18                               │
│ Uscita:   U W L S ␣ E C Y H G                                     │
└───────────────────────────────────────────────────────────────────┘
┌ Tabula Recta ─────────────────────┬ Esplora la trasformazione ───┐
│ matrice, riga chiave,             │ C + S → U; (2+18) mod 26=20 │
│ colonna in chiaro, cella cifrata  │ ← Precedente  1/10 Successivo→│
└───────────────────────────────────┴──────────────────────────────┘
┌ Dischi cifranti ──────────────────────────────────────────────────┐
│ [Disco dinamico ●] [Dischi multipli]                              │
│ [S:18] [O:14] [L:11] [E:4]                                        │
│        Disco a 2 anelli, attivo S → shift 18                      │
└───────────────────────────────────────────────────────────────────┘
[▸ Come funziona l'algoritmo]
```

Su mobile, impilare sezioni in ordine leggibile. Matrice, allineamento e dischi multipli possono scorrere localmente, non l'intera pagina. I colori sono coerenti: input blu/turchese, chiave ambra, risultato verde con etichette e bordi non cromatici.

Requisiti:
- Preset e editor alfabeto con N, inverti, mescola e ripristina A–Z. Riutilizzare validatore e convenzioni Cesare. Rilevare preset modificato come Personalizzato.
- Campo chiave visibile, m aggiornato, chip per ogni posizione con simbolo e indice. Usare finestra/scroll per chiavi lunghe; etichetta dell'indice di posizione distinta dall'indice in A. Invalidità inline e focus accessibile.
- Modalità Cifrare/Decifrare: switch semplice cambia verso e label, NON sovrascrive messaggio, chiave e alfabeto. Risultato readonly, multilinea, preserva whitespace. Contatori mapped/preserved/dropped. Aggiornamento automatico a ogni modifica.
- Svuota testo, carica esempio, ripristina solo Vigenère con conferma se perde dati modificati; conversione in maiuscolo solo azione esplicita, eventualmente riusata da Cesare. Non convertire silenziosamente la chiave.
- Copia con clipboard reale e fallback selezione manuale come Cesare. Usa risultato come ingresso e inverti modalità è atomico, mantiene alfabeto e chiave, avvisa se simboli sono stati scartati. Se invalidi, svuotare output, nascondere le viste derivate o mostrare stato esplicito, disabilitare copia/inversione. Non mostrare risultati vecchi.
- Riepilogo didattico mostrato con dettagli collassabili: Vigenère come sequenza di traslazioni, periodicità, spazio estraneo non consumante, equivalenza chiave singola/Cesare, limiti storici.

## 5. Allineamento messaggio/chiave e traccia

Mostrare quattro righe sincronizzate: ingresso, simbolo della chiave periodica, shift con segno effettivo, uscita. Ogni colonna rappresenta un punto di codice dell'input. Aggiungere indicatori di inizio periodo e posizione della chiave (1…m) senza confonderla con indice 0-based in A. Dare una label esplicita ai caratteri esterni: “—” nella chiave e nello shift, invariato o “scartato” in uscita; gli spazi mostrati come SP/␣, newline come LF, altri invisibili con codice U+XXXX. Output reale privo di segnaposto.

La selezione di una colonna/passo aggiorna tutte le viste: formula, ingressi/uscite, carattere chiave, shift, tavola e dischi. Precedente/successivo, selezione diretta e campo posizione 1-based con clamp; finestra di massimo 80 colonne come Cesare, navigabile fino alla fine, no troncamento dell'output. Distinguere:
- posizione nel messaggio p (include estranei, UI da 1);
- posizione nel periodo r (solo simboli mappati, UI da 1);
- indice di chiave k in alfabeto (da 0);
- indice di ingresso e indice risultante (da 0).

Mostrare anche codice Unicode e byte UTF-8 del simbolo corrente, riusando gli helper di Cesare. Per un estraneo: nessun simbolo chiave attivo e nessun calcolo; indicare che il prossimo simbolo utile userà la stessa posizione non consumata. Disco e tavola non devono fingere che lo spazio sia stato cifrato. Se il testo è vuoto, resta disponibile la modalità esplorazione indipendente (selezione di una posizione della chiave e di un simbolo in A) con etichetta “Esempio dalla tavola” e pulsante ritorno al testo quando presente.

**Selezione indipendente:** click su chip di chiave/disco o celle della matrice può entrare in modalità esplorazione mantenendo la posizione salvata nel messaggio. Non saltare a una occorrenza arbitraria del testo: simboli identici possono avere chiavi differenti. Offrire “Torna al carattere del messaggio”; cambio testo/alfabeto/chiave/mode rivalida/clampa o resetta la selezione in modo dichiarato. I due contesti condividono la stessa funzione inspect, ma l'esplorazione non cambia l'output.

## 6. Tabula Recta interattiva

Matrice canonica N×N, righe k (simboli chiave in ordine A), colonne P (simboli in chiaro in ordine A), celle C = A[mod(k+P,N)]. Intestazioni visibili, indici da 0 e legenda.

**In cifratura:** evidenziare riga k, colonna P e cella C.
**In decifratura:** non invertire o ricostruire la tavola in modo incoerente; mantenere la matrice canonica, cercare il simbolo cifrato C nella riga k, risalire alla colonna P. Evidenziare le stesse coordinate matematiche, ma indicare chiaramente “cifrato: cella” e “in chiaro: intestazione colonna”. Esempio C+S→U; con U e S si ritrova C. Il disco, al contrario, mantiene la convenzione ingresso esterno/uscita interno e cambia verso per decrypt.

Click/tap su cella o intestazioni permette esplorazione indipendente:
- selezionare la riga tra le lettere dell'intero alfabeto per osservare ogni possibile shift, anche non presente nella parola chiave; se è estranea alla chiave attuale, indicare “shift di esempio, non utilizzato nella chiave” e non evidenziare chip/disco di posizione;
- se una lettera appare più volte nella chiave, una riga identifica lo shift e NON una posizione unica. Conservare l'eventuale posizione attiva compatibile oppure indicare esempio generico senza posizione; chip e dischi selezionano posizioni esplicite;
- click sulla cella determina P,k,C; in decrypt l'ingresso è C, in encrypt è P. Non mutare chiave o testo. Controlli equivalenti a tastiera per scegliere riga e simbolo in ingresso e leggere formula; focus visibile, intestazioni sticky e scroll locale.

Per N ≤36 rendere tutta la matrice (al più 1296 celle) con testo leggibile e scroll locale. Per 37–256 usare una finestra di righe/colonne (proposta 16×16, con selettori/paginazione e centratura sulla coppia selezionata) o virtualizzazione semplice; non creare 65.536 nodi/celle interattive. Consentire accesso a tutte le coordinate, anche all'ultima riga/colonna. Il valore della cella deriva dal medesimo motore/modulo; niente precalcolo quadratico obbligatorio. Con spazio o simbolo non stampabile usare etichette sicure. Per input invalido nessuna matrice obsoleta. Per passo estraneo, matrice senza evidenziazione associata al testo.

## 7. Dischi cifranti: dinamico e multipli

Questa è una funzionalità centrale concordata con Stefano. Una chiave di 10 simboli genera **10 posizioni di disco**, non necessariamente dieci rotazioni diverse. Per esempio ALGORITMIA (esattamente 10 caratteri, A e I ripetuti):

| Posizione | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Simbolo | A | L | G | O | R | I | T | M | I | A |
| Indice / shift cifratura | 0 | 11 | 6 | 14 | 17 | 8 | 19 | 12 | 8 | 0 |

Il messaggio composto da venti A viene cifrato in ALGORITMIAALGORITMIA: il disco/posizione torna alla prima dopo il decimo simbolo utile.

### 7.1 Disco dinamico (default)

Un solo SVG a due anelli concentrici, grande e leggibile, con la stessa geometria di Cesare. L'anello esterno resta fisso con A in ordine e rappresenta l'ingresso; interno = uscita. N settori, delta angolare 360/N, indice 0 in alto, indici crescenti in senso orario. Rotazione interna −s × delta con s = k in encrypt, s = −k in decrypt. Il simbolo esterno di indice i e l'interno j=mod(i+s,N) si allineano sullo stesso raggio. Esempio: chiave S (18), C→U; decifrando U→C.

La posizione di chiave cambia durante i passi del messaggio: l'anello interno **ruota automaticamente** con breve animazione fluida (riusare alignDisk e unwrap, circa 120–180 ms, tratto angolare breve, wrap corretto). Evidenziare la coppia solo quando coerente con rotazione discreta; indicare transizione come Cesare o sospendere il raggio fino allo snap. Input/output e formula si aggiornano subito. Centro: simbolo della chiave, sua posizione r+1/m, k, verso, coppia in/out. Con chiavi ripetute, cambia il numero di posizione ma la rotazione può rimanere identica senza animazioni superflue.

Se il simbolo corrente è estraneo, mostrare “Nessuna sostituzione; la chiave non avanza”: nessuna coppia attiva. Si può mantenere visibile il disco precedente come riferimento chiaramente etichettato, ma non suggerire che stia operando. Per testo vuoto o esplorazione indipendente, il disco rappresenta la selezione esplicita (esempio). Chiave o alfabeto invalidi: disabilitare la vista. Modifica della modalità, periodo, alfabeto o selezione interrompe l'animazione precedente e converge all'ultimo stato, evitando race.

### 7.2 Dischi multipli (seconda modalità obbligatoria)

Mostrare **un disco per ciascuna posizione della chiave, in ordine**, con un identificatore chiaro “1 · A · 0”, “2 · L · 11” ecc. La stessa lettera ripetuta conserva una card separata: A in posizione 1 e posizione 10 non si fondono. La posizione attiva ha contorno ed etichetta “In uso”; i dischi degli altri slot rappresentano i rispettivi shift. Le card si aggiornano alla modifica della chiave o del verso; in decifratura tutti i dischi cambiano verso coerentemente. Il passaggio da un carattere del messaggio all'altro evidenzia la card appropriata, con scroll locale al bisogno. Il ciclo riparte dalla prima card dopo m simboli mappati. Una card selezionata esplicitamente apre l'esplorazione indipendente di quella posizione senza cambiare la chiave e senza alterare l'output.

Non comprimere dieci dischi fino a renderli illegibili. Su desktop grid/strip con dimensioni minime leggibili, su mobile carosello o scroll orizzontale confinato; mostrare anche tutti i chip di chiave (finestra/paginazione per chiavi ampie). Per m elevato, rappresentare logicamente m dischi ma materializzare soltanto una finestra (proposta massimo 8–12 SVG, paginazione con “posizioni x–y di m”, precedente/successivo, salto a posizione). Quando la posizione attiva non è visibile, centrare/mostrare la sua pagina senza spostare il focus dell'utente arbitrariamente; impedire auto-scroll se sta esplorando manualmente e fornire “Vai al disco attivo”. Nessun accumulo di SVG al cambio pagina. Ogni card visibile comprende due anelli e shift; se N è ampio, tacche semplificate e dettaglio in/out. Miniatura leggibile o espandibile in un disco grande, non solo un numero al posto del disco. N≤36 etichette se c'è spazio; N>36 fallback già adottato da Cesare, con etichetta “Alfabeto ampio: dettagli nella tavola”. Il disco dinamico rimane comunque disponibile.

Il selettore [Disco dinamico / Dischi multipli] conserva chiave, risultato e posizione corrente; entrambe le modalità leggono il medesimo stato, senza cifrare autonomamente.

### 7.3 Interazione e riuso

Riutilizzare il renderer SVG/rotazione di Cesare con contenitore e identificatori istanza parametrizzati. Evitare ID SVG duplicati, listener globali e riferimenti singleton. Isolare i gestori interattivi dalle routine geometriche; usare stessa convenzione segno e stessa accessibilità. Testare attivamente il vecchio drag Cesare dopo il refactoring.

**Scelta funzionale proposta:** in Vigenère i dischi rappresentano la parola chiave già impostata. La rotazione è automatica durante l'esplorazione; nessuna modifica involontaria della chiave mediante drag. Per cambiare chiave lo studente modifica il campo testuale (ed eventualmente un editor esplicito “Modifica simbolo in posizione r”, se approvato). Non riutilizzare i pulsanti/drag di Cesare come se esistesse una sola chiave numerica globale. Il click/tap sui settori seleziona l'esempio, i controlli accessibili consentono scegliere r e simbolo d'ingresso. Un'estensione futura può abilitare drag per modificare soltanto la lettera dello slot selezionato, ma richiede un'azione esplicita e un gate dedicato. L'originale disco di Cesare rimane pienamente ruotabile manualmente.

Con prefers-reduced-motion nessuna animazione; tutti gli anelli convergono immediatamente, tutte le informazioni testuali restano equivalenti.

## 8. Accessibilità, prestazioni e privacy

UI italiana, tema attuale, focus giallo, label native, stati di errore aria-invalid/aria-describedby, stato live conciso. Non usare solo colore. Tastiera completa per cambio schede, allineamento, tabella e dischi; controlli utilizzabili senza drag. Test 375px, 1200px, zoom 200%, riduzione motion, contrasto testo 4,5:1 e controlli 3:1. Touch target obiettivo 44px per controlli principali, no overflow pagina. Supporto ipovisione (etichette scalabili, alternativa testuale, selezione evidente). Evitare scroll automatico aggressivo e regioni live che annunciano tutto il messaggio.

Nessun innerHTML con dati utente, eval, query selector costruiti da simboli non sanificati; usare textContent/value, bdi per simboli bidirezionali. Nessuna telemetria, log di messaggi, persistenza o invio di dati. Nessuna dipendenza nuova.

Prestazioni: core O(N+m+L), spazio O(N+m+L); matrice renderizzata al massimo su porzione ragionevole; dischi multipli paginati e renderer riusabile. Usare aggiornamenti incrementali: selezione passo non ricalcola ciphertext, tavola non viene ricostruita a ogni passo se A invariato; aggiornare highlight e scroll soltanto. Misurare N=256, m=256, L=16.384 su macchina di sviluppo, 20 variazioni dopo warm-up; target mediana ≤100ms per risposta al frame successivo, separando animazione e caricamento pagina. Verificare anche navigazione rapida e cambi di modo, chiave e alfabeto senza race o frame orfani. Registrare ambiente, mediana, massimo e numero di nodi; nessun benchmark inventato.

## 9. Milestone e procedura operativa

Prima di qualsiasi modifica, Codex deve leggere AGENTS.md, questo documento, specifica e rapporto Cesare, README, test e sorgenti effettivi. Verificare branch/HEAD, git status, eventuali commit locali più avanzati e diff rispetto alla baseline. Non scartare lavoro utente. Eseguire i test di baseline; non usare un rapporto storico come prova attuale. Presentare a Stefano piano operativo, file da modificare, wireframe, strategia riuso/Cesare, limiti, eventuali scostamenti e rischi, quindi **attendere autorizzazione esplicita**. Branch di lavoro suggerito feature/cryptography-vigenere.

| Milestone | Attività | Gate |
|---|---|---|
| V0 | Audit e baseline; approvazione piano/limiti/verso/dischi | Nessuna modifica applicativa prima dell'approvazione |
| V1 | Sottoschede, lifecycle, isolamento e riuso mirato | Cesare e LSB invariati; stato e focus conservati |
| V2 | Motore Vigenère, validazione keyword, mapping/trace | Vettori, proprietà e test Cesare superati |
| V3 | Configurazione, input/output live, policy, inversione, preset | Risultato corretto e nessun output stantio |
| V4 | Allineamento e ispezione sincronizzata | Posizioni e periodo corretti, anche estranei |
| V5 | Tabula Recta con cifratura/decifratura ed esplorazione | Matrice coerente, fallback N ampio, tastiera |
| V6 | Disco dinamico animato e vista dischi multipli | 10 dischi per 10 posizioni, duplicati conservati, wrap, snap e verso |
| V7 | Hardening e non regressione, accessibilità, performance, QA | Tutti i criteri e test; eventuali blocchi documentati |
| V8 | Guida, report, changelog, metadati/release concordata | Documentazione fedele; autorizzazione separata al push/deploy |

A ogni milestone: diff, test effettivamente eseguiti, esito, limiti, screenshot sintetici quando utili e criteri raggiunti. Fermarsi davanti a regressioni o deviazioni rilevanti. Non effettuare push, merge, pubblicazione, cambio versione o attivazione deploy del codice senza autorizzazione separata. Il push di questo documento non autorizza il rilascio del codice.

## 10. Piano di test

### 10.1 Vettori minimi del motore

A–Z salvo diversa indicazione; encrypt e preserve salvo note. SP indica spazio reale, LF newline, non caratteri letterali.

| ID | Alfabeto | Chiave | Input | Output atteso |
|---|---|---|---|---|
| V01 | A–Z | SOLE | CIAO MONDO | UWLS ECYHG |
| V02 | A–Z | SOLE | UWLS ECYHG (decrypt) | CIAO MONDO |
| V03 | A–Z | LEMON | ATTACKATDAWN | LXFOPVEFRNHR |
| V04 | A–Z | LEMON | LXFOPVEFRNHR (decrypt) | ATTACKATDAWN |
| V05 | A–Z | BC | A!A A | B!C B |
| V06 | A–Z | BC | A!A A (drop) | BCB |
| V07 | A–Z | BC | BCB (decrypt, drop) | AAA |
| V08 | A–Z | D | CIAO MONDO | FLDR PRQGR (Cesare k=3) |
| V09 | A–Z | ALGORITMIA | 20 A consecutive | ALGORITMIAALGORITMIA |
| V10 | 0123456789 | 39 | 7890 | 0729 |
| V11 | 01 | 10 | 0101 | 1111 |
| V12 | CBA | BA | CAB | BBA |
| V13 | AÈ😀 | È😀 | AÈ😀 | ÈAA |
| V14 | AB + SP | SP+B | A SP B | SP A A (tre simboli, spazio iniziale) |
| V15 | A–Z | SOLE | CIAO LF MONDO | UWLS LF ECYHG |
| V16 | A–Z | SOLE | ciao CIAO | ciao UWLS |
| V17 | A–Z | BC | A😀A | B😀C |
| V18 | A–Z | A | XYZ | XYZ |
| V19 | A–Z | SOLE | stringa vuota | stringa vuota |
| V20 | A–Z | SOLE | A | S |

V14: alfabeto letterale "AB ", chiave " B", input "A B", risultato " AA". Verificare in chiaro e decrypt, non trim. V13 verifica davvero i punti di codice (non usare indexing UTF-16). V05: keyPosition per ogni input [0,null,1,null,0]; V06 ha stessa traccia, ma output senza estranei; V09: posizioni 0…9,0…9. Trasformare ciascun output preserve al contrario. Testare chiave invalida vuota, 257 punti di codice, simbolo non in A, surrogate isolate, spazio non in A, errori al cambio alfabeto; ripetizioni ammesse e limite 256 valido. Verificare immutabilità, nessun input mutato, operazione/policy non valide, indici fuori range. Verificare proprietà deterministiche su alfabeti e chiavi generati (anche riordinati e Unicode), round-trip preserve e drop, equivalenza a Cesare per chiave singola, ripetizioni della chiave K e K+K equivalenti come cifratura, coerenza di ogni passo e mapping con Tabula Recta.

### 10.2 UI nuova ed esistente

Estendere tests/browser-ui.harness.js sfruttando iframe /deploy/, fixture sintetiche, sonde errori e risorse; adattare runner solo ove necessario (no npm). Non alterare gli attesi Cesare per aggirare errori.
- Avvio, nav, ARIA, focus, ritorno all'ultima sottoscheda, indipendenza stato fra Cesare/Vigenère/LSB, anche in resize o caricamento PNG asincrono. Verificare analysecreated e dialog UTF-8/RGBA/guida, assenza di ID duplicati.
- Default V01; edit di chiave, preset, ordine, keyword non valida, recupero, drop; input multilinea, vuoto e limite; copia reale/fallback, round-trip e cambio modo senza sovrascrivere. Chiave può contenere lettera ripetuta e può essere più lunga del messaggio.
- Allineamento: V05/V06/V09/V13, spazio dentro/fuori A, Unicode e posizioni oltre 80 e 100, reset selezione, status estranei. Click su riga/disco entra in esempio e ritorno al testo non cambia output o posizione salvata.
- Tavola canonica: con A–Z, riga S=18 colonna C=2 cella U=20 in cifratura e decifratura; test wrap, click, selezione riga non presente nella chiave, carattere chiave duplicato; N=2,21,26,36,37,256; accesso ultimo indice e niente DOM quadratico su N grande.
- Dischi: verificare geometria e segno con S=18 in entrambi i versi (C→U, U→C); abbinamento per slot e chiavi ripetute, cambi rapidi, wrap, reduce motion, sospensione su cambio tab. Per ALGORITMIA verificare 10 posizioni totali, A in 1 e 10, I in 6 e 9 separati; test due periodi su 20 A; cambiare modalità disco senza perdere stato e passare a N ampio/m=256 con finestra limitata. Nessun disco “attivo” su estranei. Nessun cambio keyword da esplorazione. Riuso non rompe il drag e snap originale di Cesare.
- Verificare a 375px, 1200px, zoom 200% e tastiera; nessun overflow globale, nomi accessibili, testo leggibile, scroll dei contenitori locali, assenza errori console e risorse esterne. Verificare performance e numero di nodi; cambio pannello durante animazione.
- Ripetere tutti i test LSB: pixel RGB/RGBA grezzi, alfa=0, upload/export, offset, piani, maschere, estrazione, missioni, esploratori, ai-playground con mock e benchmark esistenti. Non modificare core.js, png-codec.js, vendor o dataset per implementare Vigenère.

### 10.3 Comandi

```sh
node tests/core.test.js
node tests/crypto-core.test.js
node tests/vigenere-core.test.js  # nuovo da V2
node tests/png-codec.test.js
node tests/functiongemma.test.mjs
node tests/browser-ui.test.js
node tests/fixtures/browser-smoke.js
```

Chrome/Chromium con BROWSER configurabile, Firefox per smoke, ImageMagick convert per codec; server statico loopback e nessun pacchetto npm. Registrare baseline/finale, versione, esiti, tempi e limitazioni. Non dichiarare test verdi se non eseguiti. QA manuale con server Python locale, apertura file:// ove disponibile, mouse/touch, tastiera e dispositivo fisico/screen reader se disponibili; indicare emulazione e prove mancanti.

## 11. Criteri di accettazione

- [ ] V-AC01 — Steganografia e Cesare invariati, nav primaria e sottoschede accessibili, stato indipendente preservato.
- [ ] V-AC02 — Alfabeto A–Z default, preset esistenti e personalizzati validi; chiave testuale con duplicati ammessi, controlli Unicode coerenti.
- [ ] V-AC03 — Cifrare e decifrare live, risultati V01–V20, proprietà round-trip e caso Cesare singolo verificati, policy estranei non avanza chiave.
- [ ] V-AC04 — Allineamento corretto, contatori, formula, posizione nel messaggio/periodo/alfabeto distinti; traccia di tutti i caratteri anche con paginazione.
- [ ] V-AC05 — Tavola N×N canonica, riga/colonna/cella corrette in entrambe le direzioni, esplorazione indipendente e fallback ampio accessibile.
- [ ] V-AC06 — Disco dinamico unico con rotazione automatica corretta al cambio di posizione della chiave; wrap/snap/verso e reduce motion.
- [ ] V-AC07 — Vista dischi multipli obbligatoria, uno per posizione (non per simbolo distinto), 10 posizioni con ALGORITMIA, attivazione ciclica e vista navigabile su chiavi lunghe. Non modifica chiave implicitamente.
- [ ] V-AC08 — Output, traccia, tavola, chip e dischi sincronizzati sulla stessa sorgente di stato; invalidità/estranei senza indicazioni false.
- [ ] V-AC09 — Copia, inversione esplicita e reset locali, output non stantio, nessuna perdita silenziosa.
- [ ] V-AC10 — UI italiana, responsive, contrasto, tastiera, touch, motion e alternative testuali; no overflow globale.
- [ ] V-AC11 — Niente dipendenze/rete/backend/telemetria/persistenza; prestazioni misurate e grandi N/m/L gestiti senza esplosione DOM.
- [ ] V-AC12 — Suite preesistenti e nuove superate, QA attestata e limiti dichiarati, guida/documenti aggiornati. Diff circoscritto alla funzionalità approvata; rilascio solo su autorizzazione.

## 12. Documentazione e sviluppi successivi

Aggiornare guide.html (indice e nuova sezione con esempio, spazio non consumante, Tabula Recta, decifratura, modalità dischi, chiave singola), README, specifica tecnica e guida didattica; conservare tutte le istruzioni Cesare/LSB. Changelog con novità, limiti e versione concordata (proposta 1.1.0); aggiornare title/description, JSON-LD, versioni asset solo quando approvato. Nessuna nuova pagina pubblica necessaria. Preservare MIT e autore.

Attività didattiche suggerite:
1. Cifrare un testo con D e confrontare Cesare 3; spiegare equivalenza.
2. Cifrare 20 A con ALGORITMIA, alternare i dischi, osservare duplicati e periodicità.
3. Scrivere messaggio con spazi e decifrarlo; confrontare un alfabeto che include lo spazio.
4. Usare Tabula Recta per decifrare un simbolo; verificare il risultato con il disco.

Backlog separato: banco di crittoanalisi (periodicità, Kasiski e indice di coincidenza), collegamento LSB, ulteriori algoritmi; eventuale editing esplicito dello slot chiave dal disco; tutor IA con contract dedicato. Non dichiarare il tutor collegato automaticamente al banco. Non introdurre funzionalità non approvate.

Consegnare rapporto docs/milestones/STEGANOLAB_CRITTOGRAFIA_VIGENERE_REPORT.md con commit/branch, elenco file, screenshot desktop/mobile sintetici, test reali e checklist V-AC01–V-AC12. Non pubblicare il codice fino al via libera.

---

**Prompt di avvio per Codex:** leggi integralmente questa specifica e AGENTS.md, verifica il repository e il laboratorio Cesare effettivo, esegui l'audit V0 e presenta il piano V1–V8 con file, rischi, approccio di riuso, wireframe e test. Attendi autorizzazione prima di modificare il codice. Preserva ogni funzionalità esistente, implementa entrambe le modalità dei dischi e non effettuare push/deploy senza autorizzazione separata.
