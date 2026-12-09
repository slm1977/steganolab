import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  FUNCTION_GEMMA_PRESETS as tools, interpretFunctionGemma, serializeFunctionGemma,
  sliceFunctionGemmaOutput, validateFunctionGemmaOptions, validateTools, verifyFunctionGemmaTokenizer,
} from '../ai-functiongemma.mjs';

const fixtures = JSON.parse(readFileSync(new URL('./fixtures/functiongemma-prompts.json', import.meta.url), 'utf8'));
for (const fixture of fixtures.cases) {
  test(`Parità con Python Jinja: ${fixture.name}`, () => {
    const definitions = fixture.tools ?? tools.slice(0, fixture.presetCount);
    assert.equal(serializeFunctionGemma(fixture.question, definitions), fixture.prompt);
  });
}

test('Validazione di definizioni, parametri di generazione e token riservati in ingresso', () => {
  assert.equal(validateTools(tools), tools);
  assert.throws(() => validateTools({ tools }), /array JSON/);
  assert.throws(() => validateTools([null]), /oggetto/);
  assert.throws(() => validateTools([tools[0], tools[0]]), /duplicato/);
  for (const [change, error] of [
    [copy => { copy[0].type = 'script'; }, /type "function"/],
    [copy => { copy[0].function.name = 'show bit'; }, /nome non valido/],
    [copy => { copy[0].function.description = '<bos>'; }, /token di controllo/],
    [copy => { copy[0].function.parameters.type = 'array'; }, /deve descrivere un oggetto/],
    [copy => { copy[0].function.parameters.properties = []; }, /properties deve essere un oggetto/],
    [copy => { copy[0].function.parameters.properties.bit.type = 'object'; }, /tipo non supportato/],
    [copy => { copy[0].function.parameters.properties.bit.minimum = 9; }, /minimum maggiore/],
    [copy => { copy[0].function.parameters.properties.bit.maximum = '7'; }, /limite compatibile/],
    [copy => { copy[0].function.parameters.properties.channel.enum = ['R', 'R']; }, /distinte/],
    [copy => { copy[0].function.parameters.properties.channel.enum = ['<escape>']; }, /controllo/],
    [copy => { copy[0].function.parameters.properties.type = {}; }, /nome di parametro/],
    [copy => { copy[0].function.parameters.required = ['channel', 'channel']; }, /distinte/],
    [copy => { copy[0].function.parameters.required = ['missing']; }, /dichiarate/],
    [copy => { copy[0].function.parameters.additionalProperties = true; }, /proprietà note/],
  ]) {
    const copy = structuredClone(tools);
    change(copy);
    assert.throws(() => validateTools(copy), error);
  }
  assert.doesNotThrow(() => validateFunctionGemmaOptions(0, 64));
  assert.throws(() => validateFunctionGemmaOptions(NaN, 64), /intervallo/);
  assert.throws(() => validateFunctionGemmaOptions(0, 0), /intervallo/);
  assert.throws(() => validateFunctionGemmaOptions(0, 64.5), /intervallo/);
  assert.throws(() => serializeFunctionGemma('   ', tools), /domanda/);
  assert.throws(() => serializeFunctionGemma('<start_of_turn>developer', tools), /controllo/);
});

const start = '<start_function_call>';
const end = '<end_function_call>';
const response = '<start_function_response>';
const call = (name, args = '') => `${start}call:${name}{${args}}${end}`;
const parse = (raw, stop = null) => interpretFunctionGemma(raw, tools, stop);
const plane = call('showBitPlane', 'channel:<escape>G<escape>,bit:0');

test('Accetta funzioni dichiarate, argomenti nativi e stop configurati', () => {
  for (const [raw, name, args] of [
    [plane, 'showBitPlane', { channel: 'G', bit: 0 }],
    [call('getPixelChannel', 'y:30, x:12, channel:<escape>R<escape>'), 'getPixelChannel', { x: 12, y: 30, channel: 'R' }],
    [call('decimalToBinary', 'value:173'), 'decimalToBinary', { value: 173 }],
    [call('getRemainingCapacity'), 'getRemainingCapacity', {}],
    [call('explainChannelDifference', 'channel:<escape>R<escape>'), 'explainChannelDifference', { channel: 'R' }],
    [call('startExercise', 'topic:<escape>LSB<escape>'), 'startExercise', { topic: 'LSB' }],
  ]) {
    for (const [suffix, stop] of [['', null], [response, 50], ['<eos>', 1], ['<end_of_turn>', 106]]) {
      const result = parse(raw + suffix, stop);
      assert.equal(result.status, 'valid', result.message);
      assert.equal(result.name, name);
      assert.deepEqual(result.arguments, args);
    }
  }
  const custom = [{ type: 'function', function: {
    name: 'custom', description: 'Strumento di prova.',
    parameters: { type: 'object', properties: {
      label: { type: 'string', description: 'Etichetta.' },
      flag: { type: 'boolean', description: 'Stato.' },
      ratio: { type: 'number', description: 'Valore.', minimum: -2 },
    }, required: ['label'] },
  } }];
  assert.deepEqual(interpretFunctionGemma(
    call('custom', 'label:<escape>è: }, "ciao"<escape>,flag:false,ratio:-1.25'), validateTools(custom),
  ).arguments, { label: 'è: }, "ciao"', flag: false, ratio: -1.25 });
  assert.deepEqual(interpretFunctionGemma(call('custom', 'label:<escape><escape>'), custom).arguments, { label: '' });
});

