# SteganoLab — Laboratorio di crittografia: cifrario di Cesare

**Specifica operativa per Codex** · 18 dicembre 2026  
**Repository:** [slm1977/steganolab](https://github.com/slm1977/steganolab)  
**Baseline ispezionata:** branch `main`, commit [9e139aa9eac27b0246f1d1997e5d65003e0c267d](https://github.com/slm1977/steganolab/commit/9e139aa9eac27b0246f1d1997e5d65003e0c267d), v0.7.0.  
**Destinazione proposta nel repository:** `docs/milestones/STEGANOLAB_CRITTOGRAFIA_CESARE_TASK.md`.  
**Stato:** specifica da approvare; nessuna implementazione effettuata. Versione candidata della futura release: 0.8.0, da confermare.

## Indice

1. [Obiettivi e perimetro](#1-obiettivi-e-perimetro)
2. [Analisi della baseline](#2-analisi-della-baseline)
3. [Mandato operativo per Codex](#3-mandato-operativo-per-codex)
4. [Architettura e integrazione](#4-architettura-e-integrazione)
5. [Contratto del motore crittografico](#5-contratto-del-motore-crittografico)
6. [Interfaccia del laboratorio](#6-interfaccia-del-laboratorio)
7. [Disco cifrante interattivo](#7-disco-cifrante-interattivo)
8. [Esplorazione passo per passo](#8-esplorazione-passo-per-passo)
9. [Accessibilità e prestazioni](#9-accessibilità-e-prestazioni)
10. [Milestone e gate](#10-milestone-e-gate)
11. [Piano di test](#11-piano-di-test)
12. [Criteri di accettazione](#12-criteri-di-accettazione)
13. [Documentazione e rilascio](#13-documentazione-e-rilascio)
14. [Evoluzioni successive](#14-evoluzioni-successive)

## 1. Obiettivi e perimetro

Estendere SteganoLab, oggi laboratorio di steganografia e steganalisi, con una nuova area **Crittografia**, senza perdere nulla dell'esperienza già disponibile. Il primo algoritmo sarà il cifrario di Cesare generalizzato a un alfabeto arbitrario ordinato.

Destinatari: studenti di liceo, anche senza competenze di programmazione; il docente deve poter mostrare il laboratorio in classe, mentre gli studenti devono poterlo esplorare autonomamente.

Al termine delle attività l'alunno dovrebbe saper:
- distinguere testo in chiaro, testo cifrato, alfabeto, chiave e algoritmo;
- spiegare la sostituzione mediante uno spostamento ciclico, il modulo e il ritorno a inizio alfabeto;
- cifrare e decifrare anche con alfabeti diversi da A–Z;
- comprendere il ruolo dell'ordine dei simboli e la differenza tra codice Unicode, posizione nell'alfabeto e byte UTF-8;
- riconoscere che la crittografia nasconde il contenuto, mentre la steganografia mira a nascondere l'esistenza del messaggio; Cesare è un cifrario storico non sicuro per comunicazioni reali.

**Prima release obbligatoria:** navigazione, motore puro, alfabeti predefiniti e personalizzati, chiave modificabile, cifratura/decifratura in diretta, tabella di sostituzione, disco interattivo realmente ruotabile e sincronizzato, ispezione dei simboli e formula, guida e test.

**Non richiesto nella prima release:** Vigenère, sostituzione arbitraria, RSA, crittoanalisi automatica, trasferimento automatico verso/da LSB, strumenti IA nuovi, modifica del dataset FunctionGemma. Le estensioni della sezione 14 vanno autorizzate separatamente. Non mostrare tab o pulsanti fittizi per algoritmi non ancora implementati.

Principi: elaborazione locale, nessun account, nessuna nuova dipendenza esterna, nessuna telemetria, nessun invio o persistenza dei messaggi; non utilizzare dati personali o riservati in esercizi e test.

## 2. Analisi della baseline

L'ispezione del repository remoto è stata effettuata in sola lettura. Non è stato eseguito il codice né si sono eseguiti i test in questa fase. La baseline dovrà essere ricontrollata sul clone locale prima di lavorare.

| Elemento attuale | Evidenza e implicazione |
|---|---|
| `AGENTS.md` | Richiede UI italiana, HTML/CSS/JS statici senza nuove dipendenze/rete, motore deterministico testabile con Node, preservazione RGB, test core e verifica manuale browser. |
| `index.html` | Pagina principale v0.7.0. La toolbar contiene un tablist con `tab-encoder` e `tab-analysis`, collegati ai due `main#encoder` e `main#analysis`. All'avvio è attiva Steganalizzare, con missione iniziale. Esistono collegamenti alla guida, Credits e dialog UTF-8/RGBA. Script classici locali con query di revisione. |
| `app.js` | Controllore DOM, inizializzazione e stato condiviso LSB; `tabs = [tab-analysis, tab-encoder]` e `panels = [analysis, encoder]`; `switchTab(index)` aggiorna hidden/ARIA e richiama `render()`. Frecce implementate tramite `1-i`, quindi inadatte all'aggiunta ingenua di una terza tab. `analysecreated` invoca `switchTab(0)`. Avvio termina con `drawRGB(); $('load').click()`. |
| `app.js`: elaborazione | `render()` aggiorna canvas, controlli, zoom, matrice XOR e anteprime. Usa dimensioni dei pannelli: evitare rendering geometrico inutilmente quando i pannelli LSB sono nascosti. `original`, `suspect`, `generatedPair`, `bits`, `selected`, zoom, maschere, parametri e modalità missione/manuale non devono essere toccati dal laboratorio di Cesare. |
| `core.js` | Motore deterministico `Stegano`, utilizzato da browser e Node, con posizioni, encode/extract, offset, piani di bit, XOR e differenze. Tenerlo dedicato alla steganografia. |
| `png-codec.js`, `vendor/pako-2.1.0.min.js` | Acquisizione/esportazione PNG RGB/RGBA a 8 bit; integrità dei byte grezzi, inclusi RGB sotto A=0. Canvas soltanto anteprima. Nessuna modifica necessaria. |
| `style.css` | Tema scuro (#101923, #1b2937), titoli/accenti turchesi (#8ee5da), focus giallo (#ffd166), responsive e regole generiche `main`, `section:nth-child(2)`, `[hidden]`. Le nuove regole devono essere circoscritte per evitare regressioni. |
| `guide.html`, `README.md`, `docs/TECHNICAL_SPECIFICATION.md`, `docs/TEACHING_GUIDE.md`, `CHANGELOG.md` | Documentano uso e architettura attuali. Oggi il protocollo LSB non prevede cifratura né autenticazione: conservare tale affermazione riferita specificamente al protocollo LSB. |
| `agent/`, `ai-knowledge.html`, `ai-playground.html`, `ai-functiongemma.mjs`, `ai-training/` | Tutor e playground IA separati dalla UI principale. Non aggiungere tool, chiamate o retraining e non far credere al tutor che veda lo stato del banco. Il playground ha il proprio runtime e non deve diventare prerequisito della crittografia. |
| `tests/core.test.js`, `tests/png-codec.test.js`, `tests/browser-ui.test.js`, `tests/browser-ui.harness.js`, `tests/fixtures/browser-smoke.js`, `tests/functiongemma.test.mjs` | Suite esistente senza npm. Harness Chrome headless con iframe sotto /deploy/, fixture sintetiche, sonde errori e download, verifica URL relative e layout a 375 px. Estendere senza eliminare o indebolire gli scenari esistenti. |
| Distribuzione | Sito statico su Netlify e GitHub Pages; README prevede anche apertura locale di index.html (galleria di esempio richiede server statico). Non introdurre bundler, server applicativo, CDN, percorsi assoluti o routing server-side. |

Riferimenti sorgente: [index.html](https://github.com/slm1977/steganolab/blob/9e139aa9eac27b0246f1d1997e5d65003e0c267d/index.html), [app.js](https://github.com/slm1977/steganolab/blob/9e139aa9eac27b0246f1d1997e5d65003e0c267d/app.js), [style.css](https://github.com/slm1977/steganolab/blob/9e139aa9eac27b0246f1d1997e5d65003e0c267d/style.css), [harness](https://github.com/slm1977/steganolab/blob/9e139aa9eac27b0246f1d1997e5d65003e0c267d/tests/browser-ui.harness.js), [AGENTS.md](https://github.com/slm1977/steganolab/blob/9e139aa9eac27b0246f1d1997e5d65003e0c267d/AGENTS.md).

## 3. Mandato operativo per Codex

1. Leggere AGENTS.md, questa specifica e documenti citati; verificare branch corrente, HEAD, `git status --short`, release, eventuali modifiche non committate e istruzioni più recenti. Non scartare modifiche dell'utente.
2. Ricostruire il flusso effettivo della navigazione, dei dialog, degli eventi, delle anteprime e dei test. Identificare tutte le dipendenze dall'indice delle schede, le regole CSS globali e i render chiamati durante resize.
3. Eseguire i test di baseline della sezione 11 quando disponibili e registrare ambiente, esito e problemi preesistenti. Verificare che il percorso di sviluppo non introduca dipendenze.
4. **Prima di modificare il codice**, presentare a Stefano un piano con elenco dei file, eventuali scostamenti motivati dalla specifica, wireframe, rischi, strategia dei test, milestones e decisioni da confermare. Attendere autorizzazione esplicita.
5. Dopo l'approvazione, lavorare per milestone, preferibilmente su branch dedicato (proposta: `feature/cryptography-caesar`), preservando il lavoro in corso. Alla fine di ogni milestone riportare modifiche, test effettivamente eseguiti, problemi, immagini/screenshot dove utili, criteri raggiunti. Fermarsi davanti a regressioni o deviazioni sostanziali.
6. Nessun push, merge, pubblicazione o attivazione di deploy senza autorizzazione esplicita. Non cambiare versioni, indicizzazione o agenti IA anticipatamente.

## 4. Architettura e integrazione

### 4.1 Navigazione

Introdurre una navigazione primaria a due laboratori:

- **Steganografia** → sottoschede Steganografare / Steganalizzare, mantenendo identificatori, ordine visivo, funzioni e scheda iniziale attuali.
- **Crittografia** → sottosezione Cifrario di Cesare.

Il primo caricamento resta Steganalizzare con missione iniziale come oggi. Cambiare laboratorio non deve ricaricare la pagina, rieseguire la missione né azzerare immagini, bit raccolti, annotazioni, maschere salvate, testo, parametri, zoom o risultato generato. Tornando a Steganografia ripristinare l'ultima sua sottoscheda. Lo stesso vale per il testo/la chiave/l'alfabeto di Cesare durante la sessione. Il refresh completo conserva la semantica attuale e inizializza Cesare ai valori di default.

Preferire pulsanti primari nativi con stato `aria-pressed` e sottoschede LSB con il tablist esistente, evitando due tablist annidati con stati incoerenti. Mostrare una sola area di lavoro; mantenere `aria-selected`, `tabindex`, `aria-controls`, `aria-labelledby` e hidden coerenti. I controlli condivisi UTF-8, RGBA, guida e Credits restano accessibili. Non sostituire i dialog esistenti.

Usare identificatori semantici per il cambio di laboratorio e, ove necessario, per le sottoschede. Conservare il comportamento di `analysecreated`: apre Steganalizzare nel laboratorio Steganografia con reperto generato e focus coerente. Non aggiungere Cesare alle tuple a due elementi senza rivedere la logica `1-i`. Richiamare il rendering/ricalcolo geometrico LSB quando riappare; non introdurre reset o nuove letture dai canvas. Auditare resize mentre LSB è nascosto; preservare l'autoFit e lo zoom manuale.

### 4.2 Struttura dei file (proposta da adattare al repository)

| File | Intervento |
|---|---|
| `index.html` | Aggiungere navigazione primaria, pannello `#cryptography`, markup semantico Cesare e script locali. Mantenere pannelli/ID LSB e dialog separati. |
| `app.js` | Modifica limitata a bridge di navigazione e gestione visibilità/render; nessuna riscrittura dell'encoder/analisi. |
| `crypto-core.js` (nuovo) | Motore puro, privo di DOM, compatibile con browser classico e Node via export analogo a core.js (namespace distinto, es. `SteganoCrypto`). |
| `crypto-ui.js` (nuovo) | Stato Cesare, eventi limitati al pannello, aggiornamenti output, tabella, navigatore passaggi, disco. Chiusura/IIFE per evitare collisioni con `$`, `mode`, `tabs`, `render` e altre variabili globali. |
| `crypto.css` (nuovo; alternativa: blocco scoped in style.css) | Layout e interazioni isolati sotto `#cryptography` e classe specifica per la navigazione primaria. Azzerare localmente gli effetti delle regole generiche relative alle section. |
| `tests/crypto-core.test.js` (nuovo) | Test deterministici del motore con Node, senza dipendenze. |
| `tests/browser-ui.harness.js`, eventualmente runner | Scenari Cesare e navigazione integrata, mantenendo tutti i controlli preesistenti. |
| Guide e changelog | Aggiornamento a funzionalità completate; vedi §13. |

Ordine script: preservare Pako → PNG codec → core → app; caricare crypto-core prima di crypto-ui; definire un unico bridge con init esplicito, non modificare l'ordine di avvio LSB senza motivo. Preferire script classici per non rompere l'apertura file://; non usare fetch per caricare preset o algoritmo. Nessun package.json, npm, React, framework, backend o dipendenza runtime nuova. Per il disco usare SVG nativo generato da DOM (visualizzazione vettoriale geometrica, nessuna immagine esterna).

### 4.3 Stato e flusso dati

Stato locale del laboratorio: `alphabetRaw`, `keyRaw`, `operation` (encrypt/decrypt), `inputText`, `outsidePolicy` (preserve/drop), `selectedPosition`, eventuale `selectedMappingIndex` per esplorare la tabella/disco senza alterare il messaggio. Stati derivati non duplicati: alfabeto validato, N, chiave normalizzata, shift applicato, mapping, output, traccia selezionata. Una sola funzione di aggiornamento coordina tutte le viste; nessun valore cifrato calcolato indipendentemente da SVG e tabella.

Alfabeto/chiave/testo → validazione → motore → risultato + mapping + dettaglio → DOM. Gli eventi di disco, stepper, slider e tastiera aggiornano la stessa sorgente di stato. Nessuna persistenza in storage, query string o URL; nessuna esportazione automatica.

## 5. Contratto del motore crittografico

### 5.1 Alfabeto

Un alfabeto è una sequenza **ordinata** di N simboli distinti, indici da 0 a N−1. Preset:

| Preset | Sequenza | N |
|---|---|---:|
| Latino internazionale (default) | ABCDEFGHIJKLMNOPQRSTUVWXYZ | 26 |
| Italiano | ABCDEFGHILMNOPQRSTUVZ | 21 |
| Numerico | 0123456789 | 10 |
| Binario | 01 | 2 |
| Alfanumerico | ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 | 36 |
| Personalizzato | Sequenza digitata/incollata dallo studente | variabile |

Limite iniziale proposto: 2–256 **punti di codice Unicode**, non byte e non unità UTF-16. Usare `Array.from`/iterazione per code point. Accettare, ad esempio, lettere accentate precomposte, cifre, punteggiatura, simboli e emoji a punto di codice singolo. Rifiutare code unit surrogate isolate e caratteri di controllo (C0/C1) nell'alfabeto. Spazio U+0020 ammesso come simbolo esplicito, identificato visivamente come «SP» oppure ␣; non eseguire trim, deduplicazione, maiuscolizzazione o NFC automatici. Altri simboli non stampabili/formattazione Unicode devono essere identificabili almeno con codice U+XXXX nel tooltip/descrizione; evitare caratteri bidirezionali invisibili nell'alfabeto (rifiutarli con errore esplicito).

Il confronto è case-sensitive ed esatto. Con il preset A–Z una lettera minuscola non è cifrata; l'UI lo spiega e offre un pulsante facoltativo **Converti testo in maiuscolo** che modifica il testo solo su richiesta (e segnala che l'originale non viene ricostruito). Non interpretare automaticamente una grafia composta, emoji con ZWJ o cluster come simbolo singolo: mostrare chiaramente il limite del modello a punti di codice. Nessuna normalizzazione nascosta.

Duplicati: errore con indicazione dei simboli ripetuti (es. A all'indice 0 e 3), senza correzioni silenziose. Preset, Ripristina A–Z, Inverti e Mescola (Fisher-Yates, non crittografico) agiscono su alfabeti validi; il mescolamento cambia l'ordine e quindi le trasformazioni. Non utilizzare sorting automatico. Gli alfabeti con N > 36 restano operativi con tabella scorrevole e fallback del disco (§7).

### 5.2 Chiave

Intero con segno, rappresentabile esattamente da JavaScript (`Number.isSafeInteger`). UI accetta sintassi decimale `^[+-]?\d+$`, senza valori vuoti, decimali, esponenziali, Infinity o NaN. Eventuali spazi esterni alla chiave possono essere rimossi in modo esplicito nel parser; definire e testare la stessa regola. Default 3.

Per N valido, la chiave effettiva è:

```
mod(x,N) = ((x % N) + N) % N
k = mod(chiave, N)
s = k       in cifratura
s = -k      in decifratura
j = mod(i + s, N)
```

Dove i è l'indice del simbolo in ingresso e j quello in uscita. Normalizzare prima della somma per evitare perdita di precisione con interi molto grandi. Non usare il resto negativo JS direttamente come indice. Chiavi negative, 0, N e multipli di N sono ammesse. Mostrare sia valore digitato sia chiave effettiva e direzione. La chiave 0 equivalenti (multipli di N) produce sostituzione identica.

### 5.3 Trasformazione e caratteri esterni

Per ogni code point del messaggio, trovare l'indice tramite Map (costruita una volta), non ricerche ripetute lineari. Se appartiene all'alfabeto, sostituire col simbolo all'indice j. Altrimenti:
- **Mantieni invariati** (default), conserva esattamente spazi, punteggiatura, minuscole, accenti non presenti, tab/newline del messaggio.
- **Scarta caratteri estranei** (opzionale), segnala conteggio e che l'operazione non è reversibile rispetto al testo originale.

Uno spazio appartenente all'alfabeto viene invece cifrato come ogni altro simbolo. La selezione della modalità opposta non cambia automaticamente il segno della chiave digitata: la decifratura applica la formula inversa. La proprietà fondamentale con policy preserve è `decrypt(encrypt(m,a,k),a,k) === m` per testo Unicode ben formato, stesso alfabeto ordinato e stessa chiave. Non usare il codec PNG/UTF-8 come motore del cifrario.

### 5.4 API indicativa, non codice da copiare senza analisi

```js
SteganoCrypto.DEFAULT_ALPHABET
SteganoCrypto.PRESETS
SteganoCrypto.validateAlphabet(raw) // -> {symbols, size}; errore strutturato
SteganoCrypto.normalizeKey(key, size) // -> intero in [0,size-1]
SteganoCrypto.createCaesar({alphabet, key, operation, outsidePolicy})
// -> contesto immutabile con mapping e funzioni transform/inspect
context.transform(text) // -> {output, total, mapped, preserved, dropped}
context.inspect(symbol) // -> {input, inIndex, shift, rawIndex, outIndex, output, status}
context.mapping // -> array di coppie {input, inIndex, output, outIndex}
```

Le funzioni sono pure; nessuna dipendenza da browser, eventi, timer, dati globali mutabili. Errori programmatici espliciti per parametri non validi. `inspect` per simboli estranei restituisce indici null e status preserved/dropped; non inventare un indice. `transform` produce l'intero output senza troncarlo; non materializzare migliaia di nodi UI o tracce dettagliate se basta la posizione selezionata. La UI traduce gli errori in italiano, senza stack trace.

## 6. Interfaccia del laboratorio

Stile coerente con SteganoLab: fondo scuro, turchese per accenti, giallo per focus e selezione, due colori contrastanti per ingresso e uscita, ma non affidare la comprensione soltanto al colore. Usare testi reali, nessuna grafica ornamentale o didascalia ridondante.

### 6.1 Layout orientativo desktop

```text
SteganoLab
[ Steganografia ] [ Crittografia ]         [UTF-8] [RGBA] [Guida] [Credits]
                   Cifrario di Cesare
┌─────────────────────────────────────────────────────────────────────┐
│ Configurazione                              [Ripristina laboratorio] │
│ Alfabeto latino ▼   [ABC...XYZ________________]    N = 26            │
│ [Ripristina A-Z] [Inverti] [Mescola]                                   │
│ Chiave [-] [ 3 ] [+]   ─────●────────   effettiva: 3 (mod 26)         │
│ [Cifrare ●] [Decifrare]  [Mantieni caratteri estranei ✓]               │
└─────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────┬──────────────────────────────────┐
│ Messaggio in chiaro              │ Messaggio cifrato                │
│ CIAO MONDO                       │ FLDR PRQGR                       │
│ [Svuota] [Esempio]                │ [Copia] [Usa come ingresso →]    │
└──────────────────────────────────┴──────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────────┐
│ Tabella di sostituzione · indici 0 ... N−1                            │
│ Ingresso: A B C ... X Y Z                                             │
│ Uscita:   D E F ... A B C                                             │
└─────────────────────────────────────────────────────────────────────┘
┌─────────────────────────────┬───────────────────────────────────────┐
│ Disco cifrante              │ Esplora la trasformazione              │
│ Due anelli + centro chiave  │ C → F · indici 2 → 5                   │
│ Trascina l'anello interno   │ (2 + 3) mod 26 = 5                    │
│ [−1] [+1]                   │ [◀ Precedente] 1/10 [Successivo ▶]     │
└─────────────────────────────┴───────────────────────────────────────┘
[▸ Come funziona l'algoritmo]
```

Mobile: impilare card nella stessa sequenza; tabella scorrevole internamente; disco e selettori raggiungibili senza scroll orizzontale globale. Al primo accesso: alfabeto latino, chiave 3, modalità Cifrare, input `CIAO MONDO`, output `FLDR PRQGR`, primo carattere selezionato. Configurazione visibile senza dialog obbligatori.

### 6.2 Controlli e comportamento

| ID | Requisito |
|---|---|
| UI-01 | Preset alfabeto con editor di testo sempre modificabile; quando diverge da un preset, mostra Personalizzato. Conteggio N aggiornato in diretta. |
| UI-02 | Chiave testuale/numerica, stepper −/+ e slider 0…N−1. Se si digita 29 (N=26), mostra 29 e k=3; il primo movimento dello slider o del disco imposta esplicitamente la chiave al nuovo k normalizzato. Stepper incrementa/decrementa il valore digitato se sicuro; ai limiti non causare overflow. |
| UI-03 | Due modalità esplicite: Cifrare / Decifrare. Il cambio modalità mantiene input, alfabeto e chiave; scambia solo direzione e label. Non sovrascrivere messaggi quando si cambia modo. |
| UI-04 | Input multilinea editabile, output multilinea readonly/copiatile, mantenere newline e spazi; dimensione proposta massima 16.384 code point per testo, con errore non distruttivo oltre soglia (nessun troncamento silenzioso); mostra conteggio e simboli esterni. |
| UI-05 | Aggiornamento automatico dopo input, preset, modalità, policy, chiave o rotazione; nessun tasto «Esegui» necessario. Il bottone Copia usa Clipboard API se disponibile, con fallback selezione manuale e messaggio reale se clipboard negata. |
| UI-06 | «Usa risultato come ingresso e inverti modalità»: azione esplicita e atomica che copia output in input e cambia modalità, mantenendo chiave, alfabeto e policy. Con preserve il round trip restituisce il testo originale. Se drop ha scartato simboli, avvisare prima del trasferimento che non sono recuperabili. |
| UI-07 | «Svuota» azzera soltanto testo; «Carica esempio» ripristina esplicitamente il caso CIAO MONDO con alfabeto latino/k=3/modalità cifratura/preserve (chiedere conferma se sostituisce un testo modificato); reset laboratorio agisce esclusivamente sullo stato Cesare, con conferma se si perde testo non vuoto modificato. |
| UI-08 | Alfabeto/chiave/input non validi: errori in prossimità del controllo, output e mapping non disponibili (non presentare un risultato precedente come corrente), disco e copia/trasferimento disabilitati. Conservare l'input per la correzione. Testo vuoto è valido: output vuoto, navigatore disabilitato, mapping disponibile. |

Tabella: riga degli indici reali 0…N−1; riga Ingresso; riga Uscita calcolata dall'operazione corrente. Simboli in monospace e dimensioni leggibili, con evidenziazione della coppia selezionata. Titoli e descrizione indicano chiaramente Cifratura/Decifratura. Celle cliccabili/focusabili permettono esplorazione indipendente del mapping: se si seleziona un simbolo effettivamente presente nel messaggio, si può saltare alla sua prima occorrenza; se assente, mostrare il calcolo come esempio fuori dal testo senza falsare il contatore del navigatore. Prevedere un modo esplicito di tornare al carattere del messaggio.

## 7. Disco cifrante interattivo

### 7.1 Geometria e semantica

Due anelli concentrici, N settori angolari uguali di ampiezza Δ = 360/N gradi. Ingresso sull'anello esterno fisso, indice zero in alto, indici crescenti in senso orario. Uscita sull'anello interno: disposizione base identica all'alfabeto, con rotazione applicata secondo l'operazione. Definire `s = k` per cifratura e `s = -k` per decifratura. Se gli angoli positivi sono orari, l'anello interno ruota di **−s × Δ**: il simbolo di indice j = mod(i+s,N) risulta allineato al settore esterno i. Ciò evita l'errore di segno comune nel disco di Cesare.

Esempio con A–Z e k=3: cifratura C→F, X→A; decifratura F→C, A→X. Evidenziare le due lettere sullo stesso raggio, con frecce o delimitatori e legenda. Al centro: k effettiva, direzione e coppia selezionata. In decifratura l'utente vede l'esterno etichettato «Cifrato (ingresso)» e l'interno «In chiaro (uscita)»; non raddoppiare l'inversione del segno.

### 7.2 Drag reale, snap e sincronizzazione

- SVG responsive con viewBox fisso e geometria (centro/raggi/angoli) calcolata da N. Simboli leggibili e contrastati; orientare i glifi in modo da restare leggibili anche nella metà inferiore.
- Pointer Events sull'anello interno; drag con mouse, penna e touch. Durante pointerdown misurare angolo rispetto al centro SVG (convertire le coordinate schermo via inverse CTM o equivalente corretto per scaling). Conservare pointerId, angolo precedente e rotazione iniziale; catturare il puntatore. Ignorare click vicino al centro senza angolo attendibile.
- Durante pointermove sommare delta angolari piccoli con unwrap tra −180° e +180° per attraversare ore 12/soglia angolare senza salti. Permettere rotazione fluida durante il drag con chiave discreta aggiornata ai multipli di Δ; al rilascio snap alla posizione valida. Mai lasciare fermo il disco con lettere incoerenti rispetto all'output.
- Rotazione interna r produce k = mod(round(−r/Δ),N) in cifratura, k = mod(round(r/Δ),N) in decifratura. Aggiornare chiave, slider, mapping, formula e testo alla quantizzazione, non ad ogni grado.
- Definire pointerup/pointercancel/lostpointercapture e cambio alfabeto durante drag: terminare o annullare in modo deterministico, rimuovere stato e rispettare l'ultimo k valido. Niente listener globali invasivi, niente interferenza con canvas esistenti. Distinguere tap (selezione coppia) e drag (rotazione).
- Click/tap sui settori seleziona una coppia (non modifica k); i settori sono raggiungibili anche tramite selettore equivalente a tastiera. Usare i pulsanti −1/+1 e lo slider come alternativa completa al drag. Il disco resta sincronizzato anche modificando direttamente i campi.
- Animazione breve (proposta 120–180 ms) per variazioni discrete, senza giri superflui al wrap; nessuna animazione con prefers-reduced-motion. Durante drag seguire il puntatore senza transizione ritardata. Se la rotazione visuale è continua tra snap, mostrare chiaramente che l'allineamento definitivo è quello discreto oppure mantenere le coppie evidenziate unicamente sul settore quantizzato; nessuna ambiguità al rilascio.

### 7.3 Alfabeti ampi e casi speciali

Per N da 2 a 36 visualizzare sempre i settori e le etichette (se mobile e glifi lunghi, dimensionare in base allo spazio e privilegiare il dettaglio della coppia). Per N da 37 a 256 evitare testo sovrapposto: rappresentazione radiale semplificata con tacche, coppia selezionata ingrandita e tabella lineare scorrevole; il drag e lo slider continuano a funzionare. Mostrare nota «Alfabeto ampio: dettagli nella tabella». In modalità non valida nessuna divisione per zero. Spazio/char particolari: glifo visibile o etichetta U+XXXX. Unicode bidirezionale va isolato nella visualizzazione; l'ordine del mapping deve restare quello degli indici.

## 8. Esplorazione passo per passo

Il navigatore mostra l'indice del carattere nel messaggio (1-based per la UI), il simbolo, l'indice nell'alfabeto (0-based), chiave e calcolo, risultato e stato; distinguere questi due tipi di posizione. Controlli precedente/successivo, selezione del carattere nella sequenza e campo posizione per raggiungere anche caratteri oltre i primi 100 mostrati. Finestra di token limitata/paginata (es. 80) che segue la posizione attiva senza troncare l'output. Aggiornare evidenziazione tabella/disco, mantenere focus stabile.

Esempio cifratura (A–Z, k=3):

| Ing. | i | i+k | mod 26 | Usc. |
|---|---:|---:|---:|---|
| C | 2 | 5 | 5 | F |
| X | 23 | 26 | 0 | A |
| Y | 24 | 27 | 1 | B |
| Z | 25 | 28 | 2 | C |

Esempio decifratura A→X: i=0, 0−3=−3, mod 26=23. Formula aggiornata in tempo reale con segno corretto, spiegazione dello spostamento ciclico. Per caratteri esterni: «Non appartiene all'alfabeto: mantenuto invariato/scartato», senza finti calcoli. Per input vuoto nessun passaggio.

Se l'utente seleziona la coppia da tabella/disco in modalità esplorazione indipendente, mostrare formula e indicare «Esempio dal mapping», non «carattere n/m» se il simbolo non appartiene al testo. Alla modifica del messaggio o dell'alfabeto rendere valida la selezione (clamp/reset deterministico); non lasciare riferimenti obsoleti.

La sezione collassabile «Come funziona l'algoritmo» contiene formule C=(P+k) mod N e P=(C−k) mod N, esempio numerico con wrap, spiegazione della chiave equivalente, dell'alfabeto ordinato e della scarsa sicurezza. Non servono librerie LaTeX: HTML semantico e testo/formule con indici.

## 9. Accessibilità e prestazioni

- UI italiana, controlli nativi con label, title solo come informazione complementare, focus evidente, nessuna azione solo su hover o colore. Tutti i controlli attivi utilizzabili da tastiera; frecce delle schede non sottratte a textarea/slider/disco/canvas. Non intrappolare focus nei pannelli nascosti.
- Testare zoom browser 200%, 375 px e desktop 1200 px, proiettore/aula. Leggibilità anche per studenti ipovedenti: caratteri scalabili, contrasto almeno 4,5:1 per testo normale e 3:1 per controlli/indicatori, alternative testuali al disco. Selettori touch sufficientemente grandi (obiettivo 44 px). No scroll orizzontale a livello pagina, eccetto contenitori di tabella dedicati.
- Stato errori accessibile (aria-invalid, aria-describedby e regioni live misurate); evitare che screen reader annunci l'intero messaggio ad ogni tasto. SVG con titolo/descrizione e ruolo coerente; alternativa equivalente tramite controlli HTML. Rispetto prefers-reduced-motion.
- Input sempre inserito tramite textContent/value/createElement, mai come HTML o selettori/interpolazioni non sicuri. Non usare eval, Function o script dinamici. Non includere contenuti utenti in log, analytics o URL.
- Complessità di trasformazione O(N+L); limitare DOM a N coppie più una finestra di caratteri. Coalescere eventi ad alta frequenza (requestAnimationFrame) e aggiornare testo solo quando k varia. Obiettivo di risposta percepita immediata; misurare con N=256 e L=16.384, riportando browser e hardware (target: aggiornamento stabile entro 100 ms mediani su macchina di sviluppo, misurato su almeno 20 variazioni dopo warm-up; non un benchmark assoluto). Nessuna richiesta di rete per la crittografia e nessuna dipendenza dal caricamento delle immagini o del modello IA.

## 10. Milestone e gate

| Milestone | Attività | Gate di uscita |
|---|---|---|
| M0 — Analisi | Rilettura baseline, test esistenti, piano approvato. | Nessun cambiamento applicativo prima dell'approvazione. |
| M1 — Navigazione | Primaria a due laboratori; preservare sottoschede e stato LSB. Pannello Cesare con contenitore; no UI incompleta sulla release pubblica. | Avvio storico, ritorni, focus, `analysecreated`, resize, dialog, test regressione. |
| M2 — Motore | Contratto §5, preset/validazione/modulo/mapping/inspect; unit test. | Tutti i vettori e proprietà di round trip superati; core PNG intatto. |
| M3 — Banco | Form configurazione, editor, modalità, input/output, copia, trasferimento inverso, stati errori, mapping. | Aggiornamento live, operazioni esplicite e reversibilità; test UI. |
| M4 — Disco | Geometria SVG, drag/touch/snap, wrap, selezione, tastiera, fallback N grande. | Allineamento matematico e sincronizzazione dimostrati in entrambi i versi. |
| M5 — Esplorazione | Analisi passo passo, formule, mapping e selezione sincronizzati; guida concettuale. | Test selezione, estranei, assenti, input lungo e cambio alfabeto. |
| M6 — Hardening | A11y, responsive, performance, non regressione completa, manual QA. | Criteri §12 raggiunti oppure blocchi esplicitati; niente release con regressioni. |
| M7 — Documentazione | Guida, README, changelog, doc tecniche/didattiche, versione concordata. | Doc fedeli a ciò che funziona. Presentare riepilogo e attendere decisione di pubblicazione. |

M1–M7 costituiscono l'MVP; non rilasciare una milestone parziale sul sito pubblico senza approvazione. Crittoanalisi e bridge LSB rimangono backlog.

## 11. Piano di test

### 11.1 Test unitari nuovi (vettori minimi)

Usare assert di Node, stile già presente nel repo. Tutti gli esempi con preserve salvo diversa indicazione. Tabella da verificare insieme al mapping e alla traccia.

| ID | Alfabeto | Input | Chiave / modo | Atteso |
|---|---|---|---|---|
| T01 | A–Z | CIAO MONDO | 3 / cif. | FLDR PRQGR |
| T02 | A–Z | FLDR PRQGR | 3 / dec. | CIAO MONDO |
| T03 | A–Z | XYZ | 3 / cif. | ABC |
| T04 | A–Z | ABC | 3 / dec. | XYZ |
| T05 | A–Z | ABC | −1 / cif. | ZAB |
| T06 | A–Z | CIAO | 29 / cif. | FLDR (k=3) |
| T07 | A–Z | ABC | 0, 26, −52 / cif. | ABC |
| T08 | A–Z | aA! | 1 / cif. | aB! |
| T09 | A–Z | aA! | 1 / cif. drop | B; scartati 2 |
| T10 | 0123456789 | 789 | 3 / cif. | 012 |
| T11 | 01 | 0101 | 1 / cif. | 1010 |
| T12 | CBA | CAB | 1 / cif. | BCA |
| T13 | AÈ😀 | AÈ😀 | 1 / cif. | È😀A |
| T14 | AB␣ (spazio reale) | A B | 1 / cif. | BA␣ (spazio finale reale) |
| T15 | italiano (21) | UVZ | 1 / cif. | VZA |
| T16 | A–Z | stringa vuota | 3 / cif. | stringa vuota |
| T17 | A–Z | A, newline, Z | 1 / cif. | B, newline, A |
| T18 | ABC | ABC | Number.MAX_SAFE_INTEGER / cif. | BCA (k=1) |
| T19 | ABC | ABC | −Number.MAX_SAFE_INTEGER / cif. | CAB (k=2) |
| T20 | A–Z | Èé😀 | 3 / cif. | Èé😀 |

T12 dimostra ordine non alfabetico. T14 mostra che lo spazio può appartenere all'alfabeto; ␣ è notazione visiva, non il testo da inserire. T18–T19 verificano normalizzazione prima di somma. Controllare anche invalidità: alfabeto vuoto, 1 simbolo, duplicati anche emoji, 257 simboli, controlli, surrogate isolate, chiave vuota/decimale/esponenziale/NaN/Infinity/fuori safe range, operation/policy non previste. Validare input UI e argomenti motore separatamente. Verificare che un alfabeto di 256 sia accettato, senza duplicati. Testare mapping permutazione, identità k=0, equivalenza k e k+qN nei limiti esatti, coerenza di inspect con output, indice esatto e status estranei. Testare round-trip su alfabeti e chiavi generati deterministicamente, messaggi con simboli esterni e whitespace; drop recupera soltanto la sottosequenza dei simboli appartenenti all'alfabeto. Non asserire round-trip dopo riordinamento dell'alfabeto.

### 11.2 Test UI automatici (estendere harness)

- Avvio missione iniziale storico e risorse relative; visibilità esclusiva dei laboratori, ARIA, focus, ritorno all'ultima sottoscheda.
- Nuova area operativa senza PNG caricato; default CIAO MONDO → FLDR PRQGR. Modificare testo, preset, ordine, chiave positiva/negativa/grande, policy, modalità; verificare aggiornamento live e contatori.
- Input malformati e recupero; nessun output stantio; testo vuoto e limite; copiabile solo quando valido; clipboard negata mostra fallback veritiero; nessun errore console.
- Round-trip con bottone «Usa risultato come ingresso»; cambio modalità semplice non muta input. Nessuna sovrascrittura involontaria con preset.
- Tabella e disco corrispondono a T01–T05: in particolare X→A (cif.) e A→X (dec.). Controllare geometria: posizione angolare della coppia entro tolleranza dopo snap. Simulare pointerdown/move/up, attraversamento seam, cancel e perdita capture, cambio N; quando l'ambiente headless non consente eventi pointer autentici, testare funzione geometrica separata e coprire drag reale in QA manuale. Testare pulsanti e frecce/slider per equivalente accessibile.
- N=2, 21, 26, 36, 37, 256; glifi Unicode, spazi, stringhe come markup trattate letteralmente; no overflow pagina a 375 px. Test navigatore con posizione oltre 100 e selezione da tabella per simbolo assente nel messaggio.
- Sessione integrata: impostare missione/reperti/zoom/bit raccolti, passare a Cesare, modificare parametri, tornare, confrontare valori e risultato; poi aprire encoder e verificare testo, parametri, maschere salvate e reperto generato. Conservare lo stato anche cambiando dimensione viewport in Crittografia. `analysecreated` deve aprire correttamente analisi. Testare dialog UTF-8/RGBA e guida.
- Verificare URL relativi degli script/CSS nuovi sotto /deploy/, assenza di richieste esterne e di errori console nella UI principale; preservare mock runtime già presente per AI Playground. Non considerare il download del modello IA un prerequisito di Cesare.

### 11.3 Suite esistenti e comandi di verifica

Eseguire al M0 e prima del gate finale secondo dipendenze disponibili:

```sh
node tests/core.test.js
node tests/png-codec.test.js
node tests/functiongemma.test.mjs
node tests/browser-ui.test.js
node tests/fixtures/browser-smoke.js
# nuovo test, da M2:
node tests/crypto-core.test.js
# browser alternativo, se necessario:
BROWSER=/usr/bin/chromium node tests/browser-ui.test.js
```

Il test codec richiede ImageMagick convert; la suite UI Chrome/Chromium; smoke codec Firefox. Non introdurre npm, non aggirare test con skip o modifiche agli attesi, non dichiarare riuscite prove non eseguite. Registrare risultati baseline e finali, versioni e blocchi. Le suite IA/dataset separate non vanno modificate; se toccate per ragioni autorizzate eseguire anche i loro test documentati.

### 11.4 QA manuale

Avviare dalla root `python3 -m http.server 8000 --bind 127.0.0.1`, visitare localhost; verificare anche apertura diretta file:// dove supportata. Provare drag reale mouse/touch, snap, attraversamento settore zero, cambio modalità durante interazioni, riduzione motion, tastiera e zoom 200%. Controllare screenshot desktop/mobile/proiettore.

Ripetere missioni, upload RGB/RGBA, ispezione pixel anche sotto alfa=0, canali/bit, zoom/pan, offset, composizione testo/maschere, undo/redo, export PNG e reload/esatta estrazione UTF-8. Controllare funzionamento degli esploratori e guida. Nessuna modifica di dati PNG dovuta a Cesare o alla navigazione.

## 12. Criteri di accettazione

- [ ] AC01 — Avvio e modalità LSB preesistenti invariati; accesso e ritorno tra i laboratori senza perdita di stato durante la sessione; caricamento, maschere, analisi, export PNG e tutor/playground non regrediscono.
- [ ] AC02 — Crittografia accessibile senza immagini e senza rete; preset latino A–Z e chiave 3 funzionanti al primo ingresso. Preset e alfabeti ordinati personalizzati validati, limiti ed errori espliciti.
- [ ] AC03 — Cifrare/decifrare in diretta con chiavi 0, negative e maggiori di N; T01–T20, casi invalidi e proprietà superati; nessuna trasformazione implicita del testo.
- [ ] AC04 — Output, mapping, formula, disco e selezione derivano dallo stesso motore; niente output obsoleto o discrepanze geometriche.
- [ ] AC05 — Disco realmente ruotabile, snap, wrap senza salti, supporto mouse/touch e alternativa completa da tastiera; coppie corrette in cifratura e decifratura, anche ai bordi e con N non standard.
- [ ] AC06 — Passo per passo con posizioni distinte, formula concreta e caso estranei; accesso a tutto il testo; tabella/disco esplorabili anche per simboli assenti.
- [ ] AC07 — Copia veritiera, inversione su richiesta, fuori-alfabeto preserve predefinito e drop esplicitamente irreversibile.
- [ ] AC08 — UI coerente, accessibile, responsive a 375 px e zoom 200%; prove manuali effettuate o limiti documentati e risolti prima della pubblicazione.
- [ ] AC09 — Nessuna dipendenza, backend, richiesta esterna, persistenza o telemetria nuova; nessun leak di dati nei log e rendering sicuro.
- [ ] AC10 — Suite nuove ed esistenti eseguite con esiti e ambiente documentati; nessuna regressione nota. Se un test non è eseguibile, riportarlo e chiedere approvazione prima di considerare la release pronta.
- [ ] AC11 — Guida, changelog e documentazione coerenti; limiti Unicode e del cifrario chiariti; nessuna falsa affermazione sulla visibilità dello stato da parte degli agenti IA.
- [ ] AC12 — Diff finale limitato al perimetro approvato; versione e pubblicazione autorizzate da Stefano.

## 13. Documentazione e rilascio

Aggiornare al termine `guide.html` con indice e nuovo capitolo Crittografia, procedura di prova, alfabeti, chiavi negative/equivalenti, disco, aritmetica modulare, policy estranei ed esempio di decifratura. Non rimuovere le spiegazioni delle missioni o del codec. Mantenere links relativi e verificare la guida con harness.

Aggiornare README, docs/TECHNICAL_SPECIFICATION.md e docs/TEACHING_GUIDE.md: architettura statica, algoritmo e limiti, test nuovi, due microattività didattiche (1: individuare la chiave di una coppia nota; 2: cambiare ordine alfabeto e spiegare l'effetto sul risultato). Nel changelog elencare nuove funzioni, esclusioni e non regressioni. Aggiornare metadati title/description, JSON-LD, numero di release e query di cache degli asset interessati solo insieme alla versione concordata; evitare modifiche non necessarie a workflow, robots, sitemap e indicizzazione (nessuna nuova pagina pubblica prevista). Conservare autore e MIT.

Il tutor IA, se aggiornato solo nella documentazione descrittiva previa approvazione, deve spiegare l'algoritmo ma non affermare di conoscere testo, chiave o input dello studente. Nessun nuovo tool FunctionGemma nel perimetro. Produrre report finale con branch/commit, elenco file, demo e screenshot, comandi effettivi/esiti, limitazioni, checklist AC01–AC12. Non pubblicare senza via libera.

## 14. Evoluzioni successive

**M8 (separata) — Crittoanalizzare:** messaggio cifrato e alfabeto noto, chiave sconosciuta. Tentativo manuale, enumerazione di tutte le N chiavi (inclusa 0), confronto risultati; selezione da parte dello studente. Per A–Z la chiave effettiva ha solo 26 valori. Istogrammi teorici/empirici, confronto frequenze dell'italiano soltanto con dataset documentato e alfabeto compatibile; ranking probabilistico non garantito, in particolare su messaggi brevi. Non anticipare questa UI nell'MVP. Esempio verificabile: FLDR PRQGR, chiave 3 → CIAO MONDO.

**M9 (separata) — Collegamento steganografia/crittografia:** «Invia all'encoder» trasferisce esclusivamente il testo cifrato al campo esistente `#message`, dopo eventuale conferma sostituzione e previa apertura della scheda encoder. Ricalcola capacità tramite TextEncoder UTF-8; non esegue automaticamente generazione, non aggira lock immagine o conflitti con maschere, non inserisce chiave/alfabeto nel protocollo (rimane senza header). «Invia a Crittografia» dall'estrazione è consentito soltanto dopo decodifica UTF-8 valida: usare un risultato strutturato di decode, non il testo di errore/anteprima indicativa di `#decoded`. Chiedere prima di sovrascrivere input; impostare decifratura ma lasciare all'utente chiave e alfabeto. Nessuna modifica automatica di reperti e nessun metadato aggiunto. Prevedere test round-trip Cesare → LSB → estrazione → Cesare con RGB/RGBA e Unicode.

**M10 (separata) — Altri algoritmi e tutor:** Vigenère, sostituzione, RSA didattico; estendere architettura per algoritmi con contratti specifici, non forzare l'interfaccia Cesare su algoritmi diversi. Aggiornare eventualmente agent knowledge e tool IA con un contract e test propri. Distinguere sempre cifrari didattici dalle tecniche moderne.

---

**Istruzione di avvio per Codex:** leggi integralmente questa specifica e AGENTS.md, verifica la baseline del clone e confrontala con l'analisi. Predisponi piano M0–M7 con elenco file, rischi e test; proponi eventuali correzioni. Non modificare il codice applicativo prima che Stefano approvi il piano. Non effettuare push, merge o deploy senza autorizzazione separata.
