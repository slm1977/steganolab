/* Componenti condivisi dei laboratori di crittografia. */
(function () {
  'use strict';
  const C = SteganoCrypto;
  const utf8 = new TextEncoder();
  const DISK_CENTER = 240;
  const OUTER_RADIUS = 195, INNER_RADIUS = 134, RING_WIDTH = 60;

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
  function codeAndBytes(symbol) {
    const bytes = Array.from(utf8.encode(symbol), byte => byte.toString(16).toUpperCase().padStart(2, '0'));
    return codePoint(symbol) + ' · UTF-8 ' + bytes.join(' ') + ' (hex)';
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
  function buildRing(group, radius, symbols, compact = false) {
    group.replaceChildren();
    group.append(svgNode('circle', {
      cx: DISK_CENTER, cy: DISK_CENTER, r: radius, fill: 'none',
      'stroke-width': RING_WIDTH, class: 'crypto-ring-base'
    }));
    const delta = 360 / symbols.length;
    const available = Math.max(3, 2 * radius * Math.sin(Math.PI / symbols.length) - 3);
    group.dataset.sectorCount=symbols.length;
    if(compact && symbols.length>36){
      // In alfabeti ampi le tacche condividono un solo path e la selezione un solo marcatore.
      const segments=[];
      const ring=symbols.map((_,index)=>{
        const angle=index*delta, boundary=angle-delta/2;
        const [x1,y1]=polar(radius-RING_WIDTH/2,boundary),[x2,y2]=polar(radius+RING_WIDTH/2,boundary);
        segments.push('M'+x1+' '+y1+'L'+x2+' '+y2);
        const [x,y]=polar(radius,angle);
        return {x,y,label:null};
      });
      const marker=svgNode('g',{'data-selected':'false',hidden:''});
      marker.append(svgNode('circle',{r:Math.min(21,available/2),class:'crypto-sector-marker'}));
      group.append(svgNode('path',{d:segments.join(' '),fill:'none',class:'crypto-sector-tick'}),marker);
      ring.marker=marker;
      return ring;
    }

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
  function unwrap(delta) {
    return ((delta + 180) % 360 + 360) % 360 - 180;
  }
  function drawRingRotation(group, ring, angle) {
    group.setAttribute('transform', 'rotate(' + angle + ' ' + DISK_CENTER + ' ' + DISK_CENTER + ')');
    for (const {label, x, y} of ring) {
      if (label) label.setAttribute('transform', 'rotate(' + (-angle) + ' ' + x + ' ' + y + ')');
    }
  }
  function reorderAlphabet(raw, shuffle) {
    const symbols = [...C.validateAlphabet(raw).symbols];
    if (shuffle) {
      // Fisher–Yates per esplorare l'ordine dei simboli a fini didattici.
      for (let i = symbols.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [symbols[i], symbols[j]] = [symbols[j], symbols[i]];
      }
    } else symbols.reverse();
    return symbols.join('');
  }
  // Ogni istanza conserva soltanto la propria rotazione e il proprio frame.
  function createRotation(draw, motionChanged) {
    let angle = 0, target = null, frame = 0;
    function cancel() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0; target = null;
    }
    function render(value) { angle = value; draw(value); }
    function align(canonical, immediate = false) {
      const end = angle + unwrap(canonical - angle);
      if (!immediate && target !== null && Math.abs(unwrap(end - target)) < 1e-8) return;
      cancel();
      const start = angle, delta = end - start;
      if (immediate || Math.abs(delta) < 1e-8) {
        render(end); motionChanged(); return;
      }
      const started = performance.now();
      target = end;
      function tick(now) {
        const progress = Math.min(1, (now - started) / 150);
        render(start + delta * (1 - (1 - progress) ** 2));
        if (progress < 1) frame = requestAnimationFrame(tick);
        else { frame = 0; target = null; render(end); motionChanged(); }
      }
      frame = requestAnimationFrame(tick);
      motionChanged();
    }
    return Object.freeze({get angle(){return angle;},get moving(){return Boolean(frame);},draw:render,align,cancel,
      reset(){cancel();angle=0;},snap(){if(target!==null)align(target,true);}});
  }
  function highlightRings(rings, detail) {
    const mapped=detail?.status==='mapped';
    rings.forEach((ring,ringIndex)=>{
      const selected=mapped?(ringIndex===0?detail.inIndex:detail.outIndex):-1;
      if(ring.marker){
        ring.marker.toggleAttribute('hidden',selected<0);
        ring.marker.dataset.selected=String(selected>=0);
        if(selected>=0){
          const {x,y}=ring[selected];
          ring.marker.setAttribute('transform','translate('+x+' '+y+')');
        }
      } else {
        ring.forEach(({sector},index)=>{
          const value=String(index===selected);
          if(sector.getAttribute('data-selected')!==value)sector.setAttribute('data-selected',value);
        });
      }
    });
  }
  function pointerCoordinates(svg,event) {
    const matrix=svg.getScreenCTM();
    if(!matrix)return null;
    const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    const x=point.x-DISK_CENTER,y=point.y-DISK_CENTER;
    return {radius:Math.hypot(x,y),angle:Math.atan2(x,-y)*180/Math.PI};
  }
  function createDiskView(symbols, onSelect, onMotion = () => {}) {
    const svg=svgNode('svg',{viewBox:'0 0 480 480',role:'img',class:'crypto-disk'});
    const title=svgNode('title'),outer=svgNode('g',{class:'crypto-disk-outer','data-ring':'outer'}),inner=svgNode('g',{class:'crypto-disk-inner','data-ring':'inner'});
    const ray=svgNode('line',{class:'crypto-disk-ray',hidden:''});
    const center=svgNode('circle',{cx:DISK_CENTER,cy:DISK_CENTER,r:103,class:'crypto-disk-center'});
    const text=(y,className)=>svgNode('text',{x:DISK_CENTER,y,'text-anchor':'middle',class:className});
    const key=text(207,'crypto-disk-center-key'),position=text(234,'crypto-disk-mode'),mode=text(257,'crypto-disk-mode'),pair=text(282,'crypto-disk-pair');
    svg.append(title,outer,inner,ray,center,key,position,mode,pair);
    const rings=[buildRing(outer,OUTER_RADIUS,symbols,true),buildRing(inner,INNER_RADIUS,symbols,true)];
    let detail=null, canonical=0, previous=null;
    const rotation=createRotation(angle=>drawRingRotation(inner,rings[1],angle),refreshSelection);
    function refreshSelection() {
      const moving=rotation.moving;
      svg.dataset.moving=String(moving);
      highlightRings(rings,moving?null:detail);
      const mapped=detail?.status==='mapped';
      ray.toggleAttribute('hidden',moving||!mapped);
      if(mapped)radialLine(ray,151,178,detail.inIndex*360/symbols.length);
      onMotion(moving);
    }
    function writeText(node,value,max=18) {
      node.textContent=value;
      node.removeAttribute('textLength');
      if(Array.from(value.replace(/[\u2068\u2069]/g,'')).length>max){node.setAttribute('textLength','180');node.setAttribute('lengthAdjust','spacingAndGlyphs');}
    }
    const isolatedLabel=symbol=>'\u2068'+symbolLabel(symbol)+'\u2069';
    function show({keyIndex,keyPosition,period,operation,selection},animate=false) {
      detail=selection?.status==='mapped'?selection:null;
      const signature=[keyIndex,keyPosition,period,operation,detail?.inIndex,detail?.outIndex].join('|');
      if(signature===previous){
        if(!animate && rotation.moving)rotation.align(canonical,true);
        return;
      }
      previous=signature;
      const encrypt=operation==='encrypt';
      if(keyIndex==null) {
        writeText(key,'Nessuna sostituzione',12);
        writeText(position,'Disco di riferimento');writeText(mode,encrypt?'Cifratura':'Decifratura');writeText(pair,'Chiave non consumata');
        title.textContent='Nessuna sostituzione; la chiave non avanza.';
      } else {
        const shift=encrypt||keyIndex===0?keyIndex:-keyIndex;
        canonical=-shift*360/symbols.length;
        writeText(key,isolatedLabel(symbols[keyIndex])+' · k='+keyIndex,12);
        writeText(position,keyPosition==null?'Shift di esempio':'Posizione '+(keyPosition+1)+' / '+period);
        writeText(mode,(encrypt?'Cifratura':'Decifratura')+' · s='+(shift>=0?'+':'')+shift);
        writeText(pair,detail?isolatedLabel(detail.input)+' → '+isolatedLabel(detail.output):'');
        title.textContent=(keyPosition==null?'Shift di esempio':'Posizione '+(keyPosition+1)+' di '+period)+', chiave '+symbolDescription(symbols[keyIndex])+', indice '+keyIndex+
          ', '+(encrypt?'cifratura':'decifratura')+(detail?', '+symbolDescription(detail.input)+' → '+symbolDescription(detail.output):'');
      }
      svg.setAttribute('aria-label',title.textContent);
      rotation.align(canonical,!animate||keyIndex==null);
      refreshSelection();
    }
    svg.addEventListener('click',event=>{
      const point=pointerCoordinates(svg,event);
      if(!point||point.radius<INNER_RADIUS-RING_WIDTH/2||point.radius>OUTER_RADIUS+RING_WIDTH/2)return;
      rotation.snap();
      const index=C.normalizeKey(Math.round(point.angle/(360/symbols.length)),symbols.length);
      onSelect(index);
    });
    return Object.freeze({svg,show,suspend(){rotation.align(canonical,true);},dispose(){rotation.cancel();}});
  }
  async function copyOutput(element, value, getCurrent, setStatus) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error();
      await navigator.clipboard.writeText(value);
      setStatus(getCurrent() === value ? 'Risultato copiato.' : 'Il risultato precedente è stato copiato.');
    } catch {
      if (getCurrent() !== undefined && !element.closest('[hidden]')) {
        element.focus(); element.select();
        setStatus('Copia automatica non disponibile. Il risultato è selezionato: copialo manualmente.');
      }
    }
  }
  globalThis.SteganoCryptoUI = Object.freeze({
    symbolLabel, symbolDescription, codePoint, codeAndBytes, alphabetError, svgNode,
    polar, radialLine, buildRing, unwrap, drawRingRotation, reorderAlphabet, createRotation, highlightRings, pointerCoordinates, createDiskView, copyOutput,
    DISK_CENTER, OUTER_RADIUS, INNER_RADIUS, RING_WIDTH
  });

  const laboratory = document.getElementById('cryptography');
  const tabs = Array.from(laboratory.querySelectorAll('#crypto-tabs [role="tab"]'));
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
  let selected = 0;
  const scrollPositions = new WeakMap();
  function notify(index, event) {
    const panel = panels[index];
    if (event === 'labhide') {
      scrollPositions.set(panel, [...panel.querySelectorAll('.crypto-table-scroll, .crypto-tokens')].map(element =>
        [element, element.scrollLeft, element.scrollTop]));
    }
    panel.dispatchEvent(new Event(event));
    if (event === 'labshow') {
      for (const [element, left, top] of scrollPositions.get(panel) || []) {
        element.scrollLeft = left;
        element.scrollTop = top;
      }
    }
  }
  function select(index, focus = false) {
    if (selected !== index) {
      notify(selected, 'labhide');
      selected = index;
      tabs.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === selected));
        tab.tabIndex = i === selected ? 0 : -1;
        panels[i].hidden = i !== selected;
      });
      if (!laboratory.hidden) notify(selected, 'labshow');
    }
    if (focus) tabs[index].focus();
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(i));
    tab.addEventListener('keydown', event => {
      const offsets = {ArrowLeft: -1, ArrowRight: 1};
      if (Object.hasOwn(offsets,event.key)) {
        event.preventDefault();
        select((i + offsets[event.key] + tabs.length) % tabs.length, true);
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        select(event.key === 'Home' ? 0 : tabs.length - 1, true);
      }
    });
  });
  laboratory.addEventListener('labhide', () => notify(selected, 'labhide'));
  laboratory.addEventListener('labshow', () => notify(selected, 'labshow'));
})();
