// Edge Function: parse-receipt — lê foto/print de nota fiscal com Gemini.
// Chave: secret GEMINI_API_KEY (plano gratuito do Google AI Studio).
//   supabase secrets set GEMINI_API_KEY='sua-chave'
// Sem a chave, responde ai_available:false e o app cai para o
// preenchimento manual — nada quebra e nada é inventado.
// Modelo: gemini-2.5-flash (multimodal, barato). A foto enviada é só
// o cupom — sem dados pessoais do casal no prompt.
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

const GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

serve(async (req) => {
  try {
    const { image_base64 } = await req.json();
    if (!image_base64) {
      return Response.json({ ai_available: false, items: [], message: 'Nenhuma imagem enviada.' });
    }
    const key = Deno.env.get('GEMINI_API_KEY');
    if (!key) {
      return Response.json({
        ai_available: false,
        items: [],
        message: 'IA não configurada (sem GEMINI_API_KEY) — preencha manualmente.',
      });
    }
    const res = await fetch(`${GEMINI_URL}?key=${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: 'Leia esta nota fiscal / cupom fiscal brasileiro e devolva SOMENTE um JSON válido, sem markdown: {"store": "nome do mercado", "date": "AAAA-MM-DD", "total": 0.0, "items": [{"name": "produto", "qty": 1, "unit": "un", "price": 0.0}]}. Use unit em kg, g, L, ml, mg ou un. Se não conseguir ler, devolva {"store": null, "items": []}.',
              },
              { inline_data: { mime_type: 'image/jpeg', data: image_base64 } },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) {
      return Response.json({ ai_available: false, items: [], message: 'A IA devolveu um erro — preencha manualmente.' });
    }
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const parsed = JSON.parse(text);
    return Response.json({
      ai_available: true,
      store: parsed.store ?? undefined,
      date: parsed.date ?? undefined,
      total: parsed.total ?? undefined,
      items: Array.isArray(parsed.items) ? parsed.items : [],
    });
  } catch {
    return Response.json({ ai_available: false, items: [], message: 'Não consegui ler a nota — preencha manualmente.' });
  }
});
