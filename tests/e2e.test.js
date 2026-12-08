// Prueba de punta a punta con Playwright (PC y celular): node tests/e2e.test.js
// Requiere playwright instalado (npm i --no-save playwright). SHOTS=dir guarda capturas.
const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');

const ROOT = path.join(__dirname, '..', 'www');
const TYPES = { '.woff2': 'font/woff2', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SHOTS = process.env.SHOTS;

function serve() {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, path.normalize(p));
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

async function selectText(frame, selector, text) {
  await frame.evaluate(([sel, t]) => {
    const el = document.querySelector(sel);
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) { const i = n.data.indexOf(t); if (i >= 0) {
      const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + t.length);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; } }
    throw new Error('texto no encontrado');
  }, [selector, text]);
}

async function frameOf(page) {
  await page.waitForFunction(() => window.RevisorHTML && window.RevisorHTML.state.fdoc);
  return page.frames().find(f => f !== page.mainFrame());
}

async function run(name, contextOpts, mobile) {
  const browser = await chromium.launch();
  try { return await steps(browser, name, contextOpts, mobile); } finally { await browser.close(); }
}

async function steps(browser, name, contextOpts, mobile) {
  const ctx = await browser.newContext({ ...contextOpts, acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto(BASE);
  await page.click('#btnSample');
  let frame = await frameOf(page);

  // 1) comentario de texto
  await selectText(frame, '#nosotros p', 'tuesta su propio grano');
  await page.waitForSelector('#btnComment:not([hidden])');
  await page.click('#btnComment');
  await page.fill('#editorText', 'Aclarar de dónde viene el grano');
  await page.click('#editorOk');
  await frame.waitForSelector('rv-mark', { timeout: 5000 }); // resaltado creado

  // 2) pin
  await page.click('#btnPin');
  await frame.click('#menu h2');
  await page.fill('#editorText', 'Poner una foto del menú');
  await page.click('#editorOk');
  await frame.waitForSelector('rv-pin', { timeout: 5000 });
  await page.click('#btnPin');
  assert.strictEqual(await frame.locator('rv-pin').count(), 1, 'pin creado');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-1-marcas.png` });

  // 3) recargar y seguir ahí
  await page.reload();
  frame = await frameOf(page);
  await frame.waitForSelector('rv-pin');
  assert.strictEqual(await page.locator('#list li').count(), 2, 'comentarios tras recargar');
  assert.strictEqual((await frame.locator('rv-mark').allTextContents()).join(''), 'tuesta su propio grano');
  assert.strictEqual(await page.locator('#list li.lost').count(), 0);

  // 4) exportar JSON
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnExport')]);
  assert.strictEqual(dl.suggestedFilename(), 'ejemplo.revision.json');
  const exported = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  assert.strictEqual(exported.comentarios.length, 2);
  assert.strictEqual(exported.comentarios[0].tipo, 'texto');
  assert.strictEqual(exported.comentarios[1].tipo, 'pin');

  // 5) borrar todo e importar: sin pérdida
  if (mobile) await page.click('#btnPanel');
  await page.click('#btnClear');
  await page.waitForFunction(() => window.RevisorHTML.state.comments.length === 0);
  if (mobile) await page.click('#btnClosePanel');
  const tmp = path.join(require('os').tmpdir(), `rv-${name}.json`);
  fs.writeFileSync(tmp, JSON.stringify(exported));
  await page.setInputFiles('#jsonInput', tmp);
  await page.waitForFunction(() => window.RevisorHTML.state.comments.length === 2);
  frame = await frameOf(page);
  await frame.waitForSelector('rv-pin');
  const reexp = await page.evaluate(() => window.RevisorHTML.state.comments.map(c => ({ id: c.id, tipo: c.tipo, texto: c.texto, elemento: c.elemento, selector: c.selector, comentario: c.comentario, anclaje: c.anclaje, ok: c._ok })));
  reexp.forEach((c, i) => {
    const o = exported.comentarios[i];
    for (const k of ['id', 'tipo', 'texto', 'elemento', 'selector', 'comentario']) assert.deepStrictEqual(c[k], o[k], k);
    assert.deepStrictEqual(c.anclaje, o.anclaje);
    assert.strictEqual(c.ok, true, 'ubicado tras importar');
  });

  // 6) copiar para IA
  await page.click('#btnCopy');
  await page.waitForFunction(() => navigator.clipboard.readText().then(t => t.startsWith('Lee')), null, { timeout: 5000 });
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(clip.startsWith('Lee estos comentarios de revisión sobre mi HTML y dame tu opinión.'), clip.slice(0, 80));
  assert.ok(clip.includes('> tuesta su propio grano'));
  assert.ok(clip.includes('Poner una foto del menú'));

  // 7) índice interno: el enlace #contacto desplaza el documento
  await frame.evaluate(() => { document.body.style.paddingBottom = '2000px'; window.scrollTo(0, 0); });
  await frame.click('nav a[href="#contacto"]');
  // (el iframe no permite scripts propios, así que se consulta desde aquí)
  let top = Infinity;
  for (let i = 0; i < 50 && top >= 60; i++) {
    await page.waitForTimeout(100);
    top = await frame.evaluate(() => document.getElementById('contacto').getBoundingClientRect().top);
  }
  assert.ok(top < 60, 'el índice lleva a #contacto (top=' + top + ')');
  assert.strictEqual(frame.url(), 'about:srcdoc', 'no navega fuera del documento');

  // 8) panel / ir al comentario
  if (mobile) await page.click('#btnPanel');
  await page.click('#list li:nth-child(2) .text');
  if (SHOTS) {
    if (mobile) { await page.click('#btnPanel'); await page.waitForTimeout(400); }
    await page.screenshot({ path: `${SHOTS}/${name}-2-panel.png` });
  }

  assert.deepStrictEqual(errors, [], 'sin errores JS');
  return clip;
}

// ---------- Markdown ----------
async function selectBetween(frame, selector, from, to) {
  await frame.evaluate(([sel, a, b]) => {
    const el = document.querySelector(sel);
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const r = document.createRange(); let n, start = false;
    while ((n = w.nextNode())) {
      if (!start) { const i = n.data.indexOf(a); if (i >= 0) { r.setStart(n, i); start = true; } }
      if (start) { const j = n.data.indexOf(b); if (j >= 0) { r.setEnd(n, j + b.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; } }
    }
    throw new Error('texto no encontrado');
  }, [selector, from, to]);
}

async function runMd(name, contextOpts, mobile) {
  const browser = await chromium.launch();
  try { return await stepsMd(browser, name, contextOpts, mobile); } finally { await browser.close(); }
}

async function stepsMd(browser, name, contextOpts, mobile) {
  const ctx = await browser.newContext({ ...contextOpts, acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
  page.on('dialog', d => d.accept());
  await page.goto(BASE);
  await page.click('#btnSampleMd');
  let frame = await frameOf(page);

  // se ve como Markdown: tabla, código resaltado, ecuaciones y casillas
  const info = await frame.evaluate(() => ({
    tablas: document.querySelectorAll('table').length,
    codigo: document.querySelectorAll('pre code.language-python .hljs-keyword, pre code.language-python .hljs-built_in').length,
    ecuaciones: document.querySelectorAll('.rv-math .katex').length,
    bloques: document.querySelectorAll('.rv-math-display').length,
    casillas: document.querySelectorAll('input[type=checkbox]').length,
    fuente: document.fonts.check('16px KaTeX_Main')
  }));
  assert.strictEqual(info.tablas, 1, 'tabla');
  assert.ok(info.codigo > 0, 'código resaltado');
  assert.ok(info.ecuaciones >= 6, 'ecuaciones: ' + info.ecuaciones);
  assert.strictEqual(info.bloques, 2, 'ecuaciones en bloque ($$ y \\[)');
  assert.strictEqual(info.casillas, 3, 'casillas de tareas');

  // 1) comentario de texto que incluye una ecuación en línea
  await selectBetween(frame, 'body', 'calcula con', 'donde');
  await page.waitForSelector('#btnComment:not([hidden])');
  await page.click('#btnComment');
  await page.fill('#editorText', 'Explicar las unidades');
  await page.click('#editorOk');
  await frame.waitForSelector('rv-mark', { timeout: 5000 });

  // 2) pin sobre una ecuación en línea: se marca la ecuación completa
  await page.click('#btnPin');
  await frame.click('#ecuacion-2 .katex');
  assert.match(await page.textContent('#editorTitle'), /ecuación/);
  await page.fill('#editorText', '¿C depende del material?');
  await page.click('#editorOk');
  await frame.waitForSelector('rv-pin', { timeout: 5000 });
  // 3) pin sobre una ecuación en bloque
  await frame.click('.rv-math-display .katex-display');
  await page.fill('#editorText', 'Revisar el factor 3.6');
  await page.click('#editorOk');
  await page.click('#btnPin');
  assert.strictEqual(await frame.locator('rv-pin').count(), 2, 'pines creados');
  let st = await page.evaluate(() => window.RevisorHTML.state.comments.map(c => ({ tipo: c.tipo, selector: c.selector, fuente: c.fuente, lineas: c.lineas, texto: c.texto })));
  assert.ok(st[0].fuente.includes('$Q = C i A$'), 'fuente del texto: ' + st[0].fuente);
  assert.ok(st[0].fuente.startsWith('calcula con'), st[0].fuente);
  assert.strictEqual(st[0].lineas.desde, 7);
  assert.strictEqual(st[1].fuente, '$C$');
  assert.strictEqual(st[1].selector, '#ecuacion-2');
  assert.ok(st[2].fuente.startsWith('$$\nQ = \\frac{C \\, i \\, A}{3.6}'), st[2].fuente);
  assert.deepStrictEqual(st[2].lineas, { desde: 11, hasta: 13 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-md-1-marcas.png` });

  // 4) recargar y seguir ahí
  await page.reload();
  frame = await frameOf(page);
  await frame.waitForSelector('rv-pin');
  assert.strictEqual(await page.locator('#list li').count(), 3, 'comentarios tras recargar');
  assert.strictEqual(await frame.locator('rv-pin').count(), 2, 'pines tras recargar');
  assert.ok((await frame.locator('rv-mark').count()) > 0, 'marca tras recargar');
  assert.strictEqual(await page.locator('#list li.lost').count(), 0);

  // 5) exportar JSON con el fuente
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnExport')]);
  assert.strictEqual(dl.suggestedFilename(), 'ejemplo.revision.json');
  const exported = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  assert.strictEqual(exported.tipoArchivo, 'markdown');
  assert.ok(exported.comentarios[0].texto.includes('calcula con'));
  assert.ok(exported.comentarios[0].fuente.includes('$Q = C i A$'));
  assert.strictEqual(exported.comentarios[1].fuente, '$C$');

  // 6) importar de nuevo: sin pérdida
  if (mobile) await page.click('#btnPanel');
  await page.click('#btnClear');
  await page.waitForFunction(() => window.RevisorHTML.state.comments.length === 0);
  if (mobile) await page.click('#btnClosePanel');
  const tmp = path.join(require('os').tmpdir(), `rv-md-${name}.json`);
  fs.writeFileSync(tmp, JSON.stringify(exported));
  await page.setInputFiles('#jsonInput', tmp);
  await page.waitForFunction(() => window.RevisorHTML.state.comments.length === 3);
  frame = await frameOf(page);
  await frame.waitForSelector('rv-pin');
  st = await page.evaluate(() => window.RevisorHTML.state.comments.map(c => ({ fuente: c.fuente, lineas: c.lineas, ok: c._ok })));
  st.forEach((c, i) => {
    assert.strictEqual(c.fuente, exported.comentarios[i].fuente);
    assert.deepStrictEqual(c.lineas, exported.comentarios[i].lineas);
    assert.strictEqual(c.ok, true);
  });

  // 7) copiar para IA: texto visible + fuente con LaTeX
  await page.click('#btnCopy');
  await page.waitForFunction(() => navigator.clipboard.readText().then(t => t.startsWith('Lee')), null, { timeout: 5000 });
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(clip.startsWith('Lee estos comentarios de revisión sobre mi Markdown y dame tu opinión.'), clip.slice(0, 80));
  assert.ok(clip.includes('Texto visible:\n> calcula con'), 'texto visible');
  assert.ok(clip.includes('```markdown\ncalcula con $Q = C i A$, donde\n```'), 'fuente con LaTeX');
  assert.ok(clip.includes('## 2. Pin en ecuación'));
  assert.ok(clip.includes('Markdown fuente (líneas 11–13):\n```markdown\n$$\nQ = \\frac'), 'fuente de la ecuación en bloque');

  // 8) enlace interno
  await frame.evaluate(() => { document.body.style.paddingBottom = '2000px'; window.scrollTo(0, 0); });
  await frame.click('a[href="#pendientes"]');
  let top = Infinity;
  for (let i = 0; i < 50 && top >= 60; i++) {
    await page.waitForTimeout(100);
    top = await frame.evaluate(() => document.getElementById('pendientes').getBoundingClientRect().top);
  }
  assert.ok(top < 60, 'el enlace lleva a #pendientes (top=' + top + ')');
  assert.strictEqual(frame.url(), 'about:srcdoc');

  if (SHOTS) {
    if (mobile) await page.click('#btnPanel');
    await page.click('#list li:nth-child(2) .text');
    if (mobile) { await page.click('#btnPanel'); await page.waitForTimeout(400); }
    await page.screenshot({ path: `${SHOTS}/${name}-md-2-panel.png` });
  }
  assert.deepStrictEqual(errors, [], 'sin errores');
  return clip;
}

