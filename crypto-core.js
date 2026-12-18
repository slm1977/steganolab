/* Motore puro del cifrario di Cesare su punti di codice Unicode.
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

  function createCaesar({alphabet, key, operation, outsidePolicy}) {
    const {symbols, size} = validateAlphabet(alphabet);
    const effectiveKey = normalizeKey(key, size);
    if (!['encrypt', 'decrypt'].includes(operation)) {
      throw new ValidationError('operation', 'Operazione non valida.');
    }
    if (!['preserve', 'drop'].includes(outsidePolicy)) {
      throw new ValidationError('outside-policy', 'Politica dei caratteri estranei non valida.');
    }
    // Normalizzare prima della somma mantiene i calcoli esatti anche per chiavi molto grandi.
    const shift = operation === 'decrypt' && effectiveKey !== 0 ? -effectiveKey : effectiveKey;
    const indices = new Map(symbols.map((symbol, index) => [symbol, index]));
    const mapping = Object.freeze(symbols.map((input, inIndex) => {
      const outIndex = normalizeKey(inIndex + shift, size);
      return Object.freeze({input, inIndex, output: symbols[outIndex], outIndex});
    }));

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

  const api = Object.freeze({DEFAULT_ALPHABET, PRESETS, MAX_ALPHABET_SIZE, validateAlphabet, parseKey, normalizeKey, createCaesar});
  if (typeof module !== 'undefined') module.exports = api;
  else root.SteganoCrypto = api;
})(globalThis);
