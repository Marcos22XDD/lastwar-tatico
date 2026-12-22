// Teste fim-a-fim da sincronização com dois clientes simulados.
// Uso: PLANNER_ANON_KEY=... node scripts/e2e-sync.mjs
// Cria um domicílio de teste no Supabase real e exercita:
// criar -> entrar com código -> Marcos inicia Bastão urgente ->
// Rhayanne vê -> Rhayanne assume -> Marcos vê -> documento com item
// privado é REJEITADO pelo servidor -> código reusado falha.
const BASE = process.env.PLANNER_SYNC_URL
  ?? 'https://szrymhocsdoqeuykurba.supabase.co/functions/v1/planner-sync';
const ANON = process.env.PLANNER_ANON_KEY;
if (!ANON) { console.error('defina PLANNER_ANON_KEY'); process.exit(2); }

async function call(body) {
  const res = await fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: `Bearer ${ANON}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`);
  if (!cond) process.exitCode = 1;
}
const emptyDoc = (patch = {}) => ({
  v: 1, updatedAt: new Date().toISOString(),
  tasks: [], shoppingLists: [], shoppingItems: [], wishlist: [], templates: [],
  activeRun: null, purchases: [], pantry: [], priceHistory: [],
  conscious: {}, tombstones: [], endedRun: null, ...patch,
});

const health = await call({ action: 'health' });
check('health', health.status === 200 && health.data.ok === true);

const created = await call({ action: 'create', person: 'marcos' });
check('criar domicílio', created.status === 200 && !!created.data.code && !!created.data.token,
  `code=${created.data.code}`);
const { code, token: marcosToken } = created.data;

const joined = await call({ action: 'join', code, person: 'rhayanne' });
check('Rhayanne entra com código', joined.status === 200 && !!joined.data.token);
const rhayanneToken = joined.data.token;

const reuse = await call({ action: 'join', code, person: 'rhayanne' });
check('código de uso único não reusa', reuse.status === 404, `status=${reuse.status}`);

const run = {
  id: 'run-e2e-1', templateId: 'roupa', templateName: 'Roupa',
  startedAt: new Date().toISOString(), urgent: true, cancelled: false,
  steps: [{ id: 'step-1', templateStepId: 'a', title: 'Recolher a roupa', status: 'ringing', holder: 'marcos', handoffs: 0, endsAt: new Date().toISOString() }],
};
const task = { id: 'task-e2e', title: 'Comprar ração', owner: 'ambos', done: false, priority: 'media', createdAt: new Date().toISOString() };
const push1 = await call({ action: 'sync', token: marcosToken, baseRev: 0, doc: emptyDoc({ activeRun: run, tasks: [task] }) });
check('Marcos inicia Bastão urgente + tarefa', push1.status === 200 && push1.data.rev === 1, `rev=${push1.data.rev}`);

const pullR = await call({ action: 'sync', token: rhayanneToken, doc: null });
check('Rhayanne vê Bastão urgente e tarefa',
  pullR.data.doc?.activeRun?.urgent === true &&
  pullR.data.doc?.activeRun?.steps[0]?.holder === 'marcos' &&
  pullR.data.doc?.tasks[0]?.title === 'Comprar ração');

const assumed = structuredClone(pullR.data.doc);
assumed.updatedAt = new Date().toISOString();
assumed.activeRun.steps[0].holder = 'rhayanne';
assumed.activeRun.steps[0].handoffs = 1;
assumed.activeRun.steps[0].status = 'running';
const push2 = await call({ action: 'sync', token: rhayanneToken, baseRev: pullR.data.rev, doc: assumed });
check('Rhayanne assume o Bastão', push2.status === 200 && push2.data.rev === 2);

const pullM = await call({ action: 'sync', token: marcosToken, doc: null });
check('Marcos vê que Rhayanne assumiu',
  pullM.data.doc?.activeRun?.steps[0]?.holder === 'rhayanne' &&
  pullM.data.doc?.activeRun?.steps[0]?.handoffs === 1);

const conflict = await call({ action: 'sync', token: marcosToken, baseRev: 0, doc: emptyDoc() });
check('push com revisão velha vira conflito (não sobrescreve)',
  conflict.data.conflict === true && conflict.data.rev === 2);

const privateDoc = emptyDoc({
  tasks: [{ id: 't-priv', title: 'Segredo', owner: 'marcos', done: false, priority: 'alta', createdAt: new Date().toISOString(), isPrivate: true }],
});
const rejected = await call({ action: 'sync', token: marcosToken, baseRev: 2, doc: privateDoc });
check('servidor rejeita item Só meu', rejected.status === 400, `status=${rejected.status} erro=${rejected.data.error}`);

const badToken = await call({ action: 'sync', token: 'token-inventado-1234567890', doc: null });
check('token inventado é recusado', badToken.status === 401);

const pushKey = await call({ action: 'push_key', token: marcosToken });
check('chave VAPID gerada', pushKey.status === 200 && typeof pushKey.data.publicKey === 'string' && pushKey.data.publicKey.length > 80);

console.log(process.exitCode ? 'E2E FALHOU' : 'E2E OK');
