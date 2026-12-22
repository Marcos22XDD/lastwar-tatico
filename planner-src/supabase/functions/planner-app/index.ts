// Planner do Casal — PWA servida pela Edge Function (host autônomo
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
  path = decodeURIComponent(path).replace(/^\/+/, '');
  if (path === '') path = 'index.html';
  // Rotas do app (SPA): /bastao, /compras etc. caem no HTML da rota
  // exportada quando existe, senão no index.
  const candidates = [path, `${path}.html`, 'index.html'];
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
