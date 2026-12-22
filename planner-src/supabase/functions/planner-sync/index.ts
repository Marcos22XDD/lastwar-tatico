// Planner do Casal — sincronização por pareamento (22/12/2026).
// Única porta do backend: tabelas planner_* têm RLS sem policy e só
// esta função (service_role) acessa. Ações:
//   create  {person}                 -> domicílio + código (24h, uso único) + token
//   join    {code, person}           -> token (código morre após o uso)
//   rotate  {token}                  -> código novo para outro aparelho
//   sync    {token, baseRev, doc}    -> pull (doc null) ou push otimista
//   push_key{token}                  -> chave pública VAPID (web push)
//   push_sub{token, subscription}    -> guarda assinatura de web push
//   health  {}                       -> ping (keepalive do free tier)
// Documento compartilhado passa por whitelist estrita: chave fora da
// lista ou item isPrivate=true = HTTP 400, nada é gravado.
import { sendWebPush, vapidKeys } from './webpush.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const chars = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}
function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// ——— PostgREST com service_role ———
async function db(path: string, init: RequestInit = {}): Promise<unknown> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`db ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
const dbGet = (path: string) => db(path) as Promise<Array<Record<string, unknown>>>;
const dbPost = (path: string, body: unknown) =>
  db(path, { method: 'POST', body: JSON.stringify(body) }) as Promise<Array<Record<string, unknown>>>;
const dbPatch = (path: string, body: unknown) =>
  db(path, { method: 'PATCH', body: JSON.stringify(body) }) as Promise<Array<Record<string, unknown>>>;

async function rateLimited(kind: string, ipHash: string, max: number, windowMin: number): Promise<boolean> {
  const since = new Date(Date.now() - windowMin * 60_000).toISOString();
  const rows = await dbGet(
    `planner_attempts?kind=eq.${kind}&ip_hash=eq.${ipHash}&attempted_at=gte.${since}&select=id`,
  );
  await dbPost('planner_attempts', { kind, ip_hash: ipHash });
  return rows.length >= max;
}

interface Device { id: string; household_id: string; person: string }
async function deviceByToken(token: unknown): Promise<Device | null> {
  if (typeof token !== 'string' || token.length < 20 || token.length > 128) return null;
  const hash = await sha256Hex(token);
  const rows = await dbGet(`planner_devices?token_hash=eq.${hash}&select=id,household_id,person`);
  return (rows[0] as unknown as Device) ?? null;
}

// ——— Whitelist do documento compartilhado ———
const TOP_KEYS = new Set([
  'v', 'updatedAt', 'tasks', 'shoppingLists', 'shoppingItems', 'wishlist',
  'templates', 'activeRun', 'purchases', 'pantry', 'priceHistory',
  'conscious', 'tombstones', 'endedRun',
]);
const ITEM_KEYS: Record<string, Set<string>> = {
  tasks: new Set(['id', 'title', 'owner', 'done', 'dueDate', 'priority', 'createdAt', 'updatedAt', 'isSeed']),
  shoppingLists: new Set(['id', 'name', 'icon', 'isCustom', 'createdAt']),
  shoppingItems: new Set(['id', 'listId', 'name', 'qty', 'unit', 'price', 'store', 'bought', 'boughtAt', 'month', 'createdAt', 'updatedAt', 'essential']),
  wishlist: new Set(['id', 'name', 'targetPrice', 'averagePrice', 'lowestPrice', 'lowestStore', 'offerUrl', 'source', 'belowAverage', 'lastCheckedAt', 'createdAt', 'reason', 'trigger', 'movedToCofrinho', 'status', 'coolingEndsAt', 'pipa', 'approvals', 'decidedAt']),
  templates: new Set(['id', 'name', 'steps']),
  purchases: new Set(['id', 'itemName', 'listId', 'qty', 'unit', 'price', 'store', 'date', 'essential']),
  pantry: new Set(['id', 'name', 'listId', 'qty', 'unit', 'cycleDays', 'lastBoughtAt', 'lastAskedAt', 'dismissedUntil']),
  priceHistory: new Set(['id', 'wishlistId', 'price', 'store', 'checkedAt']),
  tombstones: new Set(['kind', 'id', 'deletedAt']),
};
const STEP_KEYS = new Set(['id', 'templateStepId', 'title', 'durationMin', 'waitAfterPreviousMin', 'status', 'holder', 'endsAt', 'remainingMs', 'handoffs', 'doneBy', 'doneAt']);
const RUN_KEYS = new Set(['id', 'templateId', 'templateName', 'startedAt', 'steps', 'urgent', 'cancelled']);
const FORBIDDEN_KEYS = new Set(['isPrivate', 'privateOwner', 'healthLogs', 'notes', 'health', 'soMeu', 'currentPerson']);

function scanForbidden(value: unknown, depth: number): string | null {
  if (depth > 8) return 'profundidade';
  if (Array.isArray(value)) {
    for (const v of value) { const r = scanForbidden(v, depth + 1); if (r) return r; }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) {
        if (k === 'isPrivate' && v === false) continue;
        return k;
      }
      const r = scanForbidden(v, depth + 1);
      if (r) return r;
    }
  }
  return null;
}

function validateDoc(doc: unknown): string | null {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return 'doc inválido';
  const d = doc as Record<string, unknown>;
  for (const k of Object.keys(d)) if (!TOP_KEYS.has(k)) return `chave não permitida: ${k}`;
  if (d.v !== 1) return 'versão inválida';
  const forbidden = scanForbidden(doc, 0);
  if (forbidden) return `campo privado proibido: ${forbidden}`;
  for (const [collection, allowed] of Object.entries(ITEM_KEYS)) {
    const arr = d[collection];
    if (!Array.isArray(arr)) return `${collection} deve ser lista`;
    if (arr.length > 2000) return `${collection} grande demais`;
    for (const item of arr) {
      if (!item || typeof item !== 'object') return `${collection}: item inválido`;
      for (const k of Object.keys(item as object)) {
        if (!allowed.has(k)) return `${collection}: campo não permitido: ${k}`;
      }
      const id = (item as Record<string, unknown>).id;
      if (typeof id !== 'string' || id.length === 0 || id.length > 128) return `${collection}: id inválido`;
      if (collection === 'templates') {
        const steps = (item as Record<string, unknown>).steps;
        if (!Array.isArray(steps) || steps.length > 50) return 'templates: steps inválido';
        for (const step of steps) {
          for (const k of Object.keys(step as object)) {
            if (!STEP_KEYS.has(k)) return `templates.steps: campo não permitido: ${k}`;
          }
        }
      }
    }
  }
  if (d.activeRun !== null) {
    if (!d.activeRun || typeof d.activeRun !== 'object') return 'activeRun inválido';
    const run = d.activeRun as Record<string, unknown>;
    for (const k of Object.keys(run)) if (!RUN_KEYS.has(k)) return `activeRun: campo não permitido: ${k}`;
    if (!Array.isArray(run.steps) || run.steps.length > 50) return 'activeRun.steps inválido';
    for (const step of run.steps as Array<Record<string, unknown>>) {
      for (const k of Object.keys(step)) if (!STEP_KEYS.has(k)) return `activeRun.steps: campo não permitido: ${k}`;
      if (step.holder !== 'marcos' && step.holder !== 'rhayanne') return 'activeRun.steps: holder inválido';
    }
  }
  if (!d.conscious || typeof d.conscious !== 'object' || Array.isArray(d.conscious)) return 'conscious inválido';
  if (JSON.stringify(doc).length > 512 * 1024) return 'documento maior que 512KB';
  return null;
}

// ——— Web push do Bastão (genérico, sem título na tela bloqueada) ———
async function maybePushBastao(
  householdId: string,
  sender: Device,
  prevDoc: Record<string, unknown> | null,
  nextDoc: Record<string, unknown>,
): Promise<void> {
  try {
    const prevRun = (prevDoc?.activeRun ?? null) as Record<string, unknown> | null;
    const nextRun = (nextDoc.activeRun ?? null) as Record<string, unknown> | null;
    if (!nextRun) return;
    const stepOf = (run: Record<string, unknown> | null) =>
      ((run?.steps as Array<Record<string, unknown>>) ?? [])
        .find((s) => ['running', 'paused', 'ringing'].includes(String(s.status))) ?? null;
    const prevStep = stepOf(prevRun);
    const nextStep = stepOf(nextRun);
    if (!nextStep) return;
    const isNewRun = !prevRun || prevRun.id !== nextRun.id;
    const becameUrgent = nextRun.urgent === true && prevRun?.urgent !== true;
    const holderChanged = prevStep != null && prevStep.holder !== nextStep.holder;
    const startedRinging = nextStep.status === 'ringing' && prevStep?.status !== 'ringing';
    if (!isNewRun && !becameUrgent && !holderChanged && !startedRinging) return;
    const holder = String(nextStep.holder);
    const devices = await dbGet(
      `planner_devices?household_id=eq.${householdId}&select=id,person,push_subscription`,
    );
    const targets = devices.filter(
      (d) => d.id !== sender.id && d.push_subscription &&
        (holderChanged || startedRinging || becameUrgent ? d.person === holder || d.person !== sender.person : d.person !== sender.person),
    );
    if (targets.length === 0) return;
    const keys = await vapidKeys(dbGet, dbPost);
    const payload = JSON.stringify({
      title: 'Passa o Bastão',
      body: nextRun.urgent ? 'Urgente: sua vez no Bastão. Toque para abrir.' : 'Sua vez no Bastão. Toque para abrir.',
      url: './bastao',
      tag: 'bastao',
    });
    await Promise.allSettled(targets.map((d) =>
      sendWebPush(d.push_subscription as never, payload, keys),
    ));
  } catch (err) {
    console.warn('[planner-sync] push falhou (sync segue)', err);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'método não suportado' }, 405);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }
  const action = String(body.action ?? '');
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'sem-ip';
  const ipHash = await sha256Hex(ip);

  try {
    if (action === 'health') return json({ ok: true });

    if (action === 'create') {
      const person = body.person;
      if (person !== 'marcos' && person !== 'rhayanne') return json({ error: 'person inválido' }, 400);
      if (await rateLimited('create', ipHash, 5, 60 * 24)) {
        return json({ error: 'muitas criações deste endereço hoje — tente amanhã' }, 429);
      }
      const code = randomCode();
      const token = randomToken();
      const [household] = await dbPost('planner_households', {
        code_hash: await sha256Hex(normalizeCode(code)),
        code_expires_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
      });
      const [device] = await dbPost('planner_devices', {
        household_id: household.id, person, token_hash: await sha256Hex(token),
      });
      await dbPost('planner_shared_docs', { household_id: household.id, rev: 0, doc: {}, updated_by: device.id });
      return json({ householdId: household.id, code, token, person, rev: 0, doc: null });
    }

    if (action === 'join') {
      const person = body.person;
      const code = typeof body.code === 'string' ? normalizeCode(body.code) : '';
      if (person !== 'marcos' && person !== 'rhayanne') return json({ error: 'person inválido' }, 400);
      if (code.length !== 8) return json({ error: 'código inválido' }, 400);
      if (await rateLimited('join', ipHash, 10, 10)) {
        return json({ error: 'muitas tentativas — espere 10 minutos' }, 429);
      }
      const [household] = await dbGet(
        `planner_households?code_hash=eq.${await sha256Hex(code)}&select=id,code_expires_at`,
      );
      if (!household || new Date(String(household.code_expires_at)) < new Date()) {
        return json({ error: 'código não encontrado ou vencido — gere um novo no outro celular' }, 404);
      }
      const devices = await dbGet(`planner_devices?household_id=eq.${household.id}&select=id`);
      if (devices.length >= 4) return json({ error: 'limite de 4 aparelhos neste domicílio' }, 409);
      const token = randomToken();
      await dbPost('planner_devices', {
        household_id: household.id, person, token_hash: await sha256Hex(token),
      });
      // Código de uso único: morre depois que o parceiro entra.
      await dbPatch(`planner_households?id=eq.${household.id}`, { code_hash: null, code_expires_at: null });
      const [shared] = await dbGet(`planner_shared_docs?household_id=eq.${household.id}&select=rev,doc`);
      return json({
        householdId: household.id, token, person,
        rev: shared?.rev ?? 0,
        doc: shared && Number(shared.rev) > 0 ? shared.doc : null,
      });
    }

    // Daqui em diante, tudo exige token de aparelho.
    const device = await deviceByToken(body.token);
    if (!device) return json({ error: 'aparelho não reconhecido — pareie de novo' }, 401);
    void dbPatch(`planner_devices?id=eq.${device.id}`, { last_seen_at: new Date().toISOString() })
      .catch(() => undefined);

    if (action === 'rotate') {
      const code = randomCode();
      await dbPatch(`planner_households?id=eq.${device.household_id}`, {
        code_hash: await sha256Hex(normalizeCode(code)),
        code_expires_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
      });
      return json({ code });
    }

    if (action === 'push_key') {
      const keys = await vapidKeys(dbGet, dbPost);
      return json({ publicKey: keys.publicKeyB64 });
    }

    if (action === 'push_sub') {
      const sub = body.subscription as Record<string, unknown> | null;
      if (!sub || typeof sub.endpoint !== 'string' || !sub.endpoint.startsWith('https://')) {
        return json({ error: 'assinatura inválida' }, 400);
      }
      await dbPatch(`planner_devices?id=eq.${device.id}`, { push_subscription: sub });
      return json({ ok: true });
    }

    if (action === 'sync') {
      const [shared] = await dbGet(
        `planner_shared_docs?household_id=eq.${device.household_id}&select=rev,doc`,
      );
      const currentRev = Number(shared?.rev ?? 0);
      const currentDoc = currentRev > 0 ? (shared.doc as Record<string, unknown>) : null;
      if (body.doc == null) {
        return json({ rev: currentRev, doc: currentDoc, conflict: false });
      }
      const invalid = validateDoc(body.doc);
      if (invalid) return json({ error: invalid }, 400);
      const baseRev = Number(body.baseRev ?? -1);
      if (baseRev !== currentRev) {
        return json({ rev: currentRev, doc: currentDoc, conflict: true });
      }
      const nextRev = currentRev + 1;
      // Update condicionado à revisão: dois pushes simultâneos, um vence.
      const updated = await dbPatch(
        `planner_shared_docs?household_id=eq.${device.household_id}&rev=eq.${currentRev}`,
        { rev: nextRev, doc: body.doc, updated_at: new Date().toISOString(), updated_by: device.id },
      );
      if (updated.length === 0) {
        const [fresh] = await dbGet(
          `planner_shared_docs?household_id=eq.${device.household_id}&select=rev,doc`,
        );
        return json({ rev: Number(fresh?.rev ?? 0), doc: fresh?.doc ?? null, conflict: true });
      }
      void maybePushBastao(device.household_id, device, currentDoc, body.doc as Record<string, unknown>);
      return json({ rev: nextRev, doc: body.doc, conflict: false });
    }

    return json({ error: 'ação desconhecida' }, 400);
  } catch (err) {
    console.error('[planner-sync]', err);
    return json({ error: 'erro interno — tente de novo' }, 500);
  }
});
