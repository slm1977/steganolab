import { createInterface } from 'node:readline';
import {
  PROTOCOL, datasetReference, promptFor, resultRecord, selectCases, splitSequence, verifyTokenMap,
} from './protocol.mjs';
import { csv, summarize } from './metrics.mjs';

const commands = {
  plan: ({ rows, mode }) => ({
    protocol: PROTOCOL, cases: selectCases(rows, mode).map(row => ({ row, prompt: promptFor(row) })),
  }),
  reference: ({ manifest, lock, split }) => datasetReference(manifest, lock, split),
  tokens: ({ encodings, eosIds }) => verifyTokenMap(encodings, eosIds),
  sequence: ({ inputIds, sequence }) => splitSequence(inputIds, sequence),
  record: ({ row, detail }) => resultRecord(row, detail),
  export: ({ rows, planned }) => ({ summary: summarize(rows, planned), csv: csv(rows) }),
};

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  try {
    const { command, payload } = JSON.parse(line);
    if (!Object.hasOwn(commands, command)) throw new Error('Comando benchmark sconosciuto.');
    process.stdout.write(JSON.stringify({ value: commands[command](payload) ?? null }) + '\n');
  } catch (error) {
    process.stdout.write(JSON.stringify({ error: error.message }) + '\n');
  }
}
