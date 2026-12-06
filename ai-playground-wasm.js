// Esegue Transformers.js su CPU senza occupare il thread dell'interfaccia.
let generator;
let TextStreamer;

self.onmessage = async ({ data }) => {
  try {
    if (data.command === 'load') {
      const transformers = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2');
      TextStreamer = transformers.TextStreamer;
      generator = await transformers.pipeline('text-generation', data.model, {
        device: 'wasm',
        dtype: 'q4',
        progress_callback: ({ status, file, progress }) => {
          self.postMessage({ type: 'progress', progress: { status, file, progress } });
        },
      });
      self.postMessage({ type: 'result' });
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
    self.postMessage({ type: 'error', message: error.message || String(error) });
  }
};
