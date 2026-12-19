# SteganoLab — Rapporto di implementazione Vigenère 1.1.0

Data 19 dicembre 2026  
Branch `feature/cryptography-vigenere`  
HEAD di riferimento del diff `608bae4adaa7603622b12e56cf937248a3c0fe13` (1.0.0, specifica Vigenère aggiunta alla baseline applicativa 778a728).  
Versione 1.1.0 concordata da Stefano. Implementazione nel working tree locale.

## Milestone

| Gate | Esito |
|---|---|
| V0 | Audit, baseline 37/37, piano e versione approvati. |
| V1 | Sottoschede, lifecycle e riuso geometrico; 38/38 scenari UI. |
| V2 | Motore, validazione keyword, mapping e traccia; V01–V20, proprietà e test Cesare superati. |
| V3 | Configurazione, trasformazione live, copia, inversione, preset e policy; 40/40. |
| V4 | Allineamento, posizioni, traccia e selezione indipendente; 41/41. |
| V5 | Tavola canonica e finestre per alfabeti ampi; 43/43. |
| V6 | Disco dinamico e dischi multipli per posizione, rotazione condivisa, snap e wrap; 45/45. |
| V7 | Accessibilità, prestazioni, prove browser e non regressione; 47/47. |
| V8 | Documentazione e metadati/revisioni degli asset 1.1.0, rapporto, screenshot e verifica finale. |

## File

- `index.html`, `app.js` — sottoschede crittografiche, markup Vigenère e bridge degli eventi di ciclo vita.
- `crypto-core.js` — validazione keyword, motore e traccia Vigenère, mapping e tavola, riuso della modularità di Cesare.
- `crypto-shared-ui.js`, `crypto-ui.js` — componenti comuni Unicode, geometria e rotazione SVG, copia, navigazione interna e drag Cesare.
- `vigenere-ui.js`, `crypto.css` — stato, form, allineamento, tavola, ispezione e dischi.
- `tests/vigenere-core.test.js`, `tests/browser-ui.harness.js` — vettori, proprietà e regressioni integrate, misure prestazionali.
- `guide.html`, `README.md`, `docs/TECHNICAL_SPECIFICATION.md`, `docs/TEACHING_GUIDE.md`, `CHANGELOG.md` — guida e documentazione 1.1.0.
- Questo rapporto e screenshot sintetici.

I file `core.js`, `png-codec.js`, il vendor Pako e i componenti tutor, IA e dataset sono invariati. La modifica resta nell’ambito concordato.

## Test effettivi

Ambiente Linux x86-64, Intel Core i7-6700HQ 2,60 GHz, 8 CPU logiche, Node 22.17.0, Chrome 158.0.8127.107, Firefox Snap 161.0, ImageMagick 6.9.11-60, Python 3.10.12.

| Comando | Baseline V0 | Finale |
|---|---|---|
| `node tests/core.test.js` | Superato | Superato |
| `node tests/crypto-core.test.js` | Superato | Superato |
| `node tests/vigenere-core.test.js` | Assente | V01–V20, invalidità, traccia, immutabilità e proprietà superati |
| `node tests/png-codec.test.js` | Superato | Superato, 65.536 coppie valore/alfa |
| `node tests/functiongemma.test.mjs` | 8/8 | 8/8 |
| `node tests/browser-ui.test.js` | 37/37 | 47/47 |
| `node tests/fixtures/browser-smoke.js` | Superato | Superato |

Le prove browser e codec sono state eseguite con autorizzazione di esecuzione per il server locale, il profilo Firefox e ImageMagick. Nessuno skip aggiunto. Gli attesi della versione nei test sono stati aggiornati a 1.1.0; la copertura semantica dei test Cesare/LSB è stata mantenuta.

### Prestazioni

Carico N=256, m=256, L=16.384. Cinque variazioni di warm-up e 20 di misura per ciascuna modalità, dall’evento di input al frame successivo con lettura del layout. La parola chiave viene ruotata di tredici posizioni a ogni campione per esercitare anche le finestre della tavola. L’animazione ha durata visuale separata di 150 ms.

Le prime prove V7 hanno mostrato mediane di 129,55 ms con disco dinamico e 127 ms con più dischi. Sono stati riutilizzati gli elementi della tavola e dell’allineamento, semplificati gli SVG degli alfabeti ampi e contenuto il ricalcolo del layout. La finestra dei caratteri mostra 80 posizioni al massimo, 32 per alfabeti oltre 36 simboli. La tavola ampia è una finestra di massimo 16×16, con dimensioni stabili e rendering fuori viewport differito dai browser che supportano content-visibility. La vista multipla materializza al massimo otto dischi standard o due dischi con tacche per alfabeti ampi. La chiave ha fino a 256 posizioni logiche.

