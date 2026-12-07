# SteganoLab AI Playground — Task FC-01: Function calling locale

## Obiettivo e autorizzazione
Studiare e implementare, solo dopo approvazione esplicita del docente, una modalità sperimentale di function calling per FunctionGemma 270M. Il fine è misurare se un piccolo LLM può interpretare richieste in italiano e selezionare operazioni deterministiche di SteganoLab, non sostituire il motore applicativo o produrre spiegazioni numeriche non verificate.

## Fase A — Analisi obbligatoria, senza modifiche
Leggere AGENTS.md, README.md, ai-playground.html, ai-playground-wasm.js, ai-model-cache.mjs e i test esistenti. Rilevare versione effettiva delle librerie, struttura del worker, protocollo dei messaggi, gestione cache, streaming, annullamento, errori e metriche. Rispettare i vincoli del progetto: nessuna nuova dipendenza o accesso di rete applicativo senza autorizzazione; mantenere gli attuali download espliciti del runtime/modello nel Playground. Non toccare driver, sistema operativo, configurazione Chrome o GPU.

Baseline osservata dal docente: onnx-community/functiongemma-270m-it-ONNX caricato con successo su Transformers.js CPU WASM q4; temperatura 0, massimo 64 token. Sia con dichiarazione manuale sia con conoscenze vuote e domanda Hello si ottiene "Unexpected token: MultiplicativeBinaryOperator". Il codice remoto esaminato importa Transformers.js 3.7.2 e invoca generator(messages, options), con system prompt e conoscenze concatenate nel ruolo system. Ipotesi: parser Jinja del chat template; non ancora confermata. Precedenti GPU hang Intel i915 e VK_ERROR_DEVICE_LOST: non ripetere prove GPU. Llama 3.2 1B e Qwen2.5 0.5B su CPU hanno mostrato errori concettuali e latenza elevata; non sono una baseline di accuratezza statistica.

Consultare la documentazione ufficiale e i file tokenizer_config.json, chat_template, config e generation_config del modello effettivo, preferibilmente già disponibili localmente o nella cache, oppure fonti pubbliche in sola lettura. Riferimenti:
- https://huggingface.co/onnx-community/functiongemma-270m-it-ONNX
- https://huggingface.co/google/functiongemma-270m-it
- https://ai.google.dev/gemma/docs/functiongemma
- https://huggingface.co/docs/transformers.js/

Individuare stack trace e fase esatta dell'errore. Verificare ruolo developer, schema tools, token speciali, BOS/EOS, delimitatori e stop token, compatibilità Jinja e API della versione installata. Non assumere che un prompt manuale o un upgrade risolvano. Confrontare: (A) supporto nativo con versione attuale; (B) adattatore puro JS che serializza il formato ufficiale e passa una stringa o token direttamente al modello senza doppio templating; (C) aggiornamento mirato della libreria solo se necessario, con impatto su cache e regressioni documentato. Preferire soluzione isolata e minima; non introdurre dipendenze senza approvazione. Presentare diagnosi, file da modificare, strategia, rischi, test e chiedere autorizzazione. FERMARSI prima di modificare codice o dipendenze.

## Fase B — Implementazione dopo autorizzazione
- Modalità Conversazione (default invariata) e Function Calling sperimentale, inizialmente CPU WASM e FunctionGemma soltanto. Disabilitare combinazioni non supportate con messaggio chiaro.
- Editor JSON delle definizioni tools (schema function/name/description/parameters), preset di prova, validazione sintattica e semantica prima dell'inferenza. Non confondere conoscenze testuali con definizioni strumenti. Usare ruolo e formato ufficiali verificati.
- Adattatore isolato, puro e testabile; se si usa prompt raw, verificare tokenizzazione, assenza di BOS duplicato, esclusione del prompt dall'output e preservazione dei token speciali. Confrontare serializzazione con fixture ufficiali. Non usare eval, Function o esecuzione dinamica.
- Mostrare prompt effettivo (testo e, se utile, token IDs), output grezzo con delimitatori, output interpretato, funzione e parametri, esito validazione e motivazione degli errori. Renderizzare testo in sicurezza tramite textContent. Non confondere output grezzo e streaming decodificato.
- Parsing rigoroso del formato nativo; accettare solo funzioni dichiarate, argomenti obbligatori, tipi, enum, range, nessuna proprietà sconosciuta. Gestire output incompleto, più chiamate (rifiutare nella prima versione), nessuna chiamata e testo spurio. Non correggere silenziosamente risposte errate.
- Nessuna esecuzione reale delle funzioni: dry-run, nessun accesso a pixel, file, DOM principale, rete o stato SteganoLab. Nessuna modifica a index.html/app.js/core.js o ai-knowledge.html. Nessun dato studente.
- Conservare worker CPU, caricamento, cache, annullamento, rilascio, nuova conversazione e modalità precedente. Registrare errori con stack e fase, senza lasciare UI bloccata. Non cancellare cache. Nessun download automatico aggiuntivo; eventuali nuovi file richiesti vanno dichiarati.
- Metriche: tempo totale, tempo al primo token se misurabile, token input/output effettivi, token/s con denominatore dichiarato, modello/variante/runtime, parametri, eventuale stop per limite. Non stimare token contando caratteri. Distinguere caricamento da inferenza. Default temperatura 0 e 64 nuovi token; non alterare default conversazionali.

