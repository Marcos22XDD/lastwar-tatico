/**
 * Cliente Supabase (Expo). Se as variáveis não estiverem configuradas,
 * `supabase` é null e o app funciona em modo local (AsyncStorage),
 * para testar sem backend. Nada quebra sem Supabase — mas sem ele não
 * há sincronização entre os dois celulares nem push do servidor.
 *
 * Variáveis (ver .env.example):
 *   EXPO_PUBLIC_SUPABASE_URL
 *   EXPO_PUBLIC_SUPABASE_ANON_KEY
 * Nunca use a service_role no app.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anonKey);

// P2-12: sem `storage` o supabase-js guarda a sessão só em memória no
// React Native — o login não sobrevivia a fechar o app. Com AsyncStorage
// a sessão persiste (é o mesmo storage do estado local). `detectSessionInUrl`
// é falso: no app não há URL de retorno de e-mail para detectar.
export const supabase: SupabaseClient | null =
  isSupabaseConfigured && url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          storage: AsyncStorage,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
        },
      })
    : null;

/** Project ID do EAS (placeholder até `eas init`). */
export const easProjectId =
  (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
  '00000000-0000-0000-0000-000000000000';
