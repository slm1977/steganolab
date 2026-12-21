'use strict';
// Eseguito dal browser nello stesso origin della UI; solo fixture sintetiche.
(async () => {
  const tests = [], metrics = {}, frame = document.getElementById('app');
  let w, d, $;
  const assert = (condition, message) => { if (!condition) throw Error(message); };
  const equal = (actual, expected, message) => assert(actual === expected, `${message}: atteso ${JSON.stringify(expected)}, ottenuto ${JSON.stringify(actual)}`);
  const includes = (actual, expected, message) => assert(actual.includes(expected), `${message}: manca ${JSON.stringify(expected)} in ${JSON.stringify(actual)}`);
  const bytesEqual = (actual, expected, message) => {
    equal(actual.length, expected.length, message + ' lunghezza');
    for (let i = 0; i < expected.length; i++) if (actual[i] !== expected[i]) throw Error(`${message}: byte ${i}, atteso ${expected[i]}, ottenuto ${actual[i]}`);
  };
  const wait = async (fn, message) => {
    const until = performance.now() + 4000;
    while (performance.now() < until) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)); }
    throw Error('Timeout: ' + message);
  };
  async function fresh(width = 1200, page = 'index.html') {
    frame.style.width = width + 'px';
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Timeout caricamento iframe')), 5000);
      frame.onload = () => { clearTimeout(timer); resolve(); };
      frame.src = `/deploy/${page}?test=` + Math.random();
    });
    w = frame.contentWindow; d = w.document; $ = id => d.getElementById(id);
    assert($('status'), 'UI non inizializzata');
  }
  const click = id => $(id).click();
  function set(id, value, event = 'input') { $(id).value = String(value); $(id).dispatchEvent(new w.Event(event, {bubbles: true})); }
  function mode(value) { const radio = d.querySelector(`input[name=mode][value=${value}]`); radio.checked = true; radio.dispatchEvent(new w.Event('change', {bubbles: true})); }
  function upload(id, file) { const transfer = new w.DataTransfer(); transfer.items.add(file); $(id).files = transfer.files; $(id).dispatchEvent(new w.Event('change', {bubbles: true})); }
  const file = (name, data) => new w.File([data], name, {type: 'image/png'});
  async function uploaded(id, f, state = id) { upload(id, f); await wait(() => $(state + 'state').textContent.startsWith('Caricato:'), 'upload ' + id + ': ' + f.name); }
  function png(width, height, data, alpha = true) { return w.PngCodec.encode({width, height, colorType: alpha ? 6 : 2, data: new w.Uint8ClampedArray(data)}); }
  function pixels(width, height, alpha = 255) {
    const result = [];
    for (let i = 0; i < width * height; i++) result.push((17 + i * 7) % 256, (84 + i * 9) % 256, (200 - i * 3 + 256) % 256, typeof alpha === 'function' ? alpha(i) : alpha);
    return result;
  }
  async function exported(index, name) {
    const item = w.__downloads[index]; assert(item, 'download non intercettato'); equal(item.name, name, 'nome download'); assert(item.blob instanceof w.Blob, 'Blob mancante'); equal(item.blob.type, 'image/png', 'MIME PNG');
    return {image: w.PngCodec.decode(await item.blob.arrayBuffer()), blob: item.blob};
  }
  async function generateAndDownload() {
    const count = w.__downloads.length;
    assert(!$('encode').disabled, 'generazione disponibile');
    click('encode');
    assert(!$('resultpreview').hidden && !$('downloadcreated').disabled, 'anteprima generata');
    equal(w.__downloads.length, count, 'nessun download automatico');
    // Simula la scelta del nome nel fallback del browser, mantenendo il vero export PNG.
    w.showSaveFilePicker = undefined; w.prompt = () => 'reperto.png';
    click('downloadcreated');
    await wait(() => w.__downloads.length === count + 1, 'download reperto');
  }
  function selectMaskPlane(key) { d.querySelector('button[data-maskplane="'+key+'"]').click(); }
  function toggleMaskPixel(x, y) {
    const canvas = $('maskeditor'), rect = canvas.getBoundingClientRect();
    // Eventi sintetici: il browser non possiede un puntatore fisico da catturare.
    canvas.setPointerCapture = () => {};
    const options = {bubbles:true, pointerId:1, button:0, clientX:rect.left+(x+.5)*rect.width/canvas.width, clientY:rect.top+(y+.5)*rect.height/canvas.height};
    canvas.dispatchEvent(new w.PointerEvent('pointerdown', options));
    canvas.dispatchEvent(new w.PointerEvent('pointerup', options));
  }
  async function scenario(name, fn, width, page) {
    try { await fresh(width, page); await fn(); await new Promise(resolve => setTimeout(resolve, 30)); equal(w.__uiErrors.join(' | '), '', 'errori console / eccezioni UI'); tests.push({name, ok: true}); }
    catch (e) { tests.push({name, ok: false, error: String(e.message || e)}); }
  }

  await scenario('Avvio, caricamento manuale iniziale e risorse relative', async () => {
    equal([...d.querySelectorAll('input[name="mode"]')].map(radio => radio.value).join(','), 'manual,mission', 'ordine delle modalità');
    equal(d.querySelector('input[name="mode"]:checked').value, 'manual', 'modalità iniziale');
    assert(!$('manualcontrols').hidden && $('missioncontrols').hidden, 'caricamento manuale visibile');
    assert($('clearoriginal').disabled && $('clearsuspect').disabled && $('extract').disabled, 'controlli iniziali disabilitati');
    includes($('stats').textContent, 'Nessun reperto', 'banco di analisi vuoto');
    assert(!$('analysis').hidden && $('encoder').hidden, 'scheda iniziale');
    includes(d.title, 'crittografia', 'titolo laboratorio');
    equal(JSON.parse(d.querySelector('script[type="application/ld+json"]').textContent).softwareVersion, '1.1.0', 'versione JSON-LD'); includes($('brief').textContent, 'Carica', 'descrizione');
    const links = [...d.querySelectorAll('script[src],link[rel=stylesheet]')].filter(el => !el.getAttribute('src')?.startsWith('/hook'));
    assert(links.length >= 5, 'risorse mancanti');
    for (const el of links) { const raw = el.getAttribute('src') || el.getAttribute('href'); assert(!/^(\/|[a-z]+:)/i.test(raw), 'URL non relativo: ' + raw); }
    const loaded = w.performance.getEntriesByType('resource').map(e => new URL(e.name).pathname);
    for (const path of ['/deploy/style.css', '/deploy/crypto.css', '/deploy/vendor/pako-2.1.0.min.js', '/deploy/png-codec.js', '/deploy/core.js', '/deploy/app.js', '/deploy/crypto-core.js', '/deploy/crypto-shared-ui.js', '/deploy/crypto-ui.js', '/deploy/vigenere-ui.js']) assert(loaded.includes(path), 'risorsa non caricata: ' + path);
    for (const entry of w.performance.getEntriesByType('resource')) equal(new URL(entry.name).origin, location.origin, 'risorsa esterna');
  });

  await scenario('Guida contestuale ai titoli e agli esploratori', async () => {
    const tipFor = title => title.matches('summary, legend')
      ? title.querySelector('.info-trigger')
      : title.parentElement.querySelector('.info-trigger');
    const bubbleFor = trigger => $(trigger.getAttribute('aria-describedby'));
    const hover = (trigger, type) => trigger.dispatchEvent(new w.PointerEvent(type, {pointerType:'mouse'}));
    for (const title of d.querySelectorAll('h2, h3, legend, summary, .crypto-editors > section > .heading-with-info > label')) {
      const trigger = tipFor(title);
      assert(trigger && bubbleFor(trigger)?.textContent.trim(), 'Descrizione mancante: ' + title.textContent);
    }
    const trigger = tipFor(d.querySelector('#analysis h2'));
    const tooltip = bubbleFor(trigger);
    hover(trigger, 'pointerenter');
    assert(!tooltip.hidden, 'tooltip al passaggio del mouse');
    hover(trigger, 'pointerleave');
    await wait(() => tooltip.hidden, 'chiusura all’uscita del mouse');
    trigger.focus(); assert(!tooltip.hidden, 'tooltip da tastiera');
    trigger.dispatchEvent(new w.KeyboardEvent('keydown', {bubbles:true, key:'Escape'}));
    assert(tooltip.hidden, 'chiusura con Escape');
    const details = $('bytepanel'), summary = details.querySelector('summary');
    tipFor(summary).click(); assert(!details.open, 'tooltip senza apertura del dettaglio');
    summary.click(); assert(details.open, 'il riepilogo resta utilizzabile');
    mode('mission'); click('load'); set('view','plane','change');
    assert(tipFor($('viewtitle')), 'tooltip conservato al cambio della vista');
    click('tab-encoder'); click('lab-cryptography'); click('tab-vigenere');
    const inputLabel = $('vigenere-input-label');
    const inputTip = tipFor(inputLabel);
    click('vigenere-transfer');
    assert(tipFor(inputLabel) === inputTip, 'tooltip conservato al cambio dell’operazione');
    click('openrgb');
    const modalTip = tipFor($('rgbtitle'));
    modalTip.focus();
    const modalBubble = bubbleFor(modalTip);
    assert(!modalBubble.hidden && modalBubble.closest('dialog') === $('rgbdialog'), 'tooltip nella finestra modale');
    const rect = modalBubble.getBoundingClientRect();
    assert(rect.left >= 0 && rect.right <= w.innerWidth && rect.top >= 0 && rect.bottom <= w.innerHeight, 'tooltip entro la finestra');
    click('closergb');
    await wait(() => modalBubble.hidden, 'chiusura tooltip con finestra');
  }, 375);

  await scenario('Navigazione laboratori, stato LSB e focus', async () => {
    mode('mission'); click('load');
    const before = w.eval('({original, suspect})');
    click('nextstep'); $('notes').value = 'Osservazione sintetica'; click('extract'); click('decode');
    set('x', 5); set('y', 3); set('zoom', Math.log(12));
    const selected = $('pixel').textContent, gathered = $('bits').textContent, decoded = $('decoded').textContent;
    const manualWidth = $('canvas').style.width;
    click('lab-cryptography');
    assert($('analysis').hidden && $('encoder').hidden && $('stegano-tabs').hidden && !$('cryptography').hidden, 'solo crittografia visibile');
    equal($('lab-cryptography').getAttribute('aria-pressed'),'true','stato primaria');
    frame.style.width = '375px'; await wait(() => w.innerWidth === 375, 'resize in crittografia');
    click('openascii'); assert($('asciidialog').open, 'UTF-8 condiviso'); click('closeascii');
    click('openrgb'); assert($('rgbdialog').open, 'RGBA condiviso'); click('closergb');
    click('lab-steganography');
    assert(!$('analysis').hidden && $('encoder').hidden && $('cryptography').hidden, 'ritorno analisi');
    equal($('tab-analysis').getAttribute('aria-selected'), 'true', 'tab analisi selezionata');
    equal($('tab-analysis').tabIndex, 0, 'tab accessibile');
    equal($('canvas').style.width, manualWidth, 'zoom manuale');
    equal($('pixel').textContent, selected, 'pixel selezionato');
    equal($('notes').value, 'Osservazione sintetica', 'relazione');
    equal($('bits').textContent, gathered, 'bit raccolti');
    equal($('decoded').textContent, decoded, 'decodifica');
    includes($('guide').textContent, '2 / 6', 'passo missione');
    const after = w.eval('({original, suspect})');
    assert(before.original === after.original && before.suspect === after.suspect, 'identità dei buffer conservata');
    click('tab-encoder'); $('message').value = 'TEST';
    click('lab-cryptography'); click('lab-steganography');
    assert(!$('encoder').hidden && $('analysis').hidden, 'ultima sottoscheda conservata');
    equal($('message').value, 'TEST', 'testo encoder');
    $('tab-encoder').focus();
    $('tab-encoder').dispatchEvent(new w.KeyboardEvent('keydown', {bubbles:true,key:'ArrowRight'}));
    assert(!$('analysis').hidden && d.activeElement === $('tab-analysis'), 'freccia e focus sottoschede');
    click('fit'); const fitWidth = parseFloat($('canvas').style.width);
    click('lab-cryptography'); frame.style.width = '1200px'; await wait(() => w.innerWidth === 1200, 'resize desktop nascosto');
    click('lab-steganography'); assert(parseFloat($('canvas').style.width) > fitWidth, 'autoFit al ritorno');
  });

  await scenario('Crittografia: sottoschede, tastiera e ritorno al pannello attivo', async () => {
    click('lab-cryptography');
    assert(!$('caesar-panel').hidden && $('vigenere-panel').hidden, 'Cesare iniziale');
    set('crypto-input','TEST'); set('crypto-key',5);
    $('tab-caesar').focus();
    $('tab-caesar').dispatchEvent(new w.KeyboardEvent('keydown',{bubbles:true,key:'ArrowRight'}));
    assert($('caesar-panel').hidden && !$('vigenere-panel').hidden, 'Vigenère visibile');
    equal(d.activeElement,$('tab-vigenere'),'focus sottoscheda');
    equal($('tab-vigenere').getAttribute('aria-selected'),'true','ARIA');
    click('lab-steganography'); click('lab-cryptography');
    assert(!$('vigenere-panel').hidden && $('caesar-panel').hidden,'ultima sottoscheda ripristinata');
    click('tab-caesar'); equal($('crypto-input').value,'TEST','stato Cesare conservato'); equal($('crypto-key').value,'5','chiave conservata');
  });

  await scenario('Vigenère: default, chiave periodica, preset, inversione e stato', async () => {
    mode('manual'); click('lab-cryptography'); click('tab-vigenere');
    equal($('vigenere-key').value,'SOLE','default chiave');
    equal($('vigenere-output').value,'UWLS ECYHG','V01');
    equal($('vigenere-key-chips').children.length,4,'quattro posizioni');
    click('vigenere-transfer'); equal($('vigenere-output').value,'CIAO MONDO','V02');
    equal($('vigenere-key').value,'SOLE','chiave conservata');
    d.querySelector('[name="vigenere-operation"][value="encrypt"]').click();
    equal($('vigenere-input').value,'UWLS ECYHG','cambio modo conserva testo');
    set('vigenere-key','BC'); set('vigenere-input','A!A A'); equal($('vigenere-output').value,'B!C B','V05');
    set('vigenere-policy','drop','change'); equal($('vigenere-output').value,'BCB','V06');
    w.confirm=()=>false; click('vigenere-transfer'); equal($('vigenere-input').value,'A!A A','annulla perdita');
    w.confirm=()=>true; click('vigenere-transfer'); equal($('vigenere-output').value,'AAA','V07');
    click('tab-caesar'); equal($('crypto-output').value,'FLDR PRQGR','Cesare indipendente');
    set('crypto-key',9); click('tab-vigenere'); equal($('vigenere-key').value,'BC','chiave Vigenère indipendente');
    click('lab-steganography'); click('lab-cryptography'); assert(!$('vigenere-panel').hidden,'ritorno Vigenère');
    equal($('vigenere-output').value,'AAA','risultato conservato');
    set('vigenere-preset','binary','change'); equal($('vigenere-key').value,'BC','preset non muta chiave');
    assert($('vigenere-key').getAttribute('aria-invalid')==='true','keyword invalida');
    equal($('vigenere-output').value,'','risultato svuotato');
  });

  await scenario('Vigenère: Unicode, spazi, invalidità, limite e copia', async () => {
    click('lab-cryptography'); click('tab-vigenere');
    set('vigenere-alphabet','AÈ😀'); set('vigenere-key','È😀'); set('vigenere-input','AÈ😀');
    equal($('vigenere-output').value,'ÈAA','V13');
    set('vigenere-alphabet','Aבג');set('vigenere-key','ב');set('vigenere-input','גA');
    equal($('vigenere-output').value,'Aב','simboli RTL');
    includes($('vigenere-dynamic-host').querySelector('.crypto-disk-pair').textContent,'\u2068ג\u2069','isolamento bidirezionale SVG');

    set('vigenere-alphabet','AB '); set('vigenere-key',' B'); set('vigenere-input','A B');
    equal($('vigenere-output').value,' AA','V14');
    set('vigenere-key',' B\n'); equal($('vigenere-output').value,'','newline chiave invalida');
    includes($('vigenere-key-error').textContent,'posizione 3','posizione errore');
    set('vigenere-key','B'.repeat(257)); assert($('vigenere-copy').disabled,'limite chiave');
    set('vigenere-key','B'.repeat(256)); assert(!$('vigenere-copy').disabled,'256 simboli validi');
    set('vigenere-input','😀'.repeat(16385)); assert($('vigenere-transfer').disabled,'limite messaggio');
    equal($('vigenere-input').value.length,32770,'testo non troncato');
    click('vigenere-clear'); assert(!$('vigenere-key-view').hidden,'messaggio vuoto valido');
    w.confirm=()=>true; click('vigenere-reset'); equal($('vigenere-output').value,'UWLS ECYHG','reset');
    let copied='';
    Object.defineProperty(w.navigator,'clipboard',{configurable:true,value:{writeText:async text=>{copied=text;}}});
    click('vigenere-copy'); await wait(()=>$('vigenere-action-status').textContent==='Risultato copiato.','copia'); equal(copied,'UWLS ECYHG','clipboard');
    w.navigator.clipboard.writeText=async()=>{throw Error('negata');};
    click('vigenere-copy'); await wait(()=>$('vigenere-action-status').textContent.includes('manualmente'),'fallback');
    equal($('vigenere-output').selectionEnd,$('vigenere-output').value.length,'output selezionato');
    assert(d.documentElement.scrollWidth <= w.innerWidth,'nessun overflow mobile');
  },375);

  await scenario('Vigenère: allineamento, periodo, estranei ed esplorazione indipendente', async () => {
    click('lab-cryptography'); click('tab-vigenere');
    equal($('vigenere-formula').textContent,'(2 + 18) mod 26 = 20','C → U');
    equal($('vigenere-trace-key-position').textContent,'1 / 4','posizione nel periodo');
    set('vigenere-position',5); equal($('vigenere-trace-key').textContent,'—','spazio non consuma');
    assert($('vigenere-formula').hidden,'estraneo senza calcolo');
    set('vigenere-key','BC'); set('vigenere-input','A!A A');
    const keyRow=$('vigenere-alignment').tBodies[0].rows[1];
    equal([...keyRow.cells].slice(1).map(cell=>cell.textContent).join('|'),'↻ B · 1|—|C · 2|—|↻ B · 1','allineamento V05');
    set('vigenere-policy','drop','change'); equal($('vigenere-output').value,'BCB','V06');
    set('vigenere-position',2); equal($('vigenere-trace-output').textContent,'Scartato','traccia conserva estranei');
    includes($('vigenere-trace-explanation').textContent,'posizione 2','prossima posizione di chiave');
    $('vigenere-key-chips').children[0].click(); equal($('vigenere-trace-source').textContent,'Esempio dalla tavola','esempio indipendente');
    equal($('vigenere-output').value,'BCB','output invariato');
    click('vigenere-return-to-text'); equal($('vigenere-position').value,'2','posizione conservata');
    set('vigenere-alphabet','AÈ😀'); set('vigenere-key','È😀'); set('vigenere-input','AÈ😀');
    set('vigenere-position',3); includes($('vigenere-trace-input-code').textContent,'U+1F600','code point');
    set('vigenere-alphabet','AB '); set('vigenere-key',' B'); set('vigenere-input','A B'); set('vigenere-position',2);
    equal($('vigenere-trace-key-position').textContent,'2 / 2','spazio in alfabeto consuma chiave');
    set('vigenere-alphabet','ABCDEFGHIJKLMNOPQRSTUVWXYZ'); set('vigenere-key','ALGORITMIA'); set('vigenere-input','A'.repeat(20));
    set('vigenere-position',10); equal($('vigenere-trace-key-position').textContent,'10 / 10','ultimo slot');
    click('vigenere-next'); equal($('vigenere-trace-key-position').textContent,'1 / 10','ritorno primo slot');
    set('vigenere-input','A'.repeat(200)); set('vigenere-position',150);
    equal($('vigenere-position').value,'150','posizione oltre 100');
    assert($('vigenere-alignment').tHead.rows[0].cells.length<=81,'finestra max 80');
    set('vigenere-input','A'); equal($('vigenere-position').value,'1','clamp');
    click('vigenere-clear'); assert($('vigenere-position').disabled&&!$('vigenere-trace').hidden,'esempio su testo vuoto');
  },375);

  await scenario('Vigenère: Tabula Recta canonica, riga generica e simboli ripetuti', async () => {
    click('lab-cryptography'); click('tab-vigenere');
    const cell=(k,p)=>$('vigenere-table').querySelector('[data-row="'+k+'"][data-col="'+p+'"]');
    const background=(k,p)=>w.getComputedStyle(cell(k,p)).backgroundColor;
    const header=(scope,index)=>$('vigenere-table').querySelector('th[scope="'+scope+'"] button[data-index="'+index+'"]');
    const outlined=button=>w.getComputedStyle(button).outlineStyle==='solid'&&w.getComputedStyle(button).outlineWidth==='2px';
    equal(cell(18,2).textContent,'U','cella canonica S/C');
    equal(cell(18,2).getAttribute('aria-pressed'),'true','cella attiva');
    await wait(()=>background(18,0)!==background(0,0)&&background(0,2)!==background(0,0),'sfondi riga e colonna visibili');
    assert(background(18,2)!==background(18,0)&&background(18,2)!==background(0,2),'cella attiva distinta dagli assi');
    equal($('vigenere-table').querySelectorAll('td[data-row-active="true"]').length,26,'riga evidenziata interamente');
    equal($('vigenere-table').querySelectorAll('td[data-col-active="true"]').length,26,'colonna evidenziata interamente');
    assert(outlined(header('row',18))&&outlined(header('col',2)),'contorno delle intestazioni attive');
    assert(!outlined(header('row',0))&&!outlined(header('col',0)),'intestazioni inattive senza contorno');
    click('vigenere-transfer'); equal($('vigenere-output').value,'CIAO MONDO','decifratura');
    equal(cell(18,2).getAttribute('aria-pressed'),'true','stessa cella in decifratura');
    equal($('vigenere-formula').textContent,'(20 − 18) mod 26 = 2','formula inversa');
    const text=$('vigenere-output').value;
    cell(25,2).click(); equal($('vigenere-trace-source').textContent,'Esempio dalla tavola','esempio da cella');
    equal(cell(18,0).parentElement.dataset.rowActive,'false','riga precedente deselezionata');
    equal(cell(25,0).parentElement.dataset.rowActive,'true','nuova riga evidenziata');
    assert(!outlined(header('row',18))&&outlined(header('row',25))&&outlined(header('col',2)),'contorno segue selezione');
    await wait(()=>background(18,0)===background(0,0)&&background(25,0)!==background(0,0),'evidenziazione segue la selezione');
    includes($('vigenere-trace-explanation').textContent,'non utilizzato nella chiave','shift estraneo');
    equal($('vigenere-trace-key-position').textContent,'—','nessuna posizione inventata');
    equal($('vigenere-output').value,text,'tavola non modifica output');
    click('vigenere-return-to-text');
    set('vigenere-key','ALGORITMIA'); set('vigenere-input','A'.repeat(20)); set('vigenere-position',10);
    set('vigenere-table-row',0,'change'); equal($('vigenere-trace-key-position').textContent,'10 / 10','ripetizione conserva slot compatibile');
    set('vigenere-table-row',8,'change'); equal($('vigenere-trace-key-position').textContent,'—','ripetizione senza posizione');
    set('vigenere-table-input',2,'change'); equal($('vigenere-trace-input').textContent,'C','selettore accessibile');
  });

  await scenario('Vigenère: Tabula Recta estesa adattata al viewport', async () => {
    click('lab-cryptography'); click('tab-vigenere');
    const table=$('vigenere-table'), wrap=$('vigenere-table-wrap'), dialog=$('vigenere-table-dialog');
    const output=$('vigenere-output').value, panel=$('vigenere-table-panel');
    click('vigenere-table-expand');
    assert(dialog.open && panel.parentElement===dialog, 'vista estesa aperta');
    const fits=()=>wrap.scrollWidth<=wrap.clientWidth+1&&wrap.scrollHeight<=wrap.clientHeight+1;
    await wait(fits,'tavola A-Z completa senza scorrimento');
    equal(table.tBodies[0].rows.length,26,'26 righe');
    equal(table.tHead.rows[0].cells.length,27,'26 colonne e indice');
    table.querySelector('[data-row="4"][data-col="7"]').click();
    const background=(k,p)=>w.getComputedStyle(table.querySelector('[data-row="'+k+'"][data-col="'+p+'"]')).backgroundColor;
    await wait(()=>background(4,0)!==background(0,0)&&background(0,7)!==background(0,0)&&background(18,0)===background(0,0)&&background(0,2)===background(0,0),'assi aggiornati in vista estesa');
    assert(background(4,7)!==background(4,0)&&background(4,7)!==background(0,7),'cella selezionata distinta in vista estesa');
    for (const [scope,index] of [['row',4],['col',7]]) {
      const style=w.getComputedStyle(table.querySelector('th[scope="'+scope+'"] button[data-index="'+index+'"]'));
      equal(style.outlineWidth,'2px','contorno intestazione in vista estesa');
      equal(style.outlineColor,'rgb(255, 209, 102)','colore contorno intestazione');
    }
    equal($('vigenere-output').value,output,'selezione conserva output');
    click('vigenere-table-expand');
    assert(!dialog.open&&panel.parentElement===$('vigenere-exploration'),'pannello ripristinato');
    equal($('vigenere-trace-source').textContent,'Esempio dalla tavola','selezione ripristinata');
    equal(d.activeElement,$('vigenere-table-expand'),'focus ripristinato');
    set('vigenere-preset','alphanumeric','change');
    click('vigenere-table-expand');
    await wait(fits,'tavola alfanumerica completa');
    dialog.close(); await wait(()=>panel.parentElement===$('vigenere-exploration'),'chiusura nativa');
    set('vigenere-preset','latin','change');
    frame.style.width='375px'; await wait(()=>w.innerWidth===375,'resize mobile');
    click('vigenere-table-expand');
    assert(dialog.getBoundingClientRect().width<=w.innerWidth,'dialog contenuto nella viewport');
    assert(wrap.scrollWidth>wrap.clientWidth,'scorrimento locale su schermo stretto');
    click('vigenere-table-expand');
    assert(d.documentElement.scrollWidth<=w.innerWidth,'nessun overflow pagina');
  });

  await scenario('Vigenère: tavola con alfabeti piccoli e ampi, ultimo indice', async () => {
    click('lab-cryptography'); click('tab-vigenere');
    for(const n of [2,21,26,36,37,256]){
      const alphabet=Array.from({length:n},(_,i)=>String.fromCodePoint(0x4e00+i)).join('');
      set('vigenere-alphabet',alphabet);set('vigenere-key',alphabet[0]);set('vigenere-input',alphabet[0]);
      const cells=$('vigenere-table').querySelectorAll('td button');
      equal(cells.length,n<=36?n*n:256,'finestra N='+n);
      set('vigenere-table-row',n-1,'change');set('vigenere-table-input',n-1,'change');
      const final=$('vigenere-table').querySelector('[data-row="'+(n-1)+'"][data-col="'+(n-1)+'"]');
      assert(final&&final.getAttribute('aria-pressed')==='true','ultimo indice selezionabile N='+n);
      assert(d.documentElement.scrollWidth<=w.innerWidth,'nessun overflow N='+n);
    }
    set('vigenere-key','');assert($('vigenere-table-view').hidden,'tavola invalida');
  },375);

  await scenario('Vigenère: disco dinamico, geometria, verso, sospensione e snap', async () => {
    click('lab-cryptography'); click('tab-vigenere');
    const svg=$('vigenere-dynamic-host').querySelector('svg');
    function aligned(input,output){
      function center(ring,index){
        const marker=svg.querySelector('[data-ring="'+ring+'"] [data-index="'+index+'"] .crypto-sector-marker');
        return new w.DOMPoint(Number(marker.getAttribute('cx')),Number(marker.getAttribute('cy'))).matrixTransform(marker.getScreenCTM()).matrixTransform(svg.getScreenCTM().inverse());
      }
      const a=center('outer',input),b=center('inner',output);
      const x=Math.atan2(a.x-240,240-a.y),y=Math.atan2(b.x-240,240-b.y);
      assert(Math.abs(Math.sin(x-y))<.00001&&Math.cos(x-y)>.99999,'allineamento geometrico');
    }
    aligned(2,20);
    set('vigenere-position',2); await wait(()=>svg.dataset.moving==='false','snap posizione 2'); aligned(8,22);
    set('vigenere-position',5); assert(svg.querySelectorAll('[data-selected="true"]').length===0,'spazio nessuna coppia');
    includes($('vigenere-disk-status').textContent,'chiave non avanza','riferimento estraneo');
    set('vigenere-position',1); click('vigenere-transfer'); await wait(()=>svg.dataset.moving==='false','snap decifratura'); aligned(20,2);
    set('vigenere-position',2); click('tab-caesar'); assert(svg.dataset.moving==='false','animazione sospesa');
    click('tab-vigenere'); await wait(()=>svg.dataset.moving==='false','ritorno');
    aligned(22,8);
    const key=$('vigenere-key').value;
    set('vigenere-disk-position',1,'change'); set('vigenere-disk-input',20,'change');
    equal($('vigenere-key').value,key,'esplorazione conserva chiave');
    equal($('vigenere-trace-source').textContent,'Esempio dalla tavola','selezione indipendente');
    await wait(()=>svg.dataset.moving==='false','snap esempio'); aligned(20,2);
  });

  await scenario('Vigenère: dieci dischi ALGORITMIA, duplicati e paginazione', async () => {
    click('lab-cryptography');click('tab-vigenere');
    set('vigenere-key','ALGORITMIA');set('vigenere-input','A'.repeat(20));
    equal($('vigenere-output').value,'ALGORITMIAALGORITMIA','V09');
    click('vigenere-multiple-mode');
    const grid=$('vigenere-disks-grid');
    equal(grid.children.length,8,'finestra max 8 dischi');
    equal(grid.querySelector('[data-position="0"]').dataset.active,'true','primo disco attivo');
    set('vigenere-position',6);equal(grid.querySelector('[data-position="5"]').dataset.active,'true','prima I');
    set('vigenere-position',9);equal(grid.children.length,2,'ultima pagina');
    equal(grid.querySelector('[data-position="8"]').dataset.active,'true','seconda I separata');
    set('vigenere-position',10);equal(grid.querySelector('[data-position="9"]').dataset.active,'true','seconda A separata');
    click('vigenere-next');equal(grid.querySelector('[data-position="0"]').dataset.active,'true','ciclo torna al primo disco');
    click('vigenere-disks-next');equal(grid.children.length,2,'pagina manuale');
    set('vigenere-position',2);equal(grid.children.length,2,'esplorazione manuale preservata');
    click('vigenere-disk-active');assert(grid.querySelector('[data-position="1"]').dataset.active==='true','vai al disco attivo');
    grid.querySelector('[data-position="3"] button').click();
    equal($('vigenere-trace-source').textContent,'Esempio dalla tavola','click card');
    equal($('vigenere-key').value,'ALGORITMIA','chiave invariata');
    equal($('vigenere-output').value,'ALGORITMIAALGORITMIA','output invariato');
    click('vigenere-return-to-text');click('vigenere-dynamic-mode');equal($('vigenere-position').value,'2','modalità conserva selezione');
    set('vigenere-alphabet',Array.from({length:256},(_,i)=>String.fromCodePoint(0x4e00+i)).join(''));
    set('vigenere-key',$('vigenere-alphabet').value);
    set('vigenere-input',$('vigenere-alphabet').value);
    click('vigenere-multiple-mode');set('vigenere-position',256);
    assert(grid.children.length<=2,'finestra ridotta N ampio');
    assert(grid.querySelector('[data-position="255"][data-active="true"]'),'ultimo disco accessibile');
    equal(grid.querySelectorAll('svg').length,2,'nessun accumulo di SVG');
    assert(!$('vigenere-disk-large').hidden,'fallback ampio');
    assert(d.documentElement.scrollWidth<=w.innerWidth,'nessun overflow mobile');
    const ids=[...d.querySelectorAll('[id]')].map(e=>e.id);equal(new Set(ids).size,ids.length,'nessun ID duplicato');
  },375);

  await scenario('Vigenère: tastiera della tavola e aggiornamento incrementale', async () => {
    click('lab-cryptography');click('tab-vigenere');
    const table=$('vigenere-table'),cell=table.querySelector('[data-row="18"][data-col="2"]');
    cell.focus();cell.dispatchEvent(new w.KeyboardEvent('keydown',{bubbles:true,key:'ArrowRight'}));
    equal(d.activeElement,table.querySelector('[data-row="18"][data-col="3"]'),'navigazione tastiera');
    const row=table.tBodies[0].rows[0];
    click('vigenere-next');
    assert(table.tBodies[0].rows[0]===row,'tavola non ricostruita al cambio passo');
    equal($('vigenere-output').value,'UWLS ECYHG','step non modifica risultato');
  });

  await scenario('Vigenère: prestazioni N=256, m=256 e L=16.384', async () => {
    click('lab-cryptography');click('tab-vigenere');
    const alphabet=Array.from({length:256},(_,i)=>String.fromCodePoint(0x4e00+i)).join('');
    set('vigenere-alphabet',alphabet);set('vigenere-key',alphabet);set('vigenere-input',alphabet.repeat(64));
    async function measure(mode) {
      click('vigenere-'+mode+'-mode');
      const samples=[];
      for(let i=0;i<25;i++){
        const offset=(i*13+1)%256,keyword=alphabet.slice(offset)+alphabet.slice(0,offset);
        const start=w.performance.now();
        set('vigenere-key',keyword);
        await new Promise(resolve=>w.requestAnimationFrame(()=>{$('vigenere-output').getBoundingClientRect();resolve();}));
        const elapsed=w.performance.now()-start;
        if(i>=5)samples.push(elapsed);
        equal($('vigenere-output').value.length,16384,'output non troncato');
        equal($('vigenere-output').value[0],alphabet[offset],'chiave variata');
      }
      const sorted=samples.slice().sort((a,b)=>a-b);
      return {N:256,m:256,L:16384,warmup:5,samples:20,medianMs:Number(((sorted[9]+sorted[10])/2).toFixed(2)),maxMs:Number(Math.max(...samples).toFixed(2)),nodes:$('vigenere-panel').querySelectorAll('*').length,visibleDisks:mode==='dynamic'?1:$('vigenere-disks-grid').querySelectorAll('svg').length};
    }
    metrics.vigenereDynamic=await measure('dynamic');
    metrics.vigenereMultiple=await measure('multiple');
    assert($('vigenere-table').querySelectorAll('td').length<=256,'finestra tavola');
    assert($('vigenere-alignment').tHead.rows[0].cells.length<=81,'finestra allineamento');
    assert($('vigenere-disks-grid').querySelectorAll('svg').length<=2,'finestra dischi');
  });

  await scenario('Cesare: default, chiavi, preset e inversione', async () => {
    mode('manual'); // nessun reperto disponibile
    click('lab-cryptography');
    equal($('crypto-input').value,'CIAO MONDO','ingresso default');
    equal($('crypto-output').value,'FLDR PRQGR','uscita default');
    equal($('crypto-map').tBodies[0].rows[1].cells[24].textContent,'A','X → A nella tabella');
    set('crypto-key','29'); equal($('crypto-output').value,'FLDR PRQGR','chiave equivalente');
    includes($('crypto-effective').textContent,'k = 3','chiave effettiva');
    click('crypto-key-plus'); equal($('crypto-key').value,'30','stepper valore digitato');
    set('crypto-slider',3); equal($('crypto-key').value,'3','slider normalizzato');
    click('crypto-transfer'); equal($('crypto-input').value,'FLDR PRQGR','risultato trasferito');
    equal($('crypto-output').value,'CIAO MONDO','round trip');
    equal($('crypto-key').value,'3','chiave invariata');
    const encrypt = d.querySelector('[name="crypto-operation"][value="encrypt"]');
    encrypt.click(); equal($('crypto-input').value,'FLDR PRQGR','cambio modalità mantiene testo');
    set('crypto-preset','binary','change'); equal($('crypto-input').value,'FLDR PRQGR','preset mantiene testo');
    set('crypto-input','0101'); set('crypto-key',1); equal($('crypto-output').value,'1010','binario');
    set('crypto-alphabet','CBA'); equal($('crypto-preset').value,'custom','personalizzato');
    set('crypto-input','CAB'); equal($('crypto-output').value,'BCA','ordine arbitrario');
    click('crypto-reverse'); equal($('crypto-alphabet').value,'ABC','inverti');
    equal($('crypto-output').value,'ABC','nuovo ordine');
    click('crypto-shuffle');
    equal([...$('crypto-alphabet').value].sort().join(''),'ABC','permutazione Fisher–Yates');
    click('lab-steganography'); click('lab-cryptography');
    equal($('crypto-input').value,'CAB','persistenza Cesare per sessione');
  });

  await scenario('Cesare: Unicode, estranei, errori, recupero e copia', async () => {
    click('lab-cryptography');
    set('crypto-alphabet','AÈ😀'); set('crypto-key',1); set('crypto-input','AÈ😀 a\n');
    equal($('crypto-output').value,'È😀A a\n','Unicode e whitespace');
    includes($('crypto-summary').textContent,'3 mantenuti','contatore estranei');
    set('crypto-policy','drop','change'); equal($('crypto-output').value,'È😀A','drop');
    assert(!$('crypto-drop-warning').hidden,'avviso perdita');
    w.confirm = () => false; click('crypto-transfer'); equal($('crypto-input').value,'AÈ😀 a\n','annulla inversione non reversibile');
    w.confirm = () => true; click('crypto-transfer'); equal($('crypto-output').value,'AÈ😀','recupero sottosequenza');
    set('crypto-alphabet','ABCA'); equal($('crypto-output').value,'','nessun output obsoleto');
    includes($('crypto-alphabet-error').textContent,'indici 0 e 3','duplicato');
    assert($('crypto-map-wrap').hidden && $('crypto-copy').disabled && $('crypto-transfer').disabled,'viste disabilitate');
    set('crypto-alphabet','AB '); set('crypto-key','1e2'); equal($('crypto-key').getAttribute('aria-invalid'),'true','chiave non valida');
    set('crypto-key','9007199254740991'); assert($('crypto-key-plus').disabled,'limite interi esatti');
    set('crypto-key',1); set('crypto-policy','preserve','change'); set('crypto-input','A B');
    equal($('crypto-output').value,' BA','spazio in alfabeto e decifratura');
    set('crypto-input','😀'.repeat(16385)); assert($('crypto-input').value.length===32770,'input oltre soglia preservato');
    equal($('crypto-output').value,'','errore limite'); assert($('crypto-input').getAttribute('aria-invalid')==='true','limite code point');
    click('crypto-clear'); equal($('crypto-output').value,'','vuoto valido'); assert(!$('crypto-map-wrap').hidden,'mapping disponibile senza testo');
    click('crypto-reset'); equal($('crypto-output').value,'FLDR PRQGR','reset');
    let copied = '';
    Object.defineProperty(w.navigator,'clipboard',{configurable:true,value:{writeText: async text => {copied=text;}}});
    click('crypto-copy'); await wait(() => $('crypto-action-status').textContent==='Risultato copiato.','copia riuscita'); equal(copied,'FLDR PRQGR','clipboard');
    w.navigator.clipboard.writeText = async () => { throw Error('negata'); };
    click('crypto-copy'); await wait(() => $('crypto-action-status').textContent.includes('manualmente'),'fallback copia');
    equal($('crypto-output').selectionEnd,$('crypto-output').value.length,'output selezionato');
    set('crypto-input','<b>a</b>'); assert(!$('crypto-output').querySelector('b'),'markup letterale');
    w.confirm = () => false; click('crypto-example'); equal($('crypto-input').value,'<b>a</b>','conferma esempio');
  }, 375);

  await scenario('Cesare: geometria del disco, snap, attraversamento zero e annullamento', async () => {
    click('lab-cryptography');
    const disk = $('crypto-disk'), delta = 360/26;
    function center(ring, index) {
      const marker = $(ring).querySelector('[data-index="'+index+'"] .crypto-sector-marker');
      const screen = new w.DOMPoint(Number(marker.getAttribute('cx')),Number(marker.getAttribute('cy'))).matrixTransform(marker.getScreenCTM());
      return screen.matrixTransform(disk.getScreenCTM().inverse());
    }
    function aligned(input, output) {
      const a = center('crypto-disk-outer',input), b = center('crypto-disk-inner',output);
      const angle = p => Math.atan2(p.x-240,240-p.y);
      assert(Math.abs(Math.sin(angle(a)-angle(b))) < .00001 && Math.cos(angle(a)-angle(b)) > .99999, 'coppia non allineata');
    }
    async function settled() { await wait(() => $('crypto-disk-motion').hidden,'snap disco'); }
    function pointer(type, degrees, radius = 134) {
      const angle = degrees*Math.PI/180;
      const p = new w.DOMPoint(240+radius*Math.sin(angle),240-radius*Math.cos(angle)).matrixTransform(disk.getScreenCTM());
      disk.dispatchEvent(new w.PointerEvent(type,{bubbles:true, pointerId:7,isPrimary:true,button:0,clientX:p.x,clientY:p.y}));
    }
    // Cattura simulata soltanto per gli eventi sintetici dell'harness.
    let captured = false;
    disk.setPointerCapture = () => {captured=true;};
    disk.hasPointerCapture = () => captured;
    disk.releasePointerCapture = () => {captured=false;};
    aligned(23,0); aligned(2,5);
    set('crypto-disk-select',23,'change');
    equal($('crypto-map').tBodies[0].rows[0].cells[24].firstChild.getAttribute('aria-pressed'),'true','selezione settore');
    pointer('pointerdown',350); pointer('pointermove',350+2*delta); pointer('pointerup',350+2*delta);
    await settled(); equal($('crypto-key').value,'1','wrap in cifratura'); aligned(25,0);
    const decrypt=d.querySelector('[name="crypto-operation"][value="decrypt"]'); decrypt.click();
    set('crypto-key',3); await settled(); aligned(0,23);
    pointer('pointerdown',350); pointer('pointermove',350+2*delta); pointer('pointerup',350+2*delta);
    await settled(); equal($('crypto-key').value,'5','verso decifratura'); aligned(0,21);
    pointer('pointerdown',90); pointer('pointermove',90+delta); await wait(() => $('crypto-key').value==='6','chiave durante drag');
    pointer('pointercancel',90+delta); await settled(); equal($('crypto-key').value,'6','cancel conserva ultimo k'); aligned(0,20);
    pointer('pointerdown',95); pointer('pointermove',95+delta); await wait(() => $('crypto-key').value==='7','aggiornamento drag');
    pointer('lostpointercapture',95+delta); await settled(); equal($('crypto-key').value,'7','lost capture conserva k'); aligned(0,19);
    pointer('pointerdown',90); set('crypto-alphabet','01'); pointer('pointermove',180); pointer('pointerup',180);
    equal($('crypto-key').value,'7','cambio N termina drag'); aligned(0,1);
    equal($('crypto-disk-inner').querySelectorAll('text').length,2,'etichette binarie');
    click('crypto-disk-minus'); await settled(); aligned(0,0);
    const key = $('crypto-key').value;
    pointer('pointerdown',180); pointer('pointerup',180); equal($('crypto-key').value,key,'tap senza variazione chiave');
    equal($('crypto-disk-select').value,'1','tap seleziona settore');
  });

  await scenario('Cesare: dimensioni disco, fallback e layout mobile', async () => {
    click('lab-cryptography');
    for (const n of [2,21,26,36,37,256]) {
      const alphabet = Array.from({length:n},(_,i)=>String.fromCodePoint(0x4e00+i)).join('');
      set('crypto-alphabet',alphabet);
      equal($('crypto-disk-outer').querySelectorAll('[data-index]').length,n,'settori N='+n);
      equal($('crypto-disk-inner').querySelectorAll('text').length,n<=36?n:0,'etichette N='+n);
      equal($('crypto-disk-large').hidden,n<=36,'fallback N='+n);
      equal($('crypto-map').tBodies[0].rows[0].cells.length,n+1,'mapping N='+n);
      assert(d.documentElement.scrollWidth <= w.innerWidth,'overflow a N='+n);
    }
    set('crypto-key',''); assert($('crypto-disk-view').hidden && $('crypto-disk-select').disabled,'disco non disponibile');
  },375);

  await scenario('Cesare: traccia, posizioni, selezione indipendente e testo lungo', async () => {
    click('lab-cryptography');
    includes($('crypto-trace-source').textContent,'Carattere 1 di 10','posizione iniziale');
    equal($('crypto-formula').textContent,'(2 + 3) mod 26 = 5','formula C → F');
    click('crypto-next'); equal($('crypto-position').value,'2','passo successivo');
    click('crypto-previous'); equal($('crypto-position').value,'1','passo precedente');
    const x = $('crypto-map').tBodies[0].rows[0].cells[24].firstChild;
    x.click(); equal($('crypto-trace-source').textContent,'Esempio dal mapping','simbolo assente');
    equal($('crypto-formula').textContent,'(23 + 3) mod 26 = 0','wrap X → A');
    includes($('crypto-trace-explanation').textContent,'26','prima del modulo');
    equal($('crypto-disk-select').value,'23','sincronizzazione selezione');
    click('crypto-return-to-text'); includes($('crypto-trace-source').textContent,'Carattere 1','ritorno al testo');
    set('crypto-input','A!'.repeat(100)+'😀Z'); set('crypto-position',202);
    equal($('crypto-trace-source').textContent,'Carattere 202 di 202','accesso oltre i primi 100');
    equal($('crypto-formula').textContent,'(25 + 3) mod 26 = 2','ultimo simbolo');
    assert($('crypto-tokens').children.length<=80,'finestra limitata');
    click('crypto-previous'); equal($('crypto-trace-input').textContent,'😀','posizione code point emoji');
    includes($('crypto-trace-input-code').textContent,'U+1F600','codice Unicode');
    includes($('crypto-trace-input-code').textContent,'F0 9F 98 80','byte UTF-8');
    assert($('crypto-formula').hidden,'estraneo senza calcolo');
    set('crypto-policy','drop','change'); equal($('crypto-trace-output').textContent,'Scartato','status estraneo');
    set('crypto-input','A'); equal($('crypto-position').value,'1','clamp dopo modifica');
    d.querySelector('[name="crypto-operation"][value="decrypt"]').click();
    equal($('crypto-formula').textContent,'(0 − 3) mod 26 = 23','decifratura A → X');
    includes($('crypto-trace-explanation').textContent,'-3','indice negativo prima del modulo');
    click('crypto-clear'); assert($('crypto-position').disabled && $('crypto-trace').hidden,'testo vuoto');
    set('crypto-disk-select',0,'change'); equal($('crypto-trace-source').textContent,'Esempio dal mapping','esplorazione senza testo');
    assert(!$('crypto-trace').hidden,'traccia mapping disponibile');
    set('crypto-alphabet','01'); assert($('crypto-trace').hidden,'selezione precedente eliminata');
  },375);

  await scenario('Sessione integrata: encoder, offset, maschere, reperto e ritorno analisi', async () => {
    click('tab-encoder');
    const data = pixels(12,4,i=>[0,128,255,1][i%4]);
    await uploaded('coverfile',file('copertura.png',png(12,4,data)),'cover');
    click('openmasks'); selectMaskPlane('A1'); click('maskone'); click('savemasks');
    set('encorder','R'); set('encbit',0); set('encoffx',2); set('message','È!');
    await generateAndDownload();
    const {image,blob} = await exported(0,'reperto.png');
    const before = w.eval('({original, suspect, generatedPair, savedPlanes})');
    const expected = new w.Uint8ClampedArray(data);
    for(let i=3;i<expected.length;i+=4) expected[i]|=2;
    const encoded = w.Stegano.encode(expected,12,4,'R','row',0,'È!',true,2,0);
    bytesEqual(image.data,encoded,'composizione testo e maschera');
    click('lab-cryptography'); set('crypto-alphabet','0123456789'); set('crypto-input','789'); set('crypto-key',5);
    frame.style.width='375px'; await wait(()=>w.innerWidth===375,'resize in crittografia');
    click('lab-steganography'); assert(!$('encoder').hidden,'ritorno encoder');
    equal($('encoffx').value,'2','offset'); equal($('encorder').value,'R','canali');
    equal($('message').value,'È!','testo'); includes($('masksummary').textContent,'1 maschere attive','maschere salvate');
    const after = w.eval('({original, suspect, generatedPair, savedPlanes})');
    assert(before.original===after.original && before.suspect===after.suspect && before.generatedPair===after.generatedPair && before.savedPlanes===after.savedPlanes,'stato canonico invariato');
    bytesEqual(after.suspect.data,encoded,'reperto invariato al cambio laboratorio');
    click('analysecreated'); assert(!$('analysis').hidden && $('lab-steganography').getAttribute('aria-pressed')==='true','analysecreated');
    equal(d.activeElement,$('tab-analysis'),'focus analisi');
    set('order','R'); set('extractbit',0); set('extoffx',2); set('count',24); click('extract'); click('decode');
    equal($('decoded').textContent,'È!','estrazione con offset');
    await uploaded('suspect',file('verifica.png',blob)); set('order','R'); set('extractbit',0); set('extoffx',2); set('count',24); click('extract'); click('decode');
    equal($('decoded').textContent,'È!','round trip PNG');
    click('lab-cryptography'); equal($('crypto-input').value,'789','stato Cesare conservato'); equal($('crypto-output').value,'234','risultato Cesare conservato');
    click('lab-steganography'); equal($('decoded').textContent,'È!','decodifica conservata');
  });

  await scenario('Caricamento PNG asincrono durante Crittografia', async () => {
    mode('manual'); const originalArrayBuffer = w.File.prototype.arrayBuffer; let release;
    w.File.prototype.arrayBuffer = function () { return new Promise(resolve => { release = () => originalArrayBuffer.call(this).then(resolve); }); };
    upload('suspect',file('lento.png',png(3,2,pixels(3,2),true))); assert(release,'lettura differita');
    click('lab-cryptography'); release();
    await wait(()=>$('suspectstate').textContent.startsWith('Caricato:'),'caricamento in background');
    assert(!$('cryptography').hidden && $('analysis').hidden,'laboratorio attivo invariato');
    click('lab-steganography'); equal($('canvas').width,3,'anteprima aggiornata al ritorno');
    assert(!$('extract').disabled,'controlli aggiornati');
  });

  await scenario('Cesare: prestazioni N=256 e L=16.384', async () => {
    click('lab-cryptography');
    const alphabet = Array.from({length:256},(_,i)=>String.fromCodePoint(0x4e00+i)).join('');
    set('crypto-alphabet',alphabet); set('crypto-input',alphabet.repeat(64));
    const samples = [];
    for (let i=0;i<25;i++) {
      const start = w.performance.now();
      set('crypto-key',i+1);
      await new Promise(resolve => w.requestAnimationFrame(() => { $('crypto-output').getBoundingClientRect(); resolve(); }));
      const elapsed = w.performance.now()-start;
      if (i>=5) samples.push(elapsed);
      equal($('crypto-output').value.length,16384,'output non troncato');
      equal($('crypto-output').value[0],alphabet[i+1],'aggiornamento chiave');
    }
    const sorted=samples.slice().sort((a,b)=>a-b);
    metrics.caesar = {N:256,L:16384,warmup:5,samples:samples.length,medianMs:Number(((sorted[9]+sorted[10])/2).toFixed(2)),maxMs:Number(Math.max(...samples).toFixed(2))};
    assert($('crypto-tokens').children.length<=80,'finestra limitata');
  });

  await scenario('Banco di estrazione: decodifica e risultato fissi sopra il dettaglio bit', async () => {
    mode('mission'); click('load');
    const details = $('bytepanel'), summary = details.querySelector('summary');
    assert(!details.open, 'dettaglio inizialmente chiuso');
    click('extract'); click('decode');
    equal($('decoded').textContent, 'CIAO', 'decodifica con dettaglio chiuso');
    includes($('bitsummary').textContent, '32 bit raccolti · 4 byte completi', 'riepilogo visibile');
    const bits = $('bits').textContent;
    const top = element => element.getBoundingClientRect().top + w.scrollY;
    for (const width of [1200, 375]) {
      frame.style.width = width + 'px';
      await wait(() => w.innerWidth === width, 'resize banco di estrazione');
      const decodeTop = top($('decode')), referenceTop = top($('asciinear')), resultTop = top($('decoded'));
      assert(top($('bitsummary')) < decodeTop && top(details) > resultTop, 'ordine dei controlli');
      summary.click();
      assert(details.open, 'dettaglio espanso');
      equal($('bits').textContent, bits, 'sequenza conservata');
      equal($('decoded').textContent, 'CIAO', 'risultato conservato');
      assert(Math.abs(top($('decode')) - decodeTop) < 1, 'pulsante decodifica fermo');
      assert(Math.abs(top($('asciinear')) - referenceTop) < 1, 'pulsante consulta fermo');
      assert(Math.abs(top($('decoded')) - resultTop) < 1, 'risultato fermo');
      assert(d.documentElement.scrollWidth <= w.innerWidth, 'nessun overflow con dettaglio espanso');
      summary.click();
      assert(!details.open, 'dettaglio richiuso');
    }
    click('undo'); includes($('bitsummary').textContent, '31 bit raccolti', 'annulla ultimo bit');
    click('clear'); includes($('bitsummary').textContent, '0 bit raccolti', 'svuota raccolta');
    equal($('decoded').textContent, '', 'risultato azzerato');
  });

  await scenario('Cambio missione, guida guidata e reset manuale', async () => {
    mode('mission'); click('load');
    click('nextstep'); includes($('guide').textContent, '2 / 6', 'passo'); $('notes').value = 'nota'; click('extract');
    set('mission', 3, 'change'); click('load'); equal($('canvas').width, 64, 'missione figura'); includes($('guide').textContent, '1 / 6', 'reset passo'); equal($('notes').value, '', 'reset note'); includes($('bitsummary').textContent, '0 bit', 'reset bit');
    mode('manual'); assert($('missioncontrols').hidden && !$('manualcontrols').hidden, 'controlli manuali'); includes($('stats').textContent, 'Nessun reperto', 'reset immagini');
    mode('mission'); assert(!$('missioncontrols').hidden, 'ritorno missioni'); click('load'); includes($('brief').textContent, 'simbolo', 'missione scelta');
  });

  await scenario('Upload fixture RGB e RGBA indipendenti e selezione A', async () => {
    mode('manual');
    const rgb = await (await fetch('/deploy/tests/fixtures/rgb-imagemagick.png')).arrayBuffer();
    const rgba = await (await fetch('/deploy/tests/fixtures/rgba-alpha-imagemagick.png')).arrayBuffer();
    await uploaded('original', file('rgb.png', rgb)); includes($('originalstate').textContent, 'PNG RGB', 'formato RGB'); assert(![...$('encorder').options].some(o => o.value.includes('A')), 'A disponibile su RGB');
    await uploaded('suspect', file('rgba.png', rgba)); includes($('suspectstate').textContent, 'PNG RGBA', 'formato RGBA'); includes($('suspectstate').textContent, 'trasparenza presente', 'trasparenza');
    assert([...$('order').options].some(o => o.value === 'A'), 'A assente su RGBA'); set('order', 'A'); equal($('order').value, 'A', 'selezione A');
    await uploaded('suspect', file('rgb2.png', rgb)); assert(![...$('order').options].some(o => o.value.includes('A')), 'A rimasto disponibile su RGB'); equal($('order').value, 'RGB', 'fallback da A');
  });

  await scenario('Estrazione: avviso sospetta mancante e ruoli dei reperti', async () => {
    const reminder=$('extract-reminder');
    const originalStatus=$('original-load-status'), suspectStatus=$('suspect-load-status');
    assert(!reminder.hidden&&$('extract').disabled,'assenza iniziale di reperti');
    assert($('clearoriginal').disabled&&$('clearsuspect').disabled,'rimozioni inizialmente disabilitate');
    for (const status of [originalStatus, suspectStatus]) {
      equal(status.dataset.state,'empty','stato iniziale');
      includes(status.textContent,'Nessuna immagine caricata','reperto assente');
      assert(status.getBoundingClientRect().height>0,'stato visibile a dettaglio chiuso');
    }
    includes(reminder.textContent,'Sospetta PNG','indicazione del campo');
    includes($('original-label').textContent,'facoltativo','ruolo originale');
    includes($('suspect-purpose').textContent,'anche senza originale','ruolo sospetta');
    const data=png(4,2,pixels(4,2),false);
    await uploaded('original',file('riferimento.png',data));
    equal(originalStatus.dataset.state,'loaded','originale caricata');
    assert(!$('clearoriginal').disabled&&$('clearsuspect').disabled,'rimuovi solo originale');
    equal(w.getComputedStyle($('original')).fontSize,'0px','testo nativo nascosto');
    assert(parseFloat(w.getComputedStyle($('original'),'::file-selector-button').fontSize)>0,'selettore file leggibile');
    includes(originalStatus.textContent,'riferimento.png · 4 × 2 px','nome e dimensioni originali');
    equal(suspectStatus.dataset.state,'empty','sospetta ancora assente');
    assert(!reminder.hidden&&$('extract').disabled,'solo originale');
    includes(reminder.textContent,'solo l’originale','avviso specifico');
    await uploaded('suspect',file('sospetta.png',data));
    equal(suspectStatus.dataset.state,'loaded','sospetta caricata');
    assert(!$('clearoriginal').disabled&&!$('clearsuspect').disabled,'entrambi i comandi attivi');
    equal(w.getComputedStyle($('suspect')).fontSize,'0px','testo nativo nascosto per sospetta');
    includes(suspectStatus.textContent,'sospetta.png · 4 × 2 px','nome e dimensioni sospetta');
    assert(reminder.hidden&&!$('extract').disabled,'sospetta disponibile');
    equal(reminder.textContent,'','avviso precedente rimosso');
    set('extoffx',100);assert($('extract').disabled&&reminder.hidden,'offset invalido non è sospetta mancante');
    set('extoffx',0);click('clearoriginal');
    equal(originalStatus.dataset.state,'empty','originale rimossa');
    assert($('clearoriginal').disabled&&!$('clearsuspect').disabled,'rimuovi solo sospetta');
    equal(suspectStatus.dataset.state,'loaded','sospetta conservata');
    assert(reminder.hidden&&!$('extract').disabled,'estrazione con sola sospetta');
    click('clearsuspect');assert(!reminder.hidden&&$('extract').disabled,'sospetta rimossa');
    equal(suspectStatus.dataset.state,'empty','stato dopo rimozione');
    assert($('clearoriginal').disabled&&$('clearsuspect').disabled,'rimozioni disabilitate');
    mode('mission');includes(reminder.textContent,'Avvia una missione','avviso modalità missione');
    click('load');assert(reminder.hidden&&!$('extract').disabled,'missione ripristinata');
  },375);

  await scenario('Upload non PNG e recupero dopo errore', async () => {
    mode('manual'); upload('suspect', file('rotto.png', new Uint8Array([0, 1, 2])));
    await wait(() => $('suspectstate').textContent.startsWith('Errore:'), 'rifiuto PNG'); assert($('extract').disabled, 'estrazione abilitata dopo errore');
    equal($('suspect-load-status').dataset.state,'error','errore visibile');
    assert($('clearsuspect').disabled,'rimozione disabilitata dopo errore');
    await uploaded('suspect', file('valido.png', png(2, 1, pixels(2, 1), false))); assert(!$('extract').disabled, 'upload valido dopo errore');
    equal($('suspect-load-status').dataset.state,'loaded','recupero dopo errore');
    upload('suspect',file('rotto.png',new Uint8Array([0,1,2])));
    await wait(() => $('suspect-load-status').dataset.state==='error','sostituzione fallita');
    assert($('extract').disabled&&$('clearsuspect').disabled,'nessun reperto utilizzabile dopo sostituzione fallita');
  });

  await scenario('Race upload: rimozione, sostituzione e cambio modalità', async () => {
    mode('manual'); const originalArrayBuffer = w.File.prototype.arrayBuffer; let release;
    w.File.prototype.arrayBuffer = function () { if (this.name === 'lento.png') return new Promise(resolve => { release = () => originalArrayBuffer.call(this).then(resolve); }); return originalArrayBuffer.call(this); };
    const slow = () => file('lento.png', png(2, 1, pixels(2, 1), false));
    upload('suspect', slow()); assert(release, 'lettura differita non avviata'); equal($('suspect-load-status').dataset.state,'loading','lettura in corso'); assert($('clearsuspect').disabled,'rimozione disabilitata durante upload'); release(); await wait(()=>$('suspect-load-status').dataset.state==='loaded','lettura completata'); assert(!$('clearsuspect').disabled,'rimozione disponibile'); click('clearsuspect'); equal($('suspect-load-status').dataset.state,'empty','stato senza reperto dopo rimozione');
    release = null; upload('suspect', slow()); await uploaded('suspect', file('veloce.png', png(3, 1, pixels(3, 1), false))); release(); await new Promise(r => setTimeout(r, 50)); includes($('suspectstate').textContent, 'veloce.png', 'ultimo upload prevale'); equal($('canvas').width, 3, 'immagine sostituita');
    release = null; upload('suspect', slow()); mode('mission'); click('load'); release(); await new Promise(r => setTimeout(r, 50)); equal($('canvas').width, 32, 'missione non sovrascritta'); includes($('suspectstate').textContent, 'sintetica', 'reperto missione');
  });

  await scenario('RGB invisibili, differenze e raccolta manuale dei bit', async () => {
    mode('manual'); const a = [10, 20, 30, 0, 7, 8, 9, 255], b = [11, 20, 30, 0, 7, 8, 9, 255];
    await uploaded('original', file('a.png', png(2, 1, a))); await uploaded('suspect', file('b.png', png(2, 1, b)));
    set('view', 'diff'); includes($('stats').textContent, '1 pixel alterati', 'diff'); includes($('planeinfo').textContent, '1 coinvolgono trasparenza totale', 'avviso trasparenza');
    const row = [...$('pixel').querySelectorAll('tbody tr')][0]; includes(row.textContent, '10 / 00001010', 'RGB originale grezzo'); includes(row.textContent, '11 /', 'RGB sospetto grezzo');
    const bit = row.querySelector('button[title^="Bit 0"]'); assert(bit.classList.contains('changed'), 'bit cambiato non evidenziato'); bit.click(); includes($('bitsummary').textContent, '1 bit raccolti', 'raccolta manuale'); click('undo'); includes($('bitsummary').textContent, '0 bit', 'annulla');
    click('pixelrgb'); includes($('rgbcurrenttext').textContent, 'RGBA (11, 20, 30, 0)', 'esploratore pixel grezzo'); click('closergb');
  });

  await scenario('Sei missioni storiche: estrazione testo e piani immagine dalla UI', async () => {
    mode('mission');
    const textCases = [
      {mission: 0, order: 'RGB', scan: 'row', bit: 0, text: 'CIAO'},
      {mission: 1, order: 'G', scan: 'row', bit: 0, text: 'FARO'},
      {mission: 2, order: 'B', scan: 'col', bit: 0, text: 'NORD'},
      {mission: 5, order: 'RG', scan: 'row', bit: 2, text: 'TRAC'}
    ];
    for (const test of textCases) {
      set('mission', test.mission, 'change'); click('load');
      equal($('canvas').width, 32, 'larghezza missione ' + test.mission);
      set('order', test.order); set('scan', test.scan); set('extractbit', test.bit); set('count', 32); click('extract');
      includes($('bitsummary').textContent, '32 bit raccolti', 'raccolta missione ' + test.mission);
      const actualBits = [...$('bits').querySelectorAll('.byte')].map(row => [...row.querySelectorAll('span')].map(cell => cell.textContent).join('')).join('');
      const expectedBits = [...new TextEncoder().encode(test.text)].map(byte => byte.toString(2).padStart(8, '0')).join('');
      equal(actualBits, expectedBits, 'bit missione ' + test.mission); click('decode'); equal($('decoded').textContent, test.text, 'decodifica missione ' + test.mission);
    }
    for (const test of [{mission: 3, channel: 'G', bit: 0}, {mission: 4, channel: 'B', bit: 1}]) {
      set('mission', test.mission, 'change'); click('load'); set('view', 'plane'); set('channel', test.channel); set('bit', test.bit);
      assert(!$('saveplane').hidden, 'piano immagine disponibile'); click('saveplane');
      const {image} = await exported(w.__downloads.length - 1, 'piano.png');
      equal(image.width, 64, 'larghezza piano'); equal(image.height, 48, 'altezza piano'); equal(image.colorType, 6, 'formato piano');
      let white = 0;
      for (let y = 0; y < 48; y++) for (let x = 0; x < 64; x++) {
        const on = test.mission === 3
          ? ((x - 23) ** 2 + (y - 17) ** 2 < 100 || (x - 41) ** 2 + (y - 17) ** 2 < 100 || (y >= 17 && y < 42 && Math.abs(x - 32) < (42 - y) * 0.85))
          : ((x >= 5 && x <= 53 && Math.abs(y - (39 - x * 0.55 + 4 * Math.sin(x / 5))) < 1.5 && x % 8 < 5) || (x >= 49 && x <= 61 && y >= 4 && y <= 16 && (Math.abs(x - 55 - (y - 10)) < 1.5 || Math.abs(x - 55 + (y - 10)) < 1.5)));
        const value = on ? 255 : 0, i = (y * 64 + x) * 4; if (on) white++;
        for (let c = 0; c < 3; c++) equal(image.data[i + c], value, `piano missione ${test.mission} (${x},${y})`);
        equal(image.data[i + 3], 255, 'piano opaco');
      }
      includes($('planeinfo').textContent, `${white} bit a 1`, 'conteggio piano');
    }
  });

  await scenario('Missione 007, canale A, estrazione e decodifica', async () => {
    mode('mission');
    set('mission', 6, 'change'); click('load'); includes($('brief').textContent, 'trasparenza', 'missione 007');
    // I buffer canonici, non i pixel Canvas premoltiplicati, sono la fonte di verità.
    const pair = w.eval('({original, suspect})'), a = pair.original, b = pair.suspect;
    equal(a.width, 32, 'larghezza originale'); equal(a.height, 20, 'altezza originale'); equal(b.width, a.width, 'larghezza sospetta'); equal(b.height, a.height, 'altezza sospetta');
    assert(a.hasAlpha && b.hasAlpha && a.colorType === 6 && b.colorType === 6, 'entrambi RGBA');
    const zones = [0, 0, 0], changes = [0, 0, 0], expectedPlane = [];
    for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
      const i = (y * a.width + x) * 4, zone = x < 11 ? 0 : x < 22 ? 1 : 2;
      for (let c = 0; c < 3; c++) equal(b.data[i + c], a.data[i + c], `RGB invariato (${x},${y})`);
      equal(a.data[i + 3], [255, 128, 0][zone], `alfa originale (${x},${y})`); zones[zone]++;
      const delta = Math.abs(b.data[i + 3] - a.data[i + 3]); assert(delta <= 1, `delta alfa ${delta} a (${x},${y})`);
      if (delta) changes[zone]++; const v = ((a.data[i + 3] ^ b.data[i + 3]) & 1) ? 255 : 0; expectedPlane.push(v, v, v, 255);
    }
    for (let i = 0; i < 3; i++) assert(zones[i] > 0 && changes[i] > 0, 'zona alfa non esercitata: ' + i);
    includes($('stats').textContent, `A: ${changes.reduce((sum, n) => sum + n, 0)}`, 'conteggio differenze alfa');
    set('order', 'A'); set('scan', 'row'); set('extractbit', 0); set('count', 32); click('extract'); includes($('bitsummary').textContent, '32 bit raccolti', 'raccolta'); click('decode'); equal($('decoded').textContent, 'LUCE', 'messaggio 007');
    set('view', 'xor'); set('channel', 'A'); set('bit', 0); assert(!$('saveplane').hidden, 'piano A non esportabile'); includes($('planeinfo').textContent, `${changes.reduce((sum, n) => sum + n, 0)} bit modificati`, 'XOR A');
    click('saveplane'); const {image, blob} = await exported(0, 'piano.png'); equal(image.width, 32, 'larghezza PNG'); equal(image.height, 20, 'altezza PNG'); equal(image.colorType, 6, 'PNG RGBA'); bytesEqual(image.data, expectedPlane, 'PNG XOR A');
    mode('manual'); await uploaded('suspect', file('piano-007.png', blob)); includes($('suspectstate').textContent, 'PNG RGBA', 'ricarica PNG');
  });

  await scenario('Confronto RGB e RGBA misti: XOR A escluso in entrambi i versi', async () => {
    mode('manual'); const rgb = [10,20,30,255, 40,50,60,255], rgba = [11,20,30,0, 40,50,60,128];
    for (const swap of [false, true]) {
      await uploaded('original', file('original.png', png(2, 1, swap ? rgba : rgb, swap)));
      await uploaded('suspect', file('suspect.png', png(2, 1, swap ? rgb : rgba, !swap)));
      includes($('stats').textContent, '1 pixel alterati', 'confronto solo RGB'); includes($('stats').textContent, 'XOR A non disponibile', 'avviso formati misti');
      set('view', 'xor'); assert(![...$('channel').options].some(o => o.value === 'A'), 'XOR A disponibile con RGB');
      set('channel', 'R'); set('bit', 0); click('saveplane'); const {image} = await exported(w.__downloads.length - 1, 'piano.png'); bytesEqual(image.data, [255,255,255,255,0,0,0,255], 'XOR RGB misto');
      set('view', 'plane'); assert(![...$('channel').options].some(o => o.value === 'A'), 'A nel confronto dei piani misti');
      equal([...$('order').options].some(o => o.value === 'A'), !swap, 'A su estrazione sospetta');
    }
  });

  await scenario('RGBA totalmente opaca: A disponibile e PNG nativo', async () => {
    mode('manual'); const data = pixels(8, 1); await uploaded('original', file('opaca.png', png(8, 1, data)));
    includes($('originalstate').textContent, 'PNG RGBA', 'formato opaco'); includes($('originalstate').textContent, 'nessuna trasparenza effettiva', 'alfa opaco');
    assert([...$('encorder').options].some(o => o.value === 'A'), 'encoder A assente su RGBA opaca');
    click('tab-encoder'); set('encorder', 'A'); set('encbit', 0); set('message', 'A'); await generateAndDownload();
    const {image, blob} = await exported(0, 'reperto.png'); equal(image.colorType, 6, 'export mantiene RGBA');
    const expected = data.slice(); for (let i = 0; i < 8; i++) expected[i * 4 + 3] = 254 | Number('01000001'[i]); bytesEqual(image.data, expected, 'byte RGBA opaca');
    click('analysecreated'); set('view', 'xor'); set('channel', 'A'); includes($('planeinfo').textContent, '6 bit modificati', 'XOR alfa');
    await uploaded('suspect', file('opaca-ricaricata.png', blob)); set('order', 'A'); set('scan', 'row'); set('extractbit', 0); set('count', 8); click('extract'); click('decode'); equal($('decoded').textContent, 'A', 'estrazione RGBA ricaricata');
  });

  await scenario('Encoder: stato copertura, selezione file e rimozione condivisa', async () => {
    click('tab-encoder');
    const status = $('cover-load-status'), originalStatus = $('original-load-status');
    equal(status.dataset.state, 'empty', 'copertura inizialmente assente');
    assert($('clearcover').disabled && status.getBoundingClientRect().height > 0, 'rimozione disabilitata e stato visibile');
    equal(w.getComputedStyle($('coverfile')).fontSize, '0px', 'testo nativo nascosto');
    assert(parseFloat(w.getComputedStyle($('coverfile'), '::file-selector-button').fontSize) > 0, 'selettore leggibile');

    const data = png(4, 2, pixels(4, 2), false);
    await uploaded('coverfile', file('copertura.png', data), 'cover');
    includes(status.textContent, 'copertura.png · 4 × 2 px', 'nome e dimensioni');
    assert(status.dataset.state === 'loaded' && !$('clearcover').disabled, 'copertura caricata');
    assert(originalStatus.dataset.state === 'loaded' && !$('clearoriginal').disabled, 'originale condivisa');
    click('clearcover');
    assert(status.dataset.state === 'empty' && $('clearcover').disabled && $('encoderfields').disabled, 'copertura rimossa');
    assert(originalStatus.dataset.state === 'empty' && $('clearoriginal').disabled, 'originale condivisa rimossa');

    click('tab-analysis');
    await uploaded('original', file('riferimento.png', data));
    click('tab-encoder');
    includes(status.textContent, 'riferimento.png · 4 × 2 px', 'copertura proveniente da analisi');
    assert(!$('clearcover').disabled, 'rimozione disponibile');
    upload('coverfile', file('corrotto.png', new Uint8Array([0, 1, 2])));
    await wait(() => status.dataset.state === 'error', 'errore copertura');
    assert($('clearcover').disabled && originalStatus.dataset.state === 'error' && $('clearoriginal').disabled, 'copertura indisponibile dopo errore');

    $('coverexamples').querySelector('button').click();
    await wait(() => status.dataset.state === 'loaded', 'caricamento esempio');
    includes(status.textContent, 'paesaggio-marino.png', 'nome esempio');
    assert(!$('clearcover').disabled && originalStatus.dataset.state === 'loaded', 'esempio condiviso');
    click('tab-analysis');
    click('clearoriginal');
    click('tab-encoder');
    assert(status.dataset.state === 'empty' && $('clearcover').disabled, 'rimozione da analisi sincronizzata');
  }, 375);

  await scenario('Encoder testo UTF-8 su A, export e ricarica PNG', async () => {
    click('tab-encoder'); const data = pixels(8, 2, i => [0, 128, 255, 1][i % 4]); await uploaded('coverfile', file('cover.png', png(8, 2, data)), 'cover');
    set('encorder', 'A'); set('encbit', 0); set('message', 'é'); includes($('capacity').textContent, 'Capacità: 2 byte · Utilizzati: 2 byte · Ancora disponibili: 0 byte', 'capacità UTF-8'); await generateAndDownload();
    const {image, blob} = await exported(0, 'reperto.png'); equal(image.colorType, 6, 'export RGBA'); const expected = data.slice(), bits = '1100001110101001'; for (let i = 0; i < 16; i++) expected[i * 4 + 3] = (expected[i * 4 + 3] & 254) | Number(bits[i]); bytesEqual(image.data, expected, 'byte testo');
    click('analysecreated'); equal($('tab-analysis').getAttribute('aria-selected'), 'true', 'ritorno analisi'); set('order', 'A'); set('count', 16); click('extract'); click('decode'); equal($('decoded').textContent, 'é', 'testo creato');
    click('clearsuspect'); await uploaded('suspect', file('ricaricato.png', blob)); set('order', 'A'); set('count', 16); click('extract'); click('decode'); equal($('decoded').textContent, 'é', 'testo ricaricato');
    set('x', 4); set('y', 0); const rows = $('pixel').querySelectorAll('tbody tr'); includes(rows[0].cells[2].textContent, '45 /', 'RGB grezzo dopo reload'); includes(rows[3].cells[2].textContent, '0 /', 'pixel trasparente dopo reload');
  });

  await scenario('Encoder testo RGB, capacità e formato nativo', async () => {
    click('tab-encoder'); const data = pixels(8, 1); await uploaded('coverfile', file('rgb.png', png(8, 1, data, false)), 'cover'); set('encorder', 'R'); set('message', 'AB'); assert($('encode').disabled, 'generazione oltre capacità bloccata'); includes($('generationSummary').textContent, 'oltre la capacità', 'errore capacità'); click('encode'); equal(w.__downloads.length, 0, 'download oltre capacità');
    set('message', 'A'); await generateAndDownload(); const {image, blob} = await exported(0, 'reperto.png'); equal(image.colorType, 2, 'export RGB'); const expected = data.slice(); for (let i = 0; i < 8; i++) expected[i * 4] = (expected[i * 4] & 254) | Number('01000001'[i]); bytesEqual(image.data, expected, 'byte RGB');
    const bitmap = await w.createImageBitmap(blob, {colorSpaceConversion:'none'}); const nativeCanvas = d.createElement('canvas'); nativeCanvas.width = 8; nativeCanvas.height = 1; const ctx = nativeCanvas.getContext('2d'); ctx.drawImage(bitmap, 0, 0); bytesEqual(ctx.getImageData(0, 0, 8, 1).data, expected, 'decoder PNG nativo'); bitmap.close();
  });

  await scenario('Maschera RGBA: editor, undo/redo e export', async () => {
    click('tab-encoder'); const cover = pixels(2, 2, i => [0, 128, 255, 1][i]);
    await uploaded('coverfile', file('cover.png', png(2, 2, cover)), 'cover');
    click('openmasks'); assert($('maskdialog').open, 'editor aperto');
    selectMaskPlane('A1'); click('maskzero');
    set('masktool', 'invert', 'change'); toggleMaskPixel(0,0); toggleMaskPixel(0,1);
    click('maskundo'); click('maskredo');
    click('maskexport');
    const {image: mask} = await exported(0, 'maschera-A1.png');
    bytesEqual(mask.data, [255,255,255,255,0,0,0,255,255,255,255,255,0,0,0,255], 'maschera esportata');
    click('savemasks'); includes($('masksummary').textContent, '1 maschere attive', 'maschera salvata');
    await generateAndDownload();
    const {image} = await exported(1, 'reperto.png'); const expected = cover.slice();
    for (let i = 0; i < 4; i++) expected[4*i+3] = (expected[4*i+3] & ~2) | ([1,0,1,0][i] << 1);
    bytesEqual(image.data, expected, 'maschera applicata anche a pixel trasparenti');
    await uploaded('coverfile', file('small.png', png(1, 1, [0,0,0,255])), 'cover');
    includes($('masksummary').textContent, '0 maschere attive', 'maschere incompatibili azzerate');
    assert($('encode').disabled, 'generazione senza maschera bloccata'); equal(w.__downloads.length, 2, 'nessun download incompatibile');
  });

  await scenario('Piano XOR esportato, pixel opachi e reload', async () => {
    mode('manual'); const a = [10,20,30,0, 8,9,10,128], b = [11,20,30,0, 8,9,10,128]; await uploaded('original', file('a.png', png(2,1,a))); await uploaded('suspect', file('b.png', png(2,1,b)));
    set('view', 'xor'); set('channel', 'R'); set('bit', 0); click('saveplane'); const {image, blob} = await exported(0, 'piano.png'); bytesEqual(image.data, [255,255,255,255,0,0,0,255], 'piano XOR');
    await uploaded('suspect', file('piano.png', blob)); equal($('canvas').width, 2, 'reload piano'); includes($('suspectstate').textContent, 'RGBA', 'formato piano');
  });

  await scenario('Zoom, click geometrico, frecce e griglia', async () => {
    mode('mission'); click('load');
    set('zoom', Math.log(10)); assert($('canvas').parentElement.classList.contains('gridded'), 'griglia a zoom elevato'); const r = $('canvas').getBoundingClientRect();
    $('canvas').dispatchEvent(new w.MouseEvent('click', {bubbles:true, clientX:r.left + 2.5 * r.width / $('canvas').width, clientY:r.top + 3.5 * r.height / $('canvas').height})); equal($('x').value, '2', 'click X'); equal($('y').value, '3', 'click Y');
    $('canvas').dispatchEvent(new w.KeyboardEvent('keydown', {bubbles:true, key:'ArrowRight'})); equal($('x').value, '3', 'freccia destra'); $('canvas').dispatchEvent(new w.KeyboardEvent('keydown', {bubbles:true, key:'ArrowUp'})); equal($('y').value, '2', 'freccia su');
    $('grid').checked = false; $('grid').dispatchEvent(new w.Event('input', {bubbles:true})); assert(!$('canvas').parentElement.classList.contains('gridded'), 'griglia disattivata'); click('fit'); assert(parseFloat($('zoomvalue').textContent) > 0, 'zoom adatta');
  });

  await scenario('Zoom frazionario, click ai bordi e resize manuale/automatico', async () => {
    mode('mission'); click('load');
    set('zoom', Math.log(3.375)); const canvas = $('canvas'), reference = $('reference');
    const scale = parseFloat(canvas.style.width) / canvas.width;
    assert(scale > 3 && scale < 4 && Math.abs(scale - Math.round(scale)) > 0.1, 'zoom non frazionario');
    function selectPixel(element, x, y, fx, fy) {
      const r = element.getBoundingClientRect();
      element.dispatchEvent(new w.MouseEvent('click', {bubbles:true, clientX:r.left + (x + fx) * r.width / element.width, clientY:r.top + (y + fy) * r.height / element.height}));
      equal($('x').value, String(x), 'click X'); equal($('y').value, String(y), 'click Y');
      for (const c of [canvas, reference]) {
        const marker = c.parentElement.querySelector('.marker');
        assert(Math.abs(parseFloat(marker.style.left) - x * scale) < 0.01, 'marker X'); assert(Math.abs(parseFloat(marker.style.top) - y * scale) < 0.01, 'marker Y');
      }
    }
    selectPixel(canvas, 0, 0, 0.4, 0.4); selectPixel(canvas, 31, 19, 0.6, 0.6); selectPixel(reference, 7, 8, 0.5, 0.5);
    const manualWidth = parseFloat(canvas.style.width); frame.style.width = '700px'; await wait(() => w.innerWidth === 700, 'resize manuale');
    await new Promise(resolve => setTimeout(resolve, 50)); equal(parseFloat(canvas.style.width), manualWidth, 'zoom manuale preservato'); selectPixel(canvas, 12, 4, 0.5, 0.5);
    click('fit'); const fitWidth = parseFloat(canvas.style.width); frame.style.width = '375px';
    await wait(() => w.innerWidth === 375 && parseFloat(canvas.style.width) < fitWidth, 'resize con adatta');
    const fitted = canvas.getBoundingClientRect(); canvas.dispatchEvent(new w.MouseEvent('click', {bubbles:true, clientX:fitted.left + 15.5 * fitted.width / canvas.width, clientY:fitted.top + 10.5 * fitted.height / canvas.height}));
    equal($('x').value, '15', 'click dopo resize X'); equal($('y').value, '10', 'click dopo resize Y');
  });

  await scenario('Tabella ASCII, ricerca e chiusura', async () => {
    click('openascii'); assert($('asciidialog').open, 'dialog ASCII aperto'); equal($('ascii').rows.length, 159, 'numero righe ASCII e Unicode');
    for (let i=0; i<128; i++) equal($('ascii').rows[i].cells[1].textContent, 'U+'+i.toString(16).toUpperCase().padStart(4,'0'), 'riferimento ASCII');
    set('asciisearch', '0x41'); equal($('ascii').rows.length, 1, 'filtro esadecimale'); includes($('ascii').textContent, '01000001', 'binario A');
    set('asciisearch', '65'); equal([...$('ascii').rows].map(row => row.cells[1].textContent).join(','), 'U+0041,U+0065', 'ricerca 65 decimale ed esadecimale'); click('closeascii'); assert(!$('asciidialog').open, 'dialog chiuso'); click('asciinear'); equal($('asciisearch').value, '', 'reset ricerca'); click('closeascii');
  });

  await scenario('Esploratore RGBA: bit, riferimento e indipendenza', async () => {
    mode('mission'); click('load');
    const before = $('pixel').textContent; click('openrgb'); assert($('rgbdialog').open, 'dialog RGBA');
    const alpha = $('rgbcontrols').querySelectorAll('.rgbrow')[3], input = alpha.querySelector('input[type=number]'); input.value = '0'; input.dispatchEvent(new w.Event('change', {bubbles:true})); includes($('rgbcurrenttext').textContent, '128, 128, 128, 0', 'alfa cambiato');
    alpha.querySelector('button[title^="Bit 0"]').click(); includes($('rgbcurrenttext').textContent, '128, 128, 128, 1', 'bit alfa'); click('rgbpin'); alpha.querySelector('button[title^="Bit 7"]').click(); click('rgbreset'); includes($('rgbcurrenttext').textContent, '128, 128, 128, 1', 'ripristino'); click('closergb'); equal($('pixel').textContent, before, 'pixel non modificato');
  });

  await scenario('Reload completo ripristina il caricamento manuale', async () => {
    mode('manual'); await uploaded('suspect', file('temp.png', png(2,1,pixels(2,1),false))); $('notes').value = 'temporanea'; await fresh(); equal(d.querySelector('input[name=mode]:checked').value,'manual','modalità iniziale'); includes($('stats').textContent,'Nessun reperto','nessun reperto dopo reload'); equal($('notes').value, '', 'note non persistite'); assert($('clearoriginal').disabled&&$('clearsuspect').disabled&&$('extract').disabled,'controlli iniziali');
  });

  await scenario('Responsive a 375px: colonne, dialog e overflow', async () => {
    equal(w.getComputedStyle($('analysis')).gridTemplateColumns.split(' ').length, 1, 'colonna analisi'); equal(w.getComputedStyle(d.querySelector('.comparison')).gridTemplateColumns.split(' ').length, 1, 'colonna confronto');
    assert(d.documentElement.scrollWidth <= w.innerWidth, `overflow orizzontale: ${d.documentElement.scrollWidth} > ${w.innerWidth}`); click('openrgb'); assert($('rgbdialog').getBoundingClientRect().width <= w.innerWidth, 'dialog fuori viewport'); click('closergb'); click('tab-encoder'); equal(w.getComputedStyle($('encoder')).gridTemplateColumns.split(' ').length, 1, 'colonna encoder');
  }, 375);

  await scenario('Dispense PDF: download con risorsa relativa', async () => {
    const link = d.querySelector('header a[download][href="docs/steganografia_e_crittografia.pdf"]');
    assert(link, 'collegamento dispense scaricabili');
    equal(new URL(link.href).pathname,'/deploy/docs/steganografia_e_crittografia.pdf','percorso relativo');
    const response=await fetch(link.href);
    assert(response.ok,'PDF disponibile');
    equal(response.headers.get('content-type'),'application/pdf','MIME PDF');
    const bytes=new Uint8Array(await response.arrayBuffer());
    equal(new TextDecoder().decode(bytes.slice(0,5)),'%PDF-','firma PDF');
    const guide=await (await fetch('/deploy/guide.html')).text();
    const documentGuide=new DOMParser().parseFromString(guide,'text/html');
    assert(documentGuide.querySelector('a[download][href="docs/steganografia_e_crittografia.pdf"]'),'dispense anche nella guida');
  });

  await scenario('Guida: apertura browser e collegamenti relativi', async () => {
    const a = [...d.querySelectorAll('a')].find(el => el.textContent.includes('Guida all’uso')); equal(a.getAttribute('href'), 'guide.html', 'link guida relativo'); equal(new URL(a.href).pathname, '/deploy/guide.html', 'risoluzione guida');
    const url = a.href; await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(Error('Timeout guida')), 5000); frame.onload = () => { clearTimeout(timer); resolve(); }; frame.src = url; });
    w = frame.contentWindow; d = w.document; $ = id => d.getElementById(id); assert($('analisi') && $('encoder') && $('cesare') && $('vigenere'), 'sezioni guida'); assert(d.querySelector('nav a[href="#cesare"]') && d.querySelector('nav a[href="#vigenere"]'), 'indice crittografia'); equal(d.title, 'Guida SteganoLab — laboratorio di steganografia e crittografia (Cesare e Vigenère)', 'titolo guida'); equal(d.querySelector('header a').getAttribute('href'), 'index.html', 'ritorno relativo'); includes(d.querySelector('header').textContent,'1.1.0','versione guida');
    assert(w.performance.getEntriesByType('resource').some(e => new URL(e.name).pathname === '/deploy/style.css'), 'CSS guida non caricato');
  });

  await scenario('Guida: RGBA e missione 007 documentati come disponibili', async () => {
    const html = await (await fetch('/deploy/guide.html')).text(); const text = new DOMParser().parseFromString(html, 'text/html').body.textContent;
    assert(!text.includes('sono previsti, non confermati'), 'la guida dichiara RGBA e missione 007 non disponibili, ma sono presenti nella UI');
  });

  await scenario('Guida: descrizione corretta di acquisizione ed export', async () => {
    const html = await (await fetch('/deploy/guide.html')).text(); const text = new DOMParser().parseFromString(html, 'text/html').body.textContent;
    assert(!text.includes('Acquisizione ed esportazione usano Canvas'), 'la guida dichiara acquisizione ed export Canvas, ma la UI usa il codec PNG');
  });

  const functionGemmaModel = 'onnx-community/functiongemma-270m-it-ONNX';
  const modelFile = id => `https://huggingface.co/${id}/resolve/main/onnx/model_q4.onnx`;
  const loadCpu = async model => {
    set('backend', 'wasm', 'change');
    set('model', model);
    click('load');
    await wait(() => !$('unload').disabled, 'modello CPU pronto');
  };
  const functionMode = () => set('playground-mode', 'function-call', 'change');

  await scenario('Playground CPU: modalità separate, schema, output e recupero', async () => {
    equal($('playground-mode').value, 'conversation', 'modalità iniziale');
    equal($('max').value, '128', 'default conversazione');
    await loadCpu(functionGemmaModel);
    click('send');
    await wait(() => $('generation-status').textContent === 'Risposta completata.', 'risposta conversazionale');
    const conversation = $('answer').textContent;
    includes(conversation, 'Risposta conversazionale.', 'risposta precedente');

    functionMode();
    assert($('conversation-panel').hidden && !$('function-panel').hidden, 'pannelli modalità');
    equal($('fc-max').value, '64', 'default Function Calling');
    equal(JSON.parse($('fc-tools').value).length, 1, 'preset iniziale');
    click('fc-preset-all');
    equal(JSON.parse($('fc-tools').value).length, 6, 'preset completo');
    set('fc-tools', '[');
    click('fc-send');
    includes($('fc-status').textContent, 'Errore (validazione)', 'errore JSON');
    equal($('fc-prompt').textContent, '', 'prompt non inviato');
    set('fc-tools', '[]');
    set('fc-temp', '');
    click('fc-send');
    includes($('fc-status').textContent, 'fuori intervallo', 'temperatura assente');
    set('fc-temp', 0);
    click('fc-preset-one');
    set('fc-question', 'Errore simulato');
    click('fc-send');
    await wait(() => $('fc-status').textContent.includes('Errore (inferenza)'), 'errore worker');
    includes($('log').textContent, 'functiongemma-runtime.mjs:', 'stack nel registro');
    assert(!$('fc-send').disabled, 'controlli dopo errore');

    set('fc-question', 'Mostra il bit 0 del verde.');
    click('fc-send');
    await wait(() => $('fc-status').textContent.includes('Chiamata valida'), 'simulazione riuscita');
    includes($('fc-prompt').textContent, '<start_of_turn>developer', 'prompt effettivo');
    includes($('fc-raw').textContent, '<end_function_call><start_function_response>', 'output grezzo');
    equal(JSON.parse($('fc-parsed').textContent).parametri.channel, 'G', 'parametro interpretato');
    includes($('fc-metrics').textContent, '5 token in ingresso · 5 in uscita', 'metriche da ID');
    includes($('fc-metrics').textContent, 'stop: token di arresto 50', 'motivo arresto');
    click('fc-clear');
    equal($('fc-raw').textContent, '', 'nuova prova');
    set('playground-mode', 'conversation', 'change');
    equal($('answer').textContent, conversation, 'cronologia separata');
  }, 1200, 'ai-playground.html');

  await scenario('Playground CPU: interruzione, rilascio, Model Manager e cache', async () => {
    functionMode();
    set('backend', 'wasm', 'change');
    set('model', 'test/slow-cpu');
    click('load');
    await wait(() => $('progress').value === 50, 'avanzamento del caricamento');
    click('cancel-load');
    await wait(() => !$('load').disabled, 'caricamento interrotto');
    includes($('status').textContent, 'Caricamento interrotto', 'messaggio annullamento');

    await loadCpu('test/other-cpu');
    assert($('fc-send').disabled, 'modello incompatibile');
    includes($('fc-model-help').textContent, functionGemmaModel, 'requisito modello');
    click('unload');
    await loadCpu(functionGemmaModel);
    $('model-manager').open = true;
    await wait(() => $('cached-models').textContent.includes(functionGemmaModel), 'inventario cache');
    const removal = () => [...$('cached-models').querySelectorAll('button')]
      .find(button => button.dataset.id === functionGemmaModel);
    assert(removal().disabled, 'protezione cache del modello attivo');
    const cache = await w.caches.open('transformers-cache');
    assert(await cache.match(modelFile(functionGemmaModel)), 'file modello in cache');

    set('fc-question', 'Interruzione simulata');
    click('fc-send');
    await wait(() => $('fc-status').textContent === 'Primo token ricevuto…', 'generazione in corso');
    click('fc-stop');
    await wait(() => !$('load').disabled && !removal().disabled, 'rilascio del worker');
    includes($('fc-status').textContent, 'Generazione interrotta', 'messaggio stop');
    assert(await cache.match(modelFile(functionGemmaModel)), 'cache conservata dopo stop');
    await loadCpu(functionGemmaModel);
    set('fc-question', 'Mostra il bit 0 del verde.');
    click('fc-send');
    await wait(() => $('fc-status').textContent.includes('Chiamata valida'), 'prova dopo ricarica');
    click('unload');
    await wait(() => !$('load').disabled && !removal().disabled, 'rilascio esplicito');
    w.confirm = () => true;
    removal().click();
    await wait(() => !removal(), 'rimozione dal Model Manager');
    assert(!await cache.match(modelFile(functionGemmaModel)), 'solo file selezionato eliminato');
    assert(await cache.match(modelFile('test/other-cpu')), 'altro modello in cache');
  }, 1200, 'ai-playground.html');

  await scenario('Benchmark WASM: smoke, schema, token ed esportazione', async () => {
    set('split', 'test', 'change');
    assert($('start').disabled, 'test non usato dallo smoke');
    set('mode', 'full', 'change');
    assert($('start').disabled && !$('confirm-label').hidden, 'conferma necessaria');
    set('split', 'validation', 'change');
    set('mode', 'smoke', 'change');
    click('start');
    await wait(() => $('status').textContent === 'Benchmark completato.', 'smoke benchmark');
    equal($('progress').value, 12, 'casi registrati');
    ['jsonl', 'csv', 'summary', 'manifest'].forEach(click);
    equal(w.__downloads.length, 4, 'quattro artefatti');
    const rows = (await w.__downloads[0].blob.text()).trim().split('\n').map(line => JSON.parse(line));
    equal(rows.length, 12, 'JSONL completo');
    equal(rows[0].input_ids[0], 2, 'BOS catturato dal worker');
    equal(rows[0].output_ids.at(-1), 50, 'stop catturato dal worker');
    equal(rows[0].prompt.split('<start_function_declaration>').length - 1, 6, 'sei strumenti');
    const summary = JSON.parse(await w.__downloads[2].blob.text());
    equal(summary.overall.formal_validity.numerator, 12, 'chiamate formalmente valide');
    assert(summary.overall.exact_match.numerator < 12, 'validità distinta dalla semantica');
    const manifest = JSON.parse(await w.__downloads[3].blob.text());
    equal(manifest.runtime.environment.device, 'wasm', 'solo CPU WASM');
    assert(/^[a-f0-9]{40}$/.test(manifest.runtime.model.revision), 'commit registrato');
  }, 1000, 'ai-training/benchmark.html');

  await scenario('Benchmark WASM: interruzione ed esportazione parziale', async () => {
    click('start');
    await wait(() => $('progress').value >= 1, 'primo caso benchmark');
    click('stop');
    await wait(() => $('status').textContent.includes('Benchmark interrotto'), 'stato interrotto');
    click('summary');
    click('manifest');
    const summary = JSON.parse(await w.__downloads[0].blob.text());
    const manifest = JSON.parse(await w.__downloads[1].blob.text());
    assert(summary.recorded >= 1 && summary.recorded < 12, 'casi parziali conservati');
    equal(summary.unmeasured, 12 - summary.recorded, 'casi non misurati');
    equal(manifest.state, 'interrupted', 'stato nel manifest');
    equal(manifest.recorded, summary.recorded, 'snapshot coerente');
    assert(!$('start').disabled, 'nuovo avvio disponibile');
  }, 1000, 'ai-training/benchmark.html');

  const requests = ['/deploy/style.css', '/deploy/crypto.css', '/deploy/vendor/pako-2.1.0.min.js', '/deploy/png-codec.js', '/deploy/core.js', '/deploy/app.js', '/deploy/crypto-core.js', '/deploy/crypto-shared-ui.js', '/deploy/crypto-ui.js', '/deploy/vigenere-ui.js'];
  await fetch('/results', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({tests, browser:navigator.userAgent, requests, metrics})});
})().catch(error => fetch('/results', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({tests:[{name:'Harness', ok:false, error:String(error.stack || error)}], browser:navigator.userAgent})}));