| Modalità | Mediana | Massimo | Nodi nel pannello | SVG visibili |
|---|---:|---:|---:|---:|
| Vigenère dinamico | 56,70 ms | 134,20 ms | 2.250 | 1 |
| Vigenère multiplo | 51,55 ms | 64,10 ms | 2.292 | 2 |

Obiettivo di mediana ≤100 ms raggiunto in entrambe le modalità nella suite finale. La misura di Cesare nella stessa suite è 52,6 ms mediani e 64,3 ms massimi (N=256, L=16.384). I massimi sono riportati come misure osservate, soggette alla variabilità del carico della macchina.

### QA browser aggiuntiva

Sessione Chrome con server loopback e profilo temporaneo, tramite DevTools Protocol (script temporaneo `node /tmp/steganolab-vigenere-qa.cjs`). Verificati:

- Esempio V01, inversione V02, copia reale tramite clipboard del browser (lettura verificata), selezione via mouse di un settore, output e chiave invariati durante l’esplorazione. Il fallback di copia è coperto dall’harness.
- Due periodi di ALGORITMIA, dieci slot, ritorno dalla posizione 10 alla posizione 1, screenshot delle pagine.
- Nomi dei controlli, pannelli nascosti e disco nell’albero di accessibilità Chrome. Tastiera della tavola e alternativa con selettori nativi.
- Mobile 375 px, tap touch emulato, movimento ridotto, scala visuale 200% e reflow equivalente a 600 CSS px con DPR 2, nessun overflow globale.
- Drag manuale Cesare, wrap e snap, mouse e touch emulato.
- Upload fixture RGB/RGBA, salvataggio reale del PNG tramite il percorso alternativo, confronto dei byte, ricaricamento, decodifica e ispezione RGB di pixel con alfa zero.
- Apertura diretta file:// con Cesare e Vigenère funzionanti; nessuna richiesta HTTP esterna osservata nella UI principale.

Il touch è emulato tramite DevTools e la scala visuale/reflow sono controllati nel browser. Hardware touch fisico, screen reader reale e selettore nativo di salvataggio del sistema operativo restano prove da effettuare prima della pubblicazione.

## Demo

Aprire `index.html` oppure servire la root su localhost. Selezionare Crittografia e Cifrario di Vigenère. Il default CIAO MONDO → UWLS ECYHG usa SOLE. Esplorare le posizioni del messaggio e la riga S, colonna C, cella U. Invertire il risultato per il round trip. Con chiave ALGORITMIA e venti A, la vista multipla permette di osservare le dieci posizioni, le lettere ripetute e la ripartenza del periodo.

[Desktop — disco dinamico](vigenere-screenshots/vigenere-desktop.png) · [Mobile](vigenere-screenshots/vigenere-mobile.png) · [Dischi multipli — posizioni 1–8](vigenere-screenshots/vigenere-multipli.png) · [Posizioni 9–10](vigenere-screenshots/vigenere-ultimi-dischi.png)

## Criteri di accettazione

| Criterio | Evidenza |
|---|---|
| V-AC01 | Navigazione e stato Cesare/Vigenère e LSB verificati; suite PNG e IA preservata. |
| V-AC02 | Preset, personalizzati, chiavi da 1–256 punti di codice, duplicati e invalidità. |
| V-AC03 | V01–V20, equivalenza Cesare per chiave singola, round trip e policy estranei. |
| V-AC04 | Allineamento, formula, posizioni, accesso oltre 100 e Unicode. |
| V-AC05 | Tavola canonica nei due versi, shift generici, slot ripetuti e ultimo indice con N=256. |
| V-AC06 | Disco automatico, geometria e verso, snap e sospensione, movimento ridotto. |
| V-AC07 | Dieci slot ALGORITMIA, duplicati, pagina e attivazione ciclica; chiave conservata. |
| V-AC08 | Unica traccia del motore e viste sincronizzate; errori ed estranei con stati espliciti. |
| V-AC09 | Copia e fallback, inversione, conferma drop, reset locale. |
| V-AC10 | Verifica automatica e browser a 1200/375 CSS px, accessibilità e scala 200%; prove fisiche sopra indicate ancora da svolgere. |
| V-AC11 | Nessuna dipendenza o persistenza nuova, misure e limiti DOM sopra riportati. |
| V-AC12 | Test e QA attestati, documentazione 1.1.0 e diff locale. Pubblicazione su autorizzazione separata. |

Non sono stati effettuati commit di implementazione, push, merge o deploy. Le funzioni di crittoanalisi e collegamento LSB, altri algoritmi e aggiornamenti del tutor restano nel backlog della specifica.
