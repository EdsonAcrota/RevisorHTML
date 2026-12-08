/* Archivos Markdown: los convierte en una página HTML (con ecuaciones LaTeX y
   código resaltado) y recupera el Markdown fuente de lo que se comenta.
   Usa marked, KaTeX y highlight.js guardados en www/vendor (funciona sin internet). */
(function (global) {
  'use strict';

  var MD_NAME = /\.(md|markdown|mdown|mkdn?|mdx)$/i;

  function isMarkdownName(name) { return MD_NAME.test(String(name || '')); }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function squash(s) { return String(s).replace(/\s+/g, ' ').trim(); }

  // ---------------- ecuaciones ----------------
  var mathCount = 0;

  function renderMath(raw, tex, display, block) {
    var html;
    try {
      html = global.katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html', strict: 'ignore' });
    } catch (e) {
      html = '<code class="rv-math-error">' + esc(raw) + '</code>';
    }
    var tag = block ? 'div' : 'span';
    mathCount++;
    return '<' + tag + ' class="rv-math' + (display ? ' rv-math-display' : '') + '" id="ecuacion-' + mathCount +
      '" data-src="' + esc(raw) + '">' + html + '</' + tag + '>';
  }

  var blockMath = {
    name: 'rvBlockMath',
    level: 'block',
    start: function (src) { var m = src.match(/^ {0,3}(\$\$|\\\[)/m); return m ? m.index : undefined; },
    tokenizer: function (src) {
      var m = /^ {0,3}\$\$([\s\S]+?)\$\$[ \t]*(?:\n+|$)/.exec(src) || /^ {0,3}\\\[([\s\S]+?)\\\][ \t]*(?:\n+|$)/.exec(src);
      if (m) return { type: 'rvBlockMath', raw: m[0], src: m[0].trim(), text: m[1].trim() };
    },
    renderer: function (t) { return renderMath(t.src, t.text, true, true); }
  };

  var inlineMath = {
    name: 'rvInlineMath',
    level: 'inline',
    start: function (src) { var m = src.match(/\$|\\[([]/); return m ? m.index : undefined; },
    tokenizer: function (src) {
      var m;
      if ((m = /^\$\$([\s\S]+?)\$\$/.exec(src))) return { type: 'rvInlineMath', raw: m[0], text: m[1].trim(), display: true };
      if ((m = /^\\\[([\s\S]+?)\\\]/.exec(src))) return { type: 'rvInlineMath', raw: m[0], text: m[1].trim(), display: true };
      if ((m = /^\\\(([\s\S]+?)\\\)/.exec(src))) return { type: 'rvInlineMath', raw: m[0], text: m[1].trim(), display: false };
      // $...$: sin espacio junto a los $ y sin un número justo después (evita "$5 y $10")
      if ((m = /^\$(?![\s$])((?:\\.|[^\\\n$])+?)(?<!\s)\$(?!\d)/.exec(src))) return { type: 'rvInlineMath', raw: m[0], text: m[1], display: false };
    },
    renderer: function (t) { return renderMath(t.raw, t.text, t.display, false); }
  };

  // ---------------- encabezados y código ----------------
  function makeSlugger() {
    var seen = {};
    return function (text) {
      var base = String(text).toLowerCase().trim()
        .replace(/<[^>]*>/g, '')
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s/g, '-') || 'seccion';
      var id = base, n = seen[base] || 0;
      if (n) id = base + '-' + n;
      seen[base] = n + 1;
      return id;
    };
  }

  function makeParser(slug) {
    var md = new global.marked.Marked({ gfm: true });
    md.use({
      extensions: [blockMath, inlineMath],
      renderer: {
        heading: function (t) {
          var inner = this.parser.parseInline(t.tokens);
          return '<h' + t.depth + ' id="' + esc(slug(t.text)) + '">' + inner + '</h' + t.depth + '>\n';
        },
        code: function (t) {
          var lang = ((t.lang || '').match(/^\S*/) || [''])[0].toLowerCase();
          if (lang === 'math') return renderMath(t.raw.trim(), t.text, true, true);
          var H = global.hljs, body;
          if (H && lang && H.getLanguage(lang)) {
            try { body = H.highlight(t.text, { language: lang, ignoreIllegals: true }).value; } catch (e) { body = null; }
          }
          if (body == null) body = esc(t.text);
          return '<pre><code class="hljs' + (lang ? ' language-' + esc(lang) : '') + '">' + body + '</code></pre>\n';
        }
      }
    });
    return md;
  }

  /**
   * Convierte el Markdown en un documento HTML completo.
   * Cada bloque de primer nivel va en <div data-md="i"> para saber de qué parte del fuente viene.
   * Devuelve { html, source, blocks: [{ inicio, fin }] } (posiciones en source).
   */
  function render(source, name) {
    source = String(source || '').replace(/\r\n?/g, '\n');
    mathCount = 0;
    var md = makeParser(makeSlugger());
    var tokens = md.lexer(source);
    var blocks = [], parts = [], pos = 0;
    tokens.forEach(function (t) {
      var raw = t.raw || '';
      var at = source.indexOf(raw, pos);
      if (at < 0) at = pos;
      pos = at + raw.length;
      if (t.type === 'space' || t.type === 'def') return;
      var list = [t]; list.links = tokens.links;
      var i = blocks.length;
      blocks.push({ inicio: at, fin: at + raw.replace(/\s+$/, '').length });
      parts.push('<div class="md-block" data-md="' + i + '">' + md.parser(list) + '</div>');
    });
    var html = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>' + esc(name || 'Markdown') + '</title>' +
      '<link rel="stylesheet" href="vendor/katex/katex.min.css">' +
      '<link rel="stylesheet" href="vendor/hljs/github.min.css">' +
      '<link rel="stylesheet" href="css/markdown.css">' +
      '</head><body class="markdown-body">\n' + parts.join('\n') + '\n</body></html>';
    return { html: html, source: source, blocks: blocks };
  }

  // ---------------- del documento al fuente ----------------
  function lineOf(source, offset) {
    var n = 1;
    for (var i = 0; i < offset && i < source.length; i++) if (source.charCodeAt(i) === 10) n++;
    return n;
  }

  function lines(source, a, b) {
    var end = b;
    while (end > a && /\s/.test(source.charAt(end - 1))) end--;
    return { desde: lineOf(source, a), hasta: lineOf(source, Math.max(a, end - 1)) };
  }

  var LIMIT = 2000;
  function cut(s) { return s.length > LIMIT ? s.slice(0, LIMIT) + '\n…' : s; }

  function blockIndex(node) {
    var el = node && (node.nodeType === 1 ? node : node.parentElement);
    var b = el && el.closest && el.closest('[data-md]');
    return b ? Number(b.getAttribute('data-md')) : -1;
  }

  /** Partes de un rango: texto visible y ecuaciones (con su LaTeX original). */
  function segments(range) {
    var segs = [];
    function add(kind, val) {
      var last = segs[segs.length - 1];
      if (kind === 'text' && last && last.text != null) last.text += val;
      else segs.push(kind === 'text' ? { text: val } : { math: val });
    }
    (function walk(node) {
      for (var n = node.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) add('text', n.data);
        else if (n.nodeType === 1) {
          if (/^RV-(LAYER|PIN)$/.test(n.tagName)) continue;
          if (n.classList && n.classList.contains('rv-math')) add('math', n.getAttribute('data-src') || '');
          else walk(n);
        }
      }
    })(range.cloneContents());
    return segs.filter(function (s) { return s.math || (s.text && s.text.trim()); });
  }

  /** Busca en raw el tramo que corresponde a los segmentos. Devuelve [inicio, fin] o null. */
  function locate(raw, segs) {
    if (!segs.length) return null;
    var first = segs[0], last = segs[segs.length - 1];
    var s = -1, key;
    if (first.math) { s = raw.indexOf(first.math); }
    else {
      var t = first.text.replace(/^\s+/, '');
      for (var L = Math.min(40, t.length); L >= 2 && s < 0; L--) s = raw.indexOf(t.slice(0, L));
      if (s < 0 && t.length === 1) s = raw.indexOf(t);
    }
    if (s < 0) return null;
    var visible = segs.reduce(function (n, x) { return n + (x.math ? 1 : squash(x.text).length); }, 0);
    var minEnd = s + Math.floor(visible * 0.6);
    var e = -1;
    if (last.math) {
      key = last.math;
      e = raw.indexOf(key, s);
      while (e >= 0 && e + key.length < minEnd) e = raw.indexOf(key, e + 1);
      if (e >= 0) e += key.length;
    } else {
      var u = last.text.replace(/\s+$/, '');
      for (var K = Math.min(40, u.length); K >= 1 && e < 0; K--) {
        key = u.slice(u.length - K);
        var k = raw.indexOf(key, s);
        while (k >= 0 && k + key.length < minEnd) k = raw.indexOf(key, k + 1);
        if (k >= 0) e = k + key.length;
      }
    }
    if (e < 0 || e <= s) return null;
    // incluir marcas que envuelven el fragmento: **negrita**, `código`, ~~tachado~~
    while (s > 0 && e < raw.length && raw.charAt(s - 1) === raw.charAt(e) && /[*_~`]/.test(raw.charAt(e))) { s--; e++; }
    return [s, e];
  }

  /**
   * Markdown fuente de un rango del documento renderizado.
   * Devuelve { fuente, lineas: { desde, hasta } } o null si no viene del Markdown.
   */
  function sourceForRange(model, range) {
    var b1 = blockIndex(range.startContainer), b2 = blockIndex(range.endContainer);
    if (b1 < 0 && b2 < 0) {
      // rango que abarca bloques completos (por ejemplo, el body)
      var root = range.commonAncestorContainer;
      var inside = root.querySelectorAll ? root.querySelectorAll('[data-md]') : [];
      if (!inside.length) return null;
      b1 = Number(inside[0].getAttribute('data-md'));
      b2 = Number(inside[inside.length - 1].getAttribute('data-md'));
    }
    if (b1 < 0) b1 = b2;
    if (b2 < 0) b2 = b1;
    var A = model.blocks[Math.min(b1, b2)], B = model.blocks[Math.max(b1, b2)];
    if (!A || !B) return null;
    var raw = model.source.slice(A.inicio, B.fin);
    var hit = locate(raw, segments(range));
    var a = A.inicio + (hit ? hit[0] : 0), b = A.inicio + (hit ? hit[1] : raw.length);
    return { fuente: cut(model.source.slice(a, b)), lineas: lines(model.source, a, b) };
  }

  /** Ecuación que contiene al nodo (o null). */
  function mathOf(node) {
    var el = node && (node.nodeType === 1 ? node : node.parentElement);
    return el && el.closest ? el.closest('.rv-math') : null;
  }

  /** Markdown fuente de un elemento (para pines). */
  function sourceForElement(model, el) {
    var m = mathOf(el);
    if (m) {
      var tex = m.getAttribute('data-src') || '';
      var i = blockIndex(m), blk = model.blocks[i];
      var at = blk ? model.source.indexOf(tex, blk.inicio) : -1;
      if (at < 0 || (blk && at > blk.fin)) at = blk ? blk.inicio : 0;
      return { fuente: tex, lineas: lines(model.source, at, at + tex.length) };
    }
    var r = el.ownerDocument.createRange();
    r.selectNodeContents(el);
    return sourceForRange(model, r);
  }

  global.RVMarkdown = {
    isMarkdownName: isMarkdownName, render: render, mathOf: mathOf,
    sourceForRange: sourceForRange, sourceForElement: sourceForElement,
    locate: locate
  };
})(typeof window !== 'undefined' ? window : globalThis);
