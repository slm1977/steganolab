# FC-02 · Dataset supervisionato per SteganoLab

La Fase B consegna il corpus sintetico, le sue sorgenti e i controlli di riproducibilità. I sei strumenti sono le definizioni di [`FUNCTION_GEMMA_PRESETS`](../ai-functiongemma.mjs). Le chiamate rappresentano richieste simulate. Il dataset richiede solo il testo della domanda e una risposta attesa interpretabile dal Playground. [Specifica FC-02](../docs/ai/FUNCTION_GEMMA_FINE_TUNING_TASK.md) · [Report della Fase B](reports/FASE_B.md)

| Percorso | Contenuto |
|---|---|
| [schemas/functiongemma-v1.json](schemas/functiongemma-v1.json) | Esportazione del contratto JavaScript con versione |
| [datasets/families/](datasets/families/) | Formulazioni sintetiche assegnate a train, validation e test |
| [datasets/config-v1.json](datasets/config-v1.json) | Seed, dimensioni, quote e limiti |
| [datasets/v1/manifest.json](datasets/v1/manifest.json) | Conteggi e SHA-256 per schema, sorgenti e file |
| [datasets/v1/test-v1.lock.json](datasets/v1/test-v1.lock.json) | Identità del test congelato |
| [datasets/regression-fc01.jsonl](datasets/regression-fc01.jsonl) | 14 richieste storiche tratte dalla specifica FC-01, dalle fixture e dalla suite browser |
| [reports/dataset-v1.json](reports/dataset-v1.json) | Distribuzioni dettagliate, audit e misure dei token |

## Riproduzione

Dalla radice del repository, con Node.js e Python 3.10 o successivo. La generazione e i controlli strutturali usano librerie standard.

```sh
node ai-training/scripts/functiongemma.mjs schema | diff -u ai-training/schemas/functiongemma-v1.json -
python3 -B -m unittest discover -s ai-training/tests -v

replica_fc02="$(mktemp -d)"
cp ai-training/datasets/v1/test-v1.lock.json "$replica_fc02/"
python3 -B ai-training/scripts/generate_dataset.py --out "$replica_fc02"
diff -r ai-training/datasets/v1 "$replica_fc02"
python3 -B ai-training/scripts/validate_dataset.py --data "$replica_fc02" --structure-only
```

