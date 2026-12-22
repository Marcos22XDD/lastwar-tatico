import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Share, Text, View, type TextInputProps } from 'react-native';
import { Link } from 'expo-router';
import { useStore } from '../src/lib/store';
import { styles, Screen, Btn, Chip, Field, GREEN, BORDER } from '../src/components/ui';
import { Icon, CheckBox } from '../src/components/icons';
import { isSupabaseConfigured } from '../src/lib/supabase';
import { cofrinhoProgress, TECHNIQUE_LABELS, type CoolingTechnique } from '../src/lib/conscious-buying';
import { savingProgress } from '../src/lib/positive';
import { formatBRL } from '../src/lib/pricing';
import { currentMonth } from '../src/lib/seed';
import {
  parseMoneyInput, validateConsciousDraft,
  type ConsciousDraftInput,
} from '../src/lib/settings-validation';

const ERROR_COLOR = '#B91C1C';

/** Campo numérico com rótulo e erro inline em português, logo abaixo. */
function NumField({ label, value, onChange, error, keyboardType }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  keyboardType?: TextInputProps['keyboardType'];
}) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.small}>{label}</Text>
      <Field keyboardType={keyboardType} value={value} onChangeText={onChange} />
      {error ? <Text style={{ color: ERROR_COLOR, fontSize: 13, marginTop: 4 }}>{error}</Text> : null}
    </View>
  );
}

