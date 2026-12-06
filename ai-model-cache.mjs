const modelCaches = new Map([
  ['transformers-cache', 'Transformers.js'],
  ['webllm/model', 'WebLLM'],
  ['webllm/config', 'WebLLM'],
]);
const runtimeCache = 'webllm/wasm';

export function hubModelId(address) {
  const url = new URL(address);
  if (url.origin !== 'https://huggingface.co') return null;
  const match = url.pathname.match(/^\/([\w.-]+(?:\/[\w.-]+)?)\/resolve\/[^/]+\/.+$/);
  return match?.[1] ?? null;
}

async function* cacheFiles(storage, names) {
  const existing = new Set(await storage.keys());
  for (const name of names) {
    if (!existing.has(name)) continue;
    const cache = await storage.open(name);
    for (const request of await cache.keys()) {
      yield { name, cache, request };
    }
  }
}

async function countBytes(cache, request) {
  try {
    const response = await cache.match(request);
    if (!response?.body) return null;
    const reader = response.body.getReader();
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) return bytes;
        bytes += value.byteLength;
      }
    } finally {
      reader.releaseLock();
    }
  } catch {
    return null;
  }
}

function tally(entry, bytes) {
  entry.files += 1;
  if (bytes === null) entry.unknown += 1;
  else entry.bytes += bytes;
}

export async function inspectModelCache(storage) {
  const models = new Map();
  const runtime = { files: 0, bytes: 0, unknown: 0 };
  for await (const { name, cache, request } of cacheFiles(storage, [...modelCaches.keys(), runtimeCache])) {
    if (name === runtimeCache) {
      tally(runtime, await countBytes(cache, request));
      continue;
    }
    const id = hubModelId(request.url);
    if (!id) continue;
    const family = modelCaches.get(name);
    const key = family + ':' + id;
    if (!models.has(key)) models.set(key, { id, family, files: 0, bytes: 0, unknown: 0 });
    tally(models.get(key), await countBytes(cache, request));
  }
  return { models: [...models.values()].sort((a, b) => a.family.localeCompare(b.family) || a.id.localeCompare(b.id)), runtime };
}

export async function deleteCachedModel(storage, { family, id }) {
  const names = [...modelCaches.keys()].filter(name => modelCaches.get(name) === family);
  let removed = 0;
  let failed = 0;
  for await (const { cache, request } of cacheFiles(storage, names)) {
    if (hubModelId(request.url) !== id) continue;
    try {
      if (await cache.delete(request)) removed += 1;
    } catch {
      failed += 1;
    }
  }
  return { removed, failed };
}
