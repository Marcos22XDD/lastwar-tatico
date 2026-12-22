// Prepara dist-single/ (SPA) para push via GitHub MCP (só texto UTF-8).
//
// POR QUE SPA E NÃO "static": o export estático do SDK 58 gera HTML de
// SSR SEM o bundle JS e SEM o stylesheet do React Native Web — a página
// abre como texto cru sem layout (bug provado em 22/12/2026, print do
// Marcos no Android). O output "single" gera o index.html com os
// scripts certos. Deep links ganham stubs <rota>.html (cópia do index)
// porque o GitHub Pages serve /planner/bastao a partir de bastao.html.
// - fonte Ionicons (binário) vira CDN jsDelivr na versão exata do pacote
// - outras fontes do @expo/vector-icons são removidas (não usadas)
// - ícones PNG viram SVG texto + apple-touch-icon em data URI
// Saída em ../planner-do-casal-repo/planner/ pronta para push-files.
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, rmSync, copyFileSync, renameSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';

const root = new URL('../', import.meta.url).pathname;
const dist = join(root, 'dist-single');
const out = join(root, '..', 'planner-do-casal-repo', 'planner');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const FONT_CDN = 'https://cdn.jsdelivr.net/npm/@expo/vector-icons@15.0.2/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf';
const icon180 = readFileSync(join(root, 'public/icon-180.png')).toString('base64');
const appleIcon = `data:image/png;base64,${icon180}`;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

let kept = 0;
for (const file of walk(dist)) {
  const rel = relative(dist, file).split('\\').join('/');
  if (rel.endsWith('.png') || rel.endsWith('.png.b64') || rel.endsWith('.ttf')) continue;
  if (rel === '_sitemap.html' || rel === 'metadata.json') continue;
  const dest = join(out, rel);
  mkdirSync(dirname(dest), { recursive: true });
  if (rel.endsWith('.js') || rel.endsWith('.html')) {
    let text = readFileSync(file, 'utf8');
    // Asset da fonte Ionicons -> CDN (mesma versão do package.json)
    text = text.replace(/\/lastwar-tatico\/planner\/assets\/[^"']*Ionicons[^"']*\.ttf/g, FONT_CDN);
    text = text.replace(/assets\/node_modules\/@expo\/vector-icons[^"']*Ionicons[^"']*\.ttf/g, FONT_CDN);
    if (rel.endsWith('.html')) {
      text = text.replace(/href="\.\/icon-180\.png"/g, `href="${appleIcon}"`);
      text = text.replace(/href="\.\/icon-192\.png"/g, 'href="./icon.svg"');
    }
    writeFileSync(dest, text);
  } else if (rel === 'manifest.webmanifest') {
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    manifest.icons = [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }];
    writeFileSync(dest, JSON.stringify(manifest));
  } else if (rel === 'sw.js') {
    const text = readFileSync(file, 'utf8')
      .replaceAll('./icon-192.png', './icon.svg');
    writeFileSync(dest, text);
  } else {
    copyFileSync(file, dest);
  }
  kept += 1;
}

writeFileSync(join(out, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#0F766E"/><circle cx="176" cy="336" r="72" fill="#ffffff"/><circle cx="336" cy="176" r="72" fill="#ffffff" opacity="0.85"/><rect x="216" y="216" width="80" height="80" rx="20" fill="#ffffff" transform="rotate(45 256 256)"/></svg>\n`);
console.log(`planner/ pronto: ${kept + 1} arquivos texto`);

// Stubs de rota (deep link no GitHub Pages) + trava anti-regressão:
// se o index não referenciar o bundle, o build está quebrado e nada
// pode ser publicado.
// GitHub Pages roda Jekyll e NÃO serve pastas começando com "_"
// (provado 22/12: /planner/_expo/... = 404, sem .nojekyll na raiz do
// repo). Renomear para expo/ e reescrever as referências evita mexer
// no site vizinho que compartilha o repo.
if (existsSync(join(out, '_expo'))) {
  renameSync(join(out, '_expo'), join(out, 'expo'));
}
// Idem para arquivos começando com "_" (__common, __expo-metro-runtime,
// _layout): o Jekyll não serve nenhum. Tira os underscores iniciais do
// nome e reescreve as referências pelo nome do arquivo.
const renamed = new Map();
for (const file of walk(out)) {
  const base = file.split('/').pop();
  if (base.startsWith('_')) {
    const clean = base.replace(/^_+/, '');
    renameSync(file, join(dirname(file), clean));
    renamed.set(base, clean);
  }
}
for (const file of walk(out)) {
  if (file.endsWith('.js') || file.endsWith('.html')) {
    let text = readFileSync(file, 'utf8');
    const before = text;
    text = text.replaceAll('_expo/', 'expo/');
    for (const [from, to] of renamed) text = text.replaceAll(from, to);
    if (text !== before) writeFileSync(file, text);
  }
}
const indexHtml = readFileSync(join(out, 'index.html'), 'utf8');
if (!indexHtml.includes('expo/static/js/web/entry-')) {
  throw new Error('index.html sem bundle JS — export quebrado, publicação abortada');
}
const ROUTES = ['bastao', 'compras', 'tarefas', 'mais', 'agenda', 'habitos', 'metas', 'contas', 'saude', 'so-meu', 'configuracoes', 'login', 'privacidade'];
for (const route of ROUTES) writeFileSync(join(out, `${route}.html`), indexHtml);
console.log(`stubs de rota: ${ROUTES.length} + index com bundle verificado`);
