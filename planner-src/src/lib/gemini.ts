/**
 * Cliente da IA no app — via Edge Function, nunca com a chave no celular.
 *
 * - Leitura de nota fiscal: o app envia a foto para a Edge Function
 *   `parse-receipt`, que chama a API do Gemini (plano gratuito do Google
 *   AI Studio, modelo Flash) com a chave guardada como secret do Supabase
 *   (GEMINI_API_KEY). Sem a chave configurada, a função responde
 *   `ai_available: false` e o app cai para o preenchimento manual —
 *   nada quebra e nada é inventado.
 * - Categorização e gerador do mês: primeiro o dicionário local
 *   (categorize.ts, grátis e instantâneo); a IA só é usada quando o
 *   casal pede a métrica 2 do gerador. O prompt pede no máximo 3
 *   sugestões complementares e o app mostra que são sugestões.
 *
 * Por que Gemini e não outra? Plano gratuito sem cartão, bom em ler
 * foto (multimodal) e barato no pago (Flash ~US$ 0,30 / 1M tokens de
 * entrada). No plano gratuito, os dados podem ser usados pelo Google
 * para melhorar os produtos — por isso a nota fiscal vai sem dados
 * pessoais (só a foto do cupom) e o casal pode apagar o histórico.
 */
import { supabase } from './supabase';

export interface ParsedReceiptItem {
  name: string;
  qty?: number;
  unit?: string;
  price?: number;
}

export interface ParsedReceipt {
  ai_available: boolean;
  store?: string;
  date?: string;
  items: ParsedReceiptItem[];
  total?: number;
  /** Mensagem para exibir quando a IA não está disponível. */
  message?: string;
}

/** Envia a foto da nota (base64) para a Edge Function e devolve o parse. */
export async function parseReceiptImage(base64: string): Promise<ParsedReceipt> {
  if (!supabase) {
    return { ai_available: false, items: [], message: 'Sem Supabase configurado — preencha os dados manualmente.' };
  }
  const { data, error } = await supabase.functions.invoke<ParsedReceipt>('parse-receipt', {
    body: { image_base64: base64 },
  });
  if (error || !data) {
    return { ai_available: false, items: [], message: 'Não consegui ler a nota agora — preencha os dados manualmente.' };
  }
  return data;
}
