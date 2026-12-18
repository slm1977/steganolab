# SteganoLab — Rapporto di implementazione del cifrario di Cesare

Data: 18 dicembre 2026  
Branch: `feature/cryptography-caesar`  
HEAD di partenza e di riferimento del diff: `957cac4a0fe34609202d3f769dabdb22e49f7e82` (0.7.0)  
Stato: implementazione locale M1–M7 completata. Stefano ha indicato 1.0.0 come versione della release, in sostituzione della candidata 0.8.0 della specifica. Modifiche nel working tree; pubblicazione da autorizzare separatamente.

## Milestone

| Gate | Risultato |
|---|---|
| M0 | Analisi, test di baseline e piano approvato. |
| M0.1 | Riallineamento approvato degli scenari UI obsoleti alla 0.7.0. 27/27 scenari superati. |
| M1 | Navigazione primaria, sottoschede LSB, stato, focus e resize. 28/28. |
| M2 | Motore puro, T01–T20, casi invalidi, immutabilità e proprietà deterministiche. |
| M3 | Configurazione, pannello live, policy, output, copia e inversione. 30/30. |
| M4 | Disco SVG interattivo, rotazione, snap, wrap e fallback. 32/32. |
| M5 | Traccia, formula, caratteri estranei e selezione da tabella/disco. 33/33. |
| M6 | Regressione completa, flusso PNG, accessibilità, prove browser e prestazioni. 36/36. |
| M7 | Guida, README, specifica tecnica, guida didattica, changelog, metadati e revisioni degli asset aggiornati alla versione 1.0.0 approvata. |

## File

- `index.html`, `app.js` — navigazione tra i laboratori, markup Cesare e sospensione del rendering LSB.
- `crypto-core.js` — validazione dell’alfabeto e della chiave, mapping, trasformazione e ispezione.
- `crypto-ui.js`, `crypto.css` — stato, form, disco, navigatore, layout e accessibilità.
- `tests/crypto-core.test.js`, `tests/browser-ui.harness.js`, `tests/browser-ui.test.js` — test del motore, regressioni integrate, misure prestazionali.
- `guide.html`, `README.md`, `docs/TECHNICAL_SPECIFICATION.md`, `docs/TEACHING_GUIDE.md`, `CHANGELOG.md` — istruzioni e documentazione.
- Questo rapporto e i due screenshot sintetici.

I motori `core.js` e `png-codec.js`, il vendor Pako e i file IA e del dataset sono invariati.

## Test

Ambiente: Linux x86-64, Intel Core i7-6700HQ 2,60 GHz, 8 CPU logiche, Node 22.17.0, Chrome 158.0.8127.107, Firefox Snap 161.0, ImageMagick 6.9.11-60, Python 3.10.12.

| Comando | Baseline iniziale | Esito finale |
|---|---|---|
| `node tests/core.test.js` | Superato | Superato |
| `node tests/png-codec.test.js` | Superato | Superato, inclusa verifica delle 65.536 coppie valore/alfa |
| `node tests/functiongemma.test.mjs` | 8/8 | 8/8 |
| `node tests/browser-ui.test.js` | 16/27; riallineato a 27/27 in M0.1 | 36/36 |
| `node tests/fixtures/browser-smoke.js` | Superato | Superato |
| `node tests/crypto-core.test.js` | Assente | T01–T20 e proprietà superati |

L’esecuzione di baseline con le restrizioni del sandbox impediva il bind del server locale, il profilo Firefox e il completamento del test ImageMagick. I comandi sono stati completati con autorizzazione di esecuzione per quelle prove. Non sono stati aggiunti skip.

Il riallineamento M0.1 ha adattato il contatore dei bit, il testo degli avvisi, il confronto dei piani misti, la generazione/il download separato, l’editor multipiano e gli esploratori alla versione effettivamente presente. Le verifiche sui byte e sui messaggi attesi sono state conservate. La soglia RGB della funzione LSB di mascheratura resta verificata dal test core; la suite UI verifica ora disegno, annulla/ripristina, export e applicazione di piani su pixel trasparenti.

### Prestazioni

