// Gera supabase/functions/planner-app/{index,assets}.ts a partir de dist/.
// Motivo: a integração GitHub não cria repo nem escreve nos existentes
// (403, 22/12) e o token Cloudflare é só de IA — a Edge Function do
// Supabase é o host público autônomo de hoje. Quando o repo
// planner-do-casal existir no GitHub, o Pages assume (workflow pronto)
// e esta função pode ser aposentada.
// Uso: PLANNER_BASE_URL=/functions/v1/planner-app npx expo export --platform web
//      node scripts/build-static-function.mjs
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = new URL('../dist/', import.meta.url).pathname;
const outDir = new URL('../supabase/functions/planner-app/', import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.css': 'text/css',
};
const ext = (p) => p.slice(p.lastIndexOf('.'));

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const assets = {};
let rawTotal = 0;
let gzTotal = 0;
for (const file of walk(dist)) {
  const rel = relative(dist, file).split('\\').join('/');
  // Só Ionicons é usado (src/components/icons.tsx); as outras fontes
  // do @expo/vector-icons são peso morto no export.
  if (rel.includes('/Fonts/') && !rel.includes('Ionicons')) continue;
  if (rel === '_sitemap.html' || rel.endsWith('.map')) continue;
  const body = readFileSync(file);
  const gz = gzipSync(body, { level: 9 });
  rawTotal += body.length;
  gzTotal += gz.length;
  assets[rel] = [TYPES[ext(rel)] ?? 'application/octet-stream', gz.toString('base64')];
}

writeFileSync(join(outDir, 'assets.ts'),
  `// Gerado por scripts/build-static-function.mjs — não editar à mão.\n` +
  `export const ASSETS: Record<string, [string, string]> = ${JSON.stringify(assets)};\n`);

writeFileSync(join(outDir, 'index.ts'), `// Planner do Casal — PWA servida pela Edge Function (host autônomo
// enquanto o GitHub Pages não tem repo acessível; ver
// scripts/build-static-function.mjs). Somente arquivos públicos do
// build web; nenhum segredo aqui. verify_jwt=false de propósito:
// é um site público, igual ao GitHub Pages seria.
import { ASSETS } from './assets.ts';

const PREFIX = '/functions/v1/planner-app';

function decodeBase64(text: string): Uint8Array {
  const bin = atob(text);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new DecompressionStream('gzip');
  const decompressed = new Response(
    new Blob([bytes as BlobPart]).stream().pipeThrough(stream),
  );
  return new Uint8Array(await decompressed.arrayBuffer());
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  let path = url.pathname;
  if (path.startsWith(PREFIX)) path = path.slice(PREFIX.length);
  path = decodeURIComponent(path).replace(/^\\/+/, '');
  if (path === '') path = 'index.html';
  // Rotas do app (SPA): /bastao, /compras etc. caem no HTML da rota
  // exportada quando existe, senão no index.
  const candidates = [path, \`\${path}.html\`, 'index.html'];
  for (const candidate of candidates) {
    const asset = ASSETS[candidate];
    if (!asset) continue;
    const [contentType, base64] = asset;
    const body = await gunzip(decodeBase64(base64));
    const isHtml = contentType.startsWith('text/html');
    return new Response(body as BodyInit, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': isHtml || candidate === 'sw.js'
          ? 'no-cache'
          : 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  return new Response('Não encontrado', { status: 404 });
});
`);

console.log(`assets=${Object.keys(assets).length} raw=${(rawTotal / 1024).toFixed(0)}KB gz=${(gzTotal / 1024).toFixed(0)}KB`);
