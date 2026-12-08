/* Ecuaciones LaTeX dentro de archivos HTML.
   El visor no ejecuta los scripts del archivo (MathJax, KaTeX de internet…), así que el LaTeX
   se veía como texto. Aquí se dibuja con la copia local de KaTeX, sin internet.
   Reconoce \(...\), \[...\], $$...$$, $...$ (si el archivo usa MathJax/KaTeX),
   <script type="math/tex"> y MathML con su LaTeX (<annotation encoding="application/x-tex">). */
(function (global) {
  'use strict';

  var SKIP = /^(SCRIPT|STYLE|TEXTAREA|PRE|CODE|NOSCRIPT|TEMPLATE|TITLE|KBD|SAMP|RV-MARK|RV-LAYER|RV-PIN)$/;

  /** ¿Vale la pena buscar ecuaciones en este HTML? */
  function hasMath(html) {
    return /\\\(|\\\[|\$\$|math\/tex|<math[\s>]|mathjax|katex/i.test(html);
  }

  /** $...$ solo si el archivo usa MathJax o KaTeX (si no, "$" suele ser dinero). */
  function allowDollars(html) {
    return /mathjax|katex|tex-mml|tex-chtml|tex-svg|class="math/i.test(html);
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  function mathEl(doc, raw, tex, display) {
    var span = doc.createElement('span');
    span.className = 'rv-math' + (display ? ' rv-math-display' : '');
    span.setAttribute('data-src', raw);
    try {
      span.innerHTML = global.katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html', strict: 'ignore' });
    } catch (e) {
      span.innerHTML = '<code>' + esc(raw) + '</code>';
    }
    return span;
  }

  // delimitadores en orden de prioridad
  function pattern(dollars) {
    var parts = [
      '\\$\\$([\\s\\S]+?)\\$\\$',            // 1 $$...$$
      '\\\\\\[([\\s\\S]+?)\\\\\\]',          // 2 \[...\]
      '\\\\\\(([\\s\\S]+?)\\\\\\)'           // 3 \(...\)
    ];
    if (dollars) parts.push('\\$(?![\\s$])((?:\\\\.|[^\\\\$])+?)(?<!\\s)\\$(?!\\d)'); // 4 $...$
    return new RegExp('(^|[^\\\\])(?:' + parts.join('|') + ')', 'g');
  }

  function inSkipped(node) {
    for (var el = node.parentElement; el; el = el.parentElement) {
      if (SKIP.test(el.tagName)) return true;
      if (el.classList && (el.classList.contains('rv-math') || el.classList.contains('katex') ||
          el.classList.contains('MathJax') || el.classList.contains('tex2jax_ignore'))) return true;
    }
    return false;
  }

  function renderText(doc, node, re) {
    var text = node.data, last = 0, m, frag = null;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      var pre = m[1], start = m.index + pre.length;
      var tex, display;
      if (m[2] != null) { tex = m[2]; display = true; }
      else if (m[3] != null) { tex = m[3]; display = true; }
      else if (m[4] != null) { tex = m[4]; display = false; }
      else { tex = m[5]; display = false; }
      if (!tex || !tex.trim()) continue;
      frag = frag || doc.createDocumentFragment();
      if (start > last) frag.appendChild(doc.createTextNode(text.slice(last, start)));
      frag.appendChild(mathEl(doc, text.slice(start, re.lastIndex), tex.trim(), display));
      last = re.lastIndex;
    }
    if (!frag) return 0;
    if (last < text.length) frag.appendChild(doc.createTextNode(text.slice(last)));
    var n = frag.querySelectorAll('.rv-math').length;
    node.parentNode.replaceChild(frag, node);
    return n;
  }

  /** Dibuja las ecuaciones del documento del visor. Devuelve cuántas dibujó. */
  function render(doc, html) {
    if (!global.katex || !doc || !doc.body || !hasMath(html || doc.documentElement.outerHTML)) return 0;
    var count = 0;

    // <script type="math/tex"> (MathJax 2)
    Array.prototype.slice.call(doc.querySelectorAll('script[type^="math/tex"]')).forEach(function (s) {
      var display = /mode\s*=\s*display/.test(s.type);
      var tex = s.textContent;
      s.parentNode.replaceChild(mathEl(doc, display ? '$$' + tex + '$$' : '$' + tex + '$', tex.trim(), display), s);
      count++;
    });

    // MathML con LaTeX guardado (por ejemplo, pandoc --mathml)
    Array.prototype.slice.call(doc.getElementsByTagName('math')).forEach(function (mm) {
      var ann = mm.querySelector('annotation[encoding="application/x-tex"]');
      if (!ann || !mm.parentNode) return;
      var tex = ann.textContent.trim(), display = mm.getAttribute('display') === 'block';
      mm.parentNode.replaceChild(mathEl(doc, display ? '$$' + tex + '$$' : '$' + tex + '$', tex, display), mm);
      count++;
    });

    // texto con delimitadores
    var re = pattern(allowDollars(html || ''));
    var w = doc.createTreeWalker(doc.body, 4 /* SHOW_TEXT */, null), list = [], n;
    while ((n = w.nextNode())) if (/[$\\]/.test(n.data) && !inSkipped(n)) list.push(n);
    list.forEach(function (t) { count += renderText(doc, t, re); });

    if (count) {
      var link = doc.createElement('link');
      link.rel = 'stylesheet';
      link.href = new URL('vendor/katex/katex.min.css', global.location.href).href;
      link.id = 'rv-katex';
      (doc.head || doc.documentElement).appendChild(link);
      var st = doc.createElement('style');
      st.textContent = '.rv-math-display{display:block;margin:.6em 0}.rv-math-display .katex-display{margin:0;overflow-x:auto;overflow-y:hidden}';
      (doc.head || doc.documentElement).appendChild(st);
    }
    return count;
  }

  global.RVHtmlMath = { hasMath: hasMath, render: render };
})(typeof window !== 'undefined' ? window : globalThis);
