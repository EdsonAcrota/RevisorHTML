// Prueba de punta a punta con Playwright (PC y celular): node tests/e2e.test.js
// Requiere playwright instalado (npm i --no-save playwright). SHOTS=dir guarda capturas.
const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');

const ROOT = path.join(__dirname, '..', 'www');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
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

let BASE;
(async () => {
  const srv = await serve();
  BASE = `http://127.0.0.1:${srv.address().port}/`;
  try {
    const clip = await run('pc', { viewport: { width: 1280, height: 800 } }, false);
    console.log('PC: OK');
    await run('movil', { ...devices['Pixel 7'] }, true);
    console.log('Celular: OK');
    if (SHOTS) fs.writeFileSync(`${SHOTS}/copiado.md`, clip);
  } catch (e) {
    console.error(e); process.exitCode = 1;
  } finally { srv.close(); }
})();
