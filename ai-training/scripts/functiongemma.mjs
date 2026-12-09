import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import {
  FUNCTION_GEMMA_PRESETS as tools, interpretFunctionGemma, serializeFunctionGemma, validateTools,
} from '../../ai-functiongemma.mjs';

const schema = { schema_version: '1', tools: validateTools(tools) };
const nativeValue = value => typeof value === 'string' ? `<escape>${value}<escape>` : JSON.stringify(value);

function verify(row) {
  const { question, expected, target_text } = row;
  const prompt = serializeFunctionGemma(question, tools);
  if (expected.kind === 'no-call') {
    // Sottopone anche il testo atteso allo stesso controllo sui marcatori.
    serializeFunctionGemma(target_text, []);
    const target = target_text + '<end_of_turn>';
    const parsed = interpretFunctionGemma(target, tools, 106);
    if (parsed.status !== 'no-call') throw new Error(parsed.message);
    return { prompt, target, stop: 106 };
  }
  const argumentsText = Object.keys(expected.arguments).sort()
    .map(key => `${key}:${nativeValue(expected.arguments[key])}`).join(',');
  const target = `<start_function_call>call:${expected.name}{${argumentsText}}<end_function_call><start_function_response>`;
  const parsed = interpretFunctionGemma(target, tools, 50);
  if (parsed.status !== 'valid' || parsed.name !== expected.name ||
      !isDeepStrictEqual(parsed.arguments, expected.arguments)) {
    throw new Error(parsed.message);
  }
  return { prompt, target, stop: 50 };
}

const [command] = process.argv.slice(2);
if (command === 'schema') {
  process.stdout.write(JSON.stringify(schema, null, 2) + '\n');
} else if (command === 'verify') {
  const rows = JSON.parse(readFileSync(0, 'utf8'));
  const verified = rows.map(row => {
    try {
      return verify(row);
    } catch (error) {
      return { id: row.id, error: error.message };
    }
  });
  process.stdout.write(JSON.stringify(verified));
} else {
  throw new Error('Uso: node functiongemma.mjs schema | verify');
}
