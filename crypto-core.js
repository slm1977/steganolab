/* Motori puri di Cesare e Vigenère su punti di codice Unicode.
 * L'ordine dell'alfabeto è significativo. Nessuna normalizzazione del testo.
 */
(function (root) {
  'use strict';

  const DEFAULT_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const PRESETS = Object.freeze({
    latin: DEFAULT_ALPHABET,
    italian: 'ABCDEFGHILMNOPQRSTUVZ',
    numeric: '0123456789',
    binary: '01',
    alphanumeric: DEFAULT_ALPHABET + '0123456789'
  });
  const MAX_ALPHABET_SIZE = 256;

  class ValidationError extends Error {
    constructor(code, message, details = {}) {
      super(message);
      this.name = 'ValidationError';
      this.code = code;
      this.details = details;
    }
  }

  function isSurrogate(symbol) {
    const cp = symbol.codePointAt(0);
    return cp >= 0xD800 && cp <= 0xDFFF;
  }

  function validateAlphabet(raw) {
    if (typeof raw !== 'string') throw new ValidationError('alphabet-type', 'L’alfabeto deve essere un testo.');
    const symbols = Array.from(raw);
    if (symbols.length < 2 || symbols.length > MAX_ALPHABET_SIZE) {
      throw new ValidationError('alphabet-length', 'Servono da 2 a 256 punti di codice distinti.', {size: symbols.length});
    }
    const seen = new Map(), duplicates = [];
    for (const [index, symbol] of symbols.entries()) {
      if (isSurrogate(symbol) || /[\u0000-\u001F\u007F-\u009F\p{Bidi_Control}]/u.test(symbol)) {
        throw new ValidationError('alphabet-symbol', 'Simbolo di controllo, bidirezionale invisibile o surrogato isolato.', {symbol, index});
      }
      if (seen.has(symbol)) duplicates.push({symbol, firstIndex: seen.get(symbol), index});
      else seen.set(symbol, index);
    }
    if (duplicates.length) {
      throw new ValidationError('alphabet-duplicate', 'L’alfabeto contiene simboli ripetuti.', {duplicates});
    }
    return Object.freeze({symbols: Object.freeze(symbols), size: symbols.length});
  }

  function parseKey(raw) {
    if (typeof raw !== 'string' || !/^[+-]?\d+$/.test(raw.trim())) {
      throw new ValidationError('key-syntax', 'Inserisci un intero decimale con segno facoltativo.');
    }
    const key = Number(raw.trim());
    if (!Number.isSafeInteger(key)) {
      throw new ValidationError('key-range', 'Chiave fuori dall’intervallo degli interi rappresentabili esattamente.');
    }
    return key === 0 ? 0 : key;
  }

  function normalizeKey(key, size) {
    if (!Number.isSafeInteger(key)) throw new ValidationError('key-range', 'Chiave intera non valida.');
    if (!Number.isInteger(size) || size < 2 || size > MAX_ALPHABET_SIZE) {
      throw new ValidationError('alphabet-length', 'Dimensione dell’alfabeto non valida.');
    }
    return ((key % size) + size) % size;
  }

  function validateMode(operation, outsidePolicy) {
    if (!['encrypt', 'decrypt'].includes(operation)) {
      throw new ValidationError('operation', 'Operazione non valida.');
    }
    if (!['preserve', 'drop'].includes(outsidePolicy)) {
      throw new ValidationError('outside-policy', 'Politica dei caratteri estranei non valida.');
    }
  }

  function shiftedPair(symbols, inIndex, shift) {
    const outIndex = normalizeKey(inIndex + shift, symbols.length);
    return {input: symbols[inIndex], inIndex, output: symbols[outIndex], outIndex};
  }

  function signedShift(key, operation) {
    return operation === 'decrypt' && key !== 0 ? -key : key;
  }

  function createCaesar({alphabet, key, operation, outsidePolicy}) {
    const {symbols, size} = validateAlphabet(alphabet);
    const effectiveKey = normalizeKey(key, size);
    validateMode(operation, outsidePolicy);
    // Normalizzare prima della somma mantiene i calcoli esatti anche per chiavi molto grandi.
    const shift = signedShift(effectiveKey, operation);
    const indices = new Map(symbols.map((symbol, index) => [symbol, index]));
    const mapping = Object.freeze(symbols.map((_, inIndex) => Object.freeze(shiftedPair(symbols, inIndex, shift))));

    function inspect(symbol) {
      if (typeof symbol !== 'string' || Array.from(symbol).length !== 1 || isSurrogate(symbol)) {
        throw new ValidationError('text-symbol', 'Serve un punto di codice Unicode valido.');
      }
      const inIndex = indices.get(symbol);
      if (inIndex === undefined) {
        const preserve = outsidePolicy === 'preserve';
        return {
          input: symbol, inIndex: null, shift, rawIndex: null, outIndex: null,
          output: preserve ? symbol : '', status: preserve ? 'preserved' : 'dropped'
        };
      }
      return {...mapping[inIndex], shift, rawIndex: inIndex + shift, status: 'mapped'};
    }

    function transform(text) {
      if (typeof text !== 'string') throw new ValidationError('text-type', 'Il messaggio deve essere un testo.');
      let output = '', total = 0, mapped = 0, preserved = 0, dropped = 0;
      for (const symbol of text) {
        if (isSurrogate(symbol)) {
          throw new ValidationError('text-symbol', 'Il messaggio contiene un surrogato isolato.', {index: total});
        }
        total++;
        const index = indices.get(symbol);
        if (index !== undefined) {
          output += mapping[index].output;
          mapped++;
        } else if (outsidePolicy === 'preserve') {
          output += symbol;
          preserved++;
        } else {
          dropped++;
        }
      }
      return {output, total, mapped, preserved, dropped};
    }

    return Object.freeze({symbols, size, key, effectiveKey, shift, operation, outsidePolicy, mapping, inspect, transform});
  }

  const MAX_KEYWORD_SIZE = 256;

  function keywordData(raw, indices) {
    if (typeof raw !== 'string') throw new ValidationError('keyword-type', 'La chiave deve essere un testo.');
    const symbols = Array.from(raw);
    if (!symbols.length || symbols.length > MAX_KEYWORD_SIZE) {
      throw new ValidationError('keyword-length', 'Servono da 1 a 256 punti di codice nella chiave.', {size: symbols.length});
    }
    const keyIndices = symbols.map((symbol, index) => {
      if (!indices.has(symbol)) {
        throw new ValidationError('keyword-symbol', 'Il simbolo della chiave non appartiene all’alfabeto.', {symbol, index, position: index + 1});
      }
      return indices.get(symbol);
    });
    return Object.freeze({symbols: Object.freeze(symbols), size: symbols.length, indices: Object.freeze(keyIndices)});
  }

  function validateVigenereKey(raw, alphabet) {
    const {symbols} = validateAlphabet(alphabet);
    return keywordData(raw, new Map(symbols.map((symbol, index) => [symbol, index])));
  }

  function createVigenere({alphabet, keyword, operation, outsidePolicy}) {
    const {symbols, size} = validateAlphabet(alphabet);
    validateMode(operation, outsidePolicy);
    const indices = new Map(symbols.map((symbol, index) => [symbol, index]));
    const key = keywordData(keyword, indices);
    const {symbols: keySymbols, indices: keyIndices, size: period} = key;

    function requireIndex(index, length, code, message) {
      if (!Number.isInteger(index) || index < 0 || index >= length) throw new ValidationError(code, message);
    }
    function checkKeyPosition(position) {
      requireIndex(position, period, 'key-position', 'Posizione della chiave fuori intervallo.');
    }
    function checkAlphabetIndex(index) {
      requireIndex(index, size, 'alphabet-index', 'Indice dell’alfabeto fuori intervallo.');
    }
    function describe(symbol, keyIndex, keyPosition) {
      const inIndex = indices.get(symbol);
      if (inIndex === undefined) {
        const preserve = outsidePolicy === 'preserve';
        return {
          input: symbol, inIndex: null, keyPosition: null, keySymbol: null, keyIndex: null,
          shift: null, rawIndex: null, outIndex: null, output: preserve ? symbol : '',
          status: preserve ? 'preserved' : 'dropped'
        };
      }
      const shift = signedShift(keyIndex, operation);
      const rawIndex = inIndex + shift, outIndex = normalizeKey(rawIndex, size);
      return {input: symbol, inIndex, output: symbols[outIndex], outIndex,
        keyPosition, keySymbol: symbols[keyIndex], keyIndex, shift, rawIndex, status: 'mapped'};
    }
    function inspectAtShift(symbol, keyIndex, keyPosition) {
      if (typeof symbol !== 'string' || Array.from(symbol).length !== 1 || isSurrogate(symbol)) {
        throw new ValidationError('text-symbol', 'Serve un punto di codice Unicode valido.');
      }
      return describe(symbol, keyIndex, keyPosition);
    }
    function inspect(symbol, keyPosition) {
      checkKeyPosition(keyPosition);
      return Object.freeze(inspectAtShift(symbol, keyIndices[keyPosition], keyPosition));
    }
    // Esplorazione di una riga canonica della tavola, senza inventare una posizione nella keyword.
    function inspectShift(symbol, keyIndex) {
      checkAlphabetIndex(keyIndex);
      return Object.freeze(inspectAtShift(symbol, keyIndex, null));
    }
    function mappingForKeyPosition(position) {
      checkKeyPosition(position);
      const shift = signedShift(keyIndices[position], operation);
      return Object.freeze(symbols.map((_, index) => Object.freeze(shiftedPair(symbols, index, shift))));
    }
    function tableCell(keyIndex, plainIndex) {
      checkAlphabetIndex(keyIndex);
      checkAlphabetIndex(plainIndex);
      return Object.freeze(shiftedPair(symbols, plainIndex, keyIndex));
    }
    function transform(text) {
      if (typeof text !== 'string') throw new ValidationError('text-type', 'Il messaggio deve essere un testo.');
      let output = '', total = 0, mapped = 0, preserved = 0, dropped = 0;
      const steps = [];
      for (const symbol of text) {
        if (isSurrogate(symbol)) throw new ValidationError('text-symbol', 'Il messaggio contiene un surrogato isolato.', {index: total});
        const position = mapped % period;
        const detail = describe(symbol, keyIndices[position], position);
        const isMapped = detail.status === 'mapped';
        detail.inputPosition = total;
        detail.mappedPosition = isMapped ? mapped : null;
        detail.nextKeyPosition = isMapped ? (position + 1) % period : position;
        steps.push(Object.freeze(detail));
        output += detail.output;
        total++;
        if (detail.status === 'mapped') mapped++;
        else if (detail.status === 'preserved') preserved++;
        else dropped++;
      }
      return Object.freeze({output, total, mapped, preserved, dropped, steps: Object.freeze(steps)});
    }
    return Object.freeze({symbols, size, keyword, keySymbols, keyIndices, period, operation, outsidePolicy,
      inspect, inspectShift, transform, mappingForKeyPosition, tableCell});
  }

  const api = Object.freeze({DEFAULT_ALPHABET, PRESETS, MAX_ALPHABET_SIZE, validateAlphabet, parseKey, normalizeKey, createCaesar, MAX_KEYWORD_SIZE, validateVigenereKey, createVigenere});
  if (typeof module !== 'undefined') module.exports = api;
  else root.SteganoCrypto = api;
})(globalThis);