// ---------- ecuaciones LaTeX en HTML ----------
async function runHtmlMath(name, contextOpts) {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ ...contextOpts });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.accept());
    await page.goto(BASE);
    const html = fs.readFileSync(path.join(__dirname, 'fixtures', 'mathjax.html'), 'utf8');
    await page.evaluate(h => window.RevisorHTML.openDoc({ name: 'informe.html', html: h }), html);
    let frame = await frameOf(page);
    const info = await frame.evaluate(() => ({
      n: document.querySelectorAll('.rv-math .katex').length,
      display: document.querySelectorAll('.rv-math-display').length,
      raw: /\\\(|\\\[|\$\$/.test(document.body.innerText.replace(/código con \\\(x\\\) que no se toca/, '')),
      code: document.querySelector('pre code').textContent,
      srcs: [...document.querySelectorAll('.rv-math')].map(e => e.getAttribute('data-src'))
    }));
    assert.strictEqual(info.n, 7, 'ecuaciones dibujadas: ' + JSON.stringify(info.srcs));
    assert.strictEqual(info.display, 2, 'en bloque');
    assert.strictEqual(info.raw, false, 'sin delimitadores visibles');
    assert.strictEqual(info.code, 'código con \\(x\\) que no se toca', 'el código no se toca');
    assert.deepStrictEqual(info.srcs, ['$\\kappa = 0.39$', '$h_0$', '\\(Q = C i A\\)', '\\(C\\)', '\\[Q = \\frac{C\\,i\\,A}{3.6}\\]', '$S_0 = 0.75\\%$', '$$t_c = 0.0195\\left(\\frac{L^3}{H}\\right)^{0.385}$$'].sort((a, b) => info.srcs.indexOf(a) - info.srcs.indexOf(b)));

    // comentario de texto con ecuación y pin sobre una ecuación
    await selectBetween(frame, '#p1', 'El caudal', 'con');
    await page.waitForSelector('#btnComment:not([hidden])');
    await page.click('#btnComment');
    await page.fill('#editorText', 'Revisar');
    await page.click('#editorOk');
    await frame.waitForSelector('rv-mark');
    await page.click('#btnPin');
    await frame.click('.rv-math-display .katex-display');
    assert.match(await page.textContent('#editorTitle'), /ecuación/);
    await page.fill('#editorText', 'Factor 3.6');
    await page.click('#editorOk');
    await frame.waitForSelector('rv-pin');
    await page.click('#btnPin');
    const st = await page.evaluate(() => window.RevisorHTML.state.comments.map(c => ({ fuente: c.fuente, elemento: c.elemento })));
    assert.strictEqual(st[0].fuente, 'El caudal es \\(Q = C i A\\), con');
    assert.strictEqual(st[1].fuente, '\\[Q = \\frac{C\\,i\\,A}{3.6}\\]');
    assert.ok(st[1].elemento.startsWith('<ecuación>'));

    // recargar: siguen ubicados
    await page.reload();
    frame = await frameOf(page);
    await frame.waitForSelector('rv-pin');
    assert.strictEqual(await page.locator('#list li.lost').count(), 0, 'ubicados tras recargar');

    await page.click('#btnCopy');
    await page.waitForFunction(() => navigator.clipboard.readText().then(t => t.startsWith('Lee')), null, { timeout: 5000 });
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(clip.startsWith('Lee estos comentarios de revisión sobre mi HTML'), clip.slice(0, 60));
    assert.ok(clip.includes('```latex\n\\[Q = \\frac{C\\,i\\,A}{3.6}\\]\n```'), 'LaTeX en el texto copiado');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-html-math.png` });
    assert.deepStrictEqual(errors, [], 'sin errores');
  } finally { await browser.close(); }
}

let BASE;
(async () => {
  const srv = await serve();
  BASE = `http://127.0.0.1:${srv.address().port}/`;
  try {
    const clip = await run('pc', { viewport: { width: 1280, height: 800 } }, false);
    console.log('PC: OK');
    await run('movil', { ...devices['Pixel 7'] }, true);
    console.log('Celular: OK');
    const clipMd = await runMd('pc', { viewport: { width: 1280, height: 800 } }, false);
    console.log('Markdown PC: OK');
    await runMd('movil', { ...devices['Pixel 7'] }, true);
    console.log('Markdown celular: OK');
    await runHtmlMath('pc', { viewport: { width: 1280, height: 800 } });
    console.log('HTML con ecuaciones PC: OK');
    await runHtmlMath('movil', { ...devices['Pixel 7'] });
    console.log('HTML con ecuaciones celular: OK');
    if (SHOTS) { fs.writeFileSync(`${SHOTS}/copiado.md`, clip); fs.writeFileSync(`${SHOTS}/copiado-md.md`, clipMd); }
  } catch (e) {
    console.error(e); process.exitCode = 1;
  } finally { srv.close(); }
})();
