export const FUNCTION_GEMMA_MODEL = 'onnx-community/functiongemma-270m-it-ONNX';

const developer = 'You are a model that can do function calling with the following functions';
const startCall = '<start_function_call>';
const endCall = '<end_function_call>';
const stops = new Map([
  [1, '<eos>'],
  [50, '<start_function_response>'],
  [106, '<end_of_turn>'],
]);
const markers = new Map([
  ...stops,
  [2, '<bos>'],
  [46, '<start_function_declaration>'],
  [47, '<end_function_declaration>'],
  [48, startCall],
  [49, endCall],
  [51, '<end_function_response>'],
  [52, '<escape>'],
  [105, '<start_of_turn>'],
]);
const reservedToken = /\[multimodal\]|<(?:bos|eos|pad|unk|mask|escape|unused\d+|(?:start|end)_(?:of_(?:turn|image)|function_(?:call|declaration|response)|receiver)|image_soft_token)>/;
const identifier = /^[A-Za-z_]\w*$/;
const reservedParameter = new Set(['description', 'type', 'properties', 'required', 'nullable']);
const scalarTypes = new Set(['string', 'integer', 'number', 'boolean']);

const channel = { type: 'string', description: 'Canale colore RGB.', enum: ['R', 'G', 'B'] };
const integer = (description, minimum, maximum) => ({
  type: 'integer', description, minimum, ...(maximum === undefined ? {} : { maximum }),
});
const tool = (name, description, properties) => ({
  type: 'function',
  function: {
    name, description,
    parameters: { type: 'object', properties, required: Object.keys(properties) },
  },
});

export const FUNCTION_GEMMA_PRESETS = [
  tool('showBitPlane', 'Visualizza un piano di bit di un canale RGB. LSB = 0, MSB = 7.', {
    channel, bit: integer('Posizione del bit, da 0 a 7 inclusi.', 0, 7),
  }),
  tool('getPixelChannel', 'Legge il valore di un canale del pixel alle coordinate date.', {
    x: integer('Coordinata orizzontale, intero non negativo.', 0),
    y: integer('Coordinata verticale, intero non negativo.', 0), channel,
  }),
  tool('decimalToBinary', 'Converte in binario un intero decimale da 0 a 255.', {
    value: integer('Valore decimale, da 0 a 255 inclusi.', 0, 255),
  }),
  tool('getRemainingCapacity', 'Indica quanti byte si possono ancora nascondere.', {}),
  tool('explainChannelDifference', 'Chiede una spiegazione della variazione di un canale RGB.', { channel }),
  tool('startExercise', 'Avvia un esercizio su bit meno significativi, bit più significativi, RGB o UTF-8.', {
    topic: { type: 'string', description: 'Argomento dell’esercizio.', enum: ['LSB', 'MSB', 'RGB', 'UTF8'] },
  }),
];

function checkKeys(object, allowed, location) {
  if (!object || typeof object !== 'object' || Array.isArray(object)) {
    throw new Error(`${location} deve essere un oggetto.`);
  }
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) throw new Error(`${location} contiene il campo non supportato «${key}».`);
  }
}

function checkText(text, location) {
  if (typeof text !== 'string' || !text.trim() || reservedToken.test(text)) {
    throw new Error(`${location} deve contenere testo senza token di controllo FunctionGemma.`);
  }
}

function checkProperty(property, location) {
  checkKeys(property, ['type', 'description', 'enum', 'minimum', 'maximum'], location);
  const { type, description, minimum, maximum } = property;
  if (!scalarTypes.has(type)) throw new Error(`${location} ha un tipo non supportato.`);
  checkText(description, location + '.description');
  if (Object.hasOwn(property, 'enum')) {
    const values = property.enum;
    if (type !== 'string' || !Array.isArray(values) || !values.length || new Set(values).size !== values.length) {
      throw new Error(`${location}.enum deve elencare stringhe distinte.`);
    }
    for (const value of values) checkText(value, location + '.enum');
  }
  for (const key of ['minimum', 'maximum']) {
    if (!Object.hasOwn(property, key)) continue;
    const value = property[key];
    if (type === 'integer' ? !Number.isSafeInteger(value) : type !== 'number' || !Number.isFinite(value)) {
      throw new Error(`${location}.${key} deve essere un limite compatibile con il tipo.`);
    }
  }
  if (minimum > maximum) throw new Error(`${location} ha minimum maggiore di maximum.`);
}

