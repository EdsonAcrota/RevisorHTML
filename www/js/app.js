/* RevisorHTML: interfaz principal. */
(function () {
  'use strict';

  var A = window.RVAnchor, R = window.RVReview, MD = window.RVMarkdown;
  var $ = function (id) { return document.getElementById(id); };

  var Cap = window.Capacitor;
  var isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  var Native = isNative ? {
    Filesystem: Cap.registerPlugin('Filesystem'),
    Share: Cap.registerPlugin('Share'),
    Clipboard: Cap.registerPlugin('Clipboard')
  } : null;

  var FRAME_CSS =
    'rv-mark{background:rgba(255,213,79,.55);border-bottom:2px solid #f2a900;cursor:pointer;color:inherit}' +
    'rv-mark.rv-active{background:rgba(255,152,0,.7)}' +
    'rv-mark[data-n]::after{content:attr(data-n);display:inline-block;font:bold 10px/14px system-ui,sans-serif;' +
    'color:#fff;background:#e65100;border-radius:7px;min-width:14px;padding:0 3px;margin-left:2px;' +
    'vertical-align:super;text-align:center;text-decoration:none}' +
    'rv-layer{position:absolute;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none}' +
    'rv-pin{position:absolute;display:flex;align-items:center;justify-content:center;width:26px;height:26px;' +
    'margin:-26px 0 0 -13px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#d32f2f;' +
    'box-shadow:0 2px 6px rgba(0,0,0,.4);pointer-events:auto;cursor:pointer;border:2px solid #fff}' +
    'rv-pin>span{transform:rotate(45deg);color:#fff;font:bold 12px system-ui,sans-serif}' +
    'rv-pin.rv-active{background:#1565c0}' +
    '.rv-flash{animation:rvflash 1.2s ease 2}' +
    '@keyframes rvflash{50%{outline:3px solid #1565c0;outline-offset:2px}}' +
    'html.rv-pinmode,html.rv-pinmode *{cursor:crosshair!important}' +
    'html.rv-pinmode .rv-hover{outline:2px dashed #d32f2f!important;outline-offset:1px}';

  var state = {
    doc: null,        // { name, html, hash }  (en .md, html guarda el Markdown fuente)
    md: null,         // modelo del Markdown renderizado: { html, source, blocks }
    comments: [],
    pinMode: false,
    activeId: null,
    lastRange: null,
    fdoc: null        // documento dentro del iframe
  };

  var el = {
    frame: $('frame'), empty: $('empty'), list: $('list'), panelEmpty: $('panelEmpty'),
    count: $('count'), fileName: $('fileName'), btnPin: $('btnPin'), btnComment: $('btnComment'),
    pinHint: $('pinHint'), toast: $('toast'), editor: $('editor')
  };

  // ---------------- utilidades ----------------
  var toastTimer;
  function toast(msg, ms) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 2600);
  }

  function isMobile() { return window.matchMedia('(max-width: 800px)').matches; }

  function persist() {
    if (!state.doc) return;
    var ok = R.saveReview(state.doc.name, {
      archivo: state.doc.name, hash: state.doc.hash,
      comments: state.comments.map(clean)
    });
    if (!ok) toast('⚠ No se pudo guardar en este navegador (almacenamiento lleno o bloqueado).', 4000);
  }

  // copia sin campos internos (_ok, _marks…)
  function clean(c) {
    var o = {};
    Object.keys(c).forEach(function (k) { if (k.charAt(0) !== '_') o[k] = c[k]; });
    return o;
  }

  function byId(id) {
    for (var i = 0; i < state.comments.length; i++) if (state.comments[i].id === id) return state.comments[i];
    return null;
  }

  // ---------------- abrir documento ----------------
  function openDoc(doc) {
    var h = R.hash(doc.html);
    state.doc = { name: doc.name, html: doc.html, hash: h };
    state.md = null;
    if (MD.isMarkdownName(doc.name)) {
      try { state.md = MD.render(doc.html, doc.name); } catch (err) {
        state.md = { html: '<p>No se pudo mostrar este Markdown: ' + String(err && err.message || err).replace(/</g, '&lt;') + '</p>', source: doc.html, blocks: [] };
      }
    }
    var saved = R.loadReview(doc.name);
    state.comments = saved && Array.isArray(saved.comments) ? saved.comments : [];
    state.activeId = null;
    if (saved && saved.hash && saved.hash !== h && state.comments.length) {
      toast('El archivo cambió desde la última revisión. Se intentará ubicar cada marca.', 4500);
    }
    if (!R.saveLastDoc(state.doc)) {
      toast('El archivo es muy grande para recordarlo al recargar; los comentarios sí se guardan.', 4500);
    }
    el.fileName.textContent = doc.name;
    el.fileName.title = doc.name;
    document.title = doc.name + ' · RevisorHTML';
    el.empty.hidden = true;
    el.frame.hidden = false;
    loadFrame(0);
  }

  function loadFrame(scrollY) {
    state.fdoc = null;
    el.frame.onload = function () { setupFrame(scrollY || 0); };
    el.frame.srcdoc = frameHTML();
  }

  /** HTML que se muestra en el iframe: el archivo tal cual, o el Markdown ya convertido. */
  function frameHTML() { return state.md ? state.md.html : state.doc.html; }

  function reloadKeepingScroll() {
    var y = 0;
    try { y = el.frame.contentWindow.scrollY; } catch (e) { /* nada */ }
    loadFrame(y);
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result)); };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsText(file);
    });
  }

  function openFile(file) {
    if (!file) return;
    if (!/\.html?$/i.test(file.name) && file.type !== 'text/html' && !MD.isMarkdownName(file.name)) {
      if (!confirm('"' + file.name + '" no parece un archivo HTML ni Markdown. ¿Abrirlo de todas formas?')) return;
    }
    readFile(file).then(function (html) { openDoc({ name: file.name, html: html }); })
      .catch(function () { toast('No se pudo leer el archivo.'); });
  }

  // ---------------- iframe ----------------
  function setupFrame(scrollY) {
    var doc = el.frame.contentDocument;
    if (!doc || !doc.body) return;
    state.fdoc = doc;
    var st = doc.createElement('style');
    st.id = 'rv-style';
    st.textContent = FRAME_CSS;
    (doc.head || doc.documentElement).appendChild(st);
    var layer = doc.createElement('rv-layer');
    doc.documentElement.appendChild(layer);

    doc.addEventListener('click', onFrameClick, true);
    doc.addEventListener('selectionchange', onSelectionChange);
    doc.addEventListener('mouseover', onFrameHover);
    doc.addEventListener('mouseout', onFrameHoverOut);
    doc.addEventListener('submit', function (e) { e.preventDefault(); }, true);
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') setPinMode(false); });
    var win = el.frame.contentWindow;
    win.addEventListener('resize', positionPins);
    win.addEventListener('load', positionPins);
    // las imágenes pueden cambiar el alto del documento
    Array.prototype.forEach.call(doc.images, function (img) { if (!img.complete) img.addEventListener('load', positionPins); });

    // en .html: ecuaciones LaTeX (MathJax, Pandoc, Quarto…) dibujadas con KaTeX local
    if (!state.md && window.RVHtmlMath) {
      try { window.RVHtmlMath.render(doc, state.doc.html); } catch (err) { /* se deja el texto tal cual */ }
    }
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(positionPins);
    applyPinModeClass();
    applyAnchors();
    if (scrollY) win.scrollTo(0, scrollY);
  }

  function applyAnchors() {
    var doc = state.fdoc;
    state.comments.forEach(function (c) {
      c._ok = false; c._marks = null; c._el = null; c._pin = null;
      if (c.tipo === 'texto') {
        var r = A.findRange(doc, c);
        if (r) { c._marks = A.highlight(r, c.id); c._ok = c._marks.length > 0; }
      } else {
        var t = A.query(doc, c.selector);
        if (t) { c._el = t; c._ok = true; makePin(c); }
      }
    });
    numberMarks();
    positionPins();
    renderList();
  }

  function numberMarks() {
    state.comments.forEach(function (c, i) {
      if (c._marks && c._marks.length) {
        c._marks.forEach(function (m) { m.removeAttribute('data-n'); });
        c._marks[c._marks.length - 1].setAttribute('data-n', String(i + 1));
      }
      if (c._pin) c._pin.firstChild.textContent = String(i + 1);
    });
  }

  function makePin(c) {
    var doc = state.fdoc;
    var p = doc.createElement('rv-pin');
    p.setAttribute('data-rv', c.id);
    p.appendChild(doc.createElement('span'));
    doc.querySelector('rv-layer').appendChild(p);
    c._pin = p;
  }

  function positionPins() {
    var doc = state.fdoc; if (!doc) return;
    var win = doc.defaultView;
    state.comments.forEach(function (c) {
      if (!c._pin || !c._el) return;
      var r = c._el.getBoundingClientRect();
      var a = c.anclaje || {};
      c._pin.style.left = (r.left + win.scrollX + (a.x || 0) * r.width) + 'px';
      c._pin.style.top = (r.top + win.scrollY + (a.y || 0) * r.height) + 'px';
    });
  }

  function onFrameClick(e) {
    var t = e.target;
    var pin = t.closest && t.closest('rv-pin');
    if (pin) { e.preventDefault(); e.stopPropagation(); selectComment(pin.getAttribute('data-rv'), { openPanel: true }); return; }
    if (state.pinMode) {
      e.preventDefault(); e.stopPropagation();
      var target = pinTarget(t);
      if (target && target !== state.fdoc.documentElement) addPin(target, e.clientX, e.clientY);
      return;
    }
    var mark = t.closest && t.closest('rv-mark');
    var link = t.closest && t.closest('a[href]');
    if (link) {
      e.preventDefault();
      // enlaces internos (#seccion): moverse dentro del documento
      if (!mark && !goToAnchor(link)) toast('Los enlaces externos están desactivados durante la revisión.');
    }
    if (mark) {
      var sel = state.fdoc.getSelection();
      if (!sel || sel.isCollapsed) selectComment(mark.getAttribute('data-rv'), { openPanel: true });
    }
  }

  /** Si el enlace apunta a un ancla del mismo documento, se desplaza hasta ella. */
  function goToAnchor(link) {
    var href = link.getAttribute('href') || '';
    if (href.charAt(0) !== '#') return false;
    var doc = state.fdoc, id = href.slice(1);
    try { id = decodeURIComponent(id); } catch (err) { /* se usa tal cual */ }
    var target = id ? (doc.getElementById(id) || doc.getElementsByName(id)[0]) : doc.body;
    if (!target) { toast('No se encontró la sección "' + id + '" en el documento.'); return true; }
    target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return true;
  }

  /** Elemento que recibe el pin. En Markdown, una ecuación se marca completa. */
  function pinTarget(node) {
    var t = A.realElement(node);
    if (t) { var m = MD.mathOf(t); if (m) return m; }
    return t;
  }

  var hoverEl = null;
  function onFrameHover(e) {
    if (!state.pinMode) return;
    var t = pinTarget(e.target);
    if (hoverEl && hoverEl !== t) hoverEl.classList.remove('rv-hover');
    hoverEl = t; if (t && t.classList) t.classList.add('rv-hover');
  }
  function onFrameHoverOut() { if (hoverEl) { hoverEl.classList.remove('rv-hover'); hoverEl = null; } }

  var selTimer;
  function onSelectionChange() {
    clearTimeout(selTimer);
    var doc = state.fdoc; if (!doc) return;
    var sel = doc.getSelection();
    if (!state.pinMode && sel && sel.rangeCount && !sel.isCollapsed && sel.toString().trim()) {
      state.lastRange = sel.getRangeAt(0).cloneRange();
      el.btnComment.hidden = false;
    } else {
      // retraso: al tocar el botón en el celular la selección puede colapsar antes del clic
      selTimer = setTimeout(function () { el.btnComment.hidden = true; state.lastRange = null; }, 400);
    }
  }

  // ---------------- crear y editar ----------------
  function editor(title, quote, text) {
    return new Promise(function (resolve) {
      $('editorTitle').textContent = title;
      $('editorQuote').textContent = quote;
      var ta = $('editorText');
      ta.value = text || '';
      el.editor.returnValue = '';
      el.editor.onclose = function () { resolve(el.editor.returnValue === 'ok' ? ta.value.trim() : null); };
      el.editor.showModal();
      setTimeout(function () { ta.focus(); }, 50);
    });
  }

  function commentSelection() {
    var r = state.lastRange;
    if (!r || !state.fdoc || !r.toString().trim()) { toast('Primero selecciona texto en el documento.'); return; }
    var d = A.describeRange(r);
    var src = state.md ? MD.sourceForRange(state.md, r) : null;
    if (!state.md) { var tex = MD.texWithMath(r); if (tex) src = { fuente: tex }; }
    el.btnComment.hidden = true;
    editor('Comentar texto', '“' + A.squash(d.texto) + '”').then(function (text) {
      if (text === null) return;
      var c = {
        id: R.newId(), tipo: 'texto', texto: d.texto, selector: d.selector, anclaje: d.anclaje,
        contexto: d.contexto, comentario: text, creado: new Date().toISOString()
      };
      if (src) { c.fuente = src.fuente; if (src.lineas) c.lineas = src.lineas; }
      var range = A.findRange(state.fdoc, c);
      c._marks = range ? A.highlight(range, c.id) : [];
      c._ok = c._marks.length > 0;
      try { state.fdoc.getSelection().removeAllRanges(); } catch (e) { /* nada */ }
      state.lastRange = null;
      state.comments.push(c);
      persist(); numberMarks(); renderList();
      selectComment(c.id, {});
      toast('Comentario guardado');
    });
  }

  function addPin(target, x, y) {
    var d = A.describePin(target, x, y);
    var isMath = MD.mathOf(target) === target;
    var src = state.md ? MD.sourceForElement(state.md, target)
      : (isMath ? { fuente: target.getAttribute('data-src') || '' } : null);
    if (isMath) d.elemento = d.elemento.replace(/^<[\w-]+>/, '<ecuación>');
    editor(isMath ? 'Comentar ecuación' : 'Comentar elemento', d.elemento).then(function (text) {
      if (text === null) return;
      var c = {
        id: R.newId(), tipo: 'pin', elemento: d.elemento, selector: d.selector, anclaje: d.anclaje,
        contexto: d.contexto, comentario: text, creado: new Date().toISOString()
      };
      if (src) { c.fuente = src.fuente; if (src.lineas) c.lineas = src.lineas; }
      c._el = A.query(state.fdoc, c.selector) || target;
      c._ok = true;
      makePin(c);
      state.comments.push(c);
      persist(); numberMarks(); positionPins(); renderList();
      selectComment(c.id, {});
      toast('Pin guardado');
    });
  }

  function editComment(id) {
    var c = byId(id); if (!c) return;
    editor('Editar comentario', c.tipo === 'texto' ? '“' + A.squash(c.texto) + '”' : c.elemento, c.comentario)
      .then(function (text) {
        if (text === null) return;
        c.comentario = text; c.editado = new Date().toISOString();
        persist(); renderList(); selectComment(id, {});
      });
  }

  function deleteComment(id) {
    var i = state.comments.findIndex(function (c) { return c.id === id; });
    if (i < 0 || !confirm('¿Borrar el comentario ' + (i + 1) + '?')) return;
    state.comments.splice(i, 1);
    persist(); reloadKeepingScroll();
  }

  // ---------------- lista lateral ----------------
  function renderList() {
    var n = state.comments.length;
    el.count.textContent = String(n);
    el.panelEmpty.hidden = n > 0;
    el.list.textContent = '';
    state.comments.forEach(function (c, i) {
      var li = document.createElement('li');
      li.className = 'card' + (c.id === state.activeId ? ' active' : '') + (c._ok === false ? ' lost' : '');
      li.dataset.id = c.id;
      var head = document.createElement('div'); head.className = 'card-head';
      var num = document.createElement('span'); num.className = 'num ' + c.tipo; num.textContent = String(i + 1);
      var kind = document.createElement('span'); kind.className = 'kind'; kind.textContent = c.tipo === 'texto' ? 'Texto' : 'Pin';
      head.appendChild(num); head.appendChild(kind);
      if (c._ok === false) {
        var w = document.createElement('span'); w.className = 'warn'; w.textContent = '⚠ no ubicado';
        w.title = 'No se encontró este punto en el documento actual';
        head.appendChild(w);
      }
      var q = document.createElement('blockquote');
      q.textContent = c.tipo === 'texto' ? A.squash(c.texto) : c.elemento;
      var p = document.createElement('p'); p.className = 'text';
      p.textContent = c.comentario || '(sin texto)';
      if (!c.comentario) p.classList.add('muted');
      var acts = document.createElement('div'); acts.className = 'card-actions';
      [['go', 'Ir'], ['edit', 'Editar'], ['del', 'Borrar']].forEach(function (b) {
        var bt = document.createElement('button');
        bt.className = 'btn small' + (b[0] === 'del' ? ' danger' : '');
        bt.dataset.act = b[0]; bt.textContent = b[1];
        acts.appendChild(bt);
      });
      li.appendChild(head); li.appendChild(q);
      if (c.fuente) {
        var src = document.createElement('pre'); src.className = 'src';
        src.title = 'Markdown fuente' + (c.lineas ? ' (línea ' + c.lineas.desde + (c.lineas.hasta !== c.lineas.desde ? '–' + c.lineas.hasta : '') + ')' : '');
        src.textContent = c.fuente.length > 300 ? c.fuente.slice(0, 300) + '…' : c.fuente;
        li.appendChild(src);
      }
      li.appendChild(p); li.appendChild(acts);
      el.list.appendChild(li);
    });
  }

  function selectComment(id, opts) {
    opts = opts || {};
    state.activeId = id;
    var c = byId(id);
    Array.prototype.forEach.call(el.list.children, function (li) { li.classList.toggle('active', li.dataset.id === id); });
    if (state.fdoc) {
      Array.prototype.forEach.call(state.fdoc.querySelectorAll('.rv-active'), function (n) { n.classList.remove('rv-active'); });
      if (c && c._marks) c._marks.forEach(function (m) { m.classList.add('rv-active'); });
      if (c && c._pin) c._pin.classList.add('rv-active');
    }
    if (opts.openPanel) showPanel(true);
    var li = el.list.querySelector('[data-id="' + id + '"]');
    if (li) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (opts.scroll && c) {
      var target = (c._marks && c._marks[0]) || c._el;
      if (!target) { toast('Este comentario no se ubicó en el documento.'); return; }
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      var flash = c._pin || target;
      flash.classList.remove('rv-flash'); void flash.offsetWidth; flash.classList.add('rv-flash');
      if (isMobile()) showPanel(false);
    }
  }

  el.list.addEventListener('click', function (e) {
    var li = e.target.closest('li.card'); if (!li) return;
    var id = li.dataset.id, act = e.target.dataset && e.target.dataset.act;
    if (act === 'edit') editComment(id);
    else if (act === 'del') deleteComment(id);
    else selectComment(id, { scroll: true });
  });

  function showPanel(show) {
    if (isMobile()) document.body.classList.toggle('panel-open', show);
    else document.body.classList.toggle('panel-hidden', !show);
  }

  // ---------------- modo pin ----------------
  function setPinMode(on) {
    state.pinMode = on;
    el.btnPin.setAttribute('aria-pressed', String(on));
    el.btnPin.classList.toggle('on', on);
    el.pinHint.hidden = !on;
    if (on) { el.btnComment.hidden = true; if (isMobile()) showPanel(false); }
    applyPinModeClass();
  }
  function applyPinModeClass() {
    if (state.fdoc) state.fdoc.documentElement.classList.toggle('rv-pinmode', state.pinMode);
    if (!state.pinMode) onFrameHoverOut();
  }

  // ---------------- exportar / importar / copiar ----------------
  function needDoc() {
    if (!state.doc) { toast('Primero abre un archivo HTML o Markdown.'); return false; }
    return true;
  }

  function exportName() {
    return state.doc.name.replace(/\.(html?|md|markdown|mdown|mkdn?|mdx)$/i, '') + '.revision.json';
  }

  function exportJSON() {
    if (!needDoc()) return;
    var json = JSON.stringify(R.toJSON(state.doc, state.comments), null, 2);
    var name = exportName();
    if (isNative) {
      Native.Filesystem.writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' })
        .then(function (res) { return Native.Share.share({ title: name, dialogTitle: 'Guardar o compartir la revisión', files: [res.uri] }); })
        .then(function () { toast('Revisión exportada'); })
        .catch(function (err) {
          if (err && /cancel/i.test(String(err.message || err))) return;
          toast('No se pudo exportar: ' + (err && err.message || err), 4000);
        });
      return;
    }
    var blob = new Blob([json], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    toast('Descargado ' + name);
  }

  function importJSON(file) {
    if (!file) return;
    readFile(file).then(function (text) {
      var data;
      try { data = R.fromJSON(text); } catch (err) { toast(err.message, 4000); return; }
      if (!state.doc) {
        R.saveReview(data.archivo, { archivo: data.archivo, hash: data.hash, comments: data.comments });
        toast('Revisión de "' + data.archivo + '" importada. Ahora abre ese archivo.', 4500);
        return;
      }
      if (data.archivo && data.archivo !== state.doc.name &&
          !confirm('La revisión es de "' + data.archivo + '" y tienes abierto "' + state.doc.name + '". ¿Aplicarla igual?')) return;
      if (state.comments.length &&
          !confirm('Se reemplazarán los ' + state.comments.length + ' comentarios actuales por los ' + data.comments.length + ' importados. ¿Continuar?')) return;
      state.comments = data.comments;
      persist();
      el.frame.onload = function () {
        setupFrame(0);
        var lost = state.comments.filter(function (c) { return !c._ok; }).length;
        toast(data.comments.length + ' comentarios importados' + (lost ? ' (' + lost + ' sin ubicar)' : ''), 3500);
      };
      el.frame.srcdoc = frameHTML();
    }).catch(function () { toast('No se pudo leer el archivo.'); });
  }

  function copyForAI() {
    if (!needDoc()) return;
    if (!state.comments.length) { toast('Aún no hay comentarios para copiar.'); return; }
    var md = R.toMarkdown(state.doc, state.comments);
    var done = function () { toast('Copiado. Pégalo en Claude u otra IA.', 3000); };
    var manual = function () { $('copyText').value = md; $('copyDialog').showModal(); $('copyText').select(); };
    if (isNative) { Native.Clipboard.write({ string: md }).then(done, manual); return; }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(md).then(done, function () { legacyCopy(md) ? done() : manual(); });
    } else if (legacyCopy(md)) done(); else manual();
  }

  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  function clearAll() {
    if (!state.doc || !state.comments.length) return;
    if (!confirm('¿Borrar los ' + state.comments.length + ' comentarios de este archivo?')) return;
    state.comments = [];
    persist(); reloadKeepingScroll();
  }

  // ---------------- eventos ----------------
  function pickFile() { $('fileInput').value = ''; $('fileInput').click(); }
  $('btnOpen').onclick = pickFile;
  $('btnOpen2').onclick = pickFile;
  $('fileInput').onchange = function (e) { openFile(e.target.files[0]); };
  $('btnSample').onclick = function () { openDoc(window.RV_SAMPLE); };
  $('btnSampleMd').onclick = function () { openDoc(window.RV_SAMPLE_MD); };
  $('btnImport').onclick = function () { $('jsonInput').value = ''; $('jsonInput').click(); };
  $('jsonInput').onchange = function (e) { importJSON(e.target.files[0]); };
  $('btnExport').onclick = exportJSON;
  $('btnCopy').onclick = copyForAI;
  $('btnClear').onclick = clearAll;
  $('btnPin').onclick = function () {
    if (!needDoc()) return;
    setPinMode(!state.pinMode);
  };
  $('btnPanel').onclick = function () {
    if (isMobile()) showPanel(!document.body.classList.contains('panel-open'));
    else showPanel(document.body.classList.contains('panel-hidden'));
  };
  $('btnClosePanel').onclick = function () { showPanel(false); };
  // mousedown evita que el clic quite la selección antes de leerla (PC)
  el.btnComment.addEventListener('mousedown', function (e) { e.preventDefault(); });
  el.btnComment.onclick = commentSelection;
  $('editorText').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { el.editor.returnValue = 'ok'; el.editor.close('ok'); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && state.pinMode) setPinMode(false); });

  // arrastrar y soltar un .html o .md (PC)
  document.addEventListener('dragover', function (e) { e.preventDefault(); });
  document.addEventListener('drop', function (e) {
    e.preventDefault();
    var f = e.dataTransfer && e.dataTransfer.files[0];
    if (!f) return;
    if (/\.json$/i.test(f.name)) importJSON(f); else openFile(f);
  });

  // PWA instalada: abrir archivos .html o .md desde el sistema (file_handlers)
  if ('launchQueue' in window) {
    window.launchQueue.setConsumer(function (params) {
      if (params.files && params.files.length) params.files[0].getFile().then(openFile);
    });
  }

  // ---------------- inicio ----------------
  renderList();
  var last = R.loadLastDoc();
  if (last && last.html) openDoc(last);
  else if (last && last.name) toast('Vuelve a abrir "' + last.name + '" para seguir con su revisión.', 4000);

  if ('serviceWorker' in navigator && !isNative && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }

  // acceso para pruebas
  window.RevisorHTML = { state: state, openDoc: openDoc, toMarkdown: function () { return R.toMarkdown(state.doc, state.comments); } };
})();
