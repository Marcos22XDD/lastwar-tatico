// Edge Function: push-handoff — push do Passa o Bastão via Expo Push.
// Adaptada do app Next.js (que usava FCM direto): no Expo, o push vai
// pelo serviço Expo Push (https://exp.host/--/api/v2/push/send), que
// entrega no APNs (iOS) e no FCM (Android). Para iOS funcionar, o
// projeto EAS precisa do APNs configurado (ver README / docs).
//   supabase functions deploy push-handoff
//   Agendar 1x/min (pg_cron ou GitHub Actions) com header x-handoff-secret.
// Procura etapas running/ringing cujo ends_at + tolerância já passou e
// que ainda não foram avisadas (handoff_notified_at nulo) e envia o
// push para os tokens Expo do OUTRO parceiro em device_tokens.
//
// PRIVACIDADE (P2-12): etapa "Só meu" NUNCA vira push — nem o título,
// nem a existência da tarefa podem chegar ao outro celular. A etapa é
// marcada como avisada mesmo sem push (is_private nunca muda, então
// não há o que reprocessar depois). A coluna is_private e o RLS vêm
// da migration 0006; sem ela, a coluna não existe e o select abaixo
// falha — a função responde 500 em vez de vazar dado privado.
// O cliente JÁ escreve chore_runs/chore_step_runs (ver
// src/lib/bastao-sync.ts + o efeito do run ativo em src/lib/store.tsx):
// com login + domicílio, o run ativo aparece aqui e o push dispara.
// Sem login, o run fica só no aparelho e a função encontra zero etapas.
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const GRACE_MS = 5 * 60_000;

serve(async (req) => {
  if (req.headers.get('x-handoff-secret') !== Deno.env.get('HANDOFF_SECRET')) {
    return new Response('unauthorized', { status: 401 });
  }
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const { data: steps, error } = await supabase
    .from('chore_step_runs')
    .select('*, chore_runs!inner(household_id, urgent)')
    .in('status', ['running', 'ringing'])
    .is('handoff_notified_at', null)
    .not('ends_at', 'is', null);
  if (error) {
    // Ex.: migration 0006 ainda não aplicada (sem is_private) — falha
    // fechada: não envia nada, não vaza título de etapa privada.
    return Response.json({ sent: 0, error: 'chore_step_runs indisponível — aplique a migration 0006' }, { status: 500 });
  }

  let sent = 0;
  let skippedPrivate = 0;
  for (const step of steps ?? []) {
    const run = step.chore_runs;
    if (!run || typeof run.household_id !== 'string') continue;
    // Etapa privada: nunca vira push. Marca como avisada para não
    // reprocessar a cada minuto (is_private nunca muda depois).
    if (step.is_private) {
      skippedPrivate++;
      await supabase.from('chore_step_runs').update({ handoff_notified_at: new Date().toISOString() }).eq('id', step.id);
      continue;
    }
    if (step.holder !== 'marcos' && step.holder !== 'rhayanne') continue;
    const endsAt = new Date(step.ends_at).getTime();
    if (Number.isNaN(endsAt)) continue;
    const grace = run.urgent ? 0 : GRACE_MS;
    if (Date.now() < endsAt + grace) continue;
    const other = step.holder === 'marcos' ? 'rhayanne' : 'marcos';
    const { data: tokens } = await supabase
      .from('device_tokens')
      .select('token')
      .eq('household_id', run.household_id)
      .eq('person', other);
    const title = typeof step.title === 'string' && step.title.trim() !== '' ? step.title : 'uma tarefa do Bastão';
    const messages = (tokens ?? []).map((t) => ({
      to: t.token,
      title: `${other === 'marcos' ? 'Marcos' : 'Rhayanne'}, sua vez?`,
      body: `"${title}" não foi concluída. Você pode assumir no Bastão.`,
      sound: 'default',
    }));
    if (messages.length > 0) {
      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(messages),
      });
      sent += messages.length;
    }
    await supabase.from('chore_step_runs').update({ handoff_notified_at: new Date().toISOString() }).eq('id', step.id);
  }
  return Response.json({ sent, skippedPrivate });
});
