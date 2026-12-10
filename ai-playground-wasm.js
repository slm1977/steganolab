// Esegue Transformers.js su CPU senza occupare il thread dell'interfaccia.
import {
  FUNCTION_GEMMA_MODEL, interpretFunctionGemma, serializeFunctionGemma,
  sliceFunctionGemmaOutput, validateFunctionGemmaOptions, verifyFunctionGemmaTokenizer,
} from './ai-functiongemma.mjs';

let generator;
let TextStreamer;
let loadedModel;
let runtimeVersion;

self.onmessage = async ({ data }) => {
  let phase = data.command === 'load' ? 'caricamento' : 'inferenza';
  const trace = data.command === 'function-call' && data.captureTokens === true ? {} : null;
  try {
    if (data.command === 'load') {
      const transformers = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2');
      TextStreamer = transformers.TextStreamer;
      generator = await transformers.pipeline('text-generation', data.model, {
        device: 'wasm',
        dtype: 'q4',
        ...(data.revision ? { revision: data.revision } : {}),
        progress_callback: ({ status, file, progress }) => {
          self.postMessage({ type: 'progress', progress: { status, file, progress } });
        },
      });
      loadedModel = data.model;
      runtimeVersion = transformers.env.version;
      self.postMessage({ type: 'result', runtimeVersion });
      return;
    }

    if (data.command === 'function-call') {
      const start = performance.now();
      phase = 'validazione';
      if (loadedModel !== FUNCTION_GEMMA_MODEL) {
        throw new Error('Function Calling richiede FunctionGemma 270M ONNX su CPU (WASM).');
      }
      const { question, tools, max, temperature } = data;
      validateFunctionGemmaOptions(temperature, max);
      const prompt = serializeFunctionGemma(question, tools);

      phase = 'tokenizzazione';
      const { tokenizer, model } = generator;
      const eosTokenIds = model.generation_config?.eos_token_id;
      verifyFunctionGemmaTokenizer(tokenizer, eosTokenIds);
      const inputs = tokenizer(prompt, { add_special_tokens: false, truncation: false });
      const inputIds = inputs.input_ids.data;
      if (trace) trace.inputIds = Array.from(inputIds, Number);
      if (inputIds[0] !== 2n || inputIds.includes(2n, 1)) {
        throw new Error('Il prompt tokenizzato deve iniziare con un solo BOS.');
      }
      if (inputIds.length + max > model.config.max_position_embeddings) {
        throw new Error('Il prompt e il limite di generazione superano la finestra del modello.');
      }
      self.postMessage({ type: 'prompt', prompt });

      phase = 'inferenza';
      let firstTokenMs = null;
      const streamer = new TextStreamer(tokenizer, {
        skip_prompt: true,
        callback_function: () => {},
        token_callback_function: () => {
          if (firstTokenMs !== null) return;
          firstTokenMs = performance.now() - start;
          self.postMessage({ type: 'first-token' });
        },
      });
      const sequence = await model.generate({
        ...inputs,
        eos_token_id: eosTokenIds,
        max_new_tokens: max,
        do_sample: temperature > 0,
        ...(temperature > 0 ? { temperature, top_p: 1 } : {}),
        streamer,
      });
      const generationMs = performance.now() - start;

      phase = 'decodifica';
      if (trace) trace.returnedSequence = Array.from(sequence.data, Number);
      const { ids, stopId, reachedLimit } = sliceFunctionGemmaOutput(inputIds, sequence.data, max);
      if (trace) Object.assign(trace, { outputIds: ids, stopId, reachedLimit });
      const raw = tokenizer.decode(ids, { skip_special_tokens: false, clean_up_tokenization_spaces: false });
      phase = 'interpretazione';
      const interpretation = interpretFunctionGemma(raw, tools, stopId);
      self.postMessage({
        type: 'result',
        raw,
        interpretation,
        ...(trace && { inputIds: trace.inputIds, outputIds: trace.outputIds }),
        metrics: {
          model: loadedModel, runtimeVersion, dtype: 'q4', device: 'wasm', max, temperature,
          inputTokens: inputIds.length, outputTokens: ids.length, firstTokenMs, generationMs,
          totalMs: performance.now() - start, stopId, reachedLimit,
        },
      });
      return;
    }

    const { messages, max, temperature } = data;
    const streamer = new TextStreamer(generator.tokenizer, {
      skip_prompt: true,
      callback_function: (text) => self.postMessage({ type: 'text', text }),
    });
    const [result] = await generator(messages, {
      max_new_tokens: max,
      do_sample: temperature > 0,
      ...(temperature > 0 ? { temperature, top_p: 1 } : {}),
      streamer,
    });
    const generated = result.generated_text;
    const answer = Array.isArray(generated) ? generated.at(-1)?.content : generated;
    self.postMessage({ type: 'result', answer: answer ?? '' });
  } catch (error) {
    if (data.command === 'load') console.error('Caricamento Transformers.js su CPU:', error);
    self.postMessage({
      type: 'error', message: error.message || String(error), phase, stack: error.stack,
      ...(trace && { trace }),
    });
  }
};
