/**
 * Sincronizar os dois celulares — pareamento por código (22/12/2026).
 * Um celular cria o código (uso único, vale 24h), o outro digita.
 * Sem e-mail/senha. Só o compartilhado sincroniza: tarefas, compras,
 * desejos e o Passa o Bastão. "Só meu", saúde e notas nunca saem
 * do aparelho (o servidor rejeita documento com item privado).
 */
import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useStore } from '../src/lib/store';
import { styles, Screen, Btn, Chip, Field, GREEN } from '../src/components/ui';
import { Icon } from '../src/components/icons';
import { isPairingConfigured } from '../src/lib/pairing-client';
import { PEOPLE, type PersonId } from '../src/lib/types';

const ERROR_COLOR = '#B91C1C';

export default function LoginScreen() {
  const {
    state, pairing, createPairing, joinPairing, rotatePairingCode,
    unpair, syncNow, enablePush,
  } = useStore();
  const [person, setPerson] = useState<PersonId>(state.currentPerson);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, successMsg: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMsg('');
    try {
      const result = await fn();
      setMsg(result.ok ? successMsg : (result.error ?? 'Não foi possível concluir. Tente de novo.'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const statusText = pairing.status === 'synced'
    ? `Sincronizado${pairing.lastSyncAt ? ` às ${new Date(pairing.lastSyncAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''} — os dois celulares veem o mesmo Bastão, tarefas e compras.`
    : pairing.status === 'syncing'
      ? 'Sincronizando…'
      : pairing.status === 'error'
        ? `Problema na sincronização: ${pairing.error ?? 'tente de novo.'}`
        : '';

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={styles.title}>Sincronizar os dois celulares</Text>
        <Icon name="people" size={20} color={GREEN} />
      </View>
      <Text style={[styles.small, { marginTop: 6, lineHeight: 19 }]}>
        Tarefas, compras, desejos e o Passa o Bastão ficam iguais nos dois
        celulares. O que é "Só meu", saúde e notas nunca saem do seu aparelho.
      </Text>

      {!isPairingConfigured ? (
        <View style={[styles.card, { marginTop: 12 }]}>
          <Text style={{ fontWeight: '700' }}>Sincronização não configurada</Text>
          <Text style={[styles.small, { marginTop: 4 }]}>
            Esta versão não tem o servidor de sincronização configurado —
            os dados ficam só neste aparelho.
          </Text>
        </View>
      ) : pairing.session ? (
        <>
          <View style={[styles.card, { marginTop: 12, backgroundColor: '#ECFDF5' }]}>
            <Text style={{ fontWeight: '700' }}>
              Pareado como {PEOPLE[pairing.session.person].name}
            </Text>
            <Text style={[styles.small, { marginTop: 4 }]}>{statusText}</Text>
            <View style={{ marginTop: 12, gap: 8 }}>
              <Btn title={busy ? 'Aguarde…' : 'Sincronizar agora'} ghost disabled={busy}
                onPress={() => void run(async () => { await syncNow(); return { ok: true }; }, 'Sincronização feita.')} />
              <Btn title="Ativar avisos neste celular" ghost disabled={busy}
                onPress={() => void run(enablePush, 'Avisos ativados neste celular.')} />
            </View>
            <Text style={[styles.small, { marginTop: 8, lineHeight: 18 }]}>
              No iPhone, o aviso com o app fechado só funciona com o app
              adicionado à tela inicial. Com o app aberto, o Bastão do
              outro celular aparece em até 15 segundos.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={{ fontWeight: '700' }}>Entrar em outro aparelho</Text>
            {pairing.code ? (
              <>
                <Text style={[styles.small, { marginTop: 4 }]}>
                  Digite este código no outro celular (vale 24h, uso único):
                </Text>
                <Text style={{ fontSize: 30, fontWeight: '800', letterSpacing: 2, marginTop: 8, fontVariant: ['tabular-nums'] }}>
                  {pairing.code}
                </Text>
              </>
            ) : (
              <Text style={[styles.small, { marginTop: 4 }]}>
                Gere um código novo para parear outro aparelho.
              </Text>
            )}
            <View style={{ marginTop: 12 }}>
              <Btn title={pairing.code ? 'Gerar outro código' : 'Gerar código'} ghost disabled={busy}
                onPress={() => void run(rotatePairingCode, 'Código novo gerado.')} />
            </View>
          </View>

          <View style={styles.card}>
            <Text style={{ fontWeight: '700' }}>Desparear este celular</Text>
            <Text style={[styles.small, { marginTop: 4 }]}>
              Para de sincronizar aqui. Os dados locais continuam neste aparelho.
            </Text>
            <View style={{ marginTop: 12 }}>
              <Btn title="Desparear" danger disabled={busy}
                onPress={() => { unpair(); setMsg('Aparelho despareado.'); }} />
            </View>
          </View>
        </>
      ) : (
        <>
          <View style={[styles.card, { marginTop: 12 }]}>
            <Text style={{ fontWeight: '700' }}>Quem é você neste celular?</Text>
            <View style={{ flexDirection: 'row', marginTop: 10 }}>
              <Chip label="Marcos" active={person === 'marcos'} onPress={() => setPerson('marcos')} />
              <Chip label="Rhayanne" active={person === 'rhayanne'} onPress={() => setPerson('rhayanne')} />
            </View>
          </View>

          <View style={styles.card}>
            <Text style={{ fontWeight: '700' }}>Primeiro celular do casal</Text>
            <Text style={[styles.small, { marginTop: 4, lineHeight: 18 }]}>
              Crie o pareamento aqui e mostre o código para o outro celular.
            </Text>
            <View style={{ marginTop: 12 }}>
              <Btn title={busy ? 'Aguarde…' : 'Criar código de pareamento'} disabled={busy}
                onPress={() => void run(() => createPairing(person), 'Pareamento criado — mostre o código no outro celular.')} />
            </View>
          </View>

          <View style={styles.card}>
            <Text style={{ fontWeight: '700' }}>Já tenho um código</Text>
            <Text style={[styles.small, { marginTop: 4 }]}>
              Digite o código que apareceu no outro celular.
            </Text>
            <View style={{ marginTop: 10 }}>
              <Field
                placeholder="XXXX-XXXX"
                autoCapitalize="characters"
                autoCorrect={false}
                value={code}
                onChangeText={setCode}
              />
            </View>
            <View style={{ marginTop: 12 }}>
              <Btn title={busy ? 'Aguarde…' : 'Entrar com o código'} ghost disabled={busy || code.trim().length < 8}
                onPress={() => void run(() => joinPairing(code, person), 'Celulares pareados.')} />
            </View>
          </View>
        </>
      )}

      {msg ? (
        <Text style={{
          marginTop: 12, lineHeight: 19,
          color: /não|problema|negada|inválid|vencido|tentativas/i.test(msg) ? ERROR_COLOR : GREEN,
        }}>
          {msg}
        </Text>
      ) : null}
      <View style={{ height: 24 }} />
    </Screen>
  );
}
