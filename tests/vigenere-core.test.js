'use strict';
const assert = require('node:assert/strict');
const C = require('../crypto-core.js');
const A = C.DEFAULT_ALPHABET;
const create = (alphabet, keyword, operation = 'encrypt', outsidePolicy = 'preserve') =>
  C.createVigenere({alphabet, keyword, operation, outsidePolicy});

const cases = [
  [A,'SOLE','CIAO MONDO','UWLS ECYHG'],
  [A,'SOLE','UWLS ECYHG','CIAO MONDO','decrypt'],
  [A,'LEMON','ATTACKATDAWN','LXFOPVEFRNHR'],
  [A,'LEMON','LXFOPVEFRNHR','ATTACKATDAWN','decrypt'],
  [A,'BC','A!A A','B!C B'],
  [A,'BC','A!A A','BCB','encrypt','drop'],
  [A,'BC','BCB','AAA','decrypt','drop'],
  [A,'D','CIAO MONDO','FLDR PRQGR'],
  [A,'ALGORITMIA','A'.repeat(20),'ALGORITMIAALGORITMIA'],
  ['0123456789','39','7890','0729'],
  ['01','10','0101','1111'],
  ['CBA','BA','CAB','BBA'],
  ['AÈ😀','È😀','AÈ😀','ÈAA'],
  ['AB ',' B','A B',' AA'],
  [A,'SOLE','CIAO\nMONDO','UWLS\nECYHG'],
  [A,'SOLE','ciao CIAO','ciao UWLS'],
  [A,'BC','A😀A','B😀C'],
  [A,'A','XYZ','XYZ'],
  [A,'SOLE','',''],
  [A,'SOLE','A','S']
];
function verify(ctx, text, expected) {
  const result = ctx.transform(text), input = Array.from(text);
  assert.equal(result.output, expected);
  assert.equal(result.total, input.length);
  assert.equal(result.steps.length, input.length);
  assert.equal(result.mapped + result.preserved + result.dropped, result.total);
  assert.equal(result.steps.map(step => step.output).join(''), expected);
  let q = 0;
  input.forEach((symbol, p) => {
    const step = result.steps[p], i = ctx.symbols.indexOf(symbol), r = q % ctx.period;
    assert.equal(step.inputPosition, p);
    assert.equal(step.input, symbol);
    if (i < 0) {
      for (const field of ['inIndex','outIndex','keyPosition','keySymbol','keyIndex','mappedPosition','shift','rawIndex']) assert.equal(step[field], null);
      assert.equal(step.nextKeyPosition, r);
      assert.equal(step.output, ctx.outsidePolicy === 'preserve' ? symbol : '');
    } else {
      const k = ctx.keyIndices[r], shift = ctx.operation === 'encrypt' || k === 0 ? k : -k;
      const j = ((i + shift) % ctx.size + ctx.size) % ctx.size;
      assert.equal(step.mappedPosition, q++);
      assert.equal(step.keyPosition, r);
      assert.equal(step.keySymbol, ctx.keySymbols[r]);
      assert.equal(step.keyIndex, k);
      assert.equal(step.shift, shift);
      assert.equal(step.rawIndex, i + shift);
      assert.equal(step.inIndex, i);
      assert.equal(step.outIndex, j);
      assert.equal(step.output, ctx.symbols[j]);
      assert.equal(step.nextKeyPosition, q % ctx.period);
      assert.equal(ctx.inspect(symbol, r).output, step.output);
      const mapping = ctx.mappingForKeyPosition(r);
      assert.equal(mapping[i].output, step.output);
      const plain = ctx.operation === 'encrypt' ? i : j;
      const cipher = ctx.operation === 'encrypt' ? j : i;
      assert.equal(ctx.tableCell(k, plain).outIndex, cipher);
    }
  });
  assert.equal(result.mapped, q);
}
for (const [i,[alphabet,key,text,expected,op='encrypt',policy='preserve']] of cases.entries()) {
  try {
    verify(create(alphabet,key,op,policy),text,expected);
    if (policy === 'preserve') assert.equal(create(alphabet,key,op==='encrypt'?'decrypt':'encrypt').transform(expected).output,text);
  } catch (error) { throw new Error('V'+String(i+1).padStart(2,'0'),{cause:error}); }
}
assert.deepEqual(create(A,'BC').transform('A!A A').steps.map(s=>s.keyPosition),[0,null,1,null,0]);
assert.deepEqual(create(A,'ALGORITMIA').transform('A'.repeat(20)).steps.map(s=>s.keyPosition),Array.from({length:20},(_,i)=>i%10));
assert.deepEqual(C.validateVigenereKey('BABA',A).indices,[1,0,1,0]);
assert.deepEqual(C.validateVigenereKey(' B','AB ').indices,[2,1]);
assert.equal(C.validateVigenereKey('😀'.repeat(256),'A😀').size,256);
for(const key of ['', 'A'.repeat(257),'À',' ','A\n','\ud800',null]) assert.throws(()=>C.validateVigenereKey(key,A),{name:'ValidationError'});
assert.throws(()=>C.validateVigenereKey('😀Z','A😀'),error=>error.code==='keyword-symbol'&&error.details.position===2);
const ctx=create(A,'SOLE');
assert.throws(()=>create(A,'SOLE','other'));
assert.throws(()=>create(A,'SOLE','encrypt','other'));
for(const index of [-1,4,0.5,'1']) {assert.throws(()=>ctx.inspect('A',index));assert.throws(()=>ctx.mappingForKeyPosition(index));}
assert.throws(()=>ctx.inspect('AB',0));
assert.throws(()=>ctx.inspectShift('A',26));
assert.throws(()=>ctx.tableCell(0,26));
assert.throws(()=>ctx.transform('A\ud800'));
assert.throws(()=>ctx.transform(1));
assert.throws(()=>{ctx.keyIndices[0]=0;});
assert.throws(()=>{ctx.symbols[0]='Z';});
assert.throws(()=>{ctx.transform('A').steps[0].output='X';});
assert.throws(()=>{ctx.mappingForKeyPosition(0)[0].output='X';});
assert.equal(ctx.inspectShift('C',18).keyPosition,null);
assert.equal(ctx.inspectShift('C',18).output,'U');

