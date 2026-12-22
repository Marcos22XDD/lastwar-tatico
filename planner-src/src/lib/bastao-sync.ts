/**
 * Bastão no servidor — escrita e leitura do run ativo (P2-12, fix-up).
 *
 * Tudo best-effort e só chamado quando há login + domicílio: sem
 * Supabase, sem sessão ou sem vínculo, o chamador nem chega aqui e o
 * app segue 100% local. Erro de rede/RLS nunca quebra o uso local —
 * devolve false/null e o run continua valendo no aparelho.
 *
 * Privacidade: só etapas NÃO privadas sobem (buildChoreStepRow devolve
 * null para "Só meu"); run todo privado não sobe (buildChoreRunRow).
 * Ao terminar/cancelar, o run é APAGADO do servidor (cascade apaga as
 * etapas) — sem linha, a push-handoff não avisa ninguém e o outro
 * celular não adota um run morto.
 */
import { supabase } from './supabase';
import {
  buildChoreRunRow, buildChoreStepRow, hasActiveStep, runFromRows,
} from './sync';
import type { ChoreRun } from './types';

/** Espelha o run ativo no servidor. false = não subiu (nada quebrou). */
export async function pushBastaoRun(run: ChoreRun, householdId: string): Promise<boolean> {
  if (!supabase) return false;
  const runRow = buildChoreRunRow(run, householdId);
  if (!runRow) return false;
  try {
    const { error } = await supabase.from('chore_runs').upsert(runRow);
    if (error) return false;
    for (let i = 0; i < run.steps.length; i++) {
      const stepRow = buildChoreStepRow(run.steps[i], run.id, i);
      if (!stepRow) continue;
      const { error: stepError } = await supabase.from('chore_step_runs').upsert(stepRow);
      if (stepError) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Apaga o run do servidor (fim ou cancelamento). Best-effort. */
export async function deleteBastaoRun(runId: string): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('chore_runs').delete().eq('id', runId);
  } catch { /* o run local já acabou; o servidor fica órfão até a próxima limpeza */ }
}

/**
 * O run ativo mais recente do domicílio, ou null. Só devolve run com
 * etapa em andamento — run terminado/cancelado não é adotado.
 * `chore_step_runs` não tem `household_id`: as etapas são lidas pelo
 * `run_id` do run escolhido (o RLS 0006 já limita ao domicílio).
 */
export async function fetchLatestActiveRun(householdId: string): Promise<ChoreRun | null> {
  if (!supabase) return null;
  try {
    const { data: runs, error } = await supabase
      .from('chore_runs')
      .select('*')
      .eq('household_id', householdId)
      .eq('cancelled', false)
      .order('started_at', { ascending: false })
      .limit(1);
    if (error || !runs || runs.length === 0) return null;
    const runRow = runs[0] as Record<string, unknown>;
    const { data: steps, error: stepsError } = await supabase
      .from('chore_step_runs')
      .select('*')
      .eq('run_id', runRow.id)
      .order('position', { ascending: true });
    if (stepsError || !steps) return null;
    const run = runFromRows(runRow, steps as Array<Record<string, unknown>>);
    if (!run || run.cancelled || !hasActiveStep(run)) return null;
    return run;
  } catch {
    return null;
  }
}
