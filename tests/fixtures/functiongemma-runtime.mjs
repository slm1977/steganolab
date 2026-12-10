// Sostituto offline del runtime, usato solo dal server della suite UI.
export const env = { version: '3.7.2 (simulato)' };

export class TextStreamer {
  constructor(tokenizer, options) {
    Object.assign(this, options);
  }
}

const tokens = new Map([
  ['<eos>', 1], ['<bos>', 2], ['<start_function_declaration>', 46], ['<end_function_declaration>', 47],
  ['<start_function_call>', 48], ['<end_function_call>', 49], ['<start_function_response>', 50],
  ['<end_function_response>', 51], ['<escape>', 52], ['<start_of_turn>', 105], ['<end_of_turn>', 106],
]);
const call = '<start_function_call>call:showBitPlane{channel:<escape>G<escape>,bit:0}<end_function_call><start_function_response>';

export async function pipeline(task, name, { device, dtype, revision, progress_callback }) {
  if (task !== 'text-generation' || device !== 'wasm' || dtype !== 'q4') throw Error('Pipeline CPU attesa');
  const url = `https://huggingface.co/${name}/resolve/main/onnx/model_q4.onnx`;
  const cache = await caches.open('transformers-cache');
  if (!await cache.match(url)) await cache.put(url, new Response('fixture q4'));
  progress_callback({ status: 'progress', file: 'model_q4.onnx', progress: 50 });
  if (name === 'test/slow-cpu') await new Promise(() => {});

  let prompt;
  const tokenizer = (value, { add_special_tokens, truncation }) => {
    if (add_special_tokens !== false || truncation !== false ||
        !value.startsWith('<bos><start_of_turn>developer\n') || !value.endsWith('<start_of_turn>model\n')) {
      throw Error('Formato raw atteso');
    }
    prompt = value;
    return { input_ids: { data: BigInt64Array.of(2n, 105n, 10n, 106n, 105n) } };
  };
  tokenizer.encode = (marker, { add_special_tokens }) => {
    if (add_special_tokens) throw Error('Token speciali aggiunti');
    return [tokens.get(marker)];
  };
  tokenizer.decode = (ids, { skip_special_tokens }) => {
    if (skip_special_tokens !== false || ids.includes(2) || ids.at(-1) !== 50) throw Error('Decodifica grezza attesa');
    return call;
  };

  const generate = async (messages, options) => {
    if (!Array.isArray(messages) || messages[0].role !== 'system' || options.max_new_tokens !== 128) {
      throw Error('Percorso di conversazione atteso');
    }
    options.streamer.callback_function('Risposta ');
    await new Promise(resolve => setTimeout(resolve, 30));
    return [{ generated_text: [...messages, { role: 'assistant', content: 'Risposta conversazionale.' }] }];
  };
  generate.tokenizer = tokenizer;
  generate.model = {
    generation_config: { eos_token_id: [1, 50, 106] },
    config: { max_position_embeddings: 32768 },
    async generate({ input_ids, eos_token_id, max_new_tokens, do_sample, streamer }) {
      if (eos_token_id.join(',') !== '1,50,106' || max_new_tokens !== 64 || do_sample) {
        throw Error('Parametri Function Calling inattesi');
      }
      if (prompt.includes('Errore simulato')) throw Error('Errore simulato nel modello');
      streamer.token_callback_function([48n]);
      if (prompt.includes('Interruzione simulata')) await new Promise(() => {});
      if (revision) await new Promise(resolve => setTimeout(resolve, 50));
      return { data: BigInt64Array.of(...input_ids.data, 48n, 6639n, 52n, 49n, 50n) };
    },
  };
  return generate;
}
