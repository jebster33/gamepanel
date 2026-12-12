'use strict';

/**
 * Builds the click-around demo: the real dashboard from public/, with
 * demo/mock.js standing in for the server, as plain files any static host can
 * serve (GitHub Pages runs this, see .github/workflows/demo.yml).
 *
 *   node demo/build.js              writes dist/demo
 *   node demo/build.js --out=site   somewhere else
 *
 * Paths in the dashboard start at the site root ("/img/..."). GitHub Pages
 * serves a project under /<repo>/, so those are made relative here.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const outArg = process.argv.find((a) => a.startsWith('--out='));
const OUT = path.resolve(ROOT, outArg ? outArg.slice(6) : path.join('dist', 'demo'));
const STATIC = ['img', 'css', 'js', 'fonts'];

/** "/img/x.png" -> "img/x.png" (or "../img/x.png" from a stylesheet), only where a quote or url( opens it. */
function relativize(text, prefix) {
  const dirs = STATIC.join('|');
  return text.replace(new RegExp(`(["'\`(])/(${dirs})/`, 'g'), (_, open, dir) => `${open}${prefix}${dir}/`);
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dest = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copyDir(src, dest);
      continue;
    }
    const ext = path.extname(entry.name);
    if (ext === '.js' || ext === '.html') fs.writeFileSync(dest, relativize(fs.readFileSync(src, 'utf8'), ''));
    else if (ext === '.css') fs.writeFileSync(dest, relativize(fs.readFileSync(src, 'utf8'), '../'));
    else fs.copyFileSync(src, dest);
  }
}

function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const dir of STATIC) if (fs.existsSync(path.join(ROOT, 'public', dir))) copyDir(path.join(ROOT, 'public', dir), path.join(OUT, dir));

  // The recorded answers, with their image paths made relative like the rest.
  const fixtures = relativize(fs.readFileSync(path.join(__dirname, 'fixtures.json'), 'utf8'), '');
  fs.mkdirSync(path.join(OUT, 'demo'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'demo', 'data.js'), `window.GP_DEMO_DATA = ${JSON.stringify(JSON.parse(fixtures))};\n`);
  fs.copyFileSync(path.join(__dirname, 'mock.js'), path.join(OUT, 'demo', 'mock.js'));
  fs.copyFileSync(path.join(__dirname, 'demo.css'), path.join(OUT, 'demo', 'demo.css'));

  // index.html: the pretend server goes in before the dashboard's own scripts, and a small note says what this is.
  let html = relativize(fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8'), '');
  const main = html.match(/<script src="js\/main\.js[^"]*" type="module"><\/script>/);
  if (!main) throw new Error('public/index.html no longer loads js/main.js the way the demo expects');
  html = html.replace('<title>GamePanel</title>', '<title>GamePanel demo</title>\n    <meta name="description" content="Click around the GamePanel dashboard with made-up servers. Nothing here is real." />');
  html = html.replace('</head>', '    <link rel="stylesheet" href="demo/demo.css" />\n  </head>');
  html = html.replace(main[0], `<script src="demo/data.js"></script>\n    <script src="demo/mock.js"></script>\n    ${main[0]}`);
  const repo = require('../package.json').repository?.url?.replace(/^git\+|\.git$/g, '') || 'https://github.com/jebster33/gamepanel';
  html = html.replace(
    '</body>',
    `  <a class="demo-note" href="${repo}" target="_blank" rel="noopener"><span class="demo-dot"></span>Demo with made-up servers. Nothing here is real. <b>Get GamePanel</b></a>\n  </body>`
  );
  fs.writeFileSync(path.join(OUT, 'index.html'), html);
  // GitHub Pages runs Jekyll unless told not to, and Jekyll skips some folders.
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
  console.log(`Demo built in ${path.relative(ROOT, OUT) || '.'}`);
}

main();
