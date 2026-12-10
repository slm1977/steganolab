import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { interpretFunctionGemma } from '../../ai-functiongemma.mjs';
import {
  PROTOCOL, TOOLS, promptFor, resultRecord, selectCases, splitSequence, verifyTokenMap,
} from '../benchmark/protocol.mjs';
import { csv, summarize } from '../benchmark/metrics.mjs';

const fixtures = JSON.parse(readFileSync(new URL('../../tests/fixtures/functiongemma-prompts.json', import.meta.url)));
const serialized = '<start_function_call>call:showBitPlane{channel:<escape>G<escape>,bit:0}<end_function_call>';
const end = '<start_function_response>';
const call = (id, changes = {}) => ({
  id, question: 'Apri il piano 0 del verde.', language: 'it', category: 'direct',
  expected: { kind: 'call', name: 'showBitPlane', arguments: { bit: 0, channel: 'G' } }, ...changes,
});
const noCall = id => ({
  id, question: 'Quale piano?', language: 'it', category: 'incomplete', expected: { kind: 'no-call' },
  target_text: 'Quale bit vuoi visualizzare?',
});
const native = raw => ({ raw: raw + end, stopId: 50 });

test('Il prompt effettivo coincide byte per byte con la fixture FC-01 a sei strumenti', () => {
  const example = fixtures.cases.find(item => item.presetCount === 6);
  assert.equal(promptFor(example), example.prompt);
  assert.equal(promptFor(example).split('<start_function_declaration>').length - 1, 6);
});

test('Il sottoinsieme smoke include le sei funzioni e i negativi, con ordine riproducibile', () => {
  const rows = TOOLS.flatMap(tool => [1, 2, 3].map(id => ({
    id, expected: { kind: 'call', name: tool.function.name },
  }))).concat([noCall('no-call-1'), noCall('no-call-2')]);
  const selected = selectCases(rows, 'smoke');
  assert.equal(selected.length, 12);
  assert.equal(new Set(selected.slice(0, 7).map(row => row.expected.name)).size, 7);
  assert.deepEqual(selectCases(rows, 'smoke'), selected);
  assert.equal(selectCases(rows, 'full'), rows);
});

test('Lo stop 49 lascia proseguire la chiamata e gli output malformati non vengono riparati', () => {
  const markers = {
    '<eos>': [1], '<bos>': [2], '<start_function_declaration>': [46], '<end_function_declaration>': [47],
    '<start_function_call>': [48], '<end_function_call>': [49], '<start_function_response>': [50],
    '<end_function_response>': [51], '<escape>': [52], '<start_of_turn>': [105], '<end_of_turn>': [106],
  };
  verifyTokenMap(markers, PROTOCOL.eos_token_ids);
  assert.throws(() => verifyTokenMap(markers, [1, 49, 106]), /arresto|stop token/i);
  assert.throws(() => verifyTokenMap({ ...markers, '<escape>': [99] }, PROTOCOL.eos_token_ids), /incompatibile/);
  const input = [2, 105, 46, 47, 106];
  assert.deepEqual(splitSequence(input, [...input, 48, 52, 49, 50]),
    { ids: [48, 52, 49, 50], stopId: 50, reachedLimit: false });
  assert.throws(() => splitSequence(input, [...input, 48, 49]), /arresto/);
  assert.throws(() => splitSequence([2, 2], [2, 2, 1]), /BOS/);
  assert.throws(() => splitSequence(input, [2, 1]), /prefisso/);
  const limited = splitSequence(input, [...input, ...Array(64).fill(774)]);
  assert.equal(limited.reachedLimit, true);
});

test('Validità, exact match, parametri, errori e false attivazioni hanno denominatori distinti', () => {
  const rows = [
    resultRecord(call('correct'), native(serialized)),
    resultRecord(call('channel'), native(serialized.replace('<escape>G', '<escape>R'))),
    resultRecord(call('invalid'), native(serialized.replace('bit:0', 'bit:8'))),
    resultRecord(call('wrong-function'), native('<start_function_call>call:getRemainingCapacity{}<end_function_call>')),
    resultRecord(call('error'), { error: { phase: 'inferenza', message: 'OOM' } }),
    resultRecord(noCall('false'), native(serialized)),
    resultRecord(noCall('incomplete'), native(serialized.split('<end_function_call>')[0])),
    resultRecord(noCall('multiple'), native(serialized + serialized)),
    resultRecord(noCall('text'), { raw: 'Quale bit vuoi visualizzare?<end_of_turn>', stopId: 106 }),
    resultRecord(noCall('empty'), { raw: '', reachedLimit: true }),
  ];
  for (const row of rows.filter(row => !row.error)) {
    assert.deepEqual(row.interpretation, interpretFunctionGemma(row.raw, TOOLS, row.stop_id));
  }
  const summary = summarize(rows, 12);
  assert.equal(summary.recorded, 10);
  assert.equal(summary.unmeasured, 2);
  assert.deepEqual(summary.overall.exact_match, { numerator: 1, denominator: 5, value: 0.2 });
  assert.deepEqual(summary.overall.accuracy, { numerator: 3, denominator: 10, value: 0.3 });
  assert.deepEqual(summary.overall.formal_validity, { numerator: 4, denominator: 7, value: 4 / 7 });
  assert.deepEqual(summary.overall.false_activation, { numerator: 1, denominator: 5, value: 0.2 });
  assert.equal(summary.overall.attempted_activation.numerator, 3);
  assert.equal(summary.overall.no_call.numerator, 2);
  assert.equal(summary.overall.terminated_no_call.numerator, 1);
  assert.equal(summary.overall.runtime_errors, 1);
  assert.equal(summary.overall.incomplete, 1);
  assert.equal(summary.overall.multiple, 1);
  assert.equal(summary.overall.clarification.empty, 1);
  assert.equal(summary.overall.clarification.exact_reference_text.numerator, 1);
  assert.equal(summary.by_parameter['showBitPlane.channel'].accuracy.value, 1 / 5);
  assert.equal(summary.by_parameter['showBitPlane.channel'].given_valid_correct_function.value, 1 / 2);
  assert.equal(summary.by_parameter['showBitPlane.bit'].by_value['0'].accuracy.value, 2 / 5);
  assert.equal(summary.by_category.incomplete.false_activation.denominator, 5);
  assert.equal(summary.by_language.it.accuracy.denominator, 10);
});

test('Statistiche della latenza, throughput e CSV su risultati parziali', () => {
  const rows = [10, 30].map(total_ms => resultRecord(call('row'), {
    ...native(serialized), outputIds: [48, 49, 50], inputIds: [2, 105],
    timing: { total_ms, first_token_ms: 0, generation_ms: total_ms },
  }));
  const partial = summarize(rows, 10);
  assert.deepEqual(partial.performance.total_ms, { count: 2, mean: 20, p50: 20, p95: 29 });
  assert.equal(partial.performance.throughput.tokens_per_second, 150);
  assert.equal(summarize([], 10).overall.accuracy.value, null);
  assert.match(csv(rows), /"row","Apri il piano/);
  assert.match(csv([{ ...rows[0], raw: '=1+2' }]), /"'=1\+2"/);
});
