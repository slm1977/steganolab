import { FUNCTION_GEMMA_MODEL } from '../../ai-functiongemma.mjs';
import { PROTOCOL, TOOLS, datasetReference, promptFor, resultRecord, selectCases } from './protocol.mjs';
import { csv, summarize } from './metrics.mjs';

const REVISION = '610524a6c45ac47ad9ffd8138c7b9e440fcfe0ee';
const files = [
  '../../ai-functiongemma.mjs', '../../ai-playground-wasm.js', './protocol.mjs', './metrics.mjs', './browser.mjs',
];
const $ = id => document.getElementById(id);
const exportFields = ['jsonl', 'csv', 'summary', 'manifest'];
let active = null;
let report = null;

async function read(path, signal) {
  const response = await fetch(new URL(path, import.meta.url), { signal });
  if (!response.ok) throw new Error(`File non disponibile (${response.status}): ${path}`);
  return response.text();
}

async function hash(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function prepare(split, mode, signal) {
  if (!globalThis.crypto?.subtle) throw new Error('Apri il benchmark da localhost o HTTPS.');
  const manifest = JSON.parse(await read('../datasets/v1/manifest.json', signal));
  const lock = split === 'test' ? JSON.parse(await read('../datasets/v1/test-v1.lock.json', signal)) : null;
  const artifact = datasetReference(manifest, lock, split);
  const dataset = await read(split === 'regression'
    ? '../datasets/regression-fc01.jsonl' : `../datasets/v1/${split}.jsonl`, signal);
  const schema = await read('../schemas/functiongemma-v1.json', signal);
  if (await hash(dataset) !== artifact.sha256 || await hash(schema) !== manifest.schema_sha256) {
    throw new Error('Checksum del dataset o dello schema non corrispondente.');
  }
  const schemaData = JSON.parse(schema);
  if (JSON.stringify(schemaData.tools) !== JSON.stringify(TOOLS)) {
    throw new Error('Lo schema non corrisponde ai preset attivi.');
  }
  const rows = dataset.trimEnd().split('\n').map(line => JSON.parse(line));
  if (rows.length !== artifact.count || new Set(rows.map(row => row.id)).size !== rows.length ||
      rows.some(row => row.schema_version !== schemaData.schema_version)) {
    throw new Error('Conteggio, ID o versione dello schema incoerenti.');
  }
  const cases = selectCases(rows, mode).map(row => ({ row, prompt: promptFor(row) }));
  const protocolSources = await Promise.all(files.map(async file => [file.split('/').at(-1), await hash(await read(file, signal))]));
  return {
    cases,
    manifest: {
      report_version: 1, state: 'running', started_at: new Date().toISOString(), protocol: PROTOCOL,
      mode, seed: null, dataset: { version: manifest.dataset_version, split, ...artifact, locked_test: !!lock,
        seed: manifest.config.seed, max_context_tokens: manifest.config.max_context_tokens },
      schema_sha256: manifest.schema_sha256, protocol_sources: Object.fromEntries(protocolSources),
      case_ids: cases.map(item => item.row.id),
      prompts_sha256: await hash(cases.map(item => JSON.stringify(item.prompt) + '\n').join('')),
      runtime: { backend: 'transformers.js', model: { source: FUNCTION_GEMMA_MODEL, revision: REVISION },
        tokenizer: { source: FUNCTION_GEMMA_MODEL, revision: REVISION },
        environment: { device: 'wasm', dtype: 'q4', user_agent: navigator.userAgent,
          hardware_concurrency: navigator.hardwareConcurrency },
      },
    },
  };
}

function request(run, payload, onUpdate) {
  return new Promise((resolve, reject) => {
    const { worker, controller } = run;
    const signal = controller.signal;
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    function finish(callback, value) {
      signal.removeEventListener('abort', abort);
      worker.onmessage = null;
      worker.onerror = null;
      callback(value);
    }
    function abort() { finish(reject, signal.reason); }
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = event => finish(reject, new Error(event.message || 'Il worker CPU non risponde.'));
    worker.onmessage = ({ data }) => {
      if (data.type === 'result' || data.type === 'error') finish(resolve, data);
      else onUpdate(data);
    };
    worker.postMessage(payload);
  });
}

function updateControls() {
  const full = $('mode').value === 'full';
  const heldout = $('split').value === 'test';
  $('settings').disabled = !!active;
  $('confirm-label').hidden = !full;
  $('start').disabled = !!active || (!full && heldout) || (full && !$('confirm').checked);
  $('stop').disabled = !active;
  for (const id of exportFields) $(id).disabled = !report;
}

function display() {
  if (!report) return;
  const { rows, manifest } = report;
  const { overall } = summarize(rows, manifest.case_ids.length);
  $('progress').value = rows.length;
  const n = value => `${value.numerator}/${value.denominator}`;
  $('counts').textContent = `${rows.length}/${manifest.case_ids.length} casi · Exact match positivi ${n(overall.exact_match)} · `
    + `Chiamate valide ${n(overall.formal_validity)} · False attivazioni ${n(overall.false_activation)}`;
}

async function start() {
  const run = { controller: new AbortController(), worker: null };
  active = run;
  report = null;
  updateControls();
  $('progress').value = 0;
  $('counts').textContent = 'Preparazione del benchmark…';
  $('status').textContent = 'Verifica del dataset e dello schema…';
  try {
    const { cases, manifest } = await prepare($('split').value, $('mode').value, run.controller.signal);
    report = { manifest, rows: [] };
    $('progress').max = cases.length;
    updateControls();
    run.controller.signal.throwIfAborted();
    run.worker = new Worker(new URL('../../ai-playground-wasm.js', import.meta.url), { type: 'module' });
    const loadStart = performance.now();
    const load = await request(run, { command: 'load', model: FUNCTION_GEMMA_MODEL, revision: REVISION }, data => {
      const file = data.progress?.file ?? '';
      const progress = data.progress?.progress;
      $('status').textContent = `Caricamento ${file}${Number.isFinite(progress) ? ' · ' + progress.toFixed(0) + '%' : ''}`;
    });
    manifest.runtime.load_ms = performance.now() - loadStart;
    if (load.type === 'error') throw Object.assign(new Error(load.message), { phase: load.phase });
    manifest.runtime.environment.transformers_js = load.runtimeVersion;
    for (const { row, prompt } of cases) {
      $('status').textContent = `Generazione ${report.rows.length + 1}/${cases.length} · ${row.id}`;
      const start = performance.now();
      let workerPrompt = null;
      const response = await request(run, {
        command: 'function-call', question: row.question, tools: TOOLS, max: PROTOCOL.max_new_tokens,
        temperature: PROTOCOL.temperature, captureTokens: true,
      }, update => { if (update.type === 'prompt') workerPrompt = update.prompt; });
      const { metrics } = response;
      const timing = {
        total_ms: metrics?.totalMs ?? performance.now() - start,
        generation_ms: metrics?.generationMs ?? null, first_token_ms: metrics?.firstTokenMs ?? null,
      };
      const detail = response.type === 'error' ? {
        ...response.trace, error: { phase: response.phase, message: response.message, stack: response.stack },
      } : {
        raw: response.raw, inputIds: response.inputIds, outputIds: response.outputIds,
        stopId: metrics.stopId, reachedLimit: metrics.reachedLimit,
        error: workerPrompt === prompt ? null : { phase: 'protocollo', message: 'Prompt del worker divergente.' },
      };
      report.rows.push(resultRecord(row, { ...detail, timing, prompt }));
      display();
    }
    manifest.state = 'complete';
    $('status').textContent = 'Benchmark completato.';
  } catch (error) {
    const interrupted = run.controller.signal.aborted;
    if (report) {
      report.manifest.state = interrupted ? 'interrupted' : 'failed';
      if (!interrupted) report.manifest.fatal_error = { phase: error.phase ?? 'benchmark', message: error.message };
    }
    $('status').textContent = interrupted ? 'Benchmark interrotto. Puoi esportare i casi già registrati.' : error.message;
  } finally {
    run.worker?.terminate();
    active = null;
    if (report) report.manifest.finished_at = new Date().toISOString();
    display();
    updateControls();
  }
}

function download(id) {
  const { manifest, rows } = report;
  const json = value => JSON.stringify(value, null, 2) + '\n';
  const contents = {
    jsonl: () => rows.map(row => JSON.stringify(row) + '\n').join(''),
    csv: () => csv(rows),
    summary: () => json(summarize(rows, manifest.case_ids.length)),
    manifest: () => json({ ...manifest, recorded: rows.length, snapshot_at: new Date().toISOString() }),
  };
  const names = { jsonl: 'results.jsonl', csv: 'results.csv', summary: 'summary.json', manifest: 'manifest.json' };
  const blob = new Blob([contents[id]()], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = names[id];
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

for (const id of ['split', 'mode']) $(id).onchange = () => {
  $('confirm').checked = false;
  updateControls();
};
$('confirm').onchange = updateControls;
$('start').onclick = start;
$('stop').onclick = () => active?.controller.abort(new DOMException('Interruzione', 'AbortError'));
for (const id of exportFields) $(id).onclick = () => download(id);
updateControls();