Per verificare le lunghezze e gli stop reali, usa un ambiente di verifica con `tokenizers` e copia in locale `tokenizer.json` e `generation_config.json` del [riferimento ONNX FC-01](https://huggingface.co/onnx-community/functiongemma-270m-it-ONNX/tree/main). Il validatore controlla lo SHA-256 del tokenizer e gli ID degli stop. Il report registra le impronte di entrambi i file. La verifica si esegue su CPU e richiede solo questi metadati.

```sh
python3 -B ai-training/scripts/validate_dataset.py \
  --data ai-training/datasets/v1 \
  --tokenizer /percorso/tokenizer.json \
  --generation-config /percorso/generation_config.json \
  --report /tmp/fc02-audit.json
```

I campi `kind: call` e `kind: no-call` nel JSONL sono annotazioni. Lo script Node verifica il **target nativo** con il parser FC-01. Per una chiamata usa i marcatori di chiamata e lo stop `50`. Per una risposta testuale usa lo stop `106`. Il controllo tokenizzato verifica il prefisso `developer`/utente/modello, un solo BOS, il confine della risposta, la decodifica esatta e il margine di 64 nuovi token.

Per esperimenti sulle dimensioni di sviluppo, usa `--config` e `--development` e indica una directory nuova. Con `full_coverage: true`, il generatore segnala una quota insufficiente per gli abbinamenti obbligatori. Per prove ridotte si può disattivare la copertura obbligatoria. Il test v1 resta individuato dal file di lock. Una futura edizione del test richiede nuove famiglie indipendenti e un nuovo congelamento con `freeze_test.py` in una directory distinta.

```sh
python3 -B ai-training/scripts/generate_dataset.py --development \
  --config /percorso/config-sviluppo.json --out /tmp/fc02-sviluppo
```

## Regole di annotazione

- Una richiesta operativa che identifica tutti gli argomenti produce una singola chiamata. «Visualizza il piano del bit di peso 32 in R» equivale a `showBitPlane(bit=5, channel="R")`. Le potenze di due sono interpretate come pesi solo se il testo le indica come tali.
- Se il testo assegna esplicitamente le coordinate, conta il nome dell’asse. «Prima y=8, poi x=0, leggi il blu» equivale a `getPixelChannel(x=0, y=8, channel="B")`. Una coppia `(x, y)` non etichettata segue la convenzione cartesiana dichiarata. La validità formale del pixel usa gli interi non negativi esatti del parser JS, mentre la disponibilità effettiva dipende dall’immagine.
- Una frase come «Perché è cambiato il rosso nel confronto?» richiede la spiegazione simulata del canale. Una domanda concettuale come «Che cosa significa MSB?» riceve una breve risposta senza chiamata. «Posso fare un esercizio su MSB?» può essere un modo cortese per chiedere di avviarlo. «Vorrei un esercizio» richiede di precisare il tema.
- Ambiguità, dati mancanti, valori fuori intervallo, richieste incompatibili o azioni non supportate ricevono un chiarimento o un rifiuto breve e pertinente. Una correzione esplicita nella domanda può risolvere un contrasto. Quando restano due richieste operative, il target chiede quale affrontare per prima. Una negazione pura non produce chiamata.
- La capacità residua è una richiesta di consultazione della prova simulata corrente, per esempio «Quanto spazio mi rimane per aggiungere testo?». Le domande generali sulle formule di capacità sono teoriche. I target non riportano valori di pixel, dimensioni, capacità calcolate o risultati degli strumenti.

Le sorgenti usano righe `@famiglia|lingua|funzione o -|categoria|opzione`, seguite dalle formulazioni. Per una famiglia senza chiamata, l’opzione è il breve testo atteso. Le righe `+lingua|frase` contengono cornici discorsive dello split. `family_id` e `provenance` identificano la famiglia e l’indice della formulazione di partenza. Ogni formulazione contribuisce con al massimo quattro esempi nella configurazione v1.

## Benchmark FC-02

Il [report della Fase C](reports/FASE_C.md) definisce le metriche e documenta il collaudo. Il runner usa Node.js per chiamare il serializzatore e il parser originali. Nel runtime Python di inferenza servono PyTorch e Transformers con supporto Gemma 3 testuale. PEFT serve per caricare un adattatore LoRA. Le dipendenze del laboratorio web restano quelle del Playground. [Guida a FunctionGemma](https://gemma.ai/models/functiongemma/inference/) · [PyTorch GenerationConfig e streamer](https://huggingface.co/docs/transformers/v4.57.3/en/main_classes/text_generation)

### Python e Colab

Per una prova breve su CPU indica una directory locale con il checkpoint. Il tokenizer può essere nel checkpoint o indicato con `--tokenizer`.

```sh
python3 -B ai-training/scripts/evaluate.py run \
  --model /percorso/functiongemma --split validation --mode smoke \
  --out /tmp/fc02-smoke-originale
```

Per Colab, seleziona il runtime GPU, verifica `nvidia-smi` e `torch.cuda.is_available()` e usa il checkout del repository a commit preciso. Accetta i termini Gemma su Hugging Face e rendi disponibile nel runtime il token di sola lettura tramite Colab Secrets o login interattivo. Imposta `REVISIONE_BASE` all’hash Git completo del checkpoint scelto. Questi comandi mostrano il percorso per due run su validation, con l’adattatore già disponibile per il secondo.

```sh
python3 -B ai-training/scripts/evaluate.py run \
  --model google/functiongemma-270m-it --revision "$REVISIONE_BASE" \
  --name originale --device cuda --split validation --mode full \
  --out /content/fc02-originale-validation

python3 -B ai-training/scripts/evaluate.py run \
  --model google/functiongemma-270m-it --revision "$REVISIONE_BASE" \
  --adapter /content/adattatore-scelto \
  --name specializzato --device cuda --split validation --mode full \
  --out /content/fc02-specializzato-validation

python3 -B ai-training/scripts/evaluate.py compare \
  /content/fc02-originale-validation /content/fc02-specializzato-validation \
  --out /content/fc02-confronto-validation.json
```

Per un modello consolidato usa `--model /content/modello-merged` e indica lo stesso tokenizer di entrambi i run. Per esempio, `--tokenizer google/functiongemma-270m-it --tokenizer-revision "$REVISIONE_BASE"`. Per un confronto controllato mantieni la stessa precisione e lo stesso runtime. Ogni run usa una directory di output nuova. Ctrl-C produce gli artefatti parziali e restituisce codice 130. Il run completo su CPU richiede `--full-cpu`.

Usa `--split test --mode full --heldout` solo per il confronto finale a configurazione fissata. Il runner verifica manifest e hash del test congelato prima di generare. Lo split `regression` usa le richieste storiche FC-01.

### Browser CPU WASM

Avvia il server statico dalla radice con `python3 -m http.server 8000 --bind 127.0.0.1` e apri [ai-training/benchmark.html](http://127.0.0.1:8000/ai-training/benchmark.html). La pagina propone uno smoke su validation. **Avvia benchmark** carica la revisione fissata del modello ONNX q4 via worker del Playground. Se i file di quella revisione mancano dalla cache, il download avviene al clic. Un modello già in cache sotto `main` può richiedere un nuovo download a causa dell’URL della revisione.

Il run completo richiede la spunta di conferma. **Interrompi** termina il worker e conserva i risultati registrati fino a quel momento. I quattro pulsanti esportano JSONL, CSV, riepilogo e manifest anche durante il run. Per ottenere un insieme coerente dei quattro file, scaricali dopo il completamento o l’interruzione. Il manifest browser registra la revisione del modello, quella del tokenizer contenuto nello stesso artefatto e il seed del dataset. La generazione greedy WASM non imposta un seed di campionamento.

```sh
node ai-training/tests/benchmark.test.mjs
python3 -B -m unittest discover -s ai-training/tests -v
node tests/browser-ui.test.js
```

## Primo avvio su Google Colab

1. Scarica [fine_tuning.ipynb](notebooks/fine_tuning.ipynb) e il pacchetto sorgente `steganolab-fc02-colab.zip` consegnato con la Fase D. Apri [Google Colab](https://colab.research.google.com/), scegli **File → Carica notebook** e seleziona `fine_tuning.ipynb`.
2. In **Runtime → Cambia tipo di runtime**, seleziona una **GPU NVIDIA**. Se serve scegliere una versione di runtime, usa una versione con Python 3.12. Il notebook installa PyTorch 2.9.0 con il wheel CUDA 12.6 nel proprio ambiente virtuale. L’ambiente e le librerie vengono ricreati quando Colab assegna una macchina nuova. [Versioni runtime Colab](https://research.google.com/colaboratory/runtime-version-faq.html) · [Wheel PyTorch](https://pytorch.org/get-started/previous-versions/)
3. Esegui le celle 1–4. In **Origine dei file**, lascia **Pacchetto locale** e seleziona lo ZIP quando Colab lo chiede. La verifica del runtime mostra GPU, VRAM e spazio disco. In **Destinazione del run**, scegli il nome della sessione e spunta **USA_DRIVE** solo se vuoi persistenza su Drive. Accetta i termini dalla pagina del modello e imposta `HF_TOKEN` in **Segreti** con un token Hugging Face di sola lettura abilitato per il notebook, oppure usa l’immissione nascosta. **Verifica e prepara train e validation** mostra due prompt, i target, i marker e le maschere al confine. [Pagina FunctionGemma](https://huggingface.co/google/functiongemma-270m-it)
4. Esegui le celle 5 e 6 lasciando i parametri iniziali. Si ottengono una baseline breve di 12 richieste del validation e uno smoke LoRA di tre aggiornamenti. Cerca i quattro valori `true` per loss finita, gradienti, aggiornamento e ricarica. Controlla millisecondi per aggiornamento e picco GPU.
5. Quando vuoi eseguire il run reale, spunta **AVVIA_BASELINE_COMPLETA** nella cella 7 ed eseguila. Attendi il report di tutti i 200 casi di validation. Poi spunta **AVVIA_RUN_COMPLETO** nella cella 8. La cella 9 mostra il grafico della loss e offre il download dell’adattatore selezionato.
6. Per riprendere, usa la stessa cartella di sessione, la stessa revisione e lo stesso profilo di precisione, riesegui le celle di configurazione e spunta **RIPRENDI** nella cella 8. Il runner controlla le impronte del checkpoint, l’optimizer, lo scheduler, lo stato RNG e il passo. Per mantenere i dati dopo la chiusura del runtime, conserva la cartella della sessione intera su Drive. Durante un’interruzione si torna all’ultimo checkpoint completato. Lo ZIP dell’adattatore serve all’esportazione.

Quando i file saranno sul repository GitHub, puoi aprire **Carica notebook → GitHub** da Colab, cercare `slm1977/steganolab` e scegliere `ai-training/notebooks/fine_tuning.ipynb`. Prendi l’hash completo del commit corrispondente e usalo con l’opzione **GitHub** nella prima cella. Per rigenerare il pacchetto sorgente da una copia locale usa `python3 -B ai-training/scripts/colab_bundle.py --out ai-training/out/steganolab-fc02-colab.zip`. Lo ZIP contiene il manifest delle impronte dei file. Il commit di base indica il punto di partenza del checkout locale.

### Se una cella si ferma

| Messaggio o sintomo | Azione nel notebook |
|---|---|
| GPU assente o CUDA non disponibile | Scegli un runtime NVIDIA, ricollega Colab e ripeti il controllo iniziale. Il training completo richiede CUDA. |
| Accesso Hugging Face negato | Accetta i termini Gemma, abilita il segreto per il notebook e verifica il token di sola lettura o la revisione. |
| VRAM esaurita | Riparti con un nome di sessione nuovo, microbatch 1 e gradient checkpointing attivo. Ripeti lo smoke. Una precisione diversa richiede un nuovo profilo. |
| Baseline parziale o con errori | Lascia disponibile il report del tentativo. Riesegui la cella baseline per creare un nuovo tentativo prima del training completo. |
| Nessun checkpoint completo | Usa una cartella nuova. Un checkpoint sigillato è disponibile solo dopo che tutti i file necessari sono stati scritti. |
| Ripresa incompatibile | Ripristina la revisione, le dipendenze, i dati, il seed e il profilo di precisione del run salvato. Una GPU diversa può cambiare la precisione risolta da `auto`. |

Impiegare **10–15 GiB liberi** è una stima iniziale che comprende ambiente CUDA, cache, checkpoint e artefatti. La VRAM necessaria e il tempo del run dipendono da GPU, lunghezza delle sequenze e microbatch. Usa i valori misurati nello smoke per stimarli. Disponibilità, durata delle sessioni e costi Colab dipendono dal runtime assegnato. [FAQ Colab](https://research.google.com/colaboratory/faq.html)

### Script portabili

I notebook chiamano script Python ordinari. Gli script usano percorsi passati a riga di comando, Node.js ≥18 per il protocollo, PyTorch/Transformers e PEFT. Le parti specifiche di Colab sono nelle celle di recupero sorgenti, segreti, installazione isolata e Drive. Il profilo di training è per una singola GPU esposta al processo.

| Script | Funzione |
|---|---|
| [training_env.py](scripts/training_env.py) | Controlla il runtime e scarica una revisione immutabile del modello. |
| [prepare_training.py](scripts/prepare_training.py) | Verifica hash, schema, formati nativi e token, e prepara train e validation con label esplicite. |
| [evaluate.py](scripts/evaluate.py) | Esegue la baseline di FC-02 e il confronto tra benchmark compatibili. |
| [train.py](scripts/train.py) | Avvia lo smoke o il run LoRA, salva i checkpoint e riusa il benchmark su validation. |
| [export_onnx.py](scripts/export_onnx.py) | Esegue il merge e prepara un candidato ONNX FP32 con cache KV. |

Per un’altra macchina, installa le versioni di [requirements-colab.txt](requirements-colab.txt) in un ambiente isolato e scegli il wheel PyTorch compatibile con la GPU di quella macchina. Imposta i percorsi locali, oppure usa un ID Hub accompagnato dall’hash di revisione. Il profilo CPU previsto per il training è lo smoke su fixture. Le opzioni sono elencate da `python3 -B ai-training/scripts/train.py --help`.

### Notebook di export

Apri [export_onnx.ipynb](notebooks/export_onnx.ipynb) in una sessione Colab **CPU**, dopo la selezione del modello della Fase E e l’autorizzazione per l’export. La cella iniziale carica lo stesso pacchetto. Indica il percorso di `selected/` o carica `fc02-adattatore.zip` dalla cella 9 del notebook di training. I controlli **ESEGUI_MERGE** e **ESEGUI_ONNX_FP32** avviano i due stadi solo quando li spunti. Il risultato è un modello PyTorch consolidato e un candidato ONNX non quantizzato. Parità di generazione completa, q4 e verifica nel Playground spettano alla Fase F. [Dipendenze di export](requirements-export.txt) · [Report della Fase D](reports/FASE_D.md)
