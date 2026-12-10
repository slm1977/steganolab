# FC-02 · Report della Fase D

La pipeline è pronta per il primo avvio guidato. Il notebook di training richiama gli script della repository e la Fase C, con due avvii distinti per la baseline completa e per il run LoRA completo. Il notebook di export prepara gli stadi di merge e ONNX FP32 su CPU. Gli stessi script accettano percorsi e parametri da riga di comando su un ambiente Linux indipendente da Colab. [Procedura di primo avvio](../README.md#primo-avvio-su-google-colab)

## Consegna

| Artefatto | Contenuto |
|---|---|
| [Fine-tuning Colab](../notebooks/fine_tuning.ipynb) | Celle in italiano per sorgenti, ambiente, GPU, autenticazione, preparazione dei token, baseline, smoke, training completo, ripresa e grafico. |
| [Export Colab](../notebooks/export_onnx.ipynb) | Ambiente CPU, caricamento della selezione, recupero della revisione base, merge verificato e candidato ONNX con cache. |
| [Configurazione LoRA](../train-config.json) | Rank 16, alpha 32, dropout 0,05, learning rate `1e-4`, tre epoche, microbatch 1 e accumulo 8. Il notebook espone questi valori e il seed come campi del modulo. |
| [Profilo training](../requirements-colab.txt) e [profilo export](../requirements-export.txt) | Versioni fissate. Training con PyTorch 2.9.0, Transformers 4.57.3, PEFT 0.18.1 e Accelerate 1.12.0. Export con Optimum ONNX 0.1.0, ONNX 1.17.0 e ORT CPU 1.22.1. |
| Pacchetto Colab | Snapshot dei sorgenti e del dataset con SHA-256 per file. Permette di iniziare subito tramite upload. L’alternativa GitHub usa il commit completo della versione presente nel repository remoto. |

## Formato e protocollo

- I dati preparati vengono dal JSONL canonico di training e validation. Lo SHA-256 di ciascuno split viene confrontato con il manifest e quello del test con il lock. Il test non entra nelle feature per il training o per il validation.
- Il prompt contiene il turno developer, tutte e sei le dichiarazioni, la domanda e il prefisso model. Viene confrontato byte per byte con il runner della Fase C. In un target positivo, una sola chiamata nativa termina con il marcatore di inizio risposta strumento `50`. Nel no-call la risposta testuale termina con `106`.
- Lo script verifica il BOS unico, gli ID dei marcatori, la corrispondenza del prefisso tokenizzato, la decodifica esatta del target e i limiti del modello. Il tokenizer prepara l’intera sequenza senza troncamento. Le label di prompt e padding sono `-100`. `preview.json` mostra due esempi renderizzati, le maschere e il confronto con il Jinja Python del checkpoint.
- Il training usa Transformers `Trainer` con PEFT e un collator esplicito, così il ciclo di SFT vede le label già verificate. Le proiezioni devono esistere ed essere lineari. Sono addestrabili solo i parametri LoRA. Su CUDA la modalità auto verifica BF16 nativo e altrimenti usa FP16.
- Il run completo controlla lo smoke e la baseline originale completa sul validation. A fine epoca riutilizza il modello già allocato per il benchmark della Fase C. La selezione ordina i checkpoint per exact match, false attivazioni e loss validation, in quest’ordine. Le valutazioni con errori runtime restano nei report e non partecipano alla selezione.
- Il monitor registra loss di training e validation, tempi per aggiornamento, memoria GPU allocata e picco riservato. L’output contiene adattatori, tokenizer/configurazioni, manifest, grafico PNG e checkpoint sigillati con impronte dell’optimizer, dello scheduler e dello stato RNG. Una ripresa riusa soltanto un checkpoint compatibile.

## Verifiche svolte

| Verifica | Esito |
|---|---|
| Suite automatica | **31/31 Python**, inclusi 9 test nuovi su maschere, padding, stop, troncamento, scelta e verifica dei checkpoint e contenuti dei notebook. **5/5 JavaScript benchmark**, **8/8 FunctionGemma**, core e codec PNG superati. |
| Preparazione reale del dataset | **1.800 esempi** tokenizzati con Transformers 4.57.3 e il tokenizer ONNX di FC-01 accoppiato a una fixture locale. Sequenza massima misurata **603 token**, limite automatico **608**. Le verifiche hanno usato tutti i prompt di training e validation. |
| Parità token | **214 prompt e 5 sequenze** di validation e regressione ricontrollati tra Transformers Python 4.57.3 e Transformers.js 3.7.2 con i file FC-01. |
| Smoke LoRA reale su fixture CPU | Tre aggiornamenti con Gemma 3 testuale sintetico a un livello e sequenze brevi. **128 parametri LoRA** addestrabili, loss e gradienti finiti, adattatori aggiornati, salvati e ricaricati. La fixture usa un’architettura ridotta per un collaudo breve. |
| Inferenza sul checkpoint già in memoria | Un turno validation su fixture PEFT è passato attraverso il generatore PyTorch e il parser JS della Fase C, con stop al limite dei token. |
| Pacchetto di avvio | **39 file** verificati per SHA-256, sintassi delle celle, CLI e contratto JavaScript dopo estrazione in una directory temporanea. |
| Ripresa | Interruzione dopo il checkpoint 2 di un Trainer su fixture sintetica e ripresa fino allo step 4, con la callback di valutazione attivata una volta al termine dell’epoca. |
| Merge ed export su fixture CPU | Differenza massima tra logits adattati e consolidati **5,22 × 10⁻⁸** su due prompt. Optimum ha prodotto un grafo FP32 opset 18 con `past_key_values` e `present`, verificato dal checker ONNX. |
| Browser | **16/27** scenari superati, inclusi i quattro di Playground e benchmark. Gli 11 fallimenti coincidono con la baseline documentata in Fase C. La prova mirata in Chrome ha verificato upload, export, ricarica e pixel RGB/RGBA sintetici. |

## Limiti e punti da verificare su Colab

- La sessione reale Colab, l’accesso al checkpoint originale Google, la VRAM e la baseline sul modello originale sono da verificare al primo avvio. Il collaudo locale ha usato CPU, PyTorch 2.6.0 e le versioni fissate delle librerie Transformers/PEFT/Optimum. La combinazione CUDA PyTorch 2.9.0 è il profilo del notebook.
- Sul tokenizer FC-01 il prompt Jinja ha coinciso nei due esempi di anteprima. La risposta no-call del Jinja aggiunge una riga dopo il terminatore, mentre il target supervisionato finisce sullo stop `106` del Playground. Il tokenizer originale del checkpoint Google verrà verificato all’avvio. Il notebook mostra le differenze prima del training.
- Optimum ha emesso avvisi di tracing della cache, di alcuni indici e di possibili inizializzatori duplicati nel collaudo sintetico. La Fase F dovrà misurare la parità con il checkpoint reale, la quantizzazione q4 e il funzionamento WASM. Nessuno di questi esiti è implicato dal grafo sintetico FP32.
- I tempi e la memoria di una fixture locale non stimano il costo o la durata del run in Colab. Il notebook misura lo smoke sulla GPU assegnata e attende la scelta del docente per i passaggi completi. Drive è opzionale.

Lo SHA-256 del test congelato è `658c2cbc4960528d8f105ba0a14cfd5b753883f800abafe40bd09c1e2b8d45d2`. La Fase D si conclude con gli artefatti e le prove sintetiche. Restano da avviare il training del modello originale e la valutazione FC-02.
