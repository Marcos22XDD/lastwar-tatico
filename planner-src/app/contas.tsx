import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { useStore } from '../src/lib/store';
import { styles, Screen, Btn, Field, GREEN } from '../src/components/ui';
import { Icon, CheckBox } from '../src/components/icons';
import { formatBRL } from '../src/lib/pricing';
import { currentMonth } from '../src/lib/seed';
import { buildMonthSummary, previousMonth } from '../src/lib/conscious-buying';
import { parseIntegerInput, parseMoneyInput } from '../src/lib/settings-validation';
import type { PersonId } from '../src/lib/types';

export default function ContasScreen() {
  const { visible, state, addBill, toggleBillPaid } = useStore();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [billError, setBillError] = useState('');
  const [payer, setPayer] = useState<PersonId>('marcos');
  const month = currentMonth();
  const total = visible.bills.reduce((s, b) => s + b.amount, 0);
  const paid = visible.bills.filter((b) => b.paidMonths.includes(month)).reduce((s, b) => s + b.amount, 0);
  const lastMonth = previousMonth(month);
  const lastSummary = useMemo(
    () => buildMonthSummary({ month: lastMonth, bills: state.bills, purchases: state.purchases, wishlist: state.wishlist, settings: state.conscious }),
    [lastMonth, state.bills, state.purchases, state.wishlist, state.conscious],
  );
  const hasHistory = state.purchases.length > 0 || state.bills.length > 0;
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={styles.title}>Contas do mês</Text>
        <Icon name="money" size={20} color={GREEN} />
      </View>
      <Text style={styles.subtitle}>Versão leve: contas fixas do casal e o que já foi pago em {month}.</Text>
      <View style={[styles.card, { marginTop: 12 }]}>
        <Text style={{ fontSize: 18, fontWeight: '800' }}>Total: {formatBRL(total)} · Pago: {formatBRL(paid)}</Text>
      </View>

      {/* Vitórias, "Já se pagou?" e Radar do desejo moram em
          Compras → Desejos (P1-7): um só lugar, sem repetir o card aqui.
          O Resumo do mês passado continua aqui, em Contas. */}
      <Link href="/(tabs)/compras" asChild>
        <Pressable style={[styles.card, { backgroundColor: '#FFFBEB' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="trophy" size={16} color="#92400E" />
            <Text style={styles.section}>Vitórias e Radar do desejo</Text>
          </View>
          <Text style={[styles.small, { marginTop: 4 }]}>
            Vitórias do casal, “Já se pagou?” e o Radar do desejo vivem em Compras → Desejos. Toque para abrir.
          </Text>
        </Pressable>
      </Link>

      {/* Resumo do mês passado — alimenta o veredito "Cabe ou não cabe" */}
      <View style={[styles.card, { backgroundColor: '#ECFDF5' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="chart" size={16} color={GREEN} />
          <Text style={styles.section}>Resumo do mês passado ({lastMonth})</Text>
        </View>
        {!hasHistory && (
          <Text style={styles.small}>
            Sem histórico ainda — marque compras como compradas e cadastre as contas fixas,
            e o resumo aparece aqui para ajudar o casal a decidir sobre os desejos.
            Informe também a renda do mês em Configurações → Compra Consciente.
          </Text>
        )}
        {hasHistory && (
          <>
            <Text style={{ fontVariant: ['tabular-nums'] }}>Entradas: {lastSummary.hasIncome ? formatBRL(lastSummary.income) : 'não informadas'}</Text>
            <Text style={{ fontVariant: ['tabular-nums'] }}>Saídas informadas: {formatBRL(lastSummary.spent)} (só contas e compras registradas)</Text>
            <Text style={{ fontVariant: ['tabular-nums'] }}>Saldo: {lastSummary.leftover != null ? formatBRL(lastSummary.leftover) : '— (informe a renda para calcular)'}</Text>
            <Text style={[styles.small, { marginTop: 4 }]}>
              Parcial: o app só soma as contas cadastradas e as compras marcadas aqui — não é o gasto total do mês.
              {!lastSummary.hasIncome ? ' Sem a renda informada, não dá para saber se sobrou.' : ''}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
              <Icon name="receipt" size={15} color="#111827" />
              <Text>
                Coisinhas: {lastSummary.coisinhasCount} compras pequenas · {formatBRL(lastSummary.coisinhasTotal)}
              </Text>
            </View>
            <Text style={styles.small}>
              Orçamento de desejos: {lastSummary.desiresBudget > 0 ? `${formatBRL(lastSummary.desiresBudget)} · gasto com desejos e coisinhas: ${formatBRL(lastSummary.desiresSpent)}` : 'não definido — defina em Configurações → Compra Consciente.'}
            </Text>
            <Text style={[styles.small, { marginTop: 6 }]}>
              Este resumo aparece na hora de decidir um desejo, com o veredito “Cabe ou não cabe”.
              O app aconselha — quem decide são vocês.
            </Text>
          </>
        )}
      </View>
      <View style={styles.card}>
        <Field placeholder="Conta (ex.: Internet)" value={name} onChangeText={(t) => { setName(t); if (billError) setBillError(''); }} />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <View style={{ flex: 1 }}><Field placeholder="Valor (R$)" keyboardType="decimal-pad" value={amount} onChangeText={(t) => { setAmount(t); if (billError) setBillError(''); }} /></View>
          <View style={{ flex: 1 }}><Field placeholder="Dia do vencimento" keyboardType="number-pad" value={dueDay} onChangeText={setDueDay} /></View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <Pressable onPress={() => setPayer('marcos')}><Text style={{ fontWeight: payer === 'marcos' ? '800' : '400' }}>Marcos paga</Text></Pressable>
          <Pressable onPress={() => setPayer('rhayanne')}><Text style={{ fontWeight: payer === 'rhayanne' ? '800' : '400' }}>Rhayanne paga</Text></Pressable>
        </View>
        <View style={{ marginTop: 12 }}>
          <Btn title="Adicionar conta" onPress={() => {
            // Conta sem valor não é conta: valida na borda e explica,
            // em vez de criar um "Aluguel R$ 0,00" na lista.
            if (!name.trim()) { setBillError('Dê um nome para a conta.'); return; }
            const parsed = parseMoneyInput(amount);
            if (!parsed.ok) { setBillError(parsed.error); return; }
            if (parsed.value <= 0) { setBillError('Conta sem valor não entra na lista — informe um valor maior que R$ 0,00.'); return; }
            // P1-9: dia do vencimento validado na borda (1–31) — o antigo
            // `Number(dueDay) || 10` inventava o dia 10 para qualquer lixo
            // ("abc", vazio, 0) e aceitava dia 45 sem reclamar.
            const due = parseIntegerInput(dueDay, 1, 31);
            if (!due.ok) { setBillError(`Dia do vencimento: ${due.error}`); return; }
            addBill(name.trim(), parsed.value, due.value, payer);
            setBillError('');
            setName(''); setAmount(''); setDueDay('');
          }} />
        </View>
        {billError ? <Text style={{ color: '#B91C1C', marginTop: 8 }}>{billError}</Text> : null}
      </View>
      {visible.bills.map((b) => {
        const isPaid = b.paidMonths.includes(month);
        return (
          <Pressable key={b.id} onPress={() => toggleBillPaid(b.id, month)} style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ marginRight: 8 }}><CheckBox checked={isPaid} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700' }}>{b.name}</Text>
                <Text style={styles.small}>{formatBRL(b.amount)} · vence dia {b.dueDay} · {b.payer === 'marcos' ? 'Marcos' : 'Rhayanne'}</Text>
              </View>
              <Text style={{ fontWeight: '700', color: isPaid ? '#059669' : '#B91C1C' }}>{isPaid ? 'Pago' : 'A pagar'}</Text>
            </View>
          </Pressable>
        );
      })}
      <View style={{ height: 24 }} />
    </Screen>
  );
}
