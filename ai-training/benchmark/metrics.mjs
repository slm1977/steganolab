const rate = (numerator, denominator) => ({
  numerator, denominator, value: denominator ? numerator / denominator : null,
});
const count = (rows, predicate) => rows.filter(predicate).length;
const byStatus = status => row => row.outcome.status === status;
const call = row => row.expected.kind === 'call';
const semantic = row => call(row) ? row.outcome.exact_match : row.outcome.no_call;
const terminated = row => row.stop_id === 1 || row.stop_id === 106;
const groupBy = (rows, key, summarize) => Object.fromEntries(
  [...new Set(rows.map(key))].sort().map(value => [value, summarize(rows.filter(row => key(row) === value))]),
);
const finite = value => typeof value === 'number' && Number.isFinite(value);

function quality(rows) {
  const positives = rows.filter(call);
  const negatives = rows.filter(row => !call(row));
  const attempts = rows.filter(row => row.outcome.attempted_call);
  const noCalls = negatives.filter(row => row.outcome.no_call);
  return {
    accuracy: rate(count(rows, semantic), rows.length),
    exact_match: rate(count(positives, row => row.outcome.exact_match), positives.length),
    function_selection: rate(count(positives, row => row.outcome.correct_function), positives.length),
    formal_validity: rate(count(attempts, byStatus('valid')), attempts.length),
    valid_calls: count(rows, byStatus('valid')),
    no_call: rate(noCalls.length, negatives.length),
    terminated_no_call: rate(count(noCalls, terminated), negatives.length),
    false_activation: rate(count(negatives, row => row.outcome.false_activation), negatives.length),
    attempted_activation: rate(count(negatives, row => row.outcome.attempted_call), negatives.length),
    invalid: count(rows, byStatus('invalid')),
    incomplete: count(rows, row => row.outcome.incomplete),
    multiple: count(rows, row => row.outcome.multiple),
    runtime_errors: count(rows, byStatus('runtime_error')),
    token_limit: count(rows, row => row.stop_reason === 'max_new_tokens'),
    clarification: {
      empty: count(noCalls, row => row.outcome.clarification_text === ''),
      exact_reference_text: rate(count(noCalls, row => row.outcome.clarification_exact_text), noCalls.length),
    },
  };
}

function parameterAccuracy(rows) {
  const byParameter = new Map();
  for (const row of rows.filter(call)) {
    for (const [parameter, value] of Object.entries(row.expected.arguments)) {
      const key = row.expected.name + '.' + parameter;
      if (!byParameter.has(key)) byParameter.set(key, []);
      const correctFunction = row.outcome.correct_function;
      byParameter.get(key).push({
        value, correctFunction,
        correct: correctFunction && row.interpretation.arguments[parameter] === value,
      });
    }
  }
  const scores = group => {
    const correct = count(group, item => item.correct);
    return {
      accuracy: rate(correct, group.length),
      given_valid_correct_function: rate(correct, count(group, item => item.correctFunction)),
    };
  };
  return Object.fromEntries([...byParameter.entries()].sort().map(([key, group]) => [
    key, { ...scores(group), by_value: groupBy(group, item => String(item.value), scores) },
  ]));
}

function statistics(values) {
  if (!values.length) return { count: 0, mean: null, p50: null, p95: null };
  values.sort((a, b) => a - b);
  const percentile = fraction => {
    const index = (values.length - 1) * fraction;
    const floor = Math.floor(index);
    return values[floor] + (values[Math.ceil(index)] - values[floor]) * (index - floor);
  };
  return {
    count: values.length, mean: values.reduce((sum, item) => sum + item, 0) / values.length,
    p50: percentile(0.5), p95: percentile(0.95),
  };
}

export function summarize(rows, planned) {
  const inferred = rows.filter(row => row.error === null);
  const timing = key => statistics(inferred.map(row => row.timing?.[key]).filter(finite));
  const tokens = key => statistics(inferred.map(row => row[key]?.length).filter(finite));
  const throughput = inferred.filter(row => row.timing?.generation_ms > 0 && row.output_ids);
  const outputTokens = throughput.reduce((sum, row) => sum + row.output_ids.length, 0);
  const generationMs = throughput.reduce((sum, row) => sum + row.timing.generation_ms, 0);
  return {
    planned, recorded: rows.length, unmeasured: planned - rows.length,
    overall: quality(rows),
    by_function: groupBy(rows.filter(call), row => row.expected.name, quality),
    by_parameter: parameterAccuracy(rows),
    by_category: groupBy(rows, row => row.category, quality),
    by_language: groupBy(rows, row => row.language, quality),
    performance: {
      total_ms: timing('total_ms'), generation_ms: timing('generation_ms'), first_token_ms: timing('first_token_ms'),
      input_tokens: tokens('input_ids'), output_tokens: tokens('output_ids'),
      throughput: { count: throughput.length, output_tokens: outputTokens, generation_ms: generationMs,
        tokens_per_second: generationMs ? outputTokens * 1000 / generationMs : null },
    },
  };
}

export function csv(rows) {
  const encode = value => {
    if (value === undefined || value === null) return '""';
    let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const columns = ['id', 'question', 'language', 'category', 'expected', 'target_text', 'raw', 'stop_id',
    'stop_reason', 'interpretation', 'outcome', 'input_tokens', 'output_tokens', 'total_ms',
    'generation_ms', 'first_token_ms', 'error'];
  return [columns.join(','), ...rows.map(row => {
    const fields = { ...row, ...row.timing, input_tokens: row.input_ids?.length, output_tokens: row.output_ids?.length };
    return columns.map(key => encode(fields[key])).join(',');
  })].join('\r\n') + '\r\n';
}