export function validateTools(tools) {
  if (!Array.isArray(tools)) throw new Error('Le definizioni devono essere un array JSON di strumenti.');
  const names = new Set();
  for (const [index, entry] of tools.entries()) {
    const location = `Strumento ${index + 1}`;
    checkKeys(entry, ['type', 'function'], location);
    if (entry.type !== 'function') throw new Error(`${location} deve avere type "function".`);
    checkKeys(entry.function, ['name', 'description', 'parameters'], location + '.function');
    const { name, description, parameters } = entry.function;
    if (typeof name !== 'string' || !identifier.test(name) || names.has(name)) {
      throw new Error(`${location} ha un nome non valido o duplicato.`);
    }
    names.add(name);
    checkText(description, name + '.description');
    checkKeys(parameters, ['type', 'properties', 'required', 'additionalProperties'], name + '.parameters');
    if (parameters.type !== 'object' ||
        (Object.hasOwn(parameters, 'additionalProperties') && parameters.additionalProperties !== false)) {
      throw new Error(`${name}.parameters deve descrivere un oggetto con proprietà note.`);
    }
    const properties = Object.hasOwn(parameters, 'properties') ? parameters.properties : {};
    if (!properties || typeof properties !== 'object' || Array.isArray(properties)) {
      throw new Error(`${name}.parameters.properties deve essere un oggetto.`);
    }
    for (const [key, property] of Object.entries(properties)) {
      if (!identifier.test(key) || reservedParameter.has(key)) {
        throw new Error(`${name} ha un nome di parametro non supportato: «${key}».`);
      }
      checkProperty(property, `${name}.${key}`);
    }
    const required = Object.hasOwn(parameters, 'required') ? parameters.required : [];
    if (!Array.isArray(required) || new Set(required).size !== required.length ||
        required.some(key => typeof key !== 'string' || !Object.hasOwn(properties, key))) {
      throw new Error(`${name}.parameters.required deve elencare proprietà dichiarate e distinte.`);
    }
  }
  return tools;
}

export function validateFunctionGemmaOptions(temperature, max) {
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2 ||
      !Number.isInteger(max) || max < 1 || max > 2048) {
    throw new Error('Temperatura o massimo di nuovi token fuori intervallo.');
  }
}

const quoted = value => `<escape>${value}<escape>`;

function declaration({ function: { name, description, parameters } }) {
  const { properties = {}, required = [] } = parameters;
  const fields = Object.keys(properties).sort().map(key => {
    const property = properties[key];
    const parts = [`description:${quoted(property.description)}`];
    if (property.enum) parts.push(`enum:[${property.enum.map(quoted).join(',')}]`);
    parts.push(`type:${quoted(property.type.toUpperCase())}`);
    return `${key}:{${parts.join(',')}}`;
  });
  const params = [];
  if (fields.length) params.push(`properties:{${fields.join(',')}}`);
  if (required.length) params.push(`required:[${required.map(quoted).join(',')}]`);
  params.push('type:<escape>OBJECT<escape>');
  return `<start_function_declaration>declaration:${name}{description:${quoted(description)},parameters:{${params.join(',')}}}<end_function_declaration>`;
}

export function serializeFunctionGemma(question, tools) {
  checkText(question, 'La domanda');
  validateTools(tools);
  return `<bos><start_of_turn>developer\n${developer}${tools.map(declaration).join('')}<end_of_turn>\n`
    + `<start_of_turn>user\n${question.trim()}<end_of_turn>\n<start_of_turn>model\n`;
}

const invalid = message => ({ status: 'invalid', message });

