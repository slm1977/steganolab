'use strict';
const assert = require('node:assert/strict');
const C = require('../crypto-core.js');
const {latin, italian, numeric, binary} = C.PRESETS;
const create = (alphabet, key, operation = 'encrypt', outsidePolicy = 'preserve') =>
  C.createCaesar({alphabet, key, operation, outsidePolicy});

// T01–T20, compresi mapping, indici e conteggi della traccia.
const cases = [
  [latin, 'CIAO MONDO', 3, 'encrypt', 'FLDR PRQGR'],
  [latin, 'FLDR PRQGR', 3, 'decrypt', 'CIAO MONDO'],
  [latin, 'XYZ', 3, 'encrypt', 'ABC'],
  [latin, 'ABC', 3, 'decrypt', 'XYZ'],
  [latin, 'ABC', -1, 'encrypt', 'ZAB'],
  [latin, 'CIAO', 29, 'encrypt', 'FLDR'],
  [latin, 'ABC', 0, 'encrypt', 'ABC'],
  [latin, 'aA!', 1, 'encrypt', 'aB!'],
  [latin, 'aA!', 1, 'encrypt', 'B', 'drop'],
  [numeric, '789', 3, 'encrypt', '012'],
  [binary, '0101', 1, 'encrypt', '1010'],
  ['CBA', 'CAB', 1, 'encrypt', 'BCA'],
  ['AÈ😀', 'AÈ😀', 1, 'encrypt', 'È😀A'],
  ['AB ', 'A B', 1, 'encrypt', 'BA '],
  [italian, 'UVZ', 1, 'encrypt', 'VZA'],
  [latin, '', 3, 'encrypt', ''],
  [latin, 'A\nZ', 1, 'encrypt', 'B\nA'],
  ['ABC', 'ABC', Number.MAX_SAFE_INTEGER, 'encrypt', 'BCA'],
  ['ABC', 'ABC', -Number.MAX_SAFE_INTEGER, 'encrypt', 'CAB'],
  [latin, 'Èé😀', 3, 'encrypt', 'Èé😀']
];
function verify(alphabet, text, key, operation, expected, policy = 'preserve') {
  const ctx = create(alphabet, key, operation, policy);
  const symbols = Array.from(alphabet), input = Array.from(text);
  const result = ctx.transform(text);
  assert.equal(result.output, expected);
  assert.equal(result.total, input.length);
  assert.equal(result.mapped + result.preserved + result.dropped, result.total);
  assert.equal(new Set(ctx.mapping.map(pair => pair.output)).size, symbols.length);
  let reconstructed = '', mapped = 0, preserved = 0, dropped = 0;
  for (const symbol of input) {
    const detail = ctx.inspect(symbol), index = symbols.indexOf(symbol);
    reconstructed += detail.output;
    if (index >= 0) {
      mapped++;
      assert.equal(detail.status, 'mapped');
      assert.equal(detail.inIndex, index);
      assert.equal(detail.rawIndex, index + ctx.shift);
      assert.equal(detail.outIndex, ((detail.rawIndex % symbols.length) + symbols.length) % symbols.length);
      assert.equal(detail.output, symbols[detail.outIndex]);
      assert.deepEqual(ctx.mapping[index], {input: symbol, inIndex: index, output: detail.output, outIndex: detail.outIndex});
    } else {
      assert.equal(detail.inIndex, null);
      assert.equal(detail.rawIndex, null);
      assert.equal(detail.outIndex, null);
      if (policy === 'preserve') {
        preserved++; assert.equal(detail.status, 'preserved'); assert.equal(detail.output, symbol);
      } else {
        dropped++; assert.equal(detail.status, 'dropped'); assert.equal(detail.output, '');
      }
    }
  }
  assert.deepEqual(result, {output: reconstructed, total: input.length, mapped, preserved, dropped});
}
for (const [i, args] of cases.entries()) {
  try { verify(...args); } catch (error) { throw new Error('T' + String(i+1).padStart(2, '0'), {cause: error}); }
}
for (const key of [26, -52]) verify(latin, 'ABC', key, 'encrypt', 'ABC');

