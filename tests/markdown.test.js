// Pruebas de la conversión de Markdown (sin navegador): node tests/markdown.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const V = path.join(__dirname, '..', 'www', 'vendor');
globalThis.marked = require(path.join(V, 'marked', 'marked.umd.js'));
globalThis.katex = require(path.join(V, 'katex', 'katex.min.js'));
globalThis.hljs = require(path.join(V, 'hljs', 'highlight.min.js'));
require('../www/js/markdown.js');
const MD = globalThis.RVMarkdown;

// estilo Pandoc / Quarto
const src = fs.readFileSync(path.join(__dirname, 'fixtures', 'pandoc.md'), 'utf8');
const out = MD.render(src, 'pre_informe.md');
const html = out.html;
assert.ok(!html.includes('title: &quot;'), 'la cabecera YAML no sale como texto');
assert.ok(html.includes('<h1 class="md-title">Impacto de las estructuras'), 'título');
assert.ok(html.includes('<p class="md-author">Edson Ever Coaquira Acrota</p>'), 'autor');
assert.ok(html.includes('Unidad de Posgrado<br>Profesora: Marisa Rosana Silva Dávila<br>Diciembre de 2026'), 'fecha en varias líneas');
assert.ok(html.includes('<html lang="es-PE">'), 'idioma');
assert.strictEqual((html.match(/<div class="md-div pendiente">/g) || []).length, 2, 'bloques ::: {.pendiente}');
assert.ok(!html.includes(':::'), 'sin ::: sueltos');
assert.ok(html.includes('<h1 id="parte-1" class="unnumbered parte">I. Análisis del artículo</h1>'), 'atributos del encabezado');
assert.ok(/<figure><img src="..\/figuras\/antes_despues.png" alt="Figura 1[^"]*" class="alta"><figcaption>Figura 1/.test(html), 'figura con atributos y leyenda');
assert.ok(html.includes('<p class="md-caption">Tabla 1. Condiciones'), 'leyenda de tabla');
assert.ok(!html.includes('{.alta}') && !html.includes('{#parte-1'), 'sin atributos sueltos');
assert.ok(html.includes('data-src="$$\\frac{U_c}'), 'ecuación en bloque');
// la cabecera es el bloque 0 y apunta al YAML
assert.strictEqual(src.slice(out.blocks[0].inicio, out.blocks[0].fin).split('\n')[0], '---');
assert.ok(src.slice(out.blocks[1].inicio, out.blocks[1].fin).startsWith('::: {.pendiente}'));

// leyenda pegada a la tabla y ecuación en línea partida en dos líneas
const t = MD.render('| a | b |\n|--|--|\n| 1 | 2 |\n: Tabla X. pegada\n\ny $b =\nc$ fin.\n\n\\newpage\n', 'x.md').html;
assert.ok(t.includes('<p class="md-caption">Tabla X. pegada</p>') && !t.includes('<td>: Tabla'), 'leyenda pegada');
assert.ok(t.includes('data-src="$b =\nc$"'), 'ecuación en dos líneas');
assert.ok(!t.includes('newpage'), '\\newpage no se muestra');

// YAML
assert.deepStrictEqual(MD.parseYaml('title: Hola\nauthor:\n  - Ana\n  - Luis\nabstract: |\n  Uno\n  Dos'), { title: 'Hola', author: 'Ana\nLuis', abstract: 'Uno\nDos' });

// sin cabecera: igual que antes
assert.ok(!MD.render('# Hola\n', 'a.md').html.includes('md-titulo'));

console.log('markdown.test.js: OK');
