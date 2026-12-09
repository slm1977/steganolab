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
