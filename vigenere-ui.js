/* Stato e orchestrazione del banco di Vigenère. */
(function () {
  'use strict';
  const C = SteganoCrypto, UI = SteganoCryptoUI;
  const panel = document.getElementById('vigenere-panel');
  const el = name => document.getElementById('vigenere-' + name);
  const MAX_TEXT = 16384, KEY_WINDOW = 16;
  const defaults = () => ({
    alphabetRaw: C.DEFAULT_ALPHABET, keyRaw: 'SOLE', inputText: 'CIAO MONDO',
    operation: 'encrypt', outsidePolicy: 'preserve', position: 0, example: null,
    diskMode: 'dynamic', diskPage: 0, diskBrowsing: false, keyPage: 0, keyBrowsing: false, tableRow: 0, tableCol: 0, tableBrowsing: false
  });
  const state = defaults();
  const ALIGNMENT_WINDOW = 80;
  let alignedResult = null, alignmentText = null, alignmentStart = -1, alignmentColumns = [];
  const TABLE_WINDOW = 16;
  let tableAlphabet = null, tableSignature = '', tableCells = [], tableHeaders = [], tableShape = '';
  let tableReveal = null, alignmentReveal = null, lastAlignmentReveal = null;
  const revealObservers = new Map();
  let alphabetLabels = [], alphabetDescriptions = [], labelAlphabet = null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let dynamicDisk = null, dynamicAlphabet = null, diskInputAlphabet = null, cardsSignature = '', cards = [];
  let current = null, chipSignature = '', chipButtons = [];
  function setError(name, message) {
    el(name).setAttribute('aria-invalid', String(Boolean(message)));
    const output = el(name + '-error');
    if (output.textContent !== message) output.textContent = message;
  }
  function status(message) { el('action-status').textContent = message; }
  function syncFields() {
    el('alphabet').value = state.alphabetRaw;
    el('key').value = state.keyRaw;
    el('input').value = state.inputText;
    el('policy').value = state.outsidePolicy;
    panel.querySelectorAll('[name="vigenere-operation"]').forEach(radio => { radio.checked = radio.value === state.operation; });
  }
  function reset() {
    const initial = defaults();
    const modified = ['alphabetRaw','keyRaw','inputText','operation','outsidePolicy'].some(name => state[name] !== initial[name]);
    if (modified && !window.confirm('Ripristinare configurazione e testo di Vigenère?')) return;
    Object.assign(state, initial);
    syncFields(); update();
  }
  function edit(name, value) {
    state[name] = value;
    state.example = null;
    state.keyBrowsing = false; state.tableBrowsing = false; state.diskBrowsing = false;
    update();
  }
  function setAlphabet(value) { el('alphabet').value = value; edit('alphabetRaw', value); }
  function setText(value) { el('input').value = value; edit('inputText', value); }
  function selectedDetail() {
    if (!current) return null;
    if (state.example) {
      const {keyIndex, keyPosition, inputIndex} = state.example;
      const symbol = current.context.symbols[inputIndex];
      return keyPosition === null ? current.context.inspectShift(symbol, keyIndex) : current.context.inspect(symbol, keyPosition);
    }
    return current.result.steps[state.position] || null;
  }
  function chooseExample(keyIndex, keyPosition, inputIndex) {
    if (!current) return;
    state.example = {keyIndex, keyPosition, inputIndex};
    state.tableBrowsing = false; state.keyBrowsing = false; state.diskBrowsing = false;
    renderSelection();
  }
  function chooseKeyPosition(position) {
    if (!current) return;
    const detail = selectedDetail();
    const keyIndex = current.context.keyIndices[position];
    chooseExample(keyIndex, position, detail?.inIndex ?? 0);
  }
  function renderChips(detail) {
    el('key-view').hidden = !current;
    if (!current) {
      el('key-chips').replaceChildren(); chipSignature = ''; chipButtons = [];
      return;
    }
    const {context} = current, active = detail?.keyPosition;
    if (!state.keyBrowsing && active != null) state.keyPage = Math.floor(active / KEY_WINDOW);
    const pages = Math.ceil(context.period / KEY_WINDOW);
    state.keyPage = Math.max(0, Math.min(state.keyPage, pages - 1));
    const start = state.keyPage * KEY_WINDOW, end = Math.min(start + KEY_WINDOW, context.period);
    const signature = JSON.stringify([state.alphabetRaw,state.keyRaw,start]);
    if (signature !== chipSignature) {
      const fragment = document.createDocumentFragment();
      chipButtons = [];
      for (let i=start;i<end;i++) {
        const button = document.createElement('button');
        const symbol = document.createElement('bdi');
        button.type = 'button'; button.className = 'vigenere-key-chip'; button.dataset.position = i;
        symbol.textContent = UI.symbolLabel(context.keySymbols[i]);
        button.append(String(i+1) + ' · ',symbol,':' + context.keyIndices[i]);
        button.setAttribute('aria-label','Posizione chiave '+(i+1)+' · '+alphabetDescriptions[context.keyIndices[i]]+' · indice '+context.keyIndices[i]);
        button.onclick = () => chooseKeyPosition(i);
        fragment.append(button); chipButtons.push(button);
      }
      el('key-chips').replaceChildren(fragment); chipSignature = signature;
    }
    chipButtons.forEach((button,i)=>button.setAttribute('aria-pressed',String(start+i===active)));
    el('key-range').textContent = 'Posizioni chiave '+(start+1)+'–'+end+' di '+context.period;
    el('key-pages').hidden = pages===1;
    el('key-prev').disabled = start===0;
    el('key-next').disabled = end===context.period;
    el('key-jump').max = context.period;
    el('key-jump').value = start+1;
    el('key-active').disabled = active==null;
  }
  function moveKeyPage(page) {
    if (!current) return;
    state.keyBrowsing = true;
    state.keyPage = page;
    renderChips(selectedDetail());
  }
  function selectPosition(position) {
    if (!current?.result.total) return;
    state.position = Math.max(0,Math.min(position,current.result.total-1));
    lastAlignmentReveal=null;
    state.example = null; state.tableBrowsing = false;
    renderSelection();
  }
  function shiftLabel(shift) {
    return shift == null ? '—' : shift < 0 ? '−' + (-shift) : '+' + shift;
  }
  function renderAlignment() {
    const table = el('alignment'), result = current?.result, total = result?.total || 0;
    el('alignment-wrap').hidden = !total;
    if (!total) {
      table.tHead.replaceChildren(); table.tBodies[0].replaceChildren();
      alignedResult = null; alignmentText = null; alignmentColumns = []; alignmentReveal=null;
      el('alignment-range').textContent = current ? 'Messaggio vuoto.' : 'Correggi gli errori per visualizzare l’allineamento.';
      return;
    }
    const windowSize=current.context.size>36?32:ALIGNMENT_WINDOW;
    const start = Math.floor(state.position / windowSize) * windowSize;
    const end = Math.min(start + windowSize,total);
    table.dataset.windowed=String(current.context.size>36);
    table.style.setProperty('--vigenere-columns',end-start+1);
    if (alignmentText !== state.inputText || alignmentStart !== start || alignmentColumns.length !== end-start) {
      table.tHead.replaceChildren(); table.tBodies[0].replaceChildren();
      const head = table.tHead.insertRow();
      const h = document.createElement('th'); h.scope='col'; h.textContent='Posizione'; head.append(h);
      const rows = ['Ingresso','Chiave','Shift','Uscita'].map((name,i)=>{
        const row=table.tBodies[0].insertRow(); const title=document.createElement('th');
        title.scope='row';title.textContent=name;row.append(title);
        row.className=['vigenere-input-row','vigenere-key-row','vigenere-shift-row','vigenere-output-row'][i];
        return row;
      });
      alignmentColumns = [];
      for(let p=start;p<end;p++){
        const step=result.steps[p], mapped=step.status==='mapped';
        const th=document.createElement('th'), button=document.createElement('button');
        th.scope='col';button.type='button';button.textContent=p+1;button.dataset.position=p;
        button.setAttribute('aria-label','Carattere '+(p+1)+' · '+UI.symbolDescription(step.input));
        button.onclick=()=>selectPosition(p); th.append(button);head.append(th);
        const cells=rows.map(row=>{
          const cell=row.insertCell(), bdi=document.createElement('bdi');
          cell.dataset.position=p;cell.append(bdi);
          cell.onclick=()=>selectPosition(p);
          return cell;
        });
        alignmentColumns.push({button,cells});
      }
      alignmentText=state.inputText;alignmentStart=start;alignedResult=null;
    }
    if(alignedResult!==result){
      alignmentColumns.forEach(({cells},i)=>{
        const step=result.steps[start+i],mapped=step.status==='mapped';
        const labels=[mapped?alphabetLabels[step.inIndex]:UI.symbolLabel(step.input),mapped?(step.keyPosition===0?'↻ ':'')+alphabetLabels[step.keyIndex]+' · '+(step.keyPosition+1):'—',
          shiftLabel(step.shift),step.status==='dropped'?'Scartato':mapped?alphabetLabels[step.outIndex]:UI.symbolLabel(step.output)];
        cells.forEach((cell,j)=>{if(cell.firstChild.textContent!==labels[j])cell.firstChild.textContent=labels[j];});
        const keyTitle=mapped?'Posizione '+(step.keyPosition+1)+' · indice '+step.keyIndex:'Nessuna posizione consumata';
        const outputTitle=mapped?'':step.status==='dropped'?'Simbolo scartato':'Simbolo mantenuto invariato';
        if(cells[1].title!==keyTitle)cells[1].title=keyTitle;
        if(cells[3].title!==outputTitle)cells[3].title=outputTitle;
      });
      alignedResult=result;
    }
    el('alignment-range').textContent='Caratteri '+(start+1)+'–'+end+' di '+total;
    alignmentColumns.forEach(({button,cells},i)=>{
      const selected=String(!state.example && start+i===state.position);
      if(button.getAttribute('aria-pressed')!==selected)button.setAttribute('aria-pressed',selected);
      for(const cell of cells)if(cell.dataset.selected!==selected)cell.dataset.selected=selected;
    });
    alignmentReveal=state.example?null:alignmentColumns[state.position-start]?.button;
  }
  function stopReveal(container) {
    const observer=revealObservers.get(container);
    if(observer){observer.disconnect();revealObservers.delete(container);}
  }
  // Attendiamo il layout naturale del browser; leggere la geometria a metà
  // aggiornamento imporrebbe un ricalcolo sincrono di tutto il banco.
  function revealLocally(container, target, stickyColumn, stickyHeader) {
    stopReveal(container);
    if(!target||panel.closest('[hidden]'))return;
    const observer=new IntersectionObserver(entries=>{
      if(revealObservers.get(container)!==observer || !entries[0].isIntersecting)return;
      stopReveal(container);
      if(panel.closest('[hidden]')||!target.isConnected)return;
      const r=target.getBoundingClientRect(),bounds=container.getBoundingClientRect();
      const left=bounds.left+stickyColumn.getBoundingClientRect().width;
      const top=bounds.top+(stickyHeader?.getBoundingClientRect().height||0);
      if(r.left<left)container.scrollLeft+=r.left-left;
      else if(r.right>bounds.right)container.scrollLeft+=r.right-bounds.right;
      if(r.top<top)container.scrollTop+=r.top-top;
      else if(r.bottom>bounds.bottom)container.scrollTop+=r.bottom-bounds.bottom;
    });
    revealObservers.set(container,observer);observer.observe(container);
  }
  function revealAlignment() {
    if(!alignmentReveal){stopReveal(el('alignment-wrap'));lastAlignmentReveal=null;return;}
    if(alignmentReveal===lastAlignmentReveal||panel.closest('[hidden]'))return;
    lastAlignmentReveal=alignmentReveal;
    revealLocally(el('alignment-wrap'),alignmentReveal,el('alignment').tBodies[0].rows[0].cells[0]);
  }
  function renderTrace(detail) {
    const total=current?.result.total||0, example=Boolean(state.example);
    el('trace').hidden=!detail;
    el('position').disabled=!total;el('position').max=Math.max(1,total);el('position').value=total?state.position+1:'';
    el('previous').disabled=!total||example||state.position===0;
    el('next').disabled=!total||example||state.position===total-1;
    el('return-to-text').hidden=!example||!total;
    const source=!current?'Correggi gli errori per esplorare la trasformazione.':
      example?'Esempio dalla tavola':total?'Carattere '+(state.position+1)+' di '+total:'Messaggio vuoto.';
    if(el('trace-source').textContent!==source)el('trace-source').textContent=source;
    if(!detail)return;
    const mapped=detail.status==='mapped', dropped=detail.status==='dropped';
    el('trace-input').textContent=UI.symbolLabel(detail.input);
    el('trace-input-code').textContent=UI.codeAndBytes(detail.input);
    el('trace-key').textContent=mapped?UI.symbolLabel(detail.keySymbol):'—';
    el('trace-key-code').textContent=mapped?UI.codeAndBytes(detail.keySymbol):'';
    el('trace-output').textContent=dropped?'Scartato':UI.symbolLabel(detail.output);
    el('trace-output-code').textContent=dropped?'':UI.codeAndBytes(detail.output);
    el('trace-in-index').textContent=detail.inIndex??'—';
    el('trace-out-index').textContent=detail.outIndex??'—';
    el('trace-key-position').textContent=detail.keyPosition==null?'—':(detail.keyPosition+1)+' / '+current.context.period;
    el('trace-key-index').textContent=detail.keyIndex??'—';
    el('trace-mapped-position').textContent=detail.mappedPosition==null?'—':detail.mappedPosition+1;
    el('trace-shift').textContent=shiftLabel(detail.shift);
    el('formula').hidden=!mapped;
    if(!mapped){
      el('formula').textContent='';
      el('trace-explanation').textContent=(dropped?'Simbolo scartato.':'Simbolo mantenuto invariato.')+' La chiave non avanza: il prossimo simbolo utile userà la posizione '+(detail.nextKeyPosition+1)+'.';
      return;
    }
    const sign=current.context.operation==='encrypt'?'+':'−';
    el('formula').textContent='('+detail.inIndex+' '+sign+' '+detail.keyIndex+') mod '+current.context.size+' = '+detail.outIndex;
    const generic=detail.keyPosition===null?current.context.keyIndices.includes(detail.keyIndex)?'Esempio di shift senza posizione attribuita. ':'Shift di esempio, non utilizzato nella chiave. ':'';
    el('trace-explanation').textContent=generic+'Prima del modulo: '+detail.rawIndex+'. '+(detail.rawIndex<0||detail.rawIndex>=current.context.size?'Il modulo riporta l’indice nell’alfabeto.':'L’indice è già nell’alfabeto.');
  }
  function compatibleKeyPosition(keyIndex) {
    const active=selectedDetail()?.keyPosition;
    if(active!=null && current.context.keyIndices[active]===keyIndex)return active;
    const matches=current.context.keyIndices.flatMap((k,i)=>k===keyIndex?[i]:[]);
    return matches.length===1?matches[0]:null;
  }
  function selectTableRow(keyIndex, inputIndex = selectedDetail()?.inIndex ?? 0) {
    chooseExample(keyIndex,compatibleKeyPosition(keyIndex),inputIndex);
  }
  function selectTableCell(keyIndex, plainIndex) {
    const pair=current.context.tableCell(keyIndex,plainIndex);
    selectTableRow(keyIndex,current.context.operation==='encrypt'?plainIndex:pair.outIndex);
  }
  function plainIndexFor(detail) {
    return current.context.operation==='encrypt'?detail.inIndex:detail.outIndex;
  }
  function fillTableSelectors(context) {
    for(const name of ['table-row','table-input']){
      const select=el(name);
      select.replaceChildren(new Option('Seleziona…',''));
      context.symbols.forEach((symbol,index)=>select.add(new Option(index+' · '+alphabetDescriptions[index],index)));
    }
    tableAlphabet=state.alphabetRaw;
  }
  function buildTable(context, rowStart, colStart, rowEnd, colEnd) {
    const table = el('table');
    const height = rowEnd - rowStart, width = colEnd - colStart;
    const shape = height + ':' + width;
    table.dataset.windowed=String(context.size>36);
    table.style.setProperty('--vigenere-columns',width+1);
    el('table-wrap').style.setProperty('--vigenere-rows',height+1);
    if (shape !== tableShape) {
      table.tHead.replaceChildren(); table.tBodies[0].replaceChildren();
      tableCells = []; tableHeaders = [];
      function header(row, type, localIndex) {
        const th = document.createElement('th'), button = document.createElement('button');
        const symbol = document.createElement('bdi'), number = document.createElement('small');
        th.scope = type; button.type = 'button'; button.append(symbol, number);
        button.onclick = () => {
          const index = Number(button.dataset.index);
          if (type === 'row') selectTableRow(index);
          else selectTableCell(selectedDetail()?.keyIndex ?? current.context.keyIndices[0], index);
        };
        th.append(button); row.append(th);
        tableHeaders.push({th,button,symbol,number,type,localIndex,index:0});
      }
      const headerRow=table.tHead.insertRow(), corner=document.createElement('th');
      corner.scope='col';corner.textContent='k / P';headerRow.append(corner);
      for(let p=0;p<width;p++)header(headerRow,'col',p);
      for(let k=0;k<height;k++){
        const row=table.tBodies[0].insertRow();header(row,'row',k);
        for(let p=0;p<width;p++){
          const td=row.insertCell(),button=document.createElement('button'),symbol=document.createElement('bdi');
          button.type='button';button.tabIndex=-1;button.append(symbol);
          button.onclick=()=>selectTableCell(Number(button.dataset.row),Number(button.dataset.col));
          td.append(button);tableCells.push({td,button,symbol,k,p});
        }
      }
      tableShape=shape;
    }
    for (const header of tableHeaders) {
      const {button,symbol,number,type,localIndex}=header;
      const index=(type==='row'?rowStart:colStart)+localIndex;
      header.index=index;button.dataset.index=index;
      symbol.textContent=alphabetLabels[index];number.textContent=index;button.title=alphabetDescriptions[index];
      button.setAttribute('aria-label',(type==='row'?'Riga chiave ':'Colonna in chiaro ')+index+' · '+alphabetDescriptions[index]);
    }
    for (const [i,cell] of tableCells.entries()) {
      const k=rowStart+Math.floor(i/width),p=colStart+i%width;
      const outIndex=C.normalizeKey(k+p,context.size);
      cell.k=k;cell.p=p;cell.button.dataset.row=k;cell.button.dataset.col=p;
      cell.symbol.textContent=alphabetLabels[outIndex];
      const description=alphabetDescriptions[outIndex];
      cell.button.title=description;
      cell.button.setAttribute('aria-label','Riga '+k+', colonna '+p+' · '+description);
    }
  }
  function revealTableCell(cell) {
    if(!cell){stopReveal(el('table-wrap'));return;}
    revealLocally(el('table-wrap'),cell,el('table').tBodies[0].rows[0].cells[0],el('table').tHead);
  }
  function renderTable(detail) {
    el('table-expand').disabled=!current;
    el('table-view').hidden=!current;
    if(!current && expandedTable)closeExpandedTable(false);
    if(!current){
      el('table').tHead.replaceChildren();el('table').tBodies[0].replaceChildren();
      tableSignature='';tableShape='';tableCells=[];tableHeaders=[];tableReveal=null;
      el('table-selection').textContent='Correggi gli errori per visualizzare la tavola.';
      return;
    }
    const {context}=current, mapped=detail?.status==='mapped', encrypt=context.operation==='encrypt';
    const k=mapped?detail.keyIndex:null,p=mapped?plainIndexFor(detail):null;
    el('table-legend').textContent=encrypt?'Cifratura: riga della chiave, colonna in chiaro, cella cifrata.':'Decifratura: cerca il cifrato nella riga della chiave e leggi l’intestazione della colonna in chiaro.';
    if(tableAlphabet!==state.alphabetRaw)fillTableSelectors(context);
    el('table-row').value=mapped?String(k):'';
    el('table-input').value=mapped?String(detail.inIndex):'';
    el('table-input-label').firstChild.textContent=encrypt?'Simbolo in chiaro':'Simbolo cifrato';
    el('table-selection').textContent=mapped
      ? 'Riga '+k+' · colonna '+p+' · cella '+UI.symbolDescription(context.tableCell(k,p).output)
      : 'Nessuna sostituzione selezionata.';
    const span=context.size<=36?context.size:TABLE_WINDOW, pages=Math.ceil(context.size/span);
    if(!state.tableBrowsing && mapped){state.tableRow=Math.floor(k/span);state.tableCol=Math.floor(p/span);}
    state.tableRow=Math.max(0,Math.min(state.tableRow,pages-1));state.tableCol=Math.max(0,Math.min(state.tableCol,pages-1));
    const rowStart=state.tableRow*span,colStart=state.tableCol*span,rowEnd=Math.min(rowStart+span,context.size),colEnd=Math.min(colStart+span,context.size);
    const signature=JSON.stringify([state.alphabetRaw,rowStart,colStart]);
    if(signature!==tableSignature){buildTable(context,rowStart,colStart,rowEnd,colEnd);tableSignature=signature;}
    let selectedCell=null;
    for(const cell of tableCells){
      const selected=mapped&&k===cell.k&&p===cell.p;
      const row=String(mapped&&k===cell.k),col=String(mapped&&p===cell.p);
      if(cell.td.dataset.rowActive!==row)cell.td.dataset.rowActive=row;
      if(cell.td.dataset.colActive!==col)cell.td.dataset.colActive=col;
      if(cell.button.getAttribute('aria-pressed')!==String(selected))cell.button.setAttribute('aria-pressed',String(selected));
      if(selected)selectedCell=cell.button;
    }
    const focused=tableCells.find(cell=>cell.button===document.activeElement)?.button;
    const tabbable=focused||selectedCell||tableCells[0]?.button;
    tableCells.forEach(({button})=>{const index=button===tabbable?0:-1;if(button.tabIndex!==index)button.tabIndex=index;});
    for(const {th,index,type} of tableHeaders){
      const active=String(mapped&&(type==='row'?k:p)===index);
      const attr=type==='row'?'rowActive':'colActive';
      if(th.dataset[attr]!==active)th.dataset[attr]=active;
    }
    el('table-pages').hidden=pages===1;
    el('table-range').textContent='Righe '+rowStart+'–'+(rowEnd-1)+' · colonne '+colStart+'–'+(colEnd-1)+' di '+(context.size-1);
    el('row-prev').disabled=rowStart===0;el('row-next').disabled=rowEnd===context.size;
    el('col-prev').disabled=colStart===0;el('col-next').disabled=colEnd===context.size;
    el('table-active').disabled=!mapped;
    tableReveal=state.tableBrowsing?null:selectedCell;
    if(state.tableBrowsing)stopReveal(el('table-wrap'));
    if(expandedTable)fitExpandedTable();
  }
  let expandedTable = null;
  const tableResizeObserver = new ResizeObserver(() => fitExpandedTable());
  function fitExpandedTable() {
    if (!expandedTable || !current) return;
    const table = el('table'), wrap = el('table-wrap');
    const rows = table.rows.length, columns = table.rows[0]?.cells.length;
    if (!rows || !columns) return;
    const style = getComputedStyle(wrap);
    const height = wrap.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
      - table.caption.offsetHeight;
    const width = wrap.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const longest = Math.max(...alphabetLabels.map(label => Array.from(label).length));
    // Keep room for the visible index in headers as well as the symbol.
    const minColumn = Math.max(26, longest * 8 + 18);
    const rowHeight = Math.max(15, Math.min(44, Math.floor(height / rows) - 2));
    const font = Math.max(10, Math.min(16, Math.floor(rowHeight * .74), Math.floor(Math.max(minColumn, width / columns) / 2.5)));
    table.style.setProperty('--expanded-table-min-width', (minColumn * columns) + 'px');
    table.style.setProperty('--expanded-table-row', rowHeight + 'px');
    table.style.setProperty('--expanded-table-font', font + 'px');
  }
  function restoreExpandedTable(focus = true) {
    if (!expandedTable) return;
    const {parent, next, scrollY} = expandedTable;
    expandedTable = null;
    tableResizeObserver.disconnect();
    stopReveal(el('table-wrap'));
    parent.insertBefore(el('table-panel'), next);
    const button = el('table-expand');
    button.textContent = 'Ingrandisci tavola';
    button.setAttribute('aria-expanded', 'false');
    if (focus && !panel.closest('[hidden]')) {
      window.scrollTo(0, scrollY);
      button.focus({preventScroll:true});
      revealTableCell(tableReveal);
    }
  }
  function closeExpandedTable(focus = true) {
    if (!expandedTable) return;
    el('table-dialog').close();
    restoreExpandedTable(focus);
  }
  function toggleExpandedTable() {
    if (expandedTable) { closeExpandedTable(); return; }
    if (!current) return;
    const section = el('table-panel'), dialog = el('table-dialog'), button = el('table-expand');
    stopReveal(el('table-wrap'));
    expandedTable = {parent: section.parentNode, next: section.nextSibling, scrollY: window.scrollY};
    dialog.append(section);
    button.textContent = 'Ripristina pannello';
    button.setAttribute('aria-expanded','true');
    dialog.showModal();
    tableResizeObserver.observe(el('table-wrap'));
    fitExpandedTable();
    button.focus({preventScroll:true});
    revealTableCell(tableReveal);
  }

  function bindTable() {
    el('table-expand').onclick = toggleExpandedTable;
    el('table-dialog').addEventListener('close', () => restoreExpandedTable());
    panel.addEventListener('labhide', () => closeExpandedTable(false));
    el('table').addEventListener('keydown',event=>{
      const button=event.target.closest('button[data-row][data-col]');
      const offset={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[event.key];
      if(!button||!offset)return;
      event.preventDefault();
      const row=Number(button.dataset.row)+offset[0],col=Number(button.dataset.col)+offset[1];
      const next=tableCells.find(cell=>cell.k===row&&cell.p===col)?.button;
      if(next){button.tabIndex=-1;next.tabIndex=0;next.focus();}
    });
    el('table-row').onchange=()=>{if(current&&el('table-row').value!=='')selectTableRow(Number(el('table-row').value));};
    el('table-input').onchange=()=>{
      if(current&&el('table-input').value!=='')selectTableRow(selectedDetail()?.keyIndex??current.context.keyIndices[0],Number(el('table-input').value));
    };
    for(const [name,field,delta] of [['row-prev','tableRow',-1],['row-next','tableRow',1],['col-prev','tableCol',-1],['col-next','tableCol',1]]){
      el(name).onclick=()=>{state.tableBrowsing=true;state[field]+=delta;renderTable(selectedDetail());};
    }
    el('table-active').onclick=()=>{state.tableBrowsing=false;renderTable(selectedDetail());revealTableCell(tableReveal);};
  }
  function diskPageSize() { return current.context.size <= 36 ? 8 : 2; }
  function selectDiskInput(index) {
    if(!current)return;
    const detail=selectedDetail(), k=detail?.keyIndex??current.context.keyIndices[0];
    const r=detail?.status==='mapped'?detail.keyPosition:0;
    chooseExample(k,r,index);
  }
  function populateDiskSelectors(context) {
    if (diskInputAlphabet!==state.alphabetRaw) {
      el('disk-input').replaceChildren(new Option('Seleziona…',''));
      context.symbols.forEach((symbol,i)=>el('disk-input').add(new Option(i+' · '+UI.symbolDescription(symbol),i)));
      diskInputAlphabet=state.alphabetRaw;
    }
    el('disk-position').max=context.period;
  }
  function disposeDynamic() {
    if(dynamicDisk)dynamicDisk.dispose();
    dynamicDisk=null;dynamicAlphabet=null;el('dynamic-host').replaceChildren();
  }
  function disposeCards() {
    cards.forEach(card=>card.disk.dispose());
    cards=[];cardsSignature='';el('disks-grid').replaceChildren();
  }
  function renderDynamic(context,detail) {
    const rebuilt=dynamicAlphabet!==state.alphabetRaw;
    if(rebuilt){
      disposeDynamic();
      dynamicDisk=UI.createDiskView(context.symbols,selectDiskInput,moving=>{el('disk-motion').hidden=!moving;});
      el('dynamic-host').append(dynamicDisk.svg);dynamicAlphabet=state.alphabetRaw;
    }
    const mapped=detail?.status==='mapped';
    dynamicDisk.show({
      keyIndex:mapped?detail.keyIndex:null,keyPosition:mapped?detail.keyPosition:null,
      period:context.period,operation:context.operation,selection:detail
    }, !rebuilt&&!panel.closest('[hidden]')&&!reducedMotion.matches);
  }
  function renderCards(context,detail) {
    const span=diskPageSize(), active=detail?.keyPosition, pages=Math.ceil(context.period/span);
    if(!state.diskBrowsing&&active!=null)state.diskPage=Math.floor(active/span);
    state.diskPage=Math.max(0,Math.min(state.diskPage,pages-1));
    const start=state.diskPage*span,end=Math.min(start+span,context.period);
    const signature=JSON.stringify([state.alphabetRaw,start,end]);
    if(cardsSignature!==signature){
      disposeCards();
      const fragment=document.createDocumentFragment();
      for(let position=start;position<end;position++){
        const card=document.createElement('div'),button=document.createElement('button'),status=document.createElement('p');
        card.className='vigenere-disk-card';card.dataset.position=position;
        button.type='button';button.onclick=()=>chooseKeyPosition(position);
        status.className='disk-card-status';
        const disk=UI.createDiskView(context.symbols,index=>{
          if(current)chooseExample(current.context.keyIndices[position],position,index);
        });
        card.append(button,status,disk.svg);fragment.append(card);
        cards.push({position,card,button,status,disk});
      }
      el('disks-grid').append(fragment);cardsSignature=signature;
    }
    for(const entry of cards){
      const {position,card,button,status:label,disk}=entry, keyIndex=context.keyIndices[position], selected=active===position;
      const title=(position+1)+' · '+UI.symbolLabel(context.keySymbols[position])+' · '+keyIndex;
      if(button.textContent!==title)button.textContent=title;
      button.setAttribute('aria-label','Esplora posizione '+(position+1)+' · '+UI.symbolDescription(context.keySymbols[position])+' · indice '+keyIndex);
      button.setAttribute('aria-pressed',String(selected));card.dataset.active=String(selected);
      label.textContent=selected?(state.example?'In uso · esempio':'In uso'):'';
      disk.show({keyIndex,keyPosition:position,period:context.period,operation:context.operation,selection:selected?detail:null},false);
    }
    el('disks-range').textContent='Posizioni '+(start+1)+'–'+end+' di '+context.period;
    el('disk-pages').hidden=pages===1;
    el('disks-prev').disabled=start===0;el('disks-next').disabled=end===context.period;
    el('disk-jump').max=context.period;el('disk-jump').value=start+1;
    el('disk-active').disabled=active==null;
  }
  function renderDisks(detail) {
    el('dynamic-mode').setAttribute('aria-pressed',String(state.diskMode==='dynamic'));
    el('multiple-mode').setAttribute('aria-pressed',String(state.diskMode==='multiple'));
    el('disks-view').hidden=!current;el('disk-unavailable').hidden=Boolean(current);
    if(!current){disposeDynamic();disposeCards();return;}
    const {context}=current,mapped=detail?.status==='mapped',encrypt=context.operation==='encrypt';
    const [outer,inner]=el('disk-legend').children;
    outer.textContent=encrypt?'Esterno · ingresso in chiaro':'Esterno · ingresso cifrato';
    inner.textContent=encrypt?'Interno · uscita cifrata':'Interno · uscita in chiaro';
    el('disk-status').textContent=!mapped?'Nessuna sostituzione; la chiave non avanza.':
      detail.keyPosition==null?'Shift di esempio, nessuna posizione della chiave attribuita.':
      (state.example?'Esempio · ':'')+'Posizione '+(detail.keyPosition+1)+' di '+context.period+' · '+UI.symbolDescription(detail.keySymbol)+' · k = '+detail.keyIndex;
    el('disk-large').hidden=context.size<=36;
    populateDiskSelectors(context);
    el('disk-position').value=mapped&&detail.keyPosition!=null?String(detail.keyPosition+1):'';
    el('disk-input').value=mapped?String(detail.inIndex):'';
    el('dynamic-wrap').hidden=state.diskMode!=='dynamic';
    el('multiple-wrap').hidden=state.diskMode!=='multiple';
    if(state.diskMode==='dynamic'){
      if(cards.length)disposeCards();
      renderDynamic(context,detail);
    }else{
      if(dynamicDisk)dynamicDisk.suspend();
      renderCards(context,detail);
    }
  }
  function bindDisks() {
    for(const mode of ['dynamic','multiple'])el(mode+'-mode').onclick=()=>{
      state.diskMode=mode;renderDisks(selectedDetail());
    };
    el('disk-position').onchange=()=>{
      if(!current)return;
      const position=el('disk-position').valueAsNumber;
      if(Number.isFinite(position))chooseKeyPosition(Math.max(0,Math.min(Math.trunc(position)-1,current.context.period-1)));
    };
    el('disk-input').onchange=()=>{
      if(current&&el('disk-input').value!=='')selectDiskInput(Number(el('disk-input').value));
    };
    el('disks-prev').onclick=()=>{state.diskBrowsing=true;state.diskPage--;renderDisks(selectedDetail());};
    el('disks-next').onclick=()=>{state.diskBrowsing=true;state.diskPage++;renderDisks(selectedDetail());};
    el('disk-jump').onchange=()=>{
      if(!current)return;
      const value=el('disk-jump').valueAsNumber;
      if(Number.isFinite(value)){
        state.diskBrowsing=true;state.diskPage=Math.floor((Math.max(1,value)-1)/diskPageSize());
        renderDisks(selectedDetail());
      }
    };
    el('disk-active').onclick=()=>{state.diskBrowsing=false;renderDisks(selectedDetail());};
    panel.addEventListener('labhide',()=>{
      dynamicDisk?.suspend();
      for(const container of revealObservers.keys())stopReveal(container);
    });
    reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches)dynamicDisk?.suspend();});
  }
  function renderSelection(reveal = true) {
    if(panel.closest('[hidden]')) return;
    const detail=selectedDetail();
    renderChips(detail); renderAlignment(); renderTrace(detail); renderTable(detail); renderDisks(detail);
    if(reveal){revealAlignment(); revealTableCell(tableReveal);}
  }
  function bindTrace() {
    el('previous').onclick=()=>selectPosition(state.position-1);
    el('next').onclick=()=>selectPosition(state.position+1);
    el('return-to-text').onclick=()=>{selectPosition(state.position);el('position').focus();};
    el('position').oninput=()=>{
      const value=el('position').valueAsNumber;
      if(Number.isInteger(value)&&value>=1&&value<=current?.result.total)selectPosition(value-1);
    };
    el('position').onchange=()=>{
      const value=el('position').valueAsNumber;
      selectPosition(Number.isFinite(value)?Math.trunc(value)-1:state.position);
    };
  }


  function update() {
    let alphabet, keyword, alphabetMessage = '', keyMessage = '', inputMessage = '';
    try { alphabet = C.validateAlphabet(state.alphabetRaw); } catch (error) { alphabetMessage = UI.alphabetError(error); }
    const keyLength = Array.from(state.keyRaw).length;
    if (alphabet) {
      try { keyword = C.validateVigenereKey(state.keyRaw,state.alphabetRaw); } catch (error) {
        keyMessage = error.message;
        if (error.code === 'keyword-symbol') keyMessage += ' '+UI.symbolDescription(error.details.symbol)+' in posizione '+error.details.position+'.';
      }
    } else if (keyLength < 1 || keyLength > C.MAX_KEYWORD_SIZE) keyMessage = 'Servono da 1 a 256 punti di codice nella chiave.';
    const inputLength = Array.from(state.inputText).length;
    if (inputLength > MAX_TEXT) inputMessage = 'Il messaggio supera 16.384 punti di codice. Riducilo per continuare.';
    else if (/[\uD800-\uDFFF]/u.test(state.inputText)) inputMessage = 'Il messaggio contiene un surrogato Unicode isolato.';
    setError('alphabet',alphabetMessage); setError('key',keyMessage); setError('input',inputMessage);
    el('preset').value = Object.entries(C.PRESETS).find(([,raw])=>raw===state.alphabetRaw)?.[0] || 'custom';
    el('size').textContent = 'N = '+Array.from(state.alphabetRaw).length;
    el('period').textContent = 'm = '+keyLength;
    el('reverse').disabled = el('shuffle').disabled = !alphabet;
    el('input-count').textContent = inputLength.toLocaleString('it-IT')+' punti di codice';
    const encrypt = state.operation==='encrypt';
    el('input-label').textContent = encrypt?'Messaggio in chiaro':'Messaggio cifrato';
    el('output-label').textContent = encrypt?'Messaggio cifrato':'Messaggio in chiaro';
    el('drop-warning').hidden = state.outsidePolicy!=='drop';
    current = null;
    if (alphabet && keyword && !inputMessage) {
      const context = C.createVigenere({alphabet:state.alphabetRaw,keyword:state.keyRaw,operation:state.operation,outsidePolicy:state.outsidePolicy});
      current = {context,result:context.transform(state.inputText)};
      if(labelAlphabet!==state.alphabetRaw){
        alphabetLabels=context.symbols.map(UI.symbolLabel);
        alphabetDescriptions=context.symbols.map(UI.symbolDescription);
        labelAlphabet=state.alphabetRaw;
      }
      state.position = Math.max(0,Math.min(state.position,inputLength-1));
      if (!inputLength) state.example = {keyIndex:context.keyIndices[0],keyPosition:0,inputIndex:0};
    }
    el('output').value = current?.result.output ?? '';
    el('summary').textContent = current
      ? current.result.total+' simboli · '+current.result.mapped+' sostituiti · '+current.result.preserved+' mantenuti · '+current.result.dropped+' scartati'
      : 'Risultato non disponibile';
    el('copy').disabled = el('transfer').disabled = !current;
    status('');
    renderSelection();
  }
  function copy() {
    if (current) UI.copyOutput(el('output'), current.result.output, () => current?.result.output, status);
  }
  function transfer() {
    if (!current) return;
    if (current.result.dropped && !window.confirm('I simboli scartati non potranno essere recuperati. Usare comunque il risultato come ingresso?')) return;
    state.inputText = current.result.output;
    state.operation = state.operation==='encrypt'?'decrypt':'encrypt';
    state.position = 0; state.example = null; state.keyBrowsing = false; state.tableBrowsing = false; state.diskBrowsing=false;
    syncFields(); update(); el('input').focus();
  }
  function init() {
    el('alphabet').oninput = () => edit('alphabetRaw',el('alphabet').value);
    el('preset').onchange = () => { if(el('preset').value==='custom')el('alphabet').focus();else setAlphabet(C.PRESETS[el('preset').value]); };
    el('latin').onclick = () => setAlphabet(C.DEFAULT_ALPHABET);
    el('reverse').onclick = () => setAlphabet(UI.reorderAlphabet(state.alphabetRaw,false));
    el('shuffle').onclick = () => setAlphabet(UI.reorderAlphabet(state.alphabetRaw,true));
    el('key').oninput = () => edit('keyRaw',el('key').value);
    el('input').oninput = () => edit('inputText',el('input').value);
    el('policy').onchange = () => edit('outsidePolicy',el('policy').value);
    panel.querySelectorAll('[name="vigenere-operation"]').forEach(radio=>{radio.onchange=()=>{if(radio.checked)edit('operation',radio.value);};});
    el('clear').onclick = () => setText('');
    el('uppercase').onclick = () => {setText(state.inputText.toUpperCase());status('Testo convertito esplicitamente in maiuscolo.');};
    el('reset').onclick = el('example').onclick = reset;
    el('copy').onclick = copy; el('transfer').onclick = transfer;
    el('key-prev').onclick=()=>moveKeyPage(state.keyPage-1);
    el('key-next').onclick=()=>moveKeyPage(state.keyPage+1);
    el('key-jump').onchange=()=>{
      const value=el('key-jump').valueAsNumber;
      if(Number.isFinite(value))moveKeyPage(Math.floor((Math.max(1,value)-1)/KEY_WINDOW));
    };
    el('key-active').onclick=()=>{state.keyBrowsing=false;renderChips(selectedDetail());};
    bindTrace(); bindTable(); bindDisks();
    let shown=false;
    panel.addEventListener('labshow',()=>{renderSelection(!shown);shown=true;});
    syncFields(); update();
  }
  init();
})();
