// Pruebas del modelo (sin navegador): node tests/review.test.js
const assert = require('assert');
const R = require('../www/js/review.js');

const doc = { name: 'pagina.html', hash: R.hash('<p>hola</p>') };
const comments = [
  { id: 'a1', tipo: 'texto', texto: 'mejor café', selector: 'body > header:nth-of-type(1) > p:nth-of-type(1)',
    anclaje: { inicio: 3, fin: 13, inicioBody: 20 }, contexto: { antes: 'El', despues: 'del barrio' },
    comentario: 'Suena exagerado', creado: '2026-12-08T00:00:00.000Z' },
  { id: 'b2', tipo: 'pin', elemento: '<h2> "Menú"', selector: '#menu > h2:nth-of-type(1)',
    anclaje: { x: 0.5, y: 0.2 }, contexto: { antes: '', despues: 'Menú' },
    comentario: 'Agregar foto', creado: '2026-12-08T00:00:01.000Z', _ok: true }
];

// hash estable
assert.strictEqual(R.hash('abc'), R.hash('abc'));
assert.notStrictEqual(R.hash('abc'), R.hash('abd'));
assert.match(R.hash(''), /^[0-9a-f]{8}$/);

// JSON ida y vuelta sin pérdida
const json = R.toJSON(doc, comments);
assert.strictEqual(json.formato, 'revisorhtml');
assert.strictEqual(json.archivo, 'pagina.html');
assert.strictEqual(json.comentarios.length, 2);
assert.strictEqual(json.comentarios[0].numero, 1);
assert.strictEqual(json.comentarios[0].texto, 'mejor café');
assert.strictEqual(json.comentarios[1].elemento, '<h2> "Menú"');
assert.ok(!('_ok' in json.comentarios[1]), 'no exporta campos internos');
const back = R.fromJSON(JSON.stringify(json));
assert.strictEqual(back.archivo, 'pagina.html');
back.comments.forEach((c, i) => {
  const o = comments[i];
  for (const k of ['id', 'tipo', 'texto', 'elemento', 'selector', 'comentario', 'creado']) assert.deepStrictEqual(c[k], o[k], k);
  assert.deepStrictEqual(c.anclaje, o.anclaje);
  assert.deepStrictEqual(c.contexto, o.contexto);
});

// errores legibles
assert.throws(() => R.fromJSON('no es json'), /JSON válido/);
assert.throws(() => R.fromJSON({ formato: 'otro', comentarios: [] }), /RevisorHTML/);
assert.throws(() => R.fromJSON({ formato: 'revisorhtml', comentarios: [{ tipo: 'x' }] }), /formato incorrecto/);

// Markdown para IA
const md = R.toMarkdown(doc, comments);
assert.ok(md.startsWith('Lee estos comentarios de revisión sobre mi HTML y dame tu opinión.'));
assert.ok(md.includes('`pagina.html`'));
assert.ok(md.includes('## 1. Texto marcado\n> mejor café'));
assert.ok(md.includes('## 2. Pin en elemento'));
assert.ok(md.includes('- Comentario: Agregar foto'));
assert.ok(md.includes('- Ubicación: `#menu > h2:nth-of-type(1)`'));

console.log('review.test.js: OK');
