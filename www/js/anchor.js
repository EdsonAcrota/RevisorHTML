/* Anclaje de marcas dentro del documento revisado: selectores CSS,
   desplazamientos de texto, resaltados y pines. Sin dependencias. */
(function (global) {
  'use strict';

  var OWN = /^RV-/; // etiquetas propias (rv-mark, rv-layer, rv-pin)

  function isOwn(el) { return el && el.nodeType === 1 && OWN.test(el.tagName); }

  function cssEscape(s) {
    if (global.CSS && CSS.escape) return CSS.escape(s);
    return String(s).replace(/[^a-zA-Z0-9_-]/g, function (c) { return '\\' + c; });
  }

  /** Primer elemento propio del documento (no rv-*) que contiene al nodo. */
  function realElement(node) {
    var el = node && node.nodeType === 1 ? node : node && node.parentElement;
    while (el && isOwn(el)) el = el.parentElement;
    return el;
  }

  /** Selector CSS estable: id único o cadena de :nth-of-type desde body. */
  function cssPath(el) {
    var doc = el.ownerDocument;
    var parts = [];
    while (el && el.nodeType === 1 && el !== doc.documentElement) {
      if (el === doc.body) { parts.unshift('body'); break; }
      if (el.id) {
        var sel = '#' + cssEscape(el.id);
        try { if (doc.querySelectorAll(sel).length === 1) { parts.unshift(sel); break; } } catch (e) { /* id raro */ }
      }
      var tag = el.tagName.toLowerCase();
      var n = 1, sib = el;
      while ((sib = sib.previousElementSibling)) if (sib.tagName === el.tagName) n++;
      parts.unshift(tag + ':nth-of-type(' + n + ')');
      el = el.parentElement;
    }
    return parts.join(' > ');
  }

  function query(doc, selector) {
    try { return doc.querySelector(selector); } catch (e) { return null; }
  }

  function textNodes(root) {
    var out = [];
    var w = root.ownerDocument.createTreeWalker(root, 4 /* SHOW_TEXT */, null);
    var n;
    while ((n = w.nextNode())) out.push(n);
    return out;
  }

  /** Desplazamiento (en caracteres de textContent) de un punto del DOM dentro de root. */
  function offsetOf(root, node, offset) {
    if (node.nodeType !== 3) {
      // punto entre hijos: buscar el primer texto a partir de ese hijo
      var child = node.childNodes[offset];
      var total = 0, nodes = textNodes(root);
      for (var i = 0; i < nodes.length; i++) {
        if (child && (child === nodes[i] || child.contains(nodes[i]) ||
            (child.compareDocumentPosition(nodes[i]) & 4 /* FOLLOWING */))) return total;
        if (!child && !node.contains(nodes[i]) && (node.compareDocumentPosition(nodes[i]) & 4)) return total;
        total += nodes[i].data.length;
      }
      return total;
    }
    var sum = 0, list = textNodes(root);
    for (var j = 0; j < list.length; j++) {
      if (list[j] === node) return sum + offset;
      sum += list[j].data.length;
    }
    return sum;
  }

  /** Crea un Range a partir de desplazamientos de texto dentro de root. */
  function rangeFromOffsets(root, start, end) {
    var doc = root.ownerDocument, r = doc.createRange();
    var nodes = textNodes(root), pos = 0, startSet = false;
    for (var i = 0; i < nodes.length; i++) {
      var len = nodes[i].data.length;
      if (!startSet && start <= pos + len) { r.setStart(nodes[i], start - pos); startSet = true; }
      if (startSet && end <= pos + len) { r.setEnd(nodes[i], end - pos); return r; }
      pos += len;
    }
    return null;
  }

  function squash(s) { return String(s).replace(/\s+/g, ' ').trim(); }

  /** Describe una selección de texto para guardarla. */
  function describeRange(range) {
    var doc = range.startContainer.ownerDocument;
    var container = realElement(range.commonAncestorContainer) || doc.body;
    if (!doc.body.contains(container)) container = doc.body;
    var start = offsetOf(container, range.startContainer, range.startOffset);
    var end = offsetOf(container, range.endContainer, range.endOffset);
    var text = range.toString();
    var bodyText = doc.body.textContent;
    var bStart = offsetOf(doc.body, range.startContainer, range.startOffset);
    var bEnd = bStart + text.length;
    return {
      selector: cssPath(container),
      texto: text,
      anclaje: { inicio: start, fin: end, inicioBody: bStart },
      contexto: {
        antes: squash(bodyText.slice(Math.max(0, bStart - 80), bStart)).slice(-60).replace(/^\S*\s/, ''),
        despues: squash(bodyText.slice(bEnd, bEnd + 80)).slice(0, 60).replace(/\s\S*$/, '')
      }
    };
  }

  /** Recupera el Range de un comentario de texto. Devuelve null si no se encuentra. */
  function findRange(doc, c) {
    var a = c.anclaje || {};
    var el = query(doc, c.selector);
    if (el) {
      var t = el.textContent;
      if (t.slice(a.inicio, a.fin) === c.texto) return rangeFromOffsets(el, a.inicio, a.fin);
      var k = t.indexOf(c.texto);
      if (k >= 0) return rangeFromOffsets(el, k, k + c.texto.length);
    }
    // búsqueda en todo el documento: la aparición más cercana a la posición original
    var body = doc.body.textContent, best = -1, idx = body.indexOf(c.texto);
    var target = a.inicioBody || 0;
    while (idx >= 0) {
      if (best < 0 || Math.abs(idx - target) < Math.abs(best - target)) best = idx;
      idx = body.indexOf(c.texto, idx + 1);
    }
    if (best >= 0 && c.texto) return rangeFromOffsets(doc.body, best, best + c.texto.length);
    return null;
  }

  /** Envuelve el texto del Range en <rv-mark>. Devuelve los elementos creados. */
  function highlight(range, id) {
    var doc = range.startContainer.ownerDocument;
    var root = range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentNode : range.commonAncestorContainer;
    var nodes = range.commonAncestorContainer.nodeType === 3 ? [range.commonAncestorContainer] : textNodes(root);
    var marks = [];
    nodes.forEach(function (n) {
      if (!range.intersectsNode(n)) return;
      var p = n.parentElement;
      if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA|TITLE)$/.test(p.tagName)) return;
      var s = n === range.startContainer ? range.startOffset : 0;
      var e = n === range.endContainer ? range.endOffset : n.data.length;
      if (e <= s) return;
      if (!n.data.slice(s, e).trim() && nodes.length > 1) return;
      var target = n;
      if (e < target.data.length) target.splitText(e);
      if (s > 0) target = target.splitText(s);
      var m = doc.createElement('rv-mark');
      m.setAttribute('data-rv', id);
      target.parentNode.insertBefore(m, target);
      m.appendChild(target);
      marks.push(m);
    });
    return marks;
  }

  /** Resumen legible de un elemento: <h2> "Título…" */
  function summarize(el) {
    var tag = el.tagName.toLowerCase();
    var txt = squash(el.textContent || '');
    if (!txt && el.getAttribute) txt = el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('src') || '';
    if (txt.length > 80) txt = txt.slice(0, 77) + '…';
    return '<' + tag + '>' + (txt ? ' "' + txt + '"' : '');
  }

  /** Describe el punto donde se colocó un pin. */
  function describePin(el, clientX, clientY) {
    var r = el.getBoundingClientRect();
    var x = r.width ? (clientX - r.left) / r.width : 0;
    var y = r.height ? (clientY - r.top) / r.height : 0;
    var t = squash(el.textContent || '');
    return {
      selector: cssPath(el),
      elemento: summarize(el),
      anclaje: { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) },
      contexto: { antes: '', despues: t.slice(0, 120) }
    };
  }

  global.RVAnchor = {
    isOwn: isOwn, realElement: realElement, cssPath: cssPath, query: query,
    describeRange: describeRange, findRange: findRange, highlight: highlight,
    describePin: describePin, summarize: summarize, squash: squash,
    offsetOf: offsetOf, rangeFromOffsets: rangeFromOffsets
  };
})(window);
