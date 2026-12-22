import { useEffect } from 'react';
import { Stack, useRootNavigationState, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { StoreProvider } from '../src/lib/store';
import { isBastaoNotificationData } from '../src/lib/notifications';
import { StatusBar } from 'expo-status-bar';

/**
 * Toque na notificação do Bastão → abre a aba Bastão.
 *
 * O estado do run já persiste em AsyncStorage (StoreProvider hidrata na
 * abertura), então a aba mostra o timer/etapa mesmo depois de o app ter
 * morrido — o toque só navega, nunca recria estado. Só navega quando o
 * payload é do Bastão (`isBastaoNotificationData`); qualquer outro
 * payload é ignorado (fail closed, nunca cai na Home sem contexto por
 * engano e nunca quebra a navegação). Inclui a resposta fria (app
 * morto, `getLastNotificationResponseAsync`) e a quente (listener).
 * Tudo em try/catch: na web as notificações não existem e nada aqui
 * pode quebrar a abertura do app.
 */
function NotificationTapHandler() {
  const router = useRouter();
  const navState = useRootNavigationState();
  const navReady = navState?.key != null;

  useEffect(() => {
    if (!navReady) return;
    const openBastao = (data: unknown) => {
      if (!isBastaoNotificationData(data)) return;
      try {
        router.push('/(tabs)/bastao');
      } catch (err) {
        console.warn('[bastao] falha ao abrir a aba pelo toque na notificação', err);
      }
    };
    let sub: Notifications.Subscription | undefined;
    try {
      sub = Notifications.addNotificationResponseReceivedListener((response) => {
        openBastao(response.notification.request.content.data);
      });
      void Notifications.getLastNotificationResponseAsync()
        .then((response) => {
          if (response) openBastao(response.notification.request.content.data);
        })
        .catch((err: unknown) => {
          console.warn('[bastao] falha ao ler a última resposta de notificação', err);
        });
    } catch (err) {
      console.warn('[bastao] notificações indisponíveis para deep link', err);
    }
    return () => {
      try {
        sub?.remove();
      } catch (err) {
        console.warn('[bastao] falha ao remover listener de notificação', err);
      }
    };
  }, [navReady, router]);

  return null;
}

export default function RootLayout() {
  return (
    <StoreProvider>
      <NotificationTapHandler />
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="agenda" />
        <Stack.Screen name="habitos" />
        <Stack.Screen name="metas" />
        <Stack.Screen name="contas" />
        <Stack.Screen name="saude" />
        <Stack.Screen name="so-meu" />
        <Stack.Screen name="configuracoes" />
        <Stack.Screen name="login" />
        <Stack.Screen name="privacidade" />
      </Stack>
    </StoreProvider>
  );
}
