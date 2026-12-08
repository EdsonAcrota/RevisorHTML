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

// Markdown: fuente y líneas
const mdDoc = { name: 'nota.md', hash: R.hash('x') };
const mdComments = [
  { id: 'm1', tipo: 'texto', texto: 'con Q=CiA', fuente: 'con $Q = C i A$', lineas: { desde: 3, hasta: 3 },
    selector: 'body > div:nth-of-type(2) > p:nth-of-type(1)', anclaje: { inicio: 0, fin: 9 }, contexto: { antes: '', despues: '' },
    comentario: 'Unidades', creado: '2026-12-08T00:00:00.000Z' },
  { id: 'm2', tipo: 'pin', elemento: '<ecuación> "Q=CiA"', fuente: '$$\nQ = C i A\n$$', lineas: { desde: 5, hasta: 7 },
    selector: '#ecuacion-2', anclaje: { x: 0, y: 0 }, contexto: { antes: '', despues: '' },
    comentario: 'Revisar', creado: '2026-12-08T00:00:00.000Z' }
];
const mdJson = R.toJSON(mdDoc, mdComments);
assert.strictEqual(mdJson.tipoArchivo, 'markdown');
assert.strictEqual(json.tipoArchivo, 'html');
assert.ok(!('fuente' in json.comentarios[0]), 'HTML sin fuente');
assert.strictEqual(mdJson.comentarios[0].fuente, 'con $Q = C i A$');
const mdBack = R.fromJSON(JSON.stringify(mdJson));
assert.deepStrictEqual(mdBack.comments[1].lineas, { desde: 5, hasta: 7 });
assert.strictEqual(mdBack.comments[1].fuente, '$$\nQ = C i A\n$$');
const mdText = R.toMarkdown(mdDoc, mdComments);
assert.ok(mdText.startsWith('Lee estos comentarios de revisión sobre mi Markdown'));
assert.ok(mdText.includes('Texto visible:\n> con Q=CiA\n\nMarkdown fuente (línea 3):\n```markdown\ncon $Q = C i A$\n```'));
assert.ok(mdText.includes('## 2. Pin en ecuación'));
assert.ok(mdText.includes('(líneas 5–7)'));
// cerca más larga si el fuente trae ```
assert.ok(R.toMarkdown(mdDoc, [{ ...mdComments[0], fuente: '```js\nx\n```' }]).includes('````markdown\n```js'));

console.log('review.test.js: OK');