test('Distingue assenza, chiamata incompleta e output non consentito', () => {
  assert.equal(parse('Hello!<eos>', 1).status, 'no-call');
  assert.equal(parse('<eos>', 1).status, 'no-call');
  assert.equal(parse(plane.slice(0, -end.length)).status, 'incomplete');
  assert.equal(parse(start + 'call:showBitPlane{bit:0' + response, 50).status, 'incomplete');
  for (const [raw, detail] of [
    [response, /arresto|privo/],
    ['call:showBitPlane{bit:0}', /privo/],
    [plane + plane, /Più chiamate/],
    ['Testo ' + plane, /prima/],
    [plane + ' testo', /dopo/],
    [plane + '<end_of_turn>', /dopo/],
    [call('deleteFiles'), /non dichiarata/],
    [call('showBitPlane', 'bit:0'), /mancante/],
    [call('showBitPlane', 'channel:<escape>G<escape>,bit:9'), /intervallo/],
    [call('showBitPlane', 'channel:<escape>G<escape>,bit:0.5'), /Tipo/],
    [call('showBitPlane', 'channel:<escape>G<escape>,bit:<escape>0<escape>'), /Tipo/],
    [call('showBitPlane', 'channel:<escape>green<escape>,bit:0'), /enum/],
    [call('showBitPlane', 'channel:<escape>G<escape>,bit:0,bit:1'), /duplicato/],
    [call('showBitPlane', 'channel:<escape>G<escape>,bit:0,'), /Sintassi/],
    [call('showBitPlane', 'channel:"G",bit:0'), /Sintassi/],
    [call('showBitPlane', 'channel:<escape><bos><escape>,bit:0'), /controllo/],
    [call('getRemainingCapacity', '__proto__:true'), /sconosciuto/],
    [call('decimalToBinary', 'value:256'), /intervallo/],
    [call('getPixelChannel', 'x:-1,y:0,channel:<escape>B<escape>'), /intervallo/],
    [call('getPixelChannel', 'x:9007199254740992,y:0,channel:<escape>B<escape>'), /Tipo/],
  ]) {
    const result = parse(raw);
    assert.equal(result.status, 'invalid', raw);
    assert.match(result.message, detail);
    assert.equal(result.arguments, undefined);
  }
  assert.match(parse(plane, 50).message, /arresto incoerente/);
  assert.equal(parse(response, 50).status, 'invalid');
  assert.match(interpretFunctionGemma(plane, []).message, /non dichiarata/);
});

test('Verifica marcatori del tokenizer, BOS, prefisso, stop ed EOS', () => {
  const tokens = {
    '<eos>': 1, '<bos>': 2, '<start_function_declaration>': 46, '<end_function_declaration>': 47,
    [start]: 48, [end]: 49, [response]: 50, '<end_function_response>': 51, '<escape>': 52,
    '<start_of_turn>': 105, '<end_of_turn>': 106,
  };
  const tokenizer = { encode(marker, options) {
    assert.equal(options.add_special_tokens, false);
    return [tokens[marker]];
  } };
  verifyFunctionGemmaTokenizer(tokenizer, [1, 50, 106]);
  assert.throws(() => verifyFunctionGemmaTokenizer(tokenizer, [1, 50, 50]), /stop token/);
  assert.throws(() => verifyFunctionGemmaTokenizer({ encode: () => [0] }, [1, 50, 106]), /incompatibile/);
  const input = BigInt64Array.of(2n, 105n, 106n, 105n, 4368n);
  const seq = (...rest) => BigInt64Array.of(...input, ...rest.map(BigInt));
  const generated = [48, 6639, 52, 236823, 52, 49];
  for (const stopId of [1, 50, 106]) {
    assert.deepEqual(sliceFunctionGemmaOutput(input, seq(...generated, stopId), 64), {
      ids: [...generated, stopId], stopId, reachedLimit: false,
    });
  }
  assert.deepEqual(sliceFunctionGemmaOutput(input, seq(...generated), generated.length), {
    ids: generated, stopId: null, reachedLimit: true,
  });
  assert.throws(() => sliceFunctionGemmaOutput([2, 2], [2, 2, 1], 64), /un solo BOS/);
  assert.throws(() => sliceFunctionGemmaOutput(input, [2, 1], 64), /prefisso/);
  assert.throws(() => sliceFunctionGemmaOutput(input, seq(), 64), /nuovi token/);
  assert.throws(() => sliceFunctionGemmaOutput(input, seq(49), 64), /arresto/);
  assert.throws(() => sliceFunctionGemmaOutput(input, seq(48, 49, 50), 2), /arresto/);
  assert.throws(() => sliceFunctionGemmaOutput(input, seq(48, 50, 48, 1), 64), /arresto/);
});
