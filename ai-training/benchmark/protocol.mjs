import {
  FUNCTION_GEMMA_PRESETS, interpretFunctionGemma, serializeFunctionGemma,
  sliceFunctionGemmaOutput, verifyFunctionGemmaTokenizer,
} from '../../ai-functiongemma.mjs';

export const PROTOCOL = Object.freeze({
  max_new_tokens: 64, temperature: 0, do_sample: false, num_beams: 1,
  turn: 'independent', eos_token_ids: Object.freeze([1, 50, 106]),
});
export const SMOKE_COUNT = 12;
const START = '<start_function_call>';
const END = '<end_function_call>';
const STOP_TEXT = new Map([[1, '<eos>'], [50, '<start_function_response>'], [106, '<end_of_turn>']]);

export const TOOLS = FUNCTION_GEMMA_PRESETS;
export const promptFor = row => serializeFunctionGemma(row.question, TOOLS);

export function selectCases(rows, mode) {
  if (mode === 'full') return rows;
  if (mode !== 'smoke') throw new Error('Modalità benchmark sconosciuta.');
  const groups = new Map([...TOOLS.map(tool => [tool.function.name, []]), ['no-call', []]]);
  for (const row of rows) groups.get(row.expected.name ?? 'no-call').push(row);
  const selected = [];
  for (let index = 0; selected.length < Math.min(rows.length, SMOKE_COUNT); index++) {
    for (const group of groups.values()) {
      if (group[index]) selected.push(group[index]);
      if (selected.length === SMOKE_COUNT) return selected;
    }
  }
  return selected;
}

export function verifyTokenMap(encodings, eosIds) {
  verifyFunctionGemmaTokenizer({ encode: marker => encodings[marker] ?? [] }, eosIds);
}

export const splitSequence = (inputIds, sequence) =>
  sliceFunctionGemmaOutput(inputIds, sequence, PROTOCOL.max_new_tokens);

const sameArgs = (expected, actual) => Object.keys(expected).length === Object.keys(actual).length &&
  Object.entries(expected).every(([key, value]) => Object.hasOwn(actual, key) && actual[key] === value);

export function resultRecord(row, detail) {
  const { raw = null, stopId = null, reachedLimit = false, inputIds = null, outputIds = null,
    error = null, timing = null, prompt = null, returnedSequence = null } = detail;
  const parsed = error ? null : interpretFunctionGemma(raw, TOOLS, stopId);
  const status = parsed?.status ?? 'runtime_error';
  const signalText = typeof raw === 'string' ? raw : '';
  const starts = signalText.split(START).length - 1;
  const multiple = starts > 1;
  const incomplete = status === 'incomplete' ||
    (starts > 0 && !signalText.slice(signalText.lastIndexOf(START)).includes(END));
  const attempted = status === 'valid' || status === 'incomplete' ||
    (status === 'invalid' && (stopId === 50 ||
      /<\/?(?:start|end)_function|^\s*(?:call\s*:|[\[{])/.test(signalText)));
  const positive = row.expected.kind === 'call';
  const correctFunction = positive && status === 'valid' && parsed.name === row.expected.name;
  const exact = correctFunction && sameArgs(row.expected.arguments, parsed.arguments);
  const noCall = !positive && status === 'no-call';
  const stopText = STOP_TEXT.get(stopId);
  const clarification = noCall ? (stopText ? raw.slice(0, -stopText.length) : raw).trim() : null;
  return {
    ...row, prompt, raw, input_ids: inputIds, output_ids: outputIds, returned_sequence: returnedSequence,
    stop_id: stopId, stop_reason: error && !stopText && !reachedLimit ? 'runtime_error'
      : stopText ?? (reachedLimit ? 'max_new_tokens' : null),
    timing, interpretation: parsed, error,
    outcome: {
      status, attempted_call: attempted, multiple, incomplete,
      correct_function: positive ? correctFunction : null,
      exact_match: positive ? exact : null, no_call: positive ? null : noCall,
      false_activation: positive ? null : status === 'valid',
      clarification_text: clarification,
      clarification_exact_text: noCall ? clarification === row.target_text : null,
    },
  };
}

export function datasetReference(manifest, lock, split) {
  if (split === 'regression') return manifest.regression;
  if (split === 'test' && (!lock || lock.test_count !== manifest.splits.test.count ||
      lock.test_sha256 !== manifest.splits.test.sha256 || lock.schema_sha256 !== manifest.schema_sha256 ||
      JSON.stringify(lock) !== JSON.stringify(manifest.frozen_test))) {
    throw new Error('Il manifest non corrisponde al lock del test congelato.');
  }
  if (split !== 'validation' && split !== 'test') throw new Error('Insieme benchmark sconosciuto.');
  return manifest.splits[split];
}