N = 256, L = 16.384, cinque variazioni di warm-up e venti misure della latenza dall’evento di input al frame successivo con lettura del layout. Chrome headless, macchina sopra indicata. Mediana 39,3 ms, massimo 74,5 ms nella verifica finale della versione 1.0.0. Obiettivo di 100 ms mediani raggiunto. Le brevi animazioni del disco sono una transizione visuale indipendente dall’aggiornamento discreto del risultato.

### Verifica browser aggiuntiva

Eseguita in una sessione Chrome separata con profilo temporaneo tramite DevTools Protocol, usando un piccolo script temporaneo (`node /tmp/steganolab-caesar-qa.cjs`) e server HTTP loopback. Sono stati osservati direttamente:

- Drag mouse attraverso il settore zero, snap e corrispondenza tra chiave e risultato.
- Slider da tastiera, rispetto di prefers-reduced-motion e verifica dei nomi dei controlli, del disco e dei pannelli nascosti nell’albero di accessibilità Chrome.
- Drag touch tramite eventi del browser su viewport mobile 375 px.
- Layout desktop 1200 px, mobile 375 px e scala visuale 200% tramite DevTools e reflow equivalente (600 CSS px, DPR 2), senza scroll orizzontale globale.
- Upload delle fixture RGB e RGBA, generazione, download PNG reale tramite il percorso di salvataggio alternativo, confronto indipendente del buffer atteso, ricaricamento e decodifica UTF-8. Ispezione dei valori RGB di un pixel con alfa zero.
- Apertura diretta `file://` con l’esempio Cesare operativo. Nessuna richiesta HTTP esterna osservata nella UI principale.

Il touch è emulato tramite DevTools, la scala visuale 200% e il reflow sono verificati tramite DevTools. Le verifiche di upload/export usano il download del browser con dialog gestito via DevTools. I test su dispositivo fisico, sull'interfaccia nativa del file picker e con screen reader reale non sono stati eseguiti. Le coppie di colore rappresentative sono state controllate (testo 12,63:1, testo secondario 8,70:1, etichette del disco 6,90:1 e 6,66:1, focus 10,26:1). La verifica proiettore corrisponde alla resa desktop, senza hardware di proiezione.

## Demo

Aprire `index.html`, oppure dalla root avviare `python3 -m http.server 8000 --bind 127.0.0.1`. Selezionare Crittografia. L’esempio mostra CIAO MONDO → FLDR PRQGR. Trascinare l’anello interno e osservare la trasformazione; selezionare X nella tabella per l’esempio del ritorno a zero; usare il risultato come ingresso e invertire la modalità con k = 3 per il round trip.

[Schermata desktop](cesare-screenshots/cesare-desktop.png) · [Schermata mobile](cesare-screenshots/cesare-mobile.png)

## Criteri di accettazione

| Criterio | Stato ed evidenza |
|---|---|
| AC01 | Raggiunto nelle suite esistenti e integrate; stato della sessione e dati PNG verificati. |
| AC02 | Raggiunto; default, accesso senza immagini, preset, limiti ed errori. |
| AC03 | Raggiunto; T01–T20, casi invalidi e round trip. |
| AC04 | Raggiunto; motore condiviso e test di geometria e sincronizzazione. |
| AC05 | Raggiunto nelle prove browser mouse, touch emulato, tastiera, snap, wrap e annullamento. |
| AC06 | Raggiunto; traccia, mapping indipendente e testo lungo. |
| AC07 | Raggiunto; copia/fallback, inversione su richiesta e avviso drop. |
| AC08 | Layout e interazioni verificati via browser; prove su hardware fisico e screen reader ancora da effettuare prima della pubblicazione. |
| AC09 | Raggiunto; tutti gli asset locali e nessuna nuova dipendenza o persistenza. |
| AC10 | Raggiunto per i comandi automatici richiesti. Limiti della QA aggiuntiva riportati sopra. |
| AC11 | Documentazione aggiornata; Cesare storico, limiti Unicode e tutor separato chiariti. |
| AC12 | Diff circoscritto al perimetro approvato. Versione 1.0.0 approvata. Pubblicazione in attesa di autorizzazione separata. |

Nessun push, merge o deploy eseguito. Crittoanalisi, bridge LSB e algoritmi successivi restano nel backlog della specifica.
