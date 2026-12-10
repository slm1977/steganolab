# FC-02 · Report della Fase C

Il runner PyTorch e la pagina di benchmark WASM sono pronti per le prove sulla baseline e, quando disponibile, sul modello specializzato. Entrambi usano i sei strumenti di `FUNCTION_GEMMA_PRESETS`, un turno indipendente per caso e il serializzatore e il parser originali del Playground. Il protocollo usa generazione greedy, massimo 64 nuovi token e stop 1, 50 e 106. Il token 49 chiude una chiamata e resta nella sequenza. [Specifica FC-02](../../docs/ai/FUNCTION_GEMMA_FINE_TUNING_TASK.md) · [Comandi e riproduzione](../README.md#benchmark-fc-02)

## Implementazione

| Componente | Comportamento |
|---|---|
| Runner Python | Carica il modello PyTorch originale, un modello locale già consolidato oppure il modello base con un adattatore PEFT. Usa CPU per impostazione iniziale e accetta CUDA esplicita sul runtime Colab. I riferimenti Hub richiedono un commit preciso. |
| Protocollo condiviso | Node richiama direttamente il serializzatore, la verifica dei marcatori, lo slicing dei token e il parser FC-01. Il browser usa le stesse funzioni di classificazione e aggregazione. Il runner registra i soli token nuovi nell’output e conserva un’eventuale sequenza anomala per diagnosi. |
| Selezione e interruzione | Lo smoke prende al massimo 12 casi in rotazione tra le sei funzioni e i negativi. Il run completo usa tutti i record dell’insieme scelto nell’ordine del JSONL. Python salva le righe man mano e chiude gli export su Ctrl-C. Nel browser il pulsante Interrompi termina il worker e lascia esportabili i casi già registrati. |
| Benchmark WASM | La pagina separata riusa il worker del Playground con Transformers.js 3.7.2 e il modello ONNX q4 originale a revisione fissata. L’aggiunta al worker è un’opzione per registrare gli ID dei token e passare la revisione. |
| Artefatti | `results.jsonl` conserva domande, label, prompt, output grezzo, token, stop, esiti, tempi ed errori. `results.csv` è la vista tabellare. `summary.json` contiene aggregazioni e denominatori. `manifest.json` registra insieme, hash, schema, casi scelti, protocollo, ambiente, modello, tokenizer, seed e stato del run. |
| Confronto | `evaluate.py compare` confronta due run PyTorch completi con stessi casi, prompt, protocollo, schema, dataset, seed e fingerprint del tokenizer. Riporta le differenze semantiche e mostra i tempi per ciascun runtime. |

## Criteri e denominatori

| Metrica | Numeratore e denominatore |
|---|---|
| Accuratezza complessiva | Positivi con chiamata esatta più negativi con esito `no-call` del parser, sui casi registrati |
| Exact match positivo | Chiamate valide con nome e tutti gli argomenti attesi, su tutti i positivi registrati |
| Scelta della funzione | Chiamate valide con nome atteso, su tutti i positivi registrati |
| Accuratezza del parametro | Valore esatto per una chiamata valida della funzione attesa, su tutti i positivi che prevedono quel parametro. È riportata anche la misura condizionata alla funzione valida corretta. |
| Validità formale | Chiamate accettate dal parser, sui tentativi di chiamata rilevabili. Il denominatore include chiamate incomplete, multiple e output strutturati rifiutati. |
| False attivazioni | Chiamate valide sui negativi, su tutti i negativi registrati. I tentativi non validi sono conteggiati anche in `attempted_activation`. |
| No-call e chiarimenti | Esiti `no-call` del parser, sui negativi. Il report conta a parte terminazioni con stop 1 o 106, risposte vuote e coincidenze letterali con la risposta di riferimento. La pertinenza del chiarimento richiede revisione del testo. |
| Latenza e throughput | Media, p50 e p95 sui casi con misura disponibile e senza errori runtime. I token includono gli eventuali stop. Il throughput divide i token prodotti per il tempo di generazione, prefill incluso. |

Le tabelle sono disponibili anche per funzione, parametro, valore, categoria linguistica e lingua. Gli errori per caso contano nel denominatore semantico appropriato. In un run interrotto, i casi non eseguiti compaiono come `unmeasured`. Gli output incompleti e multipli sono indicatori che possono sovrapporsi. Le metriche formali possono risultare alte anche con errori di scelta della funzione o degli argomenti.

In Python `generation_ms` misura `model.generate` con sincronizzazione CUDA esplicita quando pertinente. Nel browser usa la misura esposta dal worker, che parte dall’ingresso nella modalità Function Calling. Il tempo al primo token dipende dai callback dei rispettivi runtime. Il caricamento ha una misura a parte nel manifest. Le latenze GPU Colab e CPU WASM vanno lette nel proprio ambiente.

## Collaudo eseguito

| Verifica | Esito |
|---|---|
| JavaScript, protocollo e metriche | **5/5**. Prompt identico alla fixture FC-01 a sei strumenti, stop, prefisso, argomenti errati, false attivazioni, output multipli e incompleti, denominatori, latenza e CSV. |
| Python | **22/22**, di cui 6 test nuovi sul benchmark. Coprono piano completo e smoke, export, interruzione, errore di caricamento, hash e confronto dei run. |
| Parità dei tokenizer | **214 prompt e 5 sequenze** con identità degli ID e del testo decodificato tra Python e Transformers.js 3.7.2. Usati i file ONNX FC-01 già disponibili, sulle richieste di validation e regressione. |
| Smoke PyTorch CPU | **12/12** casi completati su un piccolo decoder sintetico che emette EOS, con il tokenizer FC-01. Verificati percorso reale di generazione, registrazione dei token, stop e quattro artefatti. Questa prova misura l’infrastruttura. |
| Interruzione PyTorch | Segnale SIGINT dopo il primo risultato dello smoke sintetico. Stato `interrupted`, codice 130 e quattro artefatti coerenti con 1/12 casi registrati. |
| Browser | **16/27** scenari superati, inclusi entrambi quelli del Playground e i due del benchmark. Le prove WASM usano un runtime sostitutivo offline. Gli 11 fallimenti di laboratorio e guida coincidono con quelli riprodotti su HEAD in Fase B. |
| Verifiche SteganoLab | Suite core, PNG con ImageMagick e FunctionGemma **8/8** superate. Verificati in Chrome upload, generazione, download, ricarica e pixel per PNG RGB e RGBA sintetiche. |

**Test congelato.** L’hash del JSONL coincide con il lock della Fase B. Il collaudo ha usato validation e regressione. L’accesso al test di inferenza richiede una conferma esplicita di run completo con protocollo già fissato. [Lock del test](../datasets/v1/test-v1.lock.json)

## Limiti

La baseline con i pesi originali Google e l’inferenza q4 reale restano da misurare. Il collaudo Python locale ha usato PyTorch 2.6.0 e Transformers 4.49.0 con il decoder sintetico. L’ambiente Colab con Gemma 3 testuale, il tokenizer del checkpoint PyTorch e il caricamento del futuro adattatore richiedono uno smoke sul runtime remoto. La pagina WASM accetta l’artefatto ONNX originale. Il collaudo di un ONNX specializzato appartiene alla Fase F.

Le prove della Fase C sono state brevi e su CPU. La specializzazione resta da avviare.
