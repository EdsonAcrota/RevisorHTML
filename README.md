# RevisorHTML

Abre un archivo `.html` o Markdown (`.md`), marca texto o elementos, coméntalos y envía la revisión a Claude u otra IA.
Funciona en PC y celular, sin servidor y sin cuentas: los archivos no salen de tu dispositivo.

## Cómo se usa

1. **📂 Abrir**: elige un archivo `.html` (en PC también puedes arrastrarlo a la ventana). "Probar con un ejemplo" abre una página de muestra.
2. **Comentar texto**: selecciona un fragmento y toca **💬 Comentar selección**.
3. **📍 Pin**: activa el modo pin y toca cualquier elemento (título, imagen, botón…). Queda un pin numerado.
4. **💬 Comentarios**: lista lateral (en celular, panel desde abajo). Toca un comentario para ir a su marca; también puedes editarlo o borrarlo.
5. **🤖 Copiar para IA**: copia la revisión como texto Markdown, listo para pegar en Claude, ChatGPT u otra IA. Empieza con
   "Lee estos comentarios de revisión sobre mi HTML y dame tu opinión." y lista cada comentario con su fragmento, ubicación (selector CSS) y contexto.
6. **💾 Exportar JSON / 📥 Importar**: guarda la revisión en un archivo `.revision.json` y vuelve a cargarla después (o en otro dispositivo).

### Archivos Markdown (`.md`)

- Se ven como en GitHub: encabezados, tablas, listas, casillas de tareas, imágenes, enlaces y código con colores.
- Las ecuaciones LaTeX se dibujan con KaTeX: en línea con `$...$` o `\(...\)`, en bloque con `$$...$$`, `\[...\]` o un bloque ` ```math `. Funciona sin internet.
- Con **📍 Pin** sobre una ecuación, el pin marca la ecuación completa.
- Cada comentario guarda también el **Markdown fuente** del fragmento (con el LaTeX original, por ejemplo `$Q = C i A$`) y sus líneas en el archivo. Aparece en el panel, en el JSON (`fuente`, `lineas`) y en "Copiar para IA".
- Entiende lo más usado de Pandoc / Quarto: la cabecera YAML (`title`, `subtitle`, `author`, `date`, `lang`) se muestra como portada, los bloques `::: {.clase}` como recuadros (`.pendiente` en amarillo), los atributos `{#id .clase}` en encabezados e imágenes, las leyendas `: Tabla…` y las figuras con leyenda. `\newpage` y similares se ignoran.
- Las imágenes con ruta relativa (por ejemplo `../figuras/x.png`) no se ven, porque solo se abre el `.md`.
- "Ejemplo Markdown" abre `ejemplos/ejemplo.md`.

La revisión se guarda sola en el navegador, por nombre de archivo. Si recargas la página, el último archivo y sus comentarios siguen ahí.

Notas:
- El HTML se muestra en un visor aislado: sus scripts no se ejecutan y los enlaces están desactivados.
- Las imágenes o CSS con rutas relativas (archivos aparte) no se cargan, porque solo se abre el `.html`.
- Ecuaciones LaTeX en HTML: como los scripts del archivo no se ejecutan (MathJax, KaTeX de internet), la app dibuja las ecuaciones con su copia local de KaTeX, sin internet. Reconoce `\(...\)`, `\[...\]`, `$$...$$`, `$...$` (solo si el archivo usa MathJax o KaTeX), `<script type="math/tex">` y MathML con LaTeX guardado. Sirve para HTML exportado con `pandoc --mathjax`, Quarto o Jupyter. (El HTML de `pandoc` sin `--mathjax` ya no trae el LaTeX y no se puede recuperar.) El pin sobre una ecuación la marca completa y el comentario guarda su LaTeX.
- Si el HTML cambia, las marcas de texto se vuelven a ubicar buscando el fragmento; las que no se encuentren aparecen como "⚠ no ubicado".

## Formato JSON

```json
{
  "formato": "revisorhtml", "version": 1,
  "archivo": "pagina.html", "hash": "1a2b3c4d", "fecha": "2026-12-08T11:00:00.000Z", "total": 2,
  "comentarios": [
    { "id": "c…", "numero": 1, "tipo": "texto", "texto": "fragmento marcado",
      "selector": "#nosotros > p:nth-of-type(1)", "contexto": { "antes": "…", "despues": "…" },
      "comentario": "Tu comentario", "anclaje": { "inicio": 31, "fin": 53, "inicioBody": 80 }, "creado": "…" },
    { "id": "c…", "numero": 2, "tipo": "pin", "elemento": "<h2> \"Menú\"",
      "selector": "#menu > h2:nth-of-type(1)", "contexto": { "antes": "", "despues": "Menú" },
      "comentario": "Tu comentario", "anclaje": { "x": 0.5, "y": 0.2 }, "creado": "…" }
  ]
}
```

## Usarla en la PC

- Sin instalar nada: abre `www/index.html` en el navegador (doble clic).
- Como app instalable (PWA, funciona sin internet): sírvela por http(s), por ejemplo `npm start` y entra a `http://localhost:8080`.
  En Chrome/Edge aparece "Instalar RevisorHTML". Publicada en un hosting con https (GitHub Pages, Netlify…) también se instala desde el celular.

## Web en GitHub Pages

El workflow `.github/workflows/pages.yml` publica `www/` como sitio web en
`https://edsonacrota.github.io/RevisorHTML/` (se instala como app desde el navegador del celular o la PC).

1. Settings → Pages → Source: **GitHub Actions** (una sola vez).
2. Cada push a `main` publica la web (o lánzalo a mano en Actions → "Web en GitHub Pages").

En un repositorio privado, Pages solo está disponible con un plan de pago de GitHub.

## APK para Android

Cada push compila un APK de prueba (debug) con GitHub Actions y lo publica en **Releases**.

1. En el celular, con tu sesión de GitHub iniciada en el navegador, abre
   <https://github.com/EdsonAcrota/RevisorHTML/releases/latest/download/RevisorHTML.apk>
   (o entra a **Releases** y toca `RevisorHTML.apk`).
2. Abre el archivo descargado. Android pedirá permitir "instalar apps desconocidas" para el navegador; acéptalo y vuelve atrás para instalar.
3. En la app, "📂 Abrir" usa el selector de archivos de Android, "💾 Exportar JSON" abre el menú de compartir (Guardar en Drive, Archivos, WhatsApp…) y "🤖 Copiar para IA" copia al portapapeles.

También queda como artefacto `RevisorHTML-apk` (un `.zip`) en cada ejecución de **Actions → APK Android**.

Compilarlo en tu PC (requiere Node 24, JDK 21 y Android SDK):

```bash
npm ci
npx cap add android
npm run android:icons
npx cap sync android
cd android && ./gradlew assembleDebug   # APK en android/app/build/outputs/apk/debug/
```

## Desarrollo

- `www/`: la app (HTML, CSS y JS sin compilación). `js/anchor.js` ubica las marcas, `js/review.js` guarda, exporta y arma el texto para IA, `js/app.js` es la interfaz y `js/markdown.js` convierte los `.md` y recupera su fuente.
- `www/vendor/`: copias locales de marked 18.4.1, KaTeX 0.19.1 (solo fuentes `.woff2`) y highlight.js 11.12.0, para que todo funcione sin internet. Si agregas archivos aquí, súmalos a la lista de `www/sw.js`.
- `npm test`: pruebas del modelo y de punta a punta en PC y celular emulado (necesita `npm i --no-save playwright`).