function readArguments(body, { properties = {}, required = [] }) {
  const values = new Map();
  const argument = /\s*([A-Za-z_]\w*)\s*:\s*(?:<escape>([\s\S]*?)<escape>|(true|false|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?))\s*/y;
  let index = 0;
  if (body.trim()) {
    do {
      argument.lastIndex = index;
      const match = argument.exec(body);
      if (!match) return invalid('Sintassi degli argomenti non valida.');
      const [, key, string, literal] = match;
      if (!Object.hasOwn(properties, key)) return invalid(`Parametro sconosciuto «${key}».`);
      if (values.has(key)) return invalid(`Parametro duplicato «${key}».`);
      const value = string ?? JSON.parse(literal);
      const { type, enum: choices, minimum, maximum } = properties[key];
      const validType = type === 'integer' ? Number.isSafeInteger(value)
        : type === 'number' ? Number.isFinite(value) : typeof value === type;
      if (!validType) return invalid(`Tipo non valido per «${key}» (atteso ${type}).`);
      if (typeof value === 'string' && reservedToken.test(value)) {
        return invalid(`Token di controllo nel parametro «${key}».`);
      }
      if (choices && !choices.includes(value)) return invalid(`Valore fuori enum per «${key}».`);
      if (value < minimum || value > maximum) return invalid(`Valore fuori intervallo per «${key}».`);
      values.set(key, value);
      index = argument.lastIndex;
      if (index === body.length) break;
      if (body[index] !== ',') return invalid('Separatore degli argomenti non valido.');
      index += 1;
    } while (true);
  }
  for (const key of required) {
    if (!values.has(key)) return invalid(`Parametro obbligatorio mancante «${key}».`);
  }
  return { status: 'valid', arguments: Object.fromEntries(values) };
}

export function interpretFunctionGemma(raw, tools, stopId = null) {
  const stop = stops.get(stopId);
  if (stopId !== null && (!stop || !raw.endsWith(stop))) {
    return invalid('Token di arresto incoerente con l’output decodificato.');
  }
  const text = (stop ? raw.slice(0, -stop.length) : raw).trim();
  const start = text.indexOf(startCall);
  if (start > 0) return invalid('Testo spurio prima della chiamata.');
  if (start === -1) {
    if (stopId === 50 || reservedToken.test(text) || /<\/?(?:start|end)_function|^(?:call\s*:|[\[{])/.test(text)) {
      return invalid('Output strutturato privo di una chiamata valida.');
    }
    return { status: 'no-call', message: 'Il modello non ha emesso una chiamata.' };
  }
  if (text.includes(startCall, startCall.length)) return invalid('Più chiamate nella stessa risposta.');
  const end = text.indexOf(endCall, startCall.length);
  if (end === -1) return { status: 'incomplete', message: 'Manca il delimitatore di fine chiamata.' };
  if (text.slice(end + endCall.length).trim()) return invalid('Testo spurio dopo la chiamata.');
  const match = /^call:([A-Za-z_]\w*)\{([\s\S]*)\}$/.exec(text.slice(startCall.length, end));
  if (!match) return invalid('Sintassi della chiamata non valida.');
  const [, name, body] = match;
  const definition = tools.find(entry => entry.function.name === name);
  if (!definition) return invalid(`Funzione non dichiarata «${name}».`);
  const result = readArguments(body, definition.function.parameters);
  return result.status === 'valid'
    ? { ...result, name, message: 'Chiamata valida per la simulazione.' }
    : result;
}

export function verifyFunctionGemmaTokenizer(tokenizer, eosTokenIds) {
  if (!Array.isArray(eosTokenIds) || eosTokenIds.length !== stops.size ||
      new Set(eosTokenIds).size !== stops.size || eosTokenIds.some(id => !stops.has(id))) {
    throw new Error('Gli stop token del modello non corrispondono alla configurazione FunctionGemma ONNX.');
  }
  for (const [id, marker] of markers) {
    const ids = tokenizer.encode(marker, { add_special_tokens: false });
    if (ids.length !== 1 || Number(ids[0]) !== id) {
      throw new Error(`Token incompatibile con FunctionGemma ONNX: ${marker}.`);
    }
  }
}

export function sliceFunctionGemmaOutput(inputIds, sequence, max) {
  const input = Array.from(inputIds, Number);
  const output = Array.from(sequence, Number);
  if (input[0] !== 2 || input.indexOf(2, 1) !== -1) throw new Error('Il prompt deve iniziare con un solo BOS.');
  if (output.length <= input.length || input.some((id, index) => id !== output[index])) {
    throw new Error('La sequenza generata non ha il prefisso atteso o non contiene nuovi token.');
  }
  const ids = output.slice(input.length);
  const firstStop = ids.findIndex(id => stops.has(id));
  if (ids.length > max || (firstStop !== -1 && firstStop !== ids.length - 1) ||
      (firstStop === -1 && ids.length !== max)) {
    throw new Error('La sequenza generata non rispetta le condizioni di arresto.');
  }
  return { ids, stopId: firstStop === -1 ? null : ids[firstStop], reachedLimit: firstStop === -1 };
}