assert.deepEqual(Object.values(C.PRESETS).map(a => Array.from(a).length), [26,21,10,2,36]);
assert.deepEqual(C.validateAlphabet('A😀 ').symbols, ['A','😀',' ']);
assert.deepEqual(C.validateAlphabet('é e\u0301').symbols, ['é',' ','e','\u0301']);
const large = Array.from({length:256}, (_, i) => String.fromCodePoint(0x4E00 + i)).join('');
assert.equal(C.validateAlphabet(large).size, 256);
for (const raw of ['', 'A', large+'A', 'AA', '😀A😀', 'A\t', 'A\n', 'A\x7f', 'A\x85', 'A\uD800', 'A\uDC00', 'A\u202E', 'A\u2066', 'A\u200F', null]) {
  assert.throws(() => C.validateAlphabet(raw), {name:'ValidationError'});
}
assert.throws(() => C.validateAlphabet('ABCA'), error =>
  error.code === 'alphabet-duplicate' && error.details.duplicates[0].firstIndex === 0 && error.details.duplicates[0].index === 3);
for (const raw of ['', ' ', '1.2', '1e2', 'NaN', 'Infinity', '0x10', '1 2', '9007199254740992', '-9007199254740992', null]) {
  assert.throws(() => C.parseKey(raw), {name:'ValidationError'});
}
for (const [raw, key] of [['  +29 ',29],['-3',-3],['-0',0],['0002',2],['9007199254740991',Number.MAX_SAFE_INTEGER]]) {
  assert.equal(C.parseKey(raw), key);
}
for (const key of [NaN, Infinity, 1.2, Number.MAX_SAFE_INTEGER+1, '3', null]) assert.throws(() => create(latin,key));
for (const size of [0,1,257,2.5]) assert.throws(() => C.normalizeKey(1,size));
assert.throws(() => create(latin,3,'other'));
assert.throws(() => create(latin,3,'encrypt','other'));
const ctx = create(latin,3);
assert.throws(() => ctx.transform(4));
assert.throws(() => ctx.transform('A\uD800'));
assert.throws(() => ctx.inspect('AB'));
assert.throws(() => { ctx.mapping[0].output = 'X'; });
assert.throws(() => { ctx.symbols[0] = 'Z'; });
assert.throws(() => { C.PRESETS.latin = 'ABC'; });
assert.deepEqual(ctx.inspect('X'), {input:'X',inIndex:23,output:'A',outIndex:0,shift:3,rawIndex:26,status:'mapped'});
assert.equal(create(latin,3,'decrypt').inspect('A').rawIndex,-3);

// Proprietà su alfabeti ordinati, messaggi misti e chiavi generate deterministicamente.
const outside = Array.from('\n\t!?à😀');
let seed = 42;
function next(limit) { seed = (Math.imul(seed,1664525)+1013904223) >>> 0; return seed % limit; }
for (const alphabet of [binary, numeric, italian, latin, '😀È!Aa ', 'CBA', large]) {
  const symbols = Array.from(alphabet), n = symbols.length;
  for (let trial = 0; trial < 30; trial++) {
    const key = next(10000)-5000;
    const text = Array.from({length:120}, () => next(3) ? symbols[next(n)] : outside[next(outside.length)]).join('');
    const encrypted = create(alphabet,key).transform(text).output;
    assert.equal(create(alphabet,key,'decrypt').transform(encrypted).output,text);
    assert.equal(create(alphabet,key+n*11).transform(text).output,encrypted);
    assert.equal(create(alphabet,0).transform(text).output,text);
    const dropped = create(alphabet,key,'encrypt','drop').transform(text);
    assert.equal(create(alphabet,key,'decrypt','drop').transform(dropped.output).output,
      Array.from(text).filter(symbol => symbols.includes(symbol)).join(''));
  }
}
assert.equal(create(large,255).transform(large.repeat(64)).total,16384);

// Il caricamento come script classico espone soltanto il namespace dedicato.
const vm = require('node:vm'), fs = require('node:fs');
const sandbox = vm.createContext({});
vm.runInContext(fs.readFileSync(require.resolve('../crypto-core.js'),'utf8'),sandbox);
assert.equal(sandbox.SteganoCrypto.createCaesar({alphabet:'ABC',key:1,operation:'encrypt',outsidePolicy:'preserve'}).transform('ABC').output,'BCA');
console.log('Cesare: T01–T20, validazioni, Unicode, mapping, proprietà e script classico superati');
