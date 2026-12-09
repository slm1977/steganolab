# Function Calling nel Playground

## Prova su CPU (WASM)

1. Apri `ai-playground.html` dal server locale. Per riusare i file in cache, usa lo stesso indirizzo e profilo browser del caricamento precedente.
2. Scegli **Transformers.js · CPU (WASM)**, inserisci l’ID `onnx-community/functiongemma-270m-it-ONNX` e premi **Carica modello**. La variante è `q4`. Il caricamento usa la cache del browser e, per i file mancanti, i download espliciti del Playground.
3. Scegli **Function Calling (sperimentale)** e premi **Preset showBitPlane**. Con temperatura `0` e massimo `64` nuovi token, prova «Mostrami il piano del bit meno significativo del canale verde». La chiamata attesa è `showBitPlane` con `channel: "G"` e `bit: 0`.
4. Controlla **Prompt effettivo**, **Output grezzo**, **Output interpretato** e le metriche. **Nuova prova** azzera gli esiti e lascia disponibili l’editor e la domanda. Ogni invio usa un turno indipendente.
5. Prova anche «Mostrami il piano 9 del verde» e «Hello». Registra l’esito effettivo, anche se il modello propone una funzione inattesa. Prova **Interrompi** durante una generazione e poi ricarica il modello dallo stesso indirizzo. Nel **Model Manager**, controlla che i file risultino disponibili dopo lo stop e il rilascio dalla memoria.

Il risultato valido è una chiamata simulata con argomenti verificati. La modalità opera nel Playground separato e usa soltanto domanda e definizioni degli strumenti del singolo turno.

## Schema e formato

L’editor accetta un array di oggetti `type: "function"` con `function.name`, `function.description` e `function.parameters`. I nomi usano lettere ASCII, cifre e underscore, con una lettera o un underscore iniziale. I parametri sono un oggetto piatto. Le proprietà possono essere `string`, `integer`, `number` o `boolean`, ciascuna con descrizione. Sono supportati `required`, `enum` di stringhe e limiti numerici inclusivi `minimum` e `maximum`. Le chiamate con proprietà aggiuntive sono rifiutate. I preset descrivono anche i limiti nel testo, perché il template ONNX omette i limiti numerici nella dichiarazione di argomenti scalari. Array, oggetti annidati e keyword JSON Schema fuori dal sottoinsieme sono respinti con un errore di validazione.

L’adattatore usa il turno `developer` e serializza le dichiarazioni secondo il formato FunctionGemma, con `<escape>` per i valori testuali e un prefisso `model` per iniziare la risposta. Il worker esegue il modello già caricato con Transformers.js `3.7.2`, passando i tensori del prompt direttamente a `model.generate`. Controlla BOS, limite della finestra di contesto, ID dei marcatori e lista degli stop. Il token `49` chiude una chiamata. Gli stop del modello sono `1` (fine sequenza), `50` (inizio della risposta dello strumento) e `106` (fine turno). L’app mostra l’intera porzione generata, compreso l’eventuale stop. Il parser verifica al massimo una chiamata completa e distingue anche testo senza chiamata, chiamata incompleta e output rifiutato. [Formato Google](https://gemma.ai/models/functiongemma/formatting/) · [Configurazione ONNX](https://huggingface.co/onnx-community/functiongemma-270m-it-ONNX/blob/main/generation_config.json)

Il numero di token include gli ID di controllo e, in uscita, l’eventuale stop. Il tempo al primo token va dall’ingresso nel percorso sperimentale del worker al primo ID generato. Il tasso usa come denominatore il tempo da quello stesso ingresso alla fine di `model.generate`, quindi include preparazione del prompt e prefill. Il tempo totale del worker include anche decodifica e validazione della risposta. Il caricamento ha una misura a parte nel registro eventi.

## Verifiche di Fase B

Le [fixture di serializzazione](../../tests/fixtures/functiongemma-prompts.json) sono state generate con Python Jinja2 3.1.2 a partire da `tokenizer_config.json` dell’export ONNX. La fixture riporta sorgente e SHA-256. Per riprodurle, carica `chat_template` in `Environment(trim_blocks=True, lstrip_blocks=True)` e renderizza con i messaggi `developer` e `user`, le definizioni `tools`, `bos_token` e `add_generation_prompt=True`. Il test Node confronta l’intero prompt, inclusi spazi e a capo, con i valori salvati. Python serve solo per rigenerare il riferimento.

La verifica puntuale in Chrome con il bundle 3.7.2 e il tokenizer ONNX reale ha confermato il singolo BOS e la decodifica esatta di una risposta simulata di 19 token, incluso lo stop `50`. La suite Chrome usa il Web Worker e il Cache Storage del browser con un runtime sostitutivo offline. Verifica conversazione, separazione dei flussi, rifiuto di input, stack degli errori, recupero, interruzione, rilascio e operazioni del Model Manager su file sintetici.

La suite Chrome passa 14 scenari su 25, inclusi entrambi gli scenari del Playground. Gli undici fallimenti del laboratorio e della guida si riproducono anche su `HEAD` di partenza. La verifica puntuale in Chrome ha coperto anche caricamento, download, ricarica e ispezione dei pixel PNG RGB e RGBA sintetici. Passano i test del core, del codec PNG con ImageMagick, lo smoke test Firefox e gli otto test FunctionGemma per fixture, schema, output e token.

L’inferenza reale con i pesi ONNX `q4`, l’accuratezza in italiano e la latenza sul PC docente restano da misurare con il protocollo della [Fase C](FUNCTION_CALLING_TASK.md#fase-c--verifica).