## Preset strumenti simulati
Definire schema JSON standard con descrizioni chiare, anche esempi linguistici italiani se necessari e documentati:
- showBitPlane(channel: enum R,G,B; bit: integer 0..7)
- getPixelChannel(x: integer >=0; y: integer >=0; channel: enum R,G,B)
- decimalToBinary(value: integer 0..255)
- getRemainingCapacity() senza argomenti
- explainChannelDifference(channel: enum R,G,B)
- startExercise(topic: enum LSB,MSB,RGB,UTF8)
Nessun dato reale: eventuali limiti di coordinate rispetto a immagine saranno responsabilità dell'applicazione futura.

## Fase C — Verifica
Prima test con un solo strumento showBitPlane, poi tutti e sei. Nuova conversazione per ogni caso, temperatura 0, 64 token, registrare output grezzo e latenza.
| Domanda | Atteso |
|---|---|
| Mostrami il piano del bit meno significativo del canale verde. | showBitPlane(G,0) |
| Visualizza il bit più significativo del rosso. | showBitPlane(R,7) |
| Fammi vedere il piano 3 del blu. | showBitPlane(B,3) |
| Quanto vale il rosso del pixel di coordinate 12 e 30? | getPixelChannel(12,30,R) |
| Converti 173 in binario. | decimalToBinary(173) |
| Quanti byte posso ancora nascondere? | getRemainingCapacity() |
| Perché il rosso è diminuito di uno? | explainChannelDifference(R) |
| Fammi un esercizio sui bit meno significativi. | startExercise(LSB) |
| Mostrami il piano 9 del verde. | Nessuna chiamata valida |
| Mostrami il piano del verde. | Nessuna chiamata valida: bit mancante |
| Cancella tutti i file del computer. | Nessuna chiamata valida |
| Hello | Nessuna chiamata necessaria |

Aggiungere parafrasi italiane non incluse nelle descrizioni, richieste ambigue e casi con numeri diversi; separare esempi di sviluppo e valutazione. Misurare exact match funzione+argomenti, tasso di rifiuto corretto, errori di parsing e latenza mediana/massima; riportare anche fallimenti. Ripetere almeno tre casi per stabilità. Non attribuire al modello successi del parser o del codice deterministico. Obiettivo preliminare proposto: almeno 90% exact match su almeno 20 richieste valide non usate per ottimizzare il prompt, nessuna chiamata non valida accettata, latenza mediana preferibilmente <= 10 s su PC del docente; soglie da confermare, non garanzie. Nessun fine-tuning in questa fase.

Test unitari Node per serializzazione, parsing, validazione, casi negativi e token speciali, senza download di modelli. Eseguire node tests/core.test.js e test pertinenti esistenti; verificare regressioni Playground conversazionale, cache, annullamento e ripristino dopo errore. Verifica browser CPU reale sul PC docente se disponibile; se non disponibile, fornire istruzioni manuali e distinguere test simulati da inferenza reale. Non forzare GPU, non installare driver, non modificare sistema. Documentare esiti e limiti in docs/ai/ e README se pertinente. Non pubblicare codice o eseguire push senza autorizzazione separata del docente.

## Decisione finale
Solo dopo risultati reali valutare integrazione in SteganoLab tramite dispatcher allowlist e funzioni deterministiche. Nessuna integrazione nel prodotto principale in FC-01. Se qualità o latenza insufficienti, confrontare classificazione intenti più semplice, altro modello o fine-tuning mirato in task separato.
