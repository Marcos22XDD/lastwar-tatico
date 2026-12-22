import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

/**
 * HTML raiz da versão web/PWA: manifest, ícone da tela inicial do
 * iPhone e registro do service worker (cache + web push).
 * Caminhos relativos para funcionar sob /planner-do-casal/ no
 * GitHub Pages e na raiz em qualquer outro host.
 */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <title>Planner do Casal</title>
        <meta name="description" content="Agenda, tarefas, compras e Passa o Bastão para o casal." />
        <link rel="manifest" href="./manifest.webmanifest" />
        <meta name="theme-color" content="#0F766E" />
        <link rel="icon" href="./icon-192.png" />
        <link rel="apple-touch-icon" href="./icon-180.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Planner Casal" />
        <ScrollViewStyleReset />
        <script
          dangerouslySetInnerHTML={{
            __html: `if ('serviceWorker' in navigator) { var hadController = !!navigator.serviceWorker.controller; var reloading = false; navigator.serviceWorker.addEventListener('controllerchange', function () { if (hadController && !reloading) { reloading = true; window.location.reload(); } }); window.addEventListener('load', function () { navigator.serviceWorker.register('./sw.js').then(function (reg) { reg.update().catch(function () {}); }).catch(function () {}); }); }`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
