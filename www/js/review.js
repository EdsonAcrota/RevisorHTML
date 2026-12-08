/* Modelo de la revisión: guardado, JSON y texto para IA. Sin DOM. */
(function (global) {
  'use strict';

  var FORMAT = 'revisorhtml';
  var VERSION = 1;
  var PREFIX = 'revisorhtml:';

  /** Hash FNV-1a de 32 bits, en hexadecimal. */
  function hash(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  function newId() {
    return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function squash(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  // ---------- almacenamiento local ----------
  function storage() { try { return global.localStorage; } catch (e) { return null; } }

  function loadReview(fileName) {
    var ls = storage(); if (!ls) return null;
    try { return JSON.parse(ls.getItem(PREFIX + 'rev:' + fileName)) || null; } catch (e) { return null; }
  }

  function saveReview(fileName, review) {
    var ls = storage(); if (!ls) return false;
    try { ls.setItem(PREFIX + 'rev:' + fileName, JSON.stringify(review)); return true; } catch (e) { return false; }
  }

  function loadLastDoc() {
    var ls = storage(); if (!ls) return null;
    try { return JSON.parse(ls.getItem(PREFIX + 'last')) || null; } catch (e) { return null; }
  }

  /** Guarda el último documento abierto. Si no cabe, guarda solo el nombre. */
  function saveLastDoc(doc) {
    var ls = storage(); if (!ls) return false;
    try { ls.setItem(PREFIX + 'last', JSON.stringify(doc)); return true; } catch (e) {
      try { ls.setItem(PREFIX + 'last', JSON.stringify({ name: doc.name, hash: doc.hash, html: null })); } catch (e2) { /* lleno */ }
      return false;
    }
  }

  // ---------- JSON ----------
  var MD_NAME = /\.(md|markdown|mdown|mkdn?|mdx)$/i;
  function isMarkdown(doc) { return !!(doc && MD_NAME.test(doc.name || '')); }

  function lineText(l) {
    if (!l || !l.desde) return '';
    return l.hasta && l.hasta !== l.desde ? 'líneas ' + l.desde + '–' + l.hasta : 'línea ' + l.desde;
  }

  function toJSON(doc, comments) {
    var md = isMarkdown(doc);
    return {
      formato: FORMAT,
      version: VERSION,
      archivo: doc.name,
      tipoArchivo: md ? 'markdown' : 'html',
      hash: doc.hash,
      fecha: new Date().toISOString(),
      total: comments.length,
      comentarios: comments.map(function (c, i) {
        var o = { id: c.id, numero: i + 1, tipo: c.tipo };
        if (c.tipo === 'texto') o.texto = c.texto; else o.elemento = c.elemento;
        if (c.fuente != null) { o.fuente = c.fuente; if (c.lineas) o.lineas = c.lineas; }
        o.selector = c.selector;
        o.contexto = c.contexto;
        o.comentario = c.comentario;
        o.anclaje = c.anclaje;
        o.creado = c.creado;
        if (c.editado) o.editado = c.editado;
        return o;
      })
    };
  }

  /** Valida y normaliza un JSON importado. Lanza Error con mensaje legible. */
  function fromJSON(data) {
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (e) { throw new Error('El archivo no es un JSON válido.'); }
    }
    if (!data || data.formato !== FORMAT || !Array.isArray(data.comentarios)) {
      throw new Error('El JSON no es una revisión de RevisorHTML.');
    }
    var comments = data.comentarios.map(function (c) {
      if (!c || (c.tipo !== 'texto' && c.tipo !== 'pin') || typeof c.selector !== 'string') {
        throw new Error('Hay un comentario con formato incorrecto.');
      }
      var o = {
        id: String(c.id || newId()),
        tipo: c.tipo,
        selector: c.selector,
        contexto: c.contexto && typeof c.contexto === 'object' ? { antes: String(c.contexto.antes || ''), despues: String(c.contexto.despues || '') } : { antes: '', despues: '' },
        comentario: String(c.comentario || ''),
        anclaje: c.anclaje && typeof c.anclaje === 'object' ? c.anclaje : {},
        creado: c.creado || new Date().toISOString()
      };
      if (c.tipo === 'texto') o.texto = String(c.texto || ''); else o.elemento = String(c.elemento || '');
      if (c.editado) o.editado = c.editado;
      if (typeof c.fuente === 'string') o.fuente = c.fuente;
      if (c.lineas && typeof c.lineas === 'object' && c.lineas.desde) {
        o.lineas = { desde: Number(c.lineas.desde), hasta: Number(c.lineas.hasta || c.lineas.desde) };
      }
      return o;
    });
    return { archivo: String(data.archivo || ''), hash: data.hash || null, fecha: data.fecha || null, comments: comments };
  }

  // ---------- texto para IA (Markdown) ----------
  function quote(s) {
    return squash(s).split('\n').map(function (l) { return '> ' + l; }).join('\n');
  }

  /** Bloque de código con una cerca más larga que cualquier ``` del contenido. */
  function fence(text, lang) {
    var runs = String(text).match(/`{3,}/g) || [];
    var n = runs.reduce(function (m, r) { return Math.max(m, r.length + 1); }, 3);
    var f = new Array(n + 1).join('`');
    return f + (lang || '') + '\n' + text + '\n' + f;
  }

  function toMarkdown(doc, comments) {
    var md = isMarkdown(doc);
    var out = [];
    out.push('Lee estos comentarios de revisión sobre mi ' + (md ? 'Markdown' : 'HTML') + ' y dame tu opinión.');
    out.push('');
    out.push('- Archivo: `' + doc.name + '`');
    out.push('- Fecha: ' + new Date().toLocaleString('es'));
    out.push('- Comentarios: ' + comments.length);
    out.push('');
    if (md) {
      out.push('Cada comentario indica el fragmento marcado tal como se ve (o el elemento señalado con un pin), su Markdown fuente con las líneas del archivo (las ecuaciones van en LaTeX) y el texto cercano.');
    } else {
      out.push('Cada comentario indica el fragmento marcado (o el elemento señalado con un pin), su ubicación como selector CSS y el texto cercano.');
    }
    comments.forEach(function (c, i) {
      out.push('');
      if (c.tipo === 'texto') {
        out.push('## ' + (i + 1) + '. Texto marcado');
        if (c.fuente != null) out.push('Texto visible:');
        out.push(quote(c.texto));
      } else {
        out.push('## ' + (i + 1) + '. Pin en ' + (/^<ecuación>/.test(c.elemento || '') ? 'ecuación' : 'elemento'));
        out.push('Elemento: `' + squash(c.elemento).replace(/`/g, "'") + '`');
      }
      if (c.fuente != null) {
        out.push('');
        if (md) {
          out.push('Markdown fuente' + (c.lineas ? ' (' + lineText(c.lineas) + ')' : '') + ':');
          out.push(fence(c.fuente, 'markdown'));
        } else {
          out.push('Con LaTeX:');
          out.push(fence(c.fuente, 'latex'));
        }
      }
      out.push('');
      if (c.lineas) out.push('- Ubicación: ' + lineText(c.lineas) + ' (selector `' + c.selector + '`)');
      else out.push('- Ubicación: `' + c.selector + '`');
      var ctx = c.contexto || {};
      if (c.tipo === 'texto' && (ctx.antes || ctx.despues)) {
        out.push('- Contexto: "…' + squash(ctx.antes) + ' [' + squash(c.texto) + '] ' + squash(ctx.despues) + '…"');
      }
      out.push('- Comentario: ' + (squash(c.comentario) || '(sin texto)'));
    });
    return out.join('\n');
  }

  var api = {
    FORMAT: FORMAT, VERSION: VERSION, hash: hash, newId: newId,
    loadReview: loadReview, saveReview: saveReview, loadLastDoc: loadLastDoc, saveLastDoc: saveLastDoc,
    toJSON: toJSON, fromJSON: fromJSON, toMarkdown: toMarkdown
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.RVReview = api;
})(typeof window !== 'undefined' ? window : globalThis);