let seed=42;
const pick=n=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n;
const large=Array.from({length:256},(_,i)=>String.fromCodePoint(0x4e00+i)).join('');
for(const alphabet of ['01','CBA','AÈ😀 ',A,large]) {
  const symbols=Array.from(alphabet), n=symbols.length;
  for(let trial=0;trial<20;trial++) {
    const key=Array.from({length:1+pick(10)},()=>symbols[pick(n)]).join('');
    const text=Array.from({length:100},()=>pick(3)?symbols[pick(n)]:'!').join('');
    const cipher=create(alphabet,key).transform(text).output;
    assert.equal(create(alphabet,key,'decrypt').transform(cipher).output,text);
    assert.equal(create(alphabet,key+key).transform(text).output,cipher);
    const drop=create(alphabet,key,'encrypt','drop').transform(text).output;
    assert.equal(create(alphabet,key,'decrypt','drop').transform(drop).output,Array.from(text).filter(s=>symbols.includes(s)).join(''));
    const k=pick(n);
    for(const operation of ['encrypt','decrypt']) for(const outsidePolicy of ['preserve','drop']) {
      assert.equal(create(alphabet,symbols[k],operation,outsidePolicy).transform(text).output,
        C.createCaesar({alphabet,key:k,operation,outsidePolicy}).transform(text).output);
    }
  }
}
assert.equal(create(large,large).transform(large.repeat(64)).total,16384);
console.log('Vigenère: V01–V20, validazione, traccia, tavola, immutabilità e proprietà superati');