export default function ConfiguracoesScreen() {
  const { exportJSON, importJSON, state, updateConsciousSettings, contributeCofrinho, auth } = useStore();
  const [msg, setMsg] = useState('');
  const c = state.conscious;

  // Campos numéricos (texto local; "Salvar" aplica de uma vez).
  const [sevenDays, setSevenDays] = useState(String(c.sevenDays));
  const [tierSmallMax, setTierSmallMax] = useState(String(c.tierSmallMax));
  const [tierMediumMax, setTierMediumMax] = useState(String(c.tierMediumMax));
  const [coisinhasCap, setCoisinhasCap] = useState(String(c.coisinhasCap));
  const [smallThreshold, setSmallThreshold] = useState(String(c.smallItemThreshold));
  const [desiresBudget, setDesiresBudget] = useState(String(c.desiresBudget));
  const [monthlyIncome, setMonthlyIncome] = useState(String(c.monthlyIncome));
  const [dualThreshold, setDualThreshold] = useState(String(c.dualApprovalThreshold));
  const [goalName, setGoalName] = useState(c.cofrinho.goalName);
  const [goalAmount, setGoalAmount] = useState(String(c.cofrinho.goalAmount));
  const [monthlyContribution, setMonthlyContribution] = useState(String(c.cofrinho.monthlyContribution));
  const [savingMonthly, setSavingMonthly] = useState(String(c.savingGoal.monthlyAmount));
  const [savingPayday, setSavingPayday] = useState(String(c.savingGoal.paydayDay));
  const [contribute, setContribute] = useState('');
  const [contributeError, setContributeError] = useState('');

  // Importar backup: texto colado pelo usuário.
  const [importText, setImportText] = useState('');
  const [importMsg, setImportMsg] = useState('');

  // Salvar: erros por campo, estado "sujo" e trava contra toque duplo.
  const [errors, setErrors] = useState<Partial<Record<keyof ConsciousDraftInput, string>>>({});
  const [saveMsg, setSaveMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const contributeRef = useRef(false);
  const importedRef = useRef(false);

  const cof = cofrinhoProgress(c, currentMonth());
  const saving = savingProgress(c, currentMonth());

  // Mudou algum campo desde o último save? Compara o texto digitado
  // com o valor salvo — sair da tela com mudança aqui perde o que
  // foi digitado, e a barra do topo avisa.
  const isDirty =
    sevenDays !== String(c.sevenDays) ||
    tierSmallMax !== String(c.tierSmallMax) ||
    tierMediumMax !== String(c.tierMediumMax) ||
    coisinhasCap !== String(c.coisinhasCap) ||
    smallThreshold !== String(c.smallItemThreshold) ||
    desiresBudget !== String(c.desiresBudget) ||
    monthlyIncome !== String(c.monthlyIncome) ||
    dualThreshold !== String(c.dualApprovalThreshold) ||
    goalName.trim() !== c.cofrinho.goalName ||
    goalAmount !== String(c.cofrinho.goalAmount) ||
    monthlyContribution !== String(c.cofrinho.monthlyContribution) ||
    savingMonthly !== String(c.savingGoal.monthlyAmount) ||
    savingPayday !== String(c.savingGoal.paydayDay);

  // Depois de importar um backup, o estado salvo muda por inteiro:
  // recarrega os campos com os valores importados (só nesse caso —
  // tocar num interruptor não apaga o que está sendo digitado).
  useEffect(() => {
    if (!importedRef.current) return;
    importedRef.current = false;
    setSevenDays(String(c.sevenDays));
    setTierSmallMax(String(c.tierSmallMax));
    setTierMediumMax(String(c.tierMediumMax));
    setCoisinhasCap(String(c.coisinhasCap));
    setSmallThreshold(String(c.smallItemThreshold));
    setDesiresBudget(String(c.desiresBudget));
    setMonthlyIncome(String(c.monthlyIncome));
    setDualThreshold(String(c.dualApprovalThreshold));
    setGoalName(c.cofrinho.goalName);
    setGoalAmount(String(c.cofrinho.goalAmount));
    setMonthlyContribution(String(c.cofrinho.monthlyContribution));
    setSavingMonthly(String(c.savingGoal.monthlyAmount));
    setSavingPayday(String(c.savingGoal.paydayDay));
    setErrors({});
    setSaveMsg('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c]);

  const saveNumbers = () => {
    // Trava contra toque duplo: o setState do `saving` só reflete
    // depois do re-render, então dois toques rápidos salvariam duas
    // vezes — o ref trava já no primeiro toque.
    if (savingRef.current) return;
    const result = validateConsciousDraft({
      sevenDays, tierSmallMax, tierMediumMax, coisinhasCap,
      smallItemThreshold: smallThreshold, desiresBudget, monthlyIncome,
      dualApprovalThreshold: dualThreshold, goalName, goalAmount,
      monthlyContribution, savingMonthly, savingPayday,
    });
    if (!result.ok || !result.values) {
      setErrors(result.errors);
      setSaveMsg('Confira os campos marcados em vermelho — nada foi salvo.');
      return;
    }
    const v = result.values;
    savingRef.current = true;
    setIsSaving(true);
    try {
      updateConsciousSettings({
        sevenDays: v.sevenDays,
        tierSmallMax: v.tierSmallMax,
        tierMediumMax: v.tierMediumMax,
        coisinhasCap: v.coisinhasCap,
        smallItemThreshold: v.smallItemThreshold,
        desiresBudget: v.desiresBudget,
        monthlyIncome: v.monthlyIncome,
        dualApprovalThreshold: v.dualApprovalThreshold,
        cofrinho: {
          goalName: v.goalName,
          goalAmount: v.goalAmount,
          monthlyContribution: v.monthlyContribution,
        },
        savingGoal: {
          monthlyAmount: v.savingMonthly,
          paydayDay: v.savingPayday,
        },
      });
      // Normaliza o texto digitado ("30 dias" vira "30") para o
      // indicador de "não salvo" apagar depois do save.
      setSevenDays(String(v.sevenDays));
      setTierSmallMax(String(v.tierSmallMax));
      setTierMediumMax(String(v.tierMediumMax));
      setCoisinhasCap(String(v.coisinhasCap));
      setSmallThreshold(String(v.smallItemThreshold));
      setDesiresBudget(String(v.desiresBudget));
      setMonthlyIncome(String(v.monthlyIncome));
      setDualThreshold(String(v.dualApprovalThreshold));
      setGoalName(v.goalName);
      setGoalAmount(String(v.goalAmount));
      setMonthlyContribution(String(v.monthlyContribution));
      setSavingMonthly(String(v.savingMonthly));
      setSavingPayday(String(v.savingPayday));
      setErrors({});
      setSaveMsg('Salvo — valem para os dois.');
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const saveContribute = () => {
    if (contributeRef.current) return;
    const r = parseMoneyInput(contribute);
    if (!r.ok) {
      setContributeError(r.error);
      return;
    }
    if (r.value <= 0) {
      setContributeError('Informe um valor maior que zero.');
      return;
    }
    contributeRef.current = true;
    try {
      contributeCofrinho(r.value);
      setContribute('');
      setContributeError('');
    } finally {
      // Libera depois de um respiro: dois toques rápidos não podem
      // guardar o mesmo valor duas vezes.
      setTimeout(() => { contributeRef.current = false; }, 800);
    }
  };

  const importBackup = () => {
    const text = importText.trim();
    if (!text) {
      setImportMsg('Cole o texto do backup exportado antes.');
      return;
    }
    importedRef.current = true;
    const ok = importJSON(text);
    if (ok) {
      setImportText('');
      setImportMsg('Backup importado — os dados deste aparelho foram substituídos pelos do backup.');
    } else {
      importedRef.current = false;
      setImportMsg('Não consegui ler esse backup. Confira se colou o texto completo exportado pelo app.');
    }
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={styles.title}>Configurações</Text>
        <Icon name="settings" size={20} color={GREEN} />
      </View>

      {/* Barra de salvar no topo: o botão não fica mais perdido no fim da rolagem. */}
      <View style={[styles.card, { marginTop: 12, backgroundColor: isDirty ? '#FFFBEB' : '#ECFDF5', borderColor: isDirty ? '#F59E0B' : BORDER }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700' }}>{isDirty ? 'Alterações não salvas' : 'Tudo salvo'}</Text>
            <Text style={styles.small}>
              {saveMsg || (isDirty
                ? 'Toque em Salvar para aplicar — sair da tela sem salvar perde as mudanças.'
                : 'Os valores abaixo já estão valendo para os dois.')}
            </Text>
          </View>
          <Btn title={isSaving ? 'Salvando…' : 'Salvar'} disabled={isSaving} onPress={saveNumbers} />
        </View>
      </View>

      {/* ——— Compra Consciente ——— */}
      <View style={[styles.card, { marginTop: 12, backgroundColor: '#ECFDF5' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="health" size={16} color={GREEN} />
          <Text style={styles.section}>Compra Consciente — pacto do casal</Text>
        </View>
        <Text style={styles.small}>
          Um pacto, não uma vigilância: as mesmas regras valem para Marcos e Rhayanne.
          O app adia e aconselha — nunca bloqueia uma compra fora do app. Essenciais
          (remédio, reparo urgente, básico da casa) nunca passam por aqui.
        </Text>

        <Text style={[styles.section, { marginTop: 16 }]}>Regra de espera (escolham uma)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(['sete-dias', 'escalonada'] as CoolingTechnique[]).map((t) => (
            <Chip key={t} label={TECHNIQUE_LABELS[t]} active={c.technique === t} onPress={() => updateConsciousSettings({ technique: t })} />
          ))}
        </View>
        <Text style={[styles.small, { marginTop: 8 }]}>
          {c.technique === 'sete-dias'
            ? 'Regra dos 7 dias: todo desejo espera antes de poder ser comprado. A empolgação passa e dá para decidir com calma.'
            : 'Escalonada: barato espera 24h, médio 7 dias, caro ou luxuoso 30 dias. Os limites abaixo são de vocês.'}
        </Text>

        <Text style={[styles.section, { marginTop: 16 }]}>Limites (R$ e dias)</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <NumField label="Dias da regra dos 7 dias" keyboardType="number-pad" value={sevenDays} onChange={setSevenDays} error={errors.sevenDays} />
          <NumField label="Até R$ = 24h" keyboardType="decimal-pad" value={tierSmallMax} onChange={setTierSmallMax} error={errors.tierSmallMax} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <NumField label="Até R$ = 7 dias" keyboardType="decimal-pad" value={tierMediumMax} onChange={setTierMediumMax} error={errors.tierMediumMax} />
          <View style={{ flex: 1 }}>
            <Text style={styles.small}>Acima desse valor</Text>
            <Text style={{ paddingVertical: 10, fontSize: 15 }}>30 dias de espera</Text>
          </View>
        </View>

        <Text style={[styles.section, { marginTop: 16 }]}>Orçamento do mês</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <NumField label="Renda do mês (R$)" keyboardType="decimal-pad" value={monthlyIncome} onChange={setMonthlyIncome} error={errors.monthlyIncome} />
          <NumField label="Orçamento de desejos (R$)" keyboardType="decimal-pad" value={desiresBudget} onChange={setDesiresBudget} error={errors.desiresBudget} />
        </View>
        <Text style={[styles.small, { marginTop: 4 }]}>A renda alimenta o veredito “Cabe ou não cabe”. Sem ela, o app não inventa veredito.</Text>

        <Text style={[styles.section, { marginTop: 16 }]}>Coisinhas</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <NumField label="Vale “coisinha” até (R$)" keyboardType="decimal-pad" value={smallThreshold} onChange={setSmallThreshold} error={errors.smallItemThreshold} />
          <NumField label="Teto de coisinhas / mês (R$)" keyboardType="decimal-pad" value={coisinhasCap} onChange={setCoisinhasCap} error={errors.coisinhasCap} />
        </View>
        <Text style={[styles.small, { marginTop: 4 }]}>Marque os itens essenciais na lista de compras — só o resto conta como coisinha. Ao bater o teto, o app só lembra, não bloqueia.</Text>

        <Text style={[styles.section, { marginTop: 16 }]}>Na hora de liberar</Text>
        <Pressable onPress={() => updateConsciousSettings({ pipaEnabled: !c.pipaEnabled })} style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <CheckBox checked={c.pipaEnabled} size={18} />
          <Text style={{ flex: 1 }}>Checklist PIPA — 4 perguntas antes de liberar (Preciso? Agora? Posso pagar à vista? É o menor preço?)</Text>
        </Pressable>
        <Text style={[styles.small, { marginTop: 4 }]}>Inspirado no método PIPA, de Nádia Pace — adaptação genérica, não é o curso dela.</Text>
        <Pressable onPress={() => updateConsciousSettings({ dualApprovalEnabled: !c.dualApprovalEnabled })} style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <CheckBox checked={c.dualApprovalEnabled} size={18} />
          <Text style={{ flex: 1 }}>Aprovação em dupla — os dois precisam concordar</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'center' }}>
          <Text style={styles.small}>A partir de R$</Text>
          <View style={{ flex: 1 }}>
            <Field keyboardType="decimal-pad" value={dualThreshold} onChangeText={setDualThreshold} />
            {errors.dualApprovalThreshold ? <Text style={{ color: ERROR_COLOR, fontSize: 13, marginTop: 4 }}>{errors.dualApprovalThreshold}</Text> : null}
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16 }}>
          <Icon name="wallet" size={16} color={GREEN} />
          <Text style={[styles.section, { marginTop: 0, marginBottom: 0 }]}>Cofrinho do Casal</Text>
        </View>
        <Text style={styles.small}>
          Inspirado nas poupanças coletivas africanas (tontine, chama, esusu, susu, likelemba,
          njangi, abotas) e nas VSLA: os dois contribuem todo mês para UM objetivo por vez, e o
          dinheiro fica travado para ele — longe da compra por impulso. Adaptado para 2 pessoas.
        </Text>
        <Pressable onPress={() => updateConsciousSettings({ cofrinho: { enabled: !c.cofrinho.enabled } })} style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <CheckBox checked={c.cofrinho.enabled} size={18} />
          <Text>Cofrinho ativo</Text>
        </Pressable>
        <View style={{ marginTop: 8 }}>
          <Field placeholder="Objetivo (ex.: Viagem, Airfryer, Reserva)" value={goalName} onChangeText={setGoalName} />
          {errors.goalName ? <Text style={{ color: ERROR_COLOR, fontSize: 13, marginTop: 4 }}>{errors.goalName}</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <NumField label="Meta (R$)" keyboardType="decimal-pad" value={goalAmount} onChange={setGoalAmount} error={errors.goalAmount} />
          <NumField label="Contribuição / mês (R$)" keyboardType="decimal-pad" value={monthlyContribution} onChange={setMonthlyContribution} error={errors.monthlyContribution} />
        </View>
        <Text style={{ marginTop: 8 }}>
          Guardado: {formatBRL(cof.saved)}{cof.goal > 0 ? ` de ${formatBRL(cof.goal)} (${cof.pct}%) — faltam ${formatBRL(cof.remaining)}` : ''} · este mês: {formatBRL(cof.thisMonth)}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <View style={{ flex: 1 }}>
            <Field placeholder="Contribuir agora (R$)" keyboardType="decimal-pad" value={contribute} onChangeText={(v) => { setContribute(v); setContributeError(''); }} />
            {contributeError ? <Text style={{ color: ERROR_COLOR, fontSize: 13, marginTop: 4 }}>{contributeError}</Text> : null}
          </View>
          <Btn title="Guardar no cofrinho" onPress={saveContribute} />
        </View>

        <View style={{ marginTop: 16 }}>
          <Btn title={isSaving ? 'Salvando…' : 'Salvar Compra Consciente'} disabled={isSaving} onPress={saveNumbers} />
        </View>
        {saveMsg ? <Text style={[styles.small, { marginTop: 8 }]}>{saveMsg}</Text> : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16 }}>
          <Icon name="money" size={16} color={GREEN} />
          <Text style={[styles.section, { marginTop: 0, marginBottom: 0 }]}>Já se pagou? — guardar pouco todo mês</Text>
        </View>
        <Text style={styles.small}>
          “Pague-se primeiro”: no dia do pagamento, antes de gastar, vocês separam um valor
          pequeno para o casal — mesmo que seja pouco, todo mês. O app só registra a
          intenção quando tocam em “Guardei”; a transferência de verdade acontece no
          banco de vocês. O app nunca movimenta dinheiro.
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <NumField label="Guardar por mês (R$) — padrão 20" keyboardType="decimal-pad" value={savingMonthly} onChange={setSavingMonthly} error={errors.savingMonthly} />
          <NumField label="Dia do pagamento (1–28)" keyboardType="number-pad" value={savingPayday} onChange={setSavingPayday} error={errors.savingPayday} />
        </View>
        <Text style={{ marginTop: 8 }}>
          Este mês: {formatBRL(saving.savedThisMonth)} guardados de {formatBRL(saving.goal)} ({saving.pct}%)
          {saving.paidThisMonth ? <> — <Icon name="check" size={13} color={GREEN} /> já se pagou este mês.</> : saving.paydayReached ? ' — o dia de se pagar já chegou.' : ` — o dia de se pagar é dia ${saving.paydayDay}.`}
        </Text>
        <Text style={[styles.small, { marginTop: 4 }]}>O botão “Guardei” aparece em Compras → Desejos, no cartão Vitórias. Toque em Salvar, no topo da tela, para aplicar as mudanças nos valores acima.</Text>
      </View>

      <View style={[styles.card, { marginTop: 12 }]}>
        <Text style={styles.section}>Backup</Text>
        <Text style={styles.small}>Exporta todos os seus dados (incluindo os privados) num arquivo de backup, para guardar ou levar para outro aparelho.</Text>
        <View style={{ marginTop: 12 }}>
          <Btn title="Exportar meus dados" onPress={() => void Share.share({ message: exportJSON() })} />
        </View>
        <Text style={[styles.small, { marginTop: 12 }]}>Importar backup: cole abaixo o texto do backup exportado pelo app. Importar substitui os dados deste aparelho pelos do backup — exporte antes, se quiser guardar os atuais.</Text>
        <View style={{ marginTop: 8 }}>
          <Field
            placeholder="Cole aqui o texto do backup exportado"
            multiline
            numberOfLines={4}
            value={importText}
            onChangeText={(v) => { setImportText(v); setImportMsg(''); }}
          />
        </View>
        <View style={{ marginTop: 8 }}>
          <Btn title="Importar backup" onPress={importBackup} />
        </View>
        {importMsg ? <Text style={[styles.small, { marginTop: 8 }]}>{importMsg}</Text> : null}
      </View>
      <View style={styles.card}>
        <Text style={styles.section}>Sincronização</Text>
        <Text style={styles.small}>
          {!isSupabaseConfigured
            ? 'Sincronização desligada neste aparelho — os dados ficam só aqui. Para ver no outro celular, a sincronização precisa ser ligada por quem configura o app.'
            : auth.status === 'signed-in'
              ? `Conectado como ${auth.email} — tarefas, compras, desejos e o run do Bastão sincronizam com o outro celular.`
              : auth.status === 'no-household'
                ? `Login feito como ${auth.email}, mas sem domicílio vinculado — nada sincroniza por enquanto.`
                : 'Supabase configurado, mas sem login — cada celular fica com os próprios dados.'}
        </Text>
        <View style={{ marginTop: 12 }}>
          <Link href="/login" asChild>
            <Pressable style={[styles.card, { marginTop: 0, paddingVertical: 10 }]}>
              <Text style={{ fontWeight: '700', color: GREEN }}>
                {auth.status === 'signed-in' || auth.status === 'no-household' ? 'Ver conta / sair' : 'Entrar na conta'}
              </Text>
            </Pressable>
          </Link>
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.section}>Apagar tudo</Text>
        <Text style={styles.small}>Apaga os dados deste aparelho. Não apaga o que já foi sincronizado no servidor — para isso, use a tela de Privacidade.</Text>
        <View style={{ marginTop: 12 }}>
          <Btn title="Apagar dados deste aparelho" danger onPress={() => {
            Alert.alert('Apagar tudo?', 'Isso apaga os dados deste aparelho. Tem certeza?', [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Apagar', style: 'destructive', onPress: () => setMsg('Use o botão de exportar antes, se quiser guardar. A limpeza local é feita em Configurações do sistema / reinstalando o app.') },
            ]);
          }} />
        </View>
        {msg ? <Text style={[styles.small, { marginTop: 8 }]}>{msg}</Text> : null}
      </View>
      <View style={{ height: 24 }} />
    </Screen>
  );
}
