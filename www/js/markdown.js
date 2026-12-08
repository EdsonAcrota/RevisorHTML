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
      if ((m = /^\$(?![\s$])((?:\\.|[^\\\n$]|\n(?![ \t]*\n))+?)(?<!\s)\$(?!\d)/.exec(src))) return { type: 'rvInlineMath', raw: m[0], text: m[1], display: false };
    },
    renderer: function (t) { return renderMath(t.raw, t.text, t.display, false); }
  };

  // ---------------- extensiones estilo Pandoc / Quarto ----------------
  /** Atributos {#id .clase clave=valor} o una palabra suelta (clase). */
  function parseAttrs(str) {
    var a = { id: '', classes: [], kv: {} };
    str = String(str || '').trim().replace(/^\{|\}$/g, '').trim();
    var re = /([#.])([^\s#.=]+)|([\w-]+)=("[^"]*"|'[^']*'|\S+)|(\S+)/g, m;
    while ((m = re.exec(str))) {
      if (m[1] === '#') a.id = m[2];
      else if (m[1] === '.') a.classes.push(m[2]);
      else if (m[3]) a.kv[m[3]] = m[4].replace(/^["']|["']$/g, '');
      else if (m[5] && m[5] !== '-') a.classes.push(m[5]);
    }
    return a;
  }

  function looksLikeAttrs(s) { return /^\s*(?:[#.][^\s]|[\w-]+=|-\s*$)/.test(s); }

  function attrsHtml(a, extra) {
    var cls = (extra ? [extra] : []).concat(a.classes);
    var out = '';
    if (a.id) out += ' id="' + esc(a.id) + '"';
    if (cls.length) out += ' class="' + esc(cls.join(' ')) + '"';
    var style = [];
    if (a.kv.width) style.push('width:' + (/^\d+(\.\d+)?$/.test(a.kv.width) ? a.kv.width + 'px' : a.kv.width));
    if (a.kv.height) style.push('height:' + (/^\d+(\.\d+)?$/.test(a.kv.height) ? a.kv.height + 'px' : a.kv.height));
    if (style.length) out += ' style="' + esc(style.join(';')) + '"';
    return out;
  }

  // ::: {.clase} ... :::   (se pueden anidar)
  var fencedDiv = {
    name: 'rvDiv',
    level: 'block',
    start: function (src) { var m = src.match(/^ {0,3}:{3,}/m); return m ? m.index : undefined; },
    tokenizer: function (src) {
      var open = /^ {0,3}(:{3,})[ \t]*(\{[^}\n]*\}|[^\s{}:][^\n{}:]*?)[ \t]*:*[ \t]*(?:\n|$)/.exec(src);
      if (!open) return;
      var lines = src.slice(open[0].length).split('\n'), depth = 1, inner = [], used = open[0].length, i;
      for (i = 0; i < lines.length; i++) {
        var l = lines[i];
        used += l.length + (i < lines.length - 1 ? 1 : 0);
        if (/^ {0,3}:{3,}[ \t]*$/.test(l)) { if (--depth === 0) break; }
        else if (/^ {0,3}:{3,}[ \t]*\S/.test(l)) depth++;
        inner.push(l);
      }
      var raw = src.slice(0, used);
      var m = /^\n*/.exec(src.slice(used));
      raw += m[0];
      var token = { type: 'rvDiv', raw: raw, attrs: parseAttrs(open[2]), tokens: [] };
      this.lexer.blockTokens(inner.join('\n'), token.tokens);
      return token;
    },
    renderer: function (t) { return '<div' + attrsHtml(t.attrs, 'md-div') + '>\n' + this.parser.parse(t.tokens) + '</div>\n'; }
  };

  // ": Leyenda" de una tabla
  var caption = {
    name: 'rvCaption',
    level: 'block',
    start: function (src) { var m = src.match(/^ {0,3}:[ \t]/m); return m ? m.index : undefined; },
    tokenizer: function (src) {
      var m = /^ {0,3}:[ \t]+([^\n]+(?:\n(?![ \t]*\n)(?! {0,3}[|:#>`-])[^\n]+)*)(?:\n+|$)/.exec(src);
      if (!m) return;
      return { type: 'rvCaption', raw: m[0], tokens: this.lexer.inlineTokens(m[1].trim()) };
    },
    renderer: function (t) { return '<p class="md-caption">' + this.parser.parseInline(t.tokens) + '</p>\n'; }
  };

  // órdenes de LaTeX que en HTML no muestran nada (\newpage, \clearpage…)
  var rawTex = {
    name: 'rvRawTex',
    level: 'block',
    start: function (src) { var m = src.match(/^ {0,3}\\(?:newpage|clearpage|pagebreak|tableofcontents|noindent|vspace|vfill|bigskip|medskip|smallskip)/m); return m ? m.index : undefined; },
    tokenizer: function (src) {
      var m = /^ {0,3}\\(?:newpage|clearpage|pagebreak|tableofcontents|noindent|vfill|bigskip|medskip|smallskip|vspace\*?\{[^}\n]*\})[ \t]*(?:\n+|$)/.exec(src);
      if (m) return { type: 'rvRawTex', raw: m[0] };
    },
    renderer: function () { return ''; }
  };

  /** Atributos en imágenes ![..](..){.clase width=50%} y figuras con leyenda. */
  function postProcess(html) {
    html = html.replace(/(<img\b[^>]*?)(\s*\/?)>\{([^{}\n]*)\}/g, function (all, img, slash, attrs) {
      if (!looksLikeAttrs(attrs)) return all;
      return img + attrsHtml(parseAttrs(attrs)) + slash + '>';
    });
    // párrafo con solo una imagen = figura con su texto alternativo como leyenda
    return html.replace(/^<p>(<img\b[^>]*\balt="([^"]+)"[^>]*>)<\/p>\n?$/, '<figure>$1<figcaption>$2</figcaption></figure>\n');
  }

  // ---------------- cabecera YAML ----------------
  function unquote(v) {
    v = v.trim();
    if (/^".*"$/s.test(v)) {
      return v.slice(1, -1).replace(/[ \t]*\n[ \t]*\n[ \t]*/g, '\u0000').replace(/\s*\n\s*/g, ' ')
        .replace(/\\"/g, '"').replace(/\u0000/g, '\n');
    }
    if (/^'.*'$/s.test(v)) return v.slice(1, -1).replace(/''/g, "'").replace(/\s*\n\s*/g, ' ');
    return v;
  }

  /** Lee el YAML simple de la cabecera: clave: valor, textos entre comillas, | y listas. */
  function parseYaml(text) {
    var out = {}, lines = text.split('\n'), i = 0;
    while (i < lines.length) {
      var m = /^([A-Za-z_][\w-]*)[ \t]*:[ \t]*(.*)$/.exec(lines[i]);
      i++;
      if (!m) continue;
      var key = m[1], v = m[2];
      if (/^[|>][+-]?\s*$/.test(v)) {
        var block = [];
        while (i < lines.length && (/^\s/.test(lines[i]) || lines[i] === '')) block.push(lines[i++].replace(/^\s{1,4}/, ''));
        out[key] = v.charAt(0) === '|' ? block.join('\n').trim() : block.join(' ').replace(/\s+/g, ' ').trim();
      } else if (/^["']/.test(v) && !new RegExp('^' + v.charAt(0) + '[\\s\\S]*' + v.charAt(0) + '\\s*$').test(v.length > 1 ? v : '')) {
        var q = v.charAt(0), acc = [v];
        while (i < lines.length) { var l = lines[i++]; acc.push(l); if (new RegExp('(^|[^\\\\])' + q + '\\s*$').test(l)) break; }
        out[key] = unquote(acc.join('\n'));
      } else if (v === '') {
        var items = [];
        while (i < lines.length && /^\s+(-\s+)?\S/.test(lines[i])) {
          var it = lines[i++].replace(/^\s+(-\s+)?/, '');
          var nm = /^name:\s*(.*)$/.exec(it);
          if (/^- /.test(lines[i - 1].trim()) || !items.length || nm) items.push(unquote(nm ? nm[1] : it));
        }
        out[key] = items.filter(function (x) { return !/^[\w-]+:\s/.test(x); }).join('\n');
      } else out[key] = unquote(v);
    }
    return out;
  }

  function frontMatter(source) {
    var m = /^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(source);
    if (!m) return null;
    var meta = parseYaml(m[1]);
    var end = m[0].length;
    while (source.charAt(end) === '\n') end++;
    return { meta: meta, raw: m[0], end: end };
  }

  function titleBlock(meta, md) {
    function inl(v) {
      return String(v).split('\n').map(function (l) { return md.parseInline(l.trim()); }).join('<br>');
    }
    var h = '';
    if (meta.title) h += '<h1 class="md-title">' + inl(meta.title) + '</h1>';
    if (meta.subtitle) h += '<p class="md-subtitle">' + inl(meta.subtitle) + '</p>';
    if (meta.author) h += '<p class="md-author">' + inl(meta.author) + '</p>';
    if (meta.date) h += '<p class="md-date">' + inl(meta.date) + '</p>';
    if (meta.abstract) h += '<div class="md-abstract"><b>Resumen.</b> ' + inl(meta.abstract) + '</div>';
    return h ? '<header class="md-titulo">' + h + '</header>' : '';
  }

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
      extensions: [blockMath, fencedDiv, caption, rawTex, inlineMath],
      renderer: {
        heading: function (t) {
          var inner = this.parser.parseInline(t.tokens);
          var text = t.text, attrs = null;
          var am = /\s*\{([^{}]*)\}\s*$/.exec(text);
          if (am && looksLikeAttrs(am[1])) {
            attrs = parseAttrs(am[1]);
            text = text.slice(0, am.index);
            inner = inner.replace(/\s*\{[^{}]*\}\s*$/, '');
          }
          attrs = attrs || parseAttrs('');
          if (!attrs.id) attrs.id = slug(text);
          return '<h' + t.depth + attrsHtml(attrs) + '>' + inner + '</h' + t.depth + '>\n';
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
    var fm = frontMatter(source);
    var blocks = [], parts = [], pos = 0, lang = 'es';
    if (fm) {
      var head = titleBlock(fm.meta, md);
      if (head) {
        blocks.push({ inicio: 0, fin: fm.raw.replace(/\s+$/, '').length });
        parts.push('<div class="md-block" data-md="0">' + head + '</div>');
      }
      if (fm.meta.lang) lang = fm.meta.lang;
      pos = fm.end;
    }
    var tokens = md.lexer(source.slice(pos));
    tokens.forEach(function (t) {
      var raw = t.raw || '';
      var at = source.indexOf(raw, pos);
      if (at < 0) at = pos;
      pos = at + raw.length;
      if (t.type === 'space' || t.type === 'def') return;
      var list = [t]; list.links = tokens.links;
      // leyenda ": Tabla…" pegada a la tabla (sin línea en blanco): marked la toma como una fila más
      var extra = '';
      if (t.type === 'table' && t.rows.length) {
        var lastRow = t.rows[t.rows.length - 1];
        var first = lastRow[0] && lastRow[0].text || '';
        if (/^:\s/.test(first) && lastRow.slice(1).every(function (c) { return !c.text.trim(); })) {
          t.rows.pop();
          extra = '<p class="md-caption">' + md.parseInline(first.replace(/^:\s+/, '')) + '</p>\n';
        }
      }
      var i = blocks.length;
      blocks.push({ inicio: at, fin: at + raw.replace(/\s+$/, '').length });
      parts.push('<div class="md-block" data-md="' + i + '">' + postProcess(md.parser(list)) + extra + '</div>');
    });
    var html = '<!DOCTYPE html><html lang="' + esc(lang) + '"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>' + esc(fm && fm.meta.title || name || 'Markdown') + '</title>' +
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
    locate: locate, parseYaml: parseYaml,
    /** Texto del rango con cada ecuación escrita en su LaTeX original (para HTML). null si no hay ecuaciones. */
    texWithMath: function (range) {
      var segs = segments(range);
      if (!segs.some(function (x) { return x.math; })) return null;
      return segs.map(function (x) { return x.math || x.text; }).join('').trim();
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
