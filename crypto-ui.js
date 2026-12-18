/* Banco di Cesare. Stato della sessione e viste indipendenti dal laboratorio PNG. */
(function () {
  'use strict';
  const C = SteganoCrypto;
  const panel = document.getElementById('cryptography');
  const el = name => panel.querySelector('#crypto-' + name);
  const MAX_TEXT = 16384;
  const DEFAULT_TEXT = 'CIAO MONDO';
  const defaults = () => ({
    alphabetRaw: C.DEFAULT_ALPHABET, keyRaw: '3', operation: 'encrypt',
    inputText: DEFAULT_TEXT, outsidePolicy: 'preserve',
    selectedPosition: 0, selectedMappingIndex: null
  });
  const state = defaults();
  const TOKEN_WINDOW = 80;
  const utf8 = new TextEncoder();
  let current = null, mappingAlphabet = null, mappingButtons = [], mappingShift = null, mappingOperation = null;
  let tokenText = null, tokenStart = -1, tokenButtons = [];
  const DISK_CENTER = 240;
  const OUTER_RADIUS = 195, INNER_RADIUS = 134, RING_WIDTH = 60;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let diskAlphabet = null, diskRings = [], visibleRotation = 0;
  let animationFrame = 0, animationTarget = null, dragFrame = 0, drag = null;

  function codePoint(symbol) {
    return 'U+' + symbol.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
  }
  function symbolLabel(symbol) {
    if (symbol === ' ') return 'SP';
    if (symbol === '\n') return 'LF';
    if (symbol === '\r') return 'CR';
    if (symbol === '\t') return 'TAB';
    if (/[\p{C}\p{M}\p{Z}\p{Default_Ignorable_Code_Point}]/u.test(symbol)) return codePoint(symbol);
    return symbol;
  }
  function symbolDescription(symbol) {
    return symbolLabel(symbol) + ' (' + codePoint(symbol) + ')';
  }
  function alphabetError(error) {
    if (error.code === 'alphabet-duplicate') {
      return error.message + ' ' + error.details.duplicates.map(({symbol, firstIndex, index}) =>
        symbolDescription(symbol) + ' agli indici ' + firstIndex + ' e ' + index).join('; ');
    }
    if (error.code === 'alphabet-symbol') {
      return error.message + ' ' + codePoint(error.details.symbol) + ' all’indice ' + error.details.index + '.';
    }
    return error.message;
  }
  function setError(name, message) {
    el(name).setAttribute('aria-invalid', String(Boolean(message)));
    const error = el(name + '-error');
    if (error.textContent !== message) error.textContent = message;
  }
  function setStatus(message) {
    el('action-status').textContent = message;
  }
  function setAlphabet(raw) {
    state.alphabetRaw = raw;
    el('alphabet').value = raw;
    state.selectedMappingIndex = null;
    update();
  }
  function setKey(key, fromDrag = false) {
    state.keyRaw = String(key);
    el('key').value = state.keyRaw;
    update(fromDrag);
  }
  function setText(text) {
    state.inputText = text;
    el('input').value = text;
    state.selectedMappingIndex = null;
    update();
  }
  function syncFields() {
    el('alphabet').value = state.alphabetRaw;
    el('key').value = state.keyRaw;
    el('input').value = state.inputText;
    el('policy').value = state.outsidePolicy;
    panel.querySelectorAll('[name="crypto-operation"]').forEach(radio => {
      radio.checked = radio.value === state.operation;
    });
  }
  function reset() {
    if (state.inputText && state.inputText !== DEFAULT_TEXT &&
        !window.confirm('Sostituire il testo corrente e ripristinare il laboratorio di Cesare?')) return;
    Object.assign(state, defaults());
    syncFields();
    update();
  }
  function reorder(shuffle) {
    const symbols = [...C.validateAlphabet(state.alphabetRaw).symbols];
    if (shuffle) {
      // Fisher–Yates per esplorare l'ordine dei simboli a fini didattici.
      for (let i = symbols.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [symbols[i], symbols[j]] = [symbols[j], symbols[i]];
      }
    } else symbols.reverse();
    setAlphabet(symbols.join(''));
  }
  function stepKey(delta) {
    const key = C.parseKey(state.keyRaw) + delta;
    if (Number.isSafeInteger(key)) setKey(key);
  }

  function selectedDetail() {
    if (!current) return null;
    if (state.selectedMappingIndex !== null) return current.context.inspect(current.context.symbols[state.selectedMappingIndex]);
    if (current.inputSymbols.length) return current.context.inspect(current.inputSymbols[state.selectedPosition]);
    return null;
  }
  function selectMapping(index) {
    if (!current) return;
    const position = current.inputSymbols.indexOf(current.context.symbols[index]);
    if (position >= 0) {
      state.selectedPosition = position;
      state.selectedMappingIndex = null;
    } else state.selectedMappingIndex = index;
    renderSelection();
  }
  function buildMapping(context) {
    const table = el('map'), head = table.tHead, body = table.tBodies[0];
    head.replaceChildren(); body.replaceChildren();
    const indices = head.insertRow(), input = body.insertRow(), output = body.insertRow();
    const title = document.createElement('th');
    title.textContent = 'Indice'; title.scope = 'col'; indices.append(title);
    for (const [row, label] of [[input, 'Ingresso'], [output, 'Uscita']]) {
      const header = document.createElement('th');
      header.textContent = label; header.scope = 'row'; row.append(header);
    }
    mappingButtons = [];
    context.symbols.forEach((symbol, index) => {
      const th = document.createElement('th');
      th.scope = 'col'; th.textContent = index; indices.append(th);
      const buttons = [input, output].map(row => {
        const button = document.createElement('button');
        button.type = 'button'; button.dir = 'auto'; button.dataset.index = index;
        button.addEventListener('click', () => selectMapping(index));
        row.insertCell().append(button);
        return button;
      });
      mappingButtons.push(buttons);
    });
    mappingAlphabet = state.alphabetRaw;
  }
  function renderMapping() {
    el('map-wrap').hidden = !current;
    el('map-unavailable').hidden = Boolean(current);
    if (!current) {
      el('map').tHead.replaceChildren();
      el('map').tBodies[0].replaceChildren();
      mappingAlphabet = null; mappingShift = null; mappingOperation = null; mappingButtons = [];
      return;
    }
    const {context} = current;
    const rebuilt = mappingAlphabet !== state.alphabetRaw;
    if (rebuilt) buildMapping(context);
    if (!rebuilt && mappingShift === context.shift && mappingOperation === context.operation) return;
    mappingShift = context.shift; mappingOperation = context.operation;
    el('map-caption').textContent = state.operation === 'encrypt' ? 'Cifratura · da ingresso a uscita' : 'Decifratura · da ingresso a uscita';
    for (const pair of context.mapping) {
      const [input, output] = mappingButtons[pair.inIndex];
      if (rebuilt) {
        input.textContent = symbolLabel(pair.input);
        input.title = symbolDescription(pair.input);
      }
      output.textContent = symbolLabel(pair.output);
      output.title = symbolDescription(pair.output) + ' · indice ' + pair.outIndex;
      const label = 'Indice ' + pair.inIndex + ': ' + symbolDescription(pair.input) + ' → ' + symbolDescription(pair.output) + ', indice ' + pair.outIndex;
      input.setAttribute('aria-label', label);
      output.setAttribute('aria-label', label);
    }
  }
  function renderSelection() {
    const detail = selectedDetail();
    mappingButtons.forEach((buttons, index) => {
      const selected = detail?.inIndex === index;
      buttons.forEach(button => {
        if (button.getAttribute('aria-pressed') !== String(selected)) button.setAttribute('aria-pressed', String(selected));
      });
    });
    renderDiskSelection(detail);
    renderTrace(detail);
  }

  function selectPosition(position) {
    if (!current?.inputSymbols.length) return;
    state.selectedPosition = Math.max(0, Math.min(position, current.inputSymbols.length - 1));
    state.selectedMappingIndex = null;
    renderSelection();
  }
  function codeAndBytes(symbol) {
    const bytes = Array.from(utf8.encode(symbol), byte => byte.toString(16).toUpperCase().padStart(2, '0'));
    return codePoint(symbol) + ' · UTF-8 ' + bytes.join(' ') + ' (hex)';
  }
  function renderTokens(symbols, fromMapping) {
    const container = el('tokens');
    if (!symbols.length) {
      container.replaceChildren(); tokenButtons = []; tokenText = null; tokenStart = -1;
      el('token-range').textContent = '';
      return;
    }
    const start = Math.floor(state.selectedPosition / TOKEN_WINDOW) * TOKEN_WINDOW;
    const end = Math.min(start + TOKEN_WINDOW, symbols.length);
    if (tokenText !== state.inputText || tokenStart !== start) {
      tokenButtons = [];
      const fragment = document.createDocumentFragment();
      for (let i = start; i < end; i++) {
        const button = document.createElement('button'), number = document.createElement('small'), symbol = document.createElement('bdi');
        button.type = 'button'; button.className = 'crypto-token';
        number.textContent = i + 1; symbol.textContent = symbolLabel(symbols[i]);
        button.append(number, symbol);
        button.title = symbolDescription(symbols[i]);
        button.setAttribute('aria-label', 'Carattere ' + (i + 1) + ': ' + symbolDescription(symbols[i]));
        button.addEventListener('click', () => selectPosition(i));
        tokenButtons.push(button); fragment.append(button);
      }
      container.replaceChildren(fragment);
      tokenText = state.inputText; tokenStart = start;
      container.scrollTop = 0;
    }
    el('token-range').textContent = 'Caratteri ' + (start + 1) + '–' + end + ' di ' + symbols.length;
    tokenButtons.forEach((button, index) => {
      button.setAttribute('aria-pressed', String(!fromMapping && start + index === state.selectedPosition));
    });
    const selected = tokenButtons[state.selectedPosition - start];
    if (!fromMapping && selected) {
      if (selected.offsetTop < container.scrollTop) container.scrollTop = selected.offsetTop;
      else if (selected.offsetTop + selected.offsetHeight > container.scrollTop + container.clientHeight) {
        container.scrollTop = selected.offsetTop + selected.offsetHeight - container.clientHeight;
      }
    }
  }
  function renderTrace(detail) {
    const symbols = current?.inputSymbols || [];
    const fromMapping = state.selectedMappingIndex !== null;
    const hasText = Boolean(symbols.length);
    el('trace').hidden = !detail;
    el('position').disabled = !hasText;
    el('position').max = Math.max(1, symbols.length);
    el('position').value = hasText ? state.selectedPosition + 1 : '';
    el('previous').disabled = !hasText || fromMapping || state.selectedPosition === 0;
    el('next').disabled = !hasText || fromMapping || state.selectedPosition === symbols.length - 1;
    el('return-to-text').hidden = !fromMapping || !hasText;
    const source = !current ? 'Correggi gli errori per esplorare la trasformazione.' :
      fromMapping ? 'Esempio dal mapping' :
      hasText ? 'Carattere ' + (state.selectedPosition + 1) + ' di ' + symbols.length :
      'Messaggio vuoto. Puoi scegliere una coppia nella tabella o nel disco.';
    if (el('trace-source').textContent !== source) el('trace-source').textContent = source;
    renderTokens(symbols, fromMapping);
    if (!detail) return;
    const mapped = detail.status === 'mapped', dropped = detail.status === 'dropped';
    el('trace-input').textContent = symbolLabel(detail.input);
    el('trace-input-code').textContent = codeAndBytes(detail.input);
    el('trace-output').textContent = dropped ? 'Scartato' : symbolLabel(detail.output);
    el('trace-output-code').textContent = dropped ? '' : codeAndBytes(detail.output);
    el('trace-in-index').textContent = mapped ? detail.inIndex : '—';
    el('trace-out-index').textContent = mapped ? detail.outIndex : '—';
    el('formula').hidden = !mapped;
    if (!mapped) {
      el('formula').textContent = '';
      el('trace-explanation').textContent = 'Non appartiene all’alfabeto: ' + (dropped ? 'scartato.' : 'mantenuto invariato.');
      return;
    }
    const {size, effectiveKey, operation} = current.context;
    const sign = operation === 'encrypt' ? '+' : '−';
    el('formula').textContent = '(' + detail.inIndex + ' ' + sign + ' ' + effectiveKey + ') mod ' + size + ' = ' + detail.outIndex;
    el('trace-explanation').textContent = 'Prima del modulo: ' + detail.rawIndex + '. ' +
      (detail.rawIndex < 0 || detail.rawIndex >= size ? 'Il modulo riporta l’indice nell’intervallo da 0 a ' + (size - 1) + '.' :
        effectiveKey === 0 ? 'Chiave effettiva zero: il simbolo resta identico.' : 'L’indice è già nell’intervallo da 0 a ' + (size - 1) + '.');
  }
  function bindTrace() {
    el('previous').onclick = () => selectPosition(state.selectedPosition - 1);
    el('next').onclick = () => selectPosition(state.selectedPosition + 1);
    el('return-to-text').onclick = () => {
      selectPosition(state.selectedPosition);
      el('position').focus();
    };
    el('position').addEventListener('input', () => {
      const value = el('position').valueAsNumber;
      if (Number.isInteger(value) && value >= 1 && value <= current?.inputSymbols.length) selectPosition(value - 1);
    });
    el('position').addEventListener('change', () => {
      const value = el('position').valueAsNumber;
      selectPosition(Number.isFinite(value) ? Math.trunc(value) - 1 : state.selectedPosition);
    });
  }

  function svgNode(tag, attributes = {}) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }
  function polar(radius, angle) {
    const radians = angle * Math.PI / 180;
    return [DISK_CENTER + radius * Math.sin(radians), DISK_CENTER - radius * Math.cos(radians)];
  }
  function radialLine(line, first, last, angle) {
    const [x1, y1] = polar(first, angle), [x2, y2] = polar(last, angle);
    for (const [name, value] of Object.entries({x1, y1, x2, y2})) line.setAttribute(name, value);
  }
  function buildRing(group, radius, symbols) {
    group.replaceChildren();
    group.append(svgNode('circle', {
      cx: DISK_CENTER, cy: DISK_CENTER, r: radius, fill: 'none',
      'stroke-width': RING_WIDTH, class: 'crypto-ring-base'
    }));
    const delta = 360 / symbols.length;
    const available = Math.max(3, 2 * radius * Math.sin(Math.PI / symbols.length) - 3);
    return symbols.map((symbol, index) => {
      const sector = svgNode('g', {'data-index': index, 'data-selected': 'false'});
      const tick = svgNode('line', {class: 'crypto-sector-tick'});
      const angle = index * delta;
      radialLine(tick, radius - RING_WIDTH / 2, radius + RING_WIDTH / 2, angle - delta / 2);
      const [x, y] = polar(radius, angle);
      sector.append(tick, svgNode('circle', {cx: x, cy: y, r: Math.min(21, available / 2), class: 'crypto-sector-marker'}));
      let label = null;
      if (symbols.length <= 36) {
        const text = symbolLabel(symbol), count = Array.from(text).length;
        const fontSize = Math.min(20, Math.max(8, available / Math.max(1, count * .65)));
        label = svgNode('text', {x, y, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': fontSize, class: 'crypto-sector-text'});
        if (count * fontSize * .65 > available) {
          label.setAttribute('textLength', available);
          label.setAttribute('lengthAdjust', 'spacingAndGlyphs');
        }
        label.textContent = text;
        sector.append(label);
      }
      const title = svgNode('title'); title.textContent = symbolDescription(symbol);
      sector.append(title);
      group.append(sector);
      return {sector, label, x, y};
    });
  }
  function buildDisk(context) {
    cancelAnimation();
    diskRings = [
      buildRing(el('disk-outer'), OUTER_RADIUS, context.symbols),
      buildRing(el('disk-inner'), INNER_RADIUS, context.symbols)
    ];
    const select = el('disk-select');
    select.replaceChildren(new Option('Seleziona un settore', ''));
    context.symbols.forEach((symbol, index) => select.add(new Option(index + ' · ' + symbolDescription(symbol), index)));
    diskAlphabet = state.alphabetRaw;
    visibleRotation = 0;
  }
  function unwrap(delta) {
    return ((delta + 180) % 360 + 360) % 360 - 180;
  }
  function drawRotation(angle) {
    visibleRotation = angle;
    el('disk-inner').setAttribute('transform', 'rotate(' + angle + ' ' + DISK_CENTER + ' ' + DISK_CENTER + ')');
    for (const {label, x, y} of diskRings[1] || []) {
      if (label) label.setAttribute('transform', 'rotate(' + (-angle) + ' ' + x + ' ' + y + ')');
    }
  }
  function cancelAnimation() {
    if (animationFrame) cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    animationTarget = null;
  }
  function renderDiskMotion() {
    const moving = Boolean(drag?.moved || animationFrame);
    el('disk-motion').hidden = !moving;
    el('disk-ray').toggleAttribute('hidden', moving || selectedDetail()?.inIndex == null);
  }
  function alignDisk(immediate = false) {
    if (!current) return;
    const canonical = -current.context.shift * 360 / current.context.size;
    const target = visibleRotation + unwrap(canonical - visibleRotation);
    if (!immediate && animationTarget !== null && Math.abs(unwrap(target - animationTarget)) < 1e-8) return;
    cancelAnimation();
    const start = visibleRotation, delta = target - start;
    if (immediate || reducedMotion.matches || panel.hidden || Math.abs(delta) < 1e-8) {
      drawRotation(target);
      renderDiskMotion();
      return;
    }
    const started = performance.now();
    animationTarget = target;
    function frame(now) {
      const progress = Math.min(1, (now - started) / 150);
      drawRotation(start + delta * (1 - (1 - progress) ** 2));
      if (progress < 1) animationFrame = requestAnimationFrame(frame);
      else {
        animationFrame = 0; animationTarget = null;
        drawRotation(target); renderDiskMotion();
      }
    }
    animationFrame = requestAnimationFrame(frame);
    renderDiskMotion();
  }
  function renderDisk() {
    el('disk-view').hidden = !current;
    el('disk-unavailable').hidden = Boolean(current);
    el('disk-minus').disabled = !current || el('key-minus').disabled;
    el('disk-plus').disabled = !current || el('key-plus').disabled;
    el('disk-select').disabled = !current;
    if (!current) {
      cancelAnimation();
      return;
    }
    const {context} = current, rebuild = diskAlphabet !== state.alphabetRaw;
    if (rebuild) buildDisk(context);
    const encrypt = context.operation === 'encrypt';
    const [outside, inside] = el('disk-legend').children;
    outside.textContent = encrypt ? 'Esterno · ingresso in chiaro' : 'Esterno · ingresso cifrato';
    inside.textContent = encrypt ? 'Interno · uscita cifrata' : 'Interno · uscita in chiaro';
    el('disk-key').textContent = 'k = ' + context.effectiveKey;
    el('disk-mode').textContent = encrypt ? 'Cifratura' : 'Decifratura';
    el('disk-large').hidden = context.size <= 36;
    if (!drag) alignDisk(rebuild);
  }
  function renderDiskSelection(detail) {
    if (!current) return;
    const mapped = detail && detail.status === 'mapped';
    diskRings.forEach((ring, ringIndex) => {
      const selected = mapped ? (ringIndex === 0 ? detail.inIndex : detail.outIndex) : -1;
      ring.forEach(({sector}, index) => {
        const value = String(index === selected);
        if (sector.getAttribute('data-selected') !== value) sector.setAttribute('data-selected', value);
      });
    });
    const pair = el('disk-pair');
    const text = mapped ? symbolLabel(detail.input) + ' → ' + symbolLabel(detail.output) : 'Seleziona una coppia';
    pair.textContent = mapped ? '⁨' + symbolLabel(detail.input) + '⁩ → ⁨' + symbolLabel(detail.output) + '⁩' : text;
    pair.removeAttribute('textLength');
    if (Array.from(text).length > 16) {
      pair.setAttribute('textLength', '175');
      pair.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
    el('disk-select').value = mapped ? String(detail.inIndex) : '';
    if (mapped) radialLine(el('disk-ray'), 151, 178, detail.inIndex * 360 / current.context.size);
    el('svg-desc').textContent = 'Il settore zero è in alto e gli indici crescono in senso orario. ' +
      el('disk-legend').textContent + '. Chiave effettiva ' + current.context.effectiveKey +
      (mapped ? '. Coppia ' + symbolDescription(detail.input) + ' → ' + symbolDescription(detail.output) : '');
    renderDiskMotion();
  }

  function pointerCoordinates(event) {
    const matrix = el('disk').getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const x = point.x - DISK_CENTER, y = point.y - DISK_CENTER;
    return {radius: Math.hypot(x, y), angle: Math.atan2(x, -y) * 180 / Math.PI};
  }
  function selectSector(angle) {
    selectMapping(C.normalizeKey(Math.round(angle / (360 / current.context.size)), current.context.size));
  }
  function clearDrag() {
    if (!drag) return;
    const {id} = drag;
    drag = null;
    if (dragFrame) cancelAnimationFrame(dragFrame);
    dragFrame = 0;
    if (el('disk').hasPointerCapture(id)) el('disk').releasePointerCapture(id);
  }
  function commitDrag() {
    if (!drag?.moved || !current) return;
    const direction = state.operation === 'encrypt' ? -1 : 1;
    const key = C.normalizeKey(Math.round(direction * drag.rotation / (360 / current.context.size)), current.context.size);
    if (state.keyRaw !== String(key)) setKey(key, true);
    drawRotation(drag.rotation);
    renderDiskMotion();
  }
  function progressDrag(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const point = pointerCoordinates(event);
    if (!point || point.radius < 25) return;
    drag.rotation += unwrap(point.angle - drag.lastAngle);
    drag.lastAngle = point.angle;
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) >= 4) drag.moved = true;
    if (drag.moved && !dragFrame) {
      dragFrame = requestAnimationFrame(() => { dragFrame = 0; commitDrag(); });
    }
  }
  function bindDisk() {
    const svg = el('disk');
    svg.addEventListener('pointerdown', event => {
      if (!current || drag || event.button !== 0 || event.isPrimary === false) return;
      const point = pointerCoordinates(event);
      if (!point || point.radius < INNER_RADIUS - RING_WIDTH / 2 || point.radius > INNER_RADIUS + RING_WIDTH / 2) return;
      event.preventDefault();
      alignDisk(true);
      drag = {id: event.pointerId, lastAngle: point.angle, rotation: visibleRotation, startX: event.clientX, startY: event.clientY, moved: false};
      svg.setPointerCapture(event.pointerId);
    });
    svg.addEventListener('pointermove', progressDrag);
    svg.addEventListener('pointerup', event => {
      if (!drag || drag.id !== event.pointerId) return;
      progressDrag(event);
      const {moved, lastAngle} = drag;
      if (moved) commitDrag();
      clearDrag();
      alignDisk();
      if (!moved) selectSector(lastAngle);
    });
    const cancel = event => {
      if (!drag || drag.id !== event.pointerId) return;
      clearDrag(); alignDisk(true);
    };
    svg.addEventListener('pointercancel', cancel);
    svg.addEventListener('lostpointercapture', cancel);
    el('disk-outer').addEventListener('click', event => {
      if (!current || drag) return;
      const point = pointerCoordinates(event);
      if (point && point.radius >= OUTER_RADIUS - RING_WIDTH / 2 && point.radius <= OUTER_RADIUS + RING_WIDTH / 2) selectSector(point.angle);
    });
    el('disk-select').addEventListener('change', () => {
      if (el('disk-select').value !== '') selectMapping(Number(el('disk-select').value));
    });
    el('disk-minus').onclick = () => stepKey(-1);
    el('disk-plus').onclick = () => stepKey(1);
    panel.addEventListener('labhide', () => { clearDrag(); alignDisk(true); });
    reducedMotion.addEventListener('change', () => { if (reducedMotion.matches && !drag) alignDisk(true); });
  }

  function update(fromDrag = false) {
    if (!fromDrag) clearDrag();
    let alphabet, key;
    let alphabetMessage = '', keyMessage = '', inputMessage = '';
    try { alphabet = C.validateAlphabet(state.alphabetRaw); } catch (error) { alphabetMessage = alphabetError(error); }
    try { key = C.parseKey(state.keyRaw); } catch (error) { keyMessage = error.message; }
    const inputSymbols = Array.from(state.inputText);
    if (inputSymbols.length > MAX_TEXT) inputMessage = 'Il messaggio supera 16.384 punti di codice. Riducilo per continuare.';
    else if (/[\uD800-\uDFFF]/u.test(state.inputText)) inputMessage = 'Il messaggio contiene un surrogato Unicode isolato.';
    setError('alphabet', alphabetMessage);
    setError('key', keyMessage);
    setError('input', inputMessage);
    el('preset').value = Object.entries(C.PRESETS).find(([, raw]) => raw === state.alphabetRaw)?.[0] || 'custom';
    el('size').textContent = 'N = ' + Array.from(state.alphabetRaw).length;
    el('reverse').disabled = el('shuffle').disabled = !alphabet;
    el('key-minus').disabled = key === undefined || key === Number.MIN_SAFE_INTEGER;
    el('key-plus').disabled = key === undefined || key === Number.MAX_SAFE_INTEGER;
    el('slider').disabled = !alphabet || key === undefined || Boolean(inputMessage);
    el('slider').max = alphabet ? alphabet.size - 1 : 0;
    el('slider').value = alphabet && key !== undefined ? C.normalizeKey(key, alphabet.size) : 0;
    el('input-count').textContent = inputSymbols.length.toLocaleString('it-IT') + ' punti di codice';
    const encrypt = state.operation === 'encrypt';
    el('input-label').textContent = encrypt ? 'Messaggio in chiaro' : 'Messaggio cifrato';
    el('output-label').textContent = encrypt ? 'Messaggio cifrato' : 'Messaggio in chiaro';
    el('drop-warning').hidden = state.outsidePolicy !== 'drop';
    el('effective').textContent = alphabet && key !== undefined
      ? 'k = ' + C.normalizeKey(key, alphabet.size) + ' (mod ' + alphabet.size + ') · ' + (encrypt ? 'avanti' : 'indietro')
      : 'Chiave effettiva non disponibile';
    current = null;
    if (alphabet && key !== undefined && !inputMessage) {
      const context = C.createCaesar({alphabet: state.alphabetRaw, key, operation: state.operation, outsidePolicy: state.outsidePolicy});
      current = {context, inputSymbols, result: context.transform(state.inputText)};
      state.selectedPosition = Math.max(0, Math.min(state.selectedPosition, inputSymbols.length - 1));
    }
    el('output').value = current?.result.output ?? '';
    el('summary').textContent = current
      ? current.result.total + ' simboli · ' + current.result.mapped + ' sostituiti · ' + current.result.preserved + ' mantenuti · ' + current.result.dropped + ' scartati'
      : 'Risultato non disponibile';
    el('copy').disabled = el('transfer').disabled = !current;
    setStatus('');
    renderMapping();
    renderDisk();
    renderSelection();
  }

  async function copy() {
    if (!current) return;
    const value = current.result.output;
    try {
      if (!navigator.clipboard?.writeText) throw new Error();
      await navigator.clipboard.writeText(value);
      setStatus(current?.result.output === value ? 'Risultato copiato.' : 'Il risultato precedente è stato copiato.');
    } catch {
      if (current) {
        el('output').focus();
        el('output').select();
        setStatus('Copia automatica non disponibile. Il risultato è selezionato: copialo manualmente.');
      }
    }
  }
  function transfer() {
    if (!current) return;
    if (current.result.dropped && !window.confirm('I simboli scartati non potranno essere recuperati. Usare comunque il risultato come ingresso?')) return;
    state.inputText = current.result.output;
    state.operation = state.operation === 'encrypt' ? 'decrypt' : 'encrypt';
    state.selectedPosition = 0;
    state.selectedMappingIndex = null;
    syncFields();
    update();
    el('input').focus();
  }

  function init() {
    el('alphabet').addEventListener('input', () => setAlphabet(el('alphabet').value));
    el('preset').addEventListener('change', () => {
      if (el('preset').value === 'custom') el('alphabet').focus();
      else setAlphabet(C.PRESETS[el('preset').value]);
    });
    el('latin').onclick = () => setAlphabet(C.DEFAULT_ALPHABET);
    el('reverse').onclick = () => reorder(false);
    el('shuffle').onclick = () => reorder(true);
    el('key').addEventListener('input', () => { state.keyRaw = el('key').value; update(); });
    el('key-minus').onclick = () => stepKey(-1);
    el('key-plus').onclick = () => stepKey(1);
    el('slider').addEventListener('input', () => setKey(Number(el('slider').value)));
    panel.querySelectorAll('[name="crypto-operation"]').forEach(radio => {
      radio.addEventListener('change', () => {
        if (radio.checked) { state.operation = radio.value; update(); }
      });
    });
    el('policy').addEventListener('change', () => { state.outsidePolicy = el('policy').value; update(); });
    el('input').addEventListener('input', () => setText(el('input').value));
    el('clear').onclick = () => setText('');
    el('uppercase').onclick = () => {
      setText(state.inputText.toUpperCase());
      setStatus('Testo convertito esplicitamente in maiuscolo.');
    };
    el('reset').onclick = el('example').onclick = reset;
    el('copy').onclick = copy;
    el('transfer').onclick = transfer;
    bindDisk();
    bindTrace();
    syncFields();
    update();
  }
  init();
})();
