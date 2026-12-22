import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Link, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useStore } from '../../src/lib/store';
import { styles, Screen, Btn, Chip, ChipRow, Field, GREEN, GREEN_DARK, INK, MUTED } from '../../src/components/ui';
import { parseOptionalMoney } from '../../src/lib/settings-validation';
import { Icon, CheckBox, StatusDot, resolveListIcon, type IconName } from '../../src/components/icons';
import { GuideHint } from '../../src/components/FirstRunGuide';
import { formatBRL, STORE_LABELS, LINK_ONLY_SOURCES, MONITORED_SOURCES } from '../../src/lib/pricing';
import { generateMonthList, latestPurchasePerProduct, monthTotal, listTotal, toShoppingItems, type GeneratorMetric, type GeneratorType } from '../../src/lib/shopping';
import { isNearEnd, pantryPromptText } from '../../src/lib/pantry';
import { parseReceiptImage, type ParsedReceiptItem } from '../../src/lib/gemini';
import { todayISO, currentMonth } from '../../src/lib/seed';
import {
  buildMonthSummary, canRelease, cofrinhoProgress, coolingRemaining, detectCoisinhas,
  needsDualApproval, previousMonth, referencePrice, verdictFor,
  VERDICT_LABELS, PIPA_QUESTIONS,
  type WishlistStatus,
} from '../../src/lib/conscious-buying';
import type { ShoppingItem, Unit, WishlistItem, WishlistSource } from '../../src/lib/types';
import {
  buildVictories, countTriggers, savingProgress, triggerLabel,
  TRIGGER_OPTIONS, type TriggerId,
} from '../../src/lib/positive';

const STATUS_LABELS: Record<WishlistStatus, { label: string; icon: IconName }> = {
  resfriando: { label: 'Em resfriamento', icon: 'snow' },
  liberado: { label: 'Liberado', icon: 'checkCircle' },
  comprado: { label: 'Comprado', icon: 'bag' },
  desistiu: { label: 'Desistiu', icon: 'health' },
};

type Tab = 'compras' | 'consumo' | 'desejos';
type StatusFilter = 'todos' | 'faltam' | 'comprados';

const UNITS: Unit[] = ['un', 'kg', 'g', 'L', 'ml', 'mg'];
const SOURCES: WishlistSource[] = ['mercado-livre', 'shopee', 'amazon', 'magalu', 'ifood'];

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' });
}

export default function ComprasScreen() {
  const { state, visible, addShoppingList, addShoppingItem, toggleShoppingItem, deleteShoppingItem, addGeneratedItems, applyReceiptItems, addWishlistItem, deleteWishlistItem, recordPrice, pantryAnswer, answerPipa, approveWishlist, decideWishlist, toggleWishlistPrivate, toggleShoppingItemEssential, contributeCofrinho, markSavingPaid, moveWishlistToCofrinho } = useStore();
  const [tab, setTab] = useState<Tab>('compras');
  // P2-11: o guia de primeira vez abre direto na aba certa (?tab=desejos).
  // Sem parâmetro, a aba atual não muda — o link "Abrir Compras" de Hoje
  // continua abrindo onde o casal parou.
  const params = useLocalSearchParams<{ tab?: string }>();
  useEffect(() => {
    if (params.tab === 'compras' || params.tab === 'consumo' || params.tab === 'desejos') setTab(params.tab);
  }, [params.tab]);
  const [month, setMonth] = useState(currentMonth());
  const [listFilter, setListFilter] = useState<string>('todas');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos');
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState<Unit>('un');
  const [price, setPrice] = useState('');
  const [storeName, setStoreName] = useState('');
  const nameRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Gerador
  const [genOpen, setGenOpen] = useState(false);
  const [metric, setMetric] = useState<GeneratorMetric>('nossas-listas');
  const [genType, setGenType] = useState<GeneratorType>('completa');
  const [selectedLists, setSelectedLists] = useState<string[]>(['mercado', 'farmacia', 'quitanda']);
  const [allowSuggestions, setAllowSuggestions] = useState(true);
  const [proposal, setProposal] = useState<ReturnType<typeof generateMonthList> | null>(null);

  // Nota fiscal
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptItems, setReceiptItems] = useState<ParsedReceiptItem[]>([]);
  const [receiptStore, setReceiptStore] = useState('');
  const [receiptMsg, setReceiptMsg] = useState('');
  const [reading, setReading] = useState(false);

  // Desejos
  const [wishName, setWishName] = useState('');
  const [wishDetailsOpen, setWishDetailsOpen] = useState(false);
  const wishNameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [wishTarget, setWishTarget] = useState('');
  const [wishReason, setWishReason] = useState('');
  const [wishTrigger, setWishTrigger] = useState<TriggerId | undefined>(undefined);
  const [wishPrivate, setWishPrivate] = useState(false);
  const [wishSource, setWishSource] = useState<WishlistSource>('mercado-livre');
  const [wishUrl, setWishUrl] = useState('');
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({});
  const [wishStatusFilter, setWishStatusFilter] = useState<'todos' | WishlistStatus>('todos');
  const [decisionItem, setDecisionItem] = useState<WishlistItem | null>(null);

  // Compra Consciente — resumo do mês passado (para o veredito) e mês atual.
  const lastMonthSummary = useMemo(
    () => buildMonthSummary({ month: previousMonth(currentMonth()), bills: state.bills, purchases: state.purchases, wishlist: state.wishlist, settings: state.conscious }),
    [state.bills, state.purchases, state.wishlist, state.conscious],
  );
  const coisinhasNow = useMemo(
    () => detectCoisinhas(state.purchases, currentMonth(), state.conscious),
    [state.purchases, state.conscious],
  );
  // Reforço positivo — Vitórias, "Já se pagou?" e Radar do desejo.
  // Usa os dados do casal que já existem; gatilhos só dos itens
  // visíveis para o perfil atual ("Só meu" não vaza para o outro).
  const victories = useMemo(
    () => buildVictories({ wishlist: state.wishlist, purchases: state.purchases, settings: state.conscious, month: currentMonth() }),
    [state.wishlist, state.purchases, state.conscious],
  );
  const saving = useMemo(
    () => savingProgress(state.conscious, currentMonth()),
    [state.conscious],
  );
  const radar = useMemo(() => countTriggers(visible.wishlist, 7), [visible.wishlist]);
  const cofrinho = useMemo(
    () => cofrinhoProgress(state.conscious, currentMonth()),
    [state.conscious],
  );
  const filteredWishlist = useMemo(
    () => wishStatusFilter === 'todos' ? visible.wishlist : visible.wishlist.filter((w) => w.status === wishStatusFilter),
    [visible.wishlist, wishStatusFilter],
  );
  // Item da decisão, sempre com os dados mais recentes (PIPA/aprovações).
  const decisionLive = useMemo(
    () => (decisionItem ? state.wishlist.find((w) => w.id === decisionItem.id) ?? decisionItem : null),
    [decisionItem, state.wishlist],
  );

  const monthItems = useMemo(
    () => state.shoppingItems.filter((i) => i.month === month),
    [state.shoppingItems, month],
  );
  const filtered = useMemo(() => {
    let items = monthItems;
    if (listFilter !== 'todas') items = items.filter((i) => i.listId === listFilter);
    if (statusFilter === 'faltam') items = items.filter((i) => !i.bought);
    if (statusFilter === 'comprados') items = items.filter((i) => i.bought);
    return items;
  }, [monthItems, listFilter, statusFilter]);
  const total = monthTotal(state.shoppingItems, month);
  const pantryPrompts = useMemo(
    () => state.pantry.filter((p) => isNearEnd(p, todayISO())),
    [state.pantry],
  );

  const addItem = () => {
    if (!name.trim()) return;
    addShoppingItem(name, parseOptionalMoney(qty), unit, listFilter === 'todas' ? undefined : listFilter);
    setName(''); setQty('');
  };

  // Desejo: o formulário mostra só nome + preço; o resto (motivo,
  // gatilho, casal/Só meu, loja, link) é opcional e fica atrás do
  // "Mais detalhes" — mas tudo continua chegando aqui igual.
  const addWish = () => {
    if (!wishName.trim()) return;
    addWishlistItem(wishName, parseOptionalMoney(wishTarget), wishSource, wishUrl || undefined, { reason: wishReason, isPrivate: wishPrivate, trigger: wishTrigger });
    setWishName(''); setWishTarget(''); setWishUrl(''); setWishReason(''); setWishTrigger(undefined); setWishPrivate(false);
    setWishDetailsOpen(false);
  };

  const pickReceipt = async (fromCamera: boolean) => {
    setReading(true);
    try {
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.8 });
      if (result.canceled || !result.assets[0]?.base64) {
        setReceiptMsg('Nenhuma foto escolhida.');
        setReading(false);
        return;
      }
      const parsed = await parseReceiptImage(result.assets[0].base64);
      setReceiptItems(parsed.items);
      setReceiptStore(parsed.store ?? '');
      setReceiptMsg(parsed.message ?? (parsed.items.length === 0 ? 'A IA não encontrou itens — preencha manualmente abaixo.' : 'Confira os itens antes de confirmar. Você pode editar na lista depois.'));
      setReceiptOpen(true);
    } catch {
      setReceiptMsg('Não consegui ler a nota agora — preencha manualmente.');
      setReceiptOpen(true);
    } finally {
      setReading(false);
    }
  };

  const openReceiptSheet = () => {
    Alert.alert('Ler Nota / Print', 'Como quer enviar a nota fiscal?', [
      { text: 'Fototeca', onPress: () => void pickReceipt(false) },
      { text: 'Tirar Foto', onPress: () => void pickReceipt(true) },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  const runGenerator = () => {
    const p = generateMonthList({
      metric, selectedLists, type: genType, allowSuggestions, purchases: state.purchases,
    });
    setProposal(p);
  };

  return (
    <Screen tab>
      {/* Cabeçalho verde — inspirado nos prints do Gemini, sem a marca dele */}
      <View style={{ backgroundColor: GREEN, borderRadius: 16, padding: 16, marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="cart" size={20} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>Nossa Lista</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable onPress={() => setMonth(shiftMonth(month, -1))}><Text style={{ color: '#fff', fontSize: 20 }}>‹</Text></Pressable>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{monthLabel(month)}</Text>
            <Pressable onPress={() => setMonth(shiftMonth(month, 1))}><Text style={{ color: '#fff', fontSize: 20 }}>›</Text></Pressable>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Pressable onPress={() => setTab('compras')} style={{ flex: 1, backgroundColor: tab === 'compras' ? '#fff' : 'transparent', borderRadius: 12, paddingVertical: 10, alignItems: 'center' }}>
            <Text style={{ fontWeight: '700', fontSize: 14, color: tab === 'compras' ? GREEN_DARK : '#fff', textAlign: 'center' }}>Compras</Text>
          </Pressable>
          <Pressable onPress={() => setTab('consumo')} style={{ flex: 1, backgroundColor: tab === 'consumo' ? '#fff' : 'transparent', borderRadius: 12, paddingVertical: 10, alignItems: 'center' }}>
            <Text style={{ fontWeight: '700', fontSize: 14, color: tab === 'consumo' ? GREEN_DARK : '#fff', textAlign: 'center' }}>Consumo</Text>
          </Pressable>
          <Pressable onPress={() => setTab('desejos')} style={{ flex: 1, backgroundColor: tab === 'desejos' ? '#fff' : 'transparent', borderRadius: 12, paddingVertical: 10, alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Icon name="star" size={15} color={tab === 'desejos' ? GREEN_DARK : '#fff'} />
              <Text style={{ fontWeight: '700', fontSize: 14, color: tab === 'desejos' ? GREEN_DARK : '#fff', textAlign: 'center' }}>Desejos</Text>
            </View>
          </Pressable>
        </View>
        {tab === 'compras' && (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Pressable onPress={openReceiptSheet} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 4, alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="camera" size={16} color={GREEN_DARK} />
                <Text style={{ fontWeight: '700', fontSize: 14, color: GREEN_DARK, flexShrink: 1, textAlign: 'center' }}>{reading ? 'Lendo…' : 'Ler Nota / Print'}</Text>
              </View>
            </Pressable>
            <Pressable onPress={() => { setProposal(null); setGenOpen(true); }} style={{ flex: 1, backgroundColor: '#34D399', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 4, alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="sparkles" size={16} color="#fff" />
                <Text style={{ fontWeight: '700', fontSize: 14, color: '#fff', flexShrink: 1, textAlign: 'center' }}>Gerar Lista do Mês</Text>
              </View>
            </Pressable>
          </View>
        )}
      </View>

      {tab === 'compras' && (
        <>
          <View style={{ marginBottom: 8 }}>
            <ChipRow>
              <Chip label="Todas" active={listFilter === 'todas'} onPress={() => setListFilter('todas')} />
              {state.shoppingLists.map((l) => (
                <Chip key={l.id} label={l.name} icon={resolveListIcon(l.icon)} active={listFilter === l.id} onPress={() => setListFilter(l.id)} />
              ))}
              <Chip label="+ Nova Lista" active={false} onPress={() => {
                Alert.prompt('Nova lista', 'Nome da lista (ex.: Petshop, Açougue):', (text) => {
                  if (text?.trim()) addShoppingList(text.trim());
                });
              }} />
            </ChipRow>
          </View>

          <View style={styles.card}>
            <Field placeholder="Produto (ex.: Sabão em pó, Leite)…" value={name} onChangeText={setName} onSubmitEditing={addItem} inputRef={nameRef} />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <View style={{ flex: 1 }}><Field placeholder="Qtd / Peso (ex.: 1, 500)" keyboardType="decimal-pad" value={qty} onChangeText={setQty} /></View>
              <Btn title="+ Adicionar" onPress={addItem} />
            </View>
            {/* Unidades em linha própria que quebra: antes viviam num
                ScrollView horizontal espremido entre Qtd e o botão, e o
                "kg" ficava cortado na borda a 375 px. */}
            <View style={{ marginTop: 8 }}>
              <ChipRow>
                {UNITS.map((u) => (
                  <Chip key={u} label={u} active={unit === u} onPress={() => setUnit(u)} />
                ))}
              </ChipRow>
            </View>
            <Text style={[styles.small, { marginTop: 8 }]}>
              Sem lista suspensa: se uma lista está aberta, o item vai para ela. Na visão “Todas”, o app categoriza sozinho (ex.: Dorflex → Farmácia).
            </Text>
          </View>

          {/* Quebra em vez de cortar: 3 filtros + o selo não cabem numa
              linha a 375 px — o selo desce para a linha de baixo. */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            {(['todos', 'faltam', 'comprados'] as StatusFilter[]).map((f) => (
              <Chip key={f} label={f === 'todos' ? 'Todos' : f === 'faltam' ? 'Faltam' : 'Comprados'} active={statusFilter === f} onPress={() => setStatusFilter(f)} />
            ))}
            <Pressable onPress={() => setTab('consumo')} style={[styles.badge, { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
              <Icon name="bolt" size={12} color="#92400E" />
              <Text style={styles.badgeText}>Onde comprar + barato</Text>
            </Pressable>
          </View>

          {filtered.length === 0 && (
            <View style={styles.card}>
              <Text style={{ textAlign: 'center', fontSize: 16, fontWeight: '700' }}>Nenhum item nesta lista!</Text>
              <Text style={styles.empty}>Comece por aqui — adicione o primeiro item, gere a lista do mês ou leia uma nota fiscal.</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, justifyContent: 'center' }}>
                <Btn title="Adicionar o primeiro item" onPress={() => nameRef.current?.focus()} />
                <Btn title="Gerar lista do mês" ghost onPress={() => { setProposal(null); setGenOpen(true); }} />
                <Btn title="Ler nota / print" ghost onPress={openReceiptSheet} />
              </View>
              {/* P2-11: estado vazio aponta o próximo passo do guia. */}
              <View style={{ alignItems: 'center' }}><GuideHint here="compras" /></View>
            </View>
          )}
          {filtered.map((item) => (
            <Pressable key={item.id} onPress={() => toggleShoppingItem(item.id)} style={[styles.card, { opacity: item.bought ? 0.65 : 1 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ marginRight: 8 }}><CheckBox checked={item.bought} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 16, fontWeight: '600', textDecorationLine: item.bought ? 'line-through' : 'none' }}>{item.name}</Text>
                  <Text style={styles.small}>
                    {item.qty ? `${item.qty} ${item.unit ?? 'un'}` : ''}{item.price ? ` · ${formatBRL(item.price)}` : ''}{item.store ? ` · ${item.store}` : ''}
                  </Text>
                </View>
                <Pressable onPress={() => toggleShoppingItemEssential(item.id)} style={{ marginRight: 8 }}>
                  <Text style={{ color: item.essential ? GREEN_DARK : '#9CA3AF', fontWeight: '700', fontSize: 12 }}>
                    {item.essential ? <><Icon name="check" size={12} color={GREEN_DARK} /> Essencial</> : 'Essencial?'}
                  </Text>
                </Pressable>
                <Pressable onPress={() => deleteShoppingItem(item.id)}><Text style={{ color: '#B91C1C', fontWeight: '700' }}>Excluir</Text></Pressable>
              </View>
            </Pressable>
          ))}

          <View style={[styles.card, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
            <Text>{filtered.length} itens · {monthItems.filter((i) => i.bought).length} comprados</Text>
            <Text style={{ fontWeight: '800', fontSize: 16 }}>Total: {formatBRL(total)}</Text>
          </View>
        </>
      )}

      {tab === 'consumo' && (
        <>
          <View style={[styles.card, { backgroundColor: '#ECFDF5' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="idea" size={16} color={GREEN} />
              <Text style={{ fontWeight: '800', fontSize: 16 }}>Aprendizado de Consumo do Casal</Text>
            </View>
            <Text style={[styles.small, { marginTop: 4 }]}>
              Com base na quantidade/peso (kg, ml, mg, un) e nas datas em que vocês compram, calculamos quantos dias cada produto dura na casa de vocês — só depois de 2 compras do mesmo produto. Com 1 compra só, o app mostra “sem dados suficientes” em vez de inventar um ritmo.
            </Text>
          </View>

          {pantryPrompts.length > 0 && pantryPrompts.map((p) => (
            <View key={p.id} style={styles.card}>
              <Text style={{ fontWeight: '700', fontSize: 16 }}>{pantryPromptText(p)}</Text>
              <Text style={styles.small}>Última compra: {p.lastBoughtAt.split('-').reverse().join('/')}{p.cycleDays != null ? ` · dura cerca de ${p.cycleDays} dias (estimativa)` : ''}</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <Btn title="Ainda temos (+7 dias)" ghost onPress={() => pantryAnswer(p.id, true)} />
                <Btn title="Acabando! Adicionar à Lista" onPress={() => {
                  pantryAnswer(p.id, false);
                  addShoppingItem(p.name, p.qty, p.unit, p.listId);
                }} />
              </View>
            </View>
          ))}
          {pantryPrompts.length === 0 && (
            <View style={styles.card}>
              <Text style={styles.empty}>Nenhum produto perto de acabar agora. Quando vocês marcarem itens como comprados, o app aprende o ritmo de cada produto aqui.</Text>
            </View>
          )}

          <View style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="bolt" size={16} color={INK} />
              <Text style={styles.section}>Comparar: Físico vs Online vs iFood</Text>
            </View>
            <Text style={styles.small}>
              Versão 1, honesta: comparamos o preço que vocês JÁ PAGARAM no físico (histórico de compras) com o menor preço dos desejos monitorados (Mercado Livre / Shopee).
              iFood e Amazon não têm preço ao vivo aqui — o botão abre o link para vocês conferirem na loja.
            </Text>
            {state.purchases.length === 0 && <Text style={styles.empty}>Sem histórico de compras ainda — marque itens como comprados para o radar aprender.</Text>}
            {/* Uma linha por produto: o histórico guarda uma compra por vez
                que o item foi marcado como comprado — sem dedup por
                identidade, "Leite 1l" aparecia duas vezes aqui (P1-7). */}
            {latestPurchasePerProduct(state.purchases).slice(0, 5).map((p) => (
              <View key={p.id} style={{ marginTop: 8, borderTopWidth: 1, borderColor: '#F3F4F6', paddingTop: 8 }}>
                <Text style={{ fontWeight: '600' }}>{p.itemName}</Text>
                <Text style={styles.small}>
                  Último preço no físico: {p.price ? formatBRL(p.price) : 'não registrado'}{p.store ? ` · ${p.store}` : ''}
                </Text>
                <Pressable onPress={() => void Linking.openURL(`https://www.ifood.com.br/busca?q=${encodeURIComponent(p.itemName)}`)}>
                  <Text style={{ color: GREEN, fontWeight: '700', marginTop: 4 }}>Ver no iFood →</Text>
                </Pressable>
              </View>
            ))}
            {state.purchases.length === 0 && <Text style={styles.empty}>Sem histórico de compras ainda — marque itens como comprados para o radar aprender.</Text>}
          </View>

          <View style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="trend" size={16} color={INK} />
              <Text style={styles.section}>Ritmo de Consumo</Text>
            </View>
            {state.pantry.map((p) => (
              <Text key={p.id} style={{ marginTop: 4, fontVariant: ['tabular-nums'] }}>
                • {p.name} — {p.cycleDays != null
                  ? `dura ~${p.cycleDays} dias (estimativa, última compra ${p.lastBoughtAt.split('-').reverse().join('/')})`
                  : `sem dados suficientes ainda — só 1 compra registrada; precisa de mais uma para estimar (última compra ${p.lastBoughtAt.split('-').reverse().join('/')})`}
              </Text>
            ))}
            {state.pantry.length === 0 && <Text style={styles.empty}>Sem dados suficientes ainda.</Text>}
          </View>
        </>
      )}

      {tab === 'desejos' && (
        <>
          <View style={[styles.card, { backgroundColor: '#FFFBEB' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="bell" size={16} color="#92400E" />
              <Text style={{ fontWeight: '800' }}>Monitoramento de preço — versão 1</Text>
            </View>
            <Text style={[styles.small, { marginTop: 4 }]}>
              Monitoramos automaticamente Mercado Livre e Shopee (APIs oficiais, 1x por dia).
              Amazon, Magalu e iFood entram só com link direto — sem API pública de preço, e a Amazon proíbe alerta de preço sem acordo.
              Por enquanto sem limite de desejos monitorados — o Premium ainda não existe e nada aqui é bloqueado.
            </Text>
          </View>

          {/* Reforço positivo — Vitórias + "Já se pagou?" (grátis, sem culpa) */}
          <View style={[styles.card, { backgroundColor: '#FFFBEB' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="trophy" size={16} color="#92400E" />
              <Text style={{ fontWeight: '800', fontSize: 16 }}>Vitórias — o que vocês já conquistaram</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
              <Icon name="money" size={15} color={INK} />
              <Text style={{ fontWeight: '700' }}>
                Já economizamos {formatBRL(victories.savedTotal)} desistindo depois de resfriar
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
              <Icon name="checkCircle" size={15} color={GREEN} />
              <Text>
                Decisões conscientes este mês: {victories.decisionsThisMonth}
              </Text>
            </View>
            {victories.streak.started && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <Icon name="flame" size={15} color="#EA580C" />
                <Text>
                  Sequência: {victories.streak.current} dia{victories.streak.current === 1 ? '' : 's'} sem compra por impulso · melhor: {victories.streak.best} dia{victories.streak.best === 1 ? '' : 's'}
                  {victories.streak.current === 0 ? ' — tudo bem, recomeçar faz parte.' : ''}
                </Text>
              </View>
            )}
            {victories.unlock.affordable && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <Icon name="target" size={15} color={INK} />
                <Text style={{ fontWeight: '700' }}>
                  Com o que economizamos + guardamos, já dá para {victories.unlock.affordable.name} ({formatBRL(victories.unlock.affordable.price)})!
                </Text>
              </View>
            )}
            {!victories.unlock.affordable && victories.unlock.nearest && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <Icon name="target" size={15} color={INK} />
                <Text>
                  Já cobre {victories.unlock.nearest.coveragePct}% de {victories.unlock.nearest.name} ({formatBRL(victories.unlock.nearest.price)}) — faltam {formatBRL(Math.max(0, victories.unlock.nearest.price - victories.pot))} para conquistar.
                </Text>
              </View>
            )}
            <View style={{ marginTop: 12, borderTopWidth: 1, borderColor: '#FDE68A', paddingTop: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="money" size={16} color={INK} />
                <Text style={{ fontWeight: '800' }}>Já se pagou este mês?</Text>
              </View>
              <Text style={[styles.small, { marginTop: 4 }]}>
                Guardar pouco todo mês, no dia do pagamento, antes de gastar — mesmo que seja pouco.
                O app só registra a intenção; a transferência de verdade acontece no banco de vocês.
              </Text>
              {saving.paidThisMonth ? (
                <Text style={{ marginTop: 8, fontWeight: '700', color: '#059669' }}>
                  <Icon name="check" size={14} color="#059669" /> Já se pagou este mês — {formatBRL(saving.savedThisMonth)} guardados de {formatBRL(saving.goal)} ({saving.pct}%).
                </Text>
              ) : (
                <>
                  <Text style={{ marginTop: 8 }}>
                    {saving.paydayReached
                      ? `O dia de se pagar já chegou (dia ${saving.paydayDay}). Guardar ${formatBRL(saving.goal)} agora?`
                      : `O dia de se pagar é dia ${saving.paydayDay} — ainda não chegou, mas dá para guardar antes, se quiserem.`}
                  </Text>
                  <View style={{ marginTop: 8 }}>
                    <Btn title={`Guardei ${formatBRL(saving.goal)}`} onPress={markSavingPaid} />
                  </View>
                </>
              )}
              <View style={{ height: 10, backgroundColor: '#E5E7EB', borderRadius: 5, marginTop: 10, overflow: 'hidden' }}>
                <View style={{ height: 10, width: `${Math.min(100, saving.pct)}%`, backgroundColor: GREEN }} />
              </View>
              <Text style={[styles.small, { marginTop: 4 }]}>
                {formatBRL(saving.savedThisMonth)} de {formatBRL(saving.goal)} este mês ({saving.pct}%)
                {saving.hit.length > 0 ? (
                  <>
                    {' · '}marcos:{' '}
                    {saving.hit.map((m, i) => (
                      <Text key={m}>
                        {i > 0 ? ' ' : ''}{m}% <Icon name="check" size={11} color={MUTED} />
                      </Text>
                    ))}
                  </>
                ) : null}
                {saving.next != null ? ` · próximo marco: ${saving.next}%` : ' · meta do mês completa!'}
                {' · '}Meta e dia do pagamento em Configurações → Compra Consciente.
              </Text>
            </View>
            {/* P2-11: com tudo zerado, Vitórias aponta o próximo passo do guia. */}
            <GuideHint here="desejo" />
          </View>

          {/* Compra Consciente — pacto do casal, sem culpa */}
          <View style={[styles.card, { backgroundColor: '#ECFDF5' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="health" size={16} color={GREEN} />
              <Text style={{ fontWeight: '800', fontSize: 16 }}>Compra Consciente — pacto do casal</Text>
            </View>
            <Text style={[styles.small, { marginTop: 4 }]}>
              Todo desejo não essencial entra em resfriamento antes de poder ser comprado.
              A mesma regra vale para os dois — o app adia e aconselha, quem decide são vocês.
            </Text>
            {coisinhasNow.count > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <Icon name="receipt" size={15} color={INK} />
                <Text>
                  Coisinhas este mês: {coisinhasNow.count} compras pequenas, {formatBRL(coisinhasNow.total)}
                  {coisinhasNow.capReached
                    ? ` — já chegou no teto de ${formatBRL(state.conscious.coisinhasCap)} combinado. Que tal resfriar as próximas?`
                    : ` (teto combinado: ${formatBRL(state.conscious.coisinhasCap)})`}
                </Text>
              </View>
            )}
            {state.conscious.cofrinho.enabled && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <Icon name="wallet" size={15} color={INK} />
                <Text>
                  Cofrinho{state.conscious.cofrinho.goalName ? ` “${state.conscious.cofrinho.goalName}”` : ''}: {formatBRL(cofrinho.saved)} guardados
                  {cofrinho.goal > 0 ? ` de ${formatBRL(cofrinho.goal)} (${cofrinho.pct}%)` : ''} · este mês: {formatBRL(cofrinho.thisMonth)}
                </Text>
              </View>
            )}
            <Text style={[styles.small, { marginTop: 8 }]}>
              Regra ativa: {state.conscious.technique === 'sete-dias' ? `7 dias de resfriamento` : 'escalonada 24h / 7 dias / 30 dias'} · Ajustes em Configurações → Compra Consciente.
            </Text>
            {/* O total economizado vive no card Vitórias, logo acima — aqui
                só o link para o Resumo do mês passado, que mora em Contas. */}
            <Link href="/contas" asChild>
              <Pressable style={{ marginTop: 8 }}>
                <Text style={{ color: GREEN, fontWeight: '700' }}>Resumo do mês passado em Contas →</Text>
              </Pressable>
            </Link>
          </View>
          {/* Formulário curto por padrão: só nome + preço + Monitorar.
              Motivo, gatilho, casal/Só meu, loja e link são opcionais e
              ficam atrás de "Mais detalhes" — nada foi removido, só
              recolhido; o Monitorar usa os mesmos valores de antes. */}
          <View style={styles.card}>
            <Field placeholder="Produto desejado (ex.: Airfryer, TV 55, Robô)…" value={wishName} onChangeText={setWishName} onSubmitEditing={addWish} inputRef={wishNameRef} />
            <View style={{ marginTop: 8 }}><Field placeholder="R$ Preço médio/alvo (opcional)" keyboardType="decimal-pad" value={wishTarget} onChangeText={setWishTarget} onSubmitEditing={addWish} /></View>
            <Pressable onPress={() => setWishDetailsOpen(!wishDetailsOpen)} style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ color: GREEN_DARK, fontWeight: '700' }}>{wishDetailsOpen ? '▴ Menos detalhes' : '▾ Mais detalhes (opcional)'}</Text>
            </Pressable>
            {wishDetailsOpen && (
              <>
                <View style={{ marginTop: 8 }}><Field placeholder="Por que vocês querem? (opcional, ex.: para o home office)" value={wishReason} onChangeText={setWishReason} /></View>
                <Text style={[styles.small, { marginTop: 10, fontWeight: '700' }]}>O que te fisgou? (opcional — um toque, pode pular)</Text>
                <View style={{ marginTop: 6 }}>
                  <ChipRow>
                    {TRIGGER_OPTIONS.map((o) => (
                      <Chip key={o.id} label={o.label} active={wishTrigger === o.id} onPress={() => setWishTrigger(wishTrigger === o.id ? undefined : o.id)} />
                    ))}
                  </ChipRow>
                </View>
                <Pressable onPress={() => setWishPrivate(!wishPrivate)} style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name={wishPrivate ? 'lock' : 'people'} size={15} color={INK} />
                  <Text style={{ flexShrink: 1 }}>{wishPrivate ? 'Só meu (só eu vejo, não sincroniza)' : 'Do casal (os dois veem) — tocar para deixar Só meu'}</Text>
                </Pressable>
                <View style={{ marginTop: 8 }}>
                  <ChipRow>
                    {SOURCES.map((s) => (
                      <Chip key={s} label={STORE_LABELS[s]} active={wishSource === s} onPress={() => setWishSource(s)} />
                    ))}
                  </ChipRow>
                </View>
                <View style={{ marginTop: 8 }}><Field placeholder="Link da oferta (opcional)" value={wishUrl} onChangeText={setWishUrl} autoCapitalize="none" /></View>
              </>
            )}
            <View style={{ marginTop: 12 }}>
              <Btn title="+ Monitorar" onPress={addWish} />
            </View>
          </View>
          {/* Radar do desejo — padrão da semana, sem culpa e sem apontar quem */}
          <View style={[styles.card, { backgroundColor: '#EFF6FF' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="radar" size={16} color="#1D4ED8" />
              <Text style={{ fontWeight: '800', fontSize: 16 }}>Radar do desejo — esta semana</Text>
            </View>
            {radar.total === 0 && (
              <Text style={[styles.small, { marginTop: 4 }]}>
                Sem gatilhos registrados nesta semana. Quando adicionarem um desejo, podem tocar em “O que te fisgou?” — é só um toque, e ajuda a ver o padrão juntos.
              </Text>
            )}
            {radar.total > 0 && (
              <>
                <Text style={[styles.small, { marginTop: 4 }]}>
                  {radar.total} {radar.total === 1 ? 'desejo registrado' : 'desejos registrados'} com gatilho nesta semana — sem culpa, é só o padrão para decidirem juntos.
                </Text>
                {radar.counts.map((c) => (
                  <Text key={c.trigger} style={{ marginTop: 6 }}>
                    • {c.label}: {c.count}x
                  </Text>
                ))}
                {radar.top && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
                    <Icon name="idea" size={14} color={MUTED} />
                    <Text style={styles.small}>
                      {radar.top.label} foi o mais comum: {radar.top.tip}
                    </Text>
                  </View>
                )}
              </>
            )}
          </View>
          <View style={{ marginBottom: 8 }}>
            <ChipRow>
              <Chip label="Todos" active={wishStatusFilter === 'todos'} onPress={() => setWishStatusFilter('todos')} />
              <Chip label="Resfriando" icon="snow" active={wishStatusFilter === 'resfriando'} onPress={() => setWishStatusFilter('resfriando')} />
              <Chip label="Liberados" icon="checkCircle" active={wishStatusFilter === 'liberado'} onPress={() => setWishStatusFilter('liberado')} />
              <Chip label="Desistiu" icon="health" active={wishStatusFilter === 'desistiu'} onPress={() => setWishStatusFilter('desistiu')} />
            </ChipRow>
          </View>
          {filteredWishlist.length === 0 && (
            <View style={styles.card}>
              <Text style={styles.empty}>Nenhum desejo aqui. Adicione um produto acima — ele entra em resfriamento e o casal decide junto depois.</Text>
              {/* P2-11: estado vazio aponta o próximo passo do guia. */}
              <View style={{ alignItems: 'center' }}><GuideHint here="desejo" /></View>
              <View style={{ marginTop: 12, alignItems: 'center' }}>
                <Btn title="Adicionar o primeiro desejo" onPress={() => wishNameRef.current?.focus()} />
              </View>
            </View>
          )}
          {filteredWishlist.map((w) => {
            const cooling = coolingRemaining(w);
            const release = canRelease(w, state.conscious);
            const dual = needsDualApproval(w, state.conscious);
            return (
            <View key={w.id} style={styles.card}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '700', fontSize: 16 }}>{w.name}</Text>
                {w.belowAverage && <View style={[styles.badge, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}><Icon name="flame" size={12} color="#92400E" /><Text style={styles.badgeText}>ABAIXO DA MÉDIA</Text></View>}
              </View>
              <View style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={STATUS_LABELS[w.status].icon} size={15} color={w.status === 'desistiu' ? '#059669' : w.status === 'liberado' ? '#047857' : '#92400E'} />
                <Text style={{ fontWeight: '700', color: w.status === 'desistiu' ? '#059669' : w.status === 'liberado' ? '#047857' : '#92400E' }}>
                  {STATUS_LABELS[w.status].label}{w.status === 'resfriando' ? ` — ${cooling.label}` : ''}
                </Text>
              </View>
              <Text style={styles.small}>
                {w.reason ? `Motivo: ${w.reason} · ` : ''}{w.trigger ? `Fisgou: ${triggerLabel(w.trigger)} · ` : ''}{w.source ? STORE_LABELS[w.source] : ''}{w.targetPrice ? ` · alvo ${formatBRL(w.targetPrice)}` : ''}
                {w.averagePrice ? ` · média ${formatBRL(w.averagePrice)}` : ' · sem média ainda'}
                {w.lowestPrice ? ` · menor ${formatBRL(w.lowestPrice)}${w.lowestStore ? ` (${w.lowestStore})` : ''}` : ''}
                {w.isPrivate ? <> · <Icon name="lock" size={12} color={MUTED} /> Só meu</> : ''}
              </Text>
              {!MONITORED_SOURCES.includes(w.source ?? 'outro') && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                  <Icon name="warning" size={14} color={MUTED} />
                  <Text style={styles.small}>{STORE_LABELS[w.source ?? 'outro']} é só link nesta versão — sem monitoramento automático.</Text>
                </View>
              )}
              {w.status === 'resfriando' && (
                <Text style={[styles.small, { marginTop: 4 }]}>
                  O botão de compra só libera depois do resfriamento. Se a vontade passar, desistir aqui soma no total economizado do casal.
                </Text>
              )}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <View style={{ flex: 1 }}>
                  <Field placeholder="Preço visto (R$)" keyboardType="decimal-pad" value={priceInputs[w.id] ?? ''} onChangeText={(t) => setPriceInputs((p) => ({ ...p, [w.id]: t }))} />
                </View>
                <Btn title="Registrar" onPress={() => {
                  const v = parseOptionalMoney(priceInputs[w.id] ?? '');
                  if (v != null && v > 0) recordPrice(w.id, v, STORE_LABELS[w.source ?? 'outro']);
                }} />
              </View>
              {w.offerUrl && (
                <Pressable onPress={() => void Linking.openURL(w.offerUrl!)} style={{ marginTop: 8 }}>
                  <Text style={{ color: GREEN, fontWeight: '700' }}>Ir para Oferta na {STORE_LABELS[w.source ?? 'outro']} →</Text>
                  <Text style={styles.small}>Link de afiliado — só abre quando você toca.</Text>
                </Pressable>
              )}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <Btn title="Decidir juntos" icon="chat" onPress={() => setDecisionItem(w)} />
                {w.status === 'resfriando' && (
                  <Btn title="Desistir — economizei" icon="health" ghost onPress={() => decideWishlist(w.id, 'desistiu')} />
                )}
                {w.status === 'desistiu' && !w.movedToCofrinho && referencePrice(w) != null && (referencePrice(w) ?? 0) > 0 && (
                  <Btn title="Jogar no cofrinho" icon="wallet" onPress={() => moveWishlistToCofrinho(w.id)} />
                )}
                {w.status === 'desistiu' && w.movedToCofrinho && (
                  <Text style={[styles.small, { marginTop: 8 }]}><Icon name="check" size={12} color={GREEN} /> Este valor já foi para o cofrinho.</Text>
                )}
                {w.status === 'liberado' && (
                  <Btn title="Marcar como comprado" icon="bag" onPress={() => decideWishlist(w.id, 'comprado')} />
                )}
              </View>
              {w.status === 'desistiu' && !w.movedToCofrinho && referencePrice(w) != null && (referencePrice(w) ?? 0) > 0 && (
                <Text style={[styles.small, { marginTop: 6 }]}>“Jogar no cofrinho” só registra a intenção — a transferência de verdade acontece no banco de vocês.</Text>
              )}
              {w.status === 'resfriando' && !release.ok && (
                <Text style={[styles.small, { marginTop: 8 }]}>Para liberar: {release.reasons.join(' ')}</Text>
              )}
              {dual && (
                <Text style={[styles.small, { marginTop: 4 }]}>
                  Aprovação em dupla: {(w.approvals ?? []).length === 0
                    ? 'ninguém concordou ainda'
                    : (w.approvals ?? []).map((a, i) => (
                      <Text key={a}>
                        {i > 0 ? ' · ' : ''}{a === 'marcos' ? 'Marcos' : 'Rhayanne'} <Icon name="check" size={11} color={MUTED} />
                      </Text>
                    ))}
                </Text>
              )}
              <View style={{ flexDirection: 'row', gap: 16, marginTop: 8 }}>
                <Pressable onPress={() => toggleWishlistPrivate(w.id)}>
                  <Text style={{ color: GREEN_DARK, fontWeight: '700', fontSize: 13 }}>{w.isPrivate ? <><Icon name="lockOpen" size={13} color={GREEN_DARK} /> Tornar do casal</> : <><Icon name="lock" size={13} color={GREEN_DARK} /> Deixar Só meu</>}</Text>
                </Pressable>
                <Pressable onPress={() => deleteWishlistItem(w.id)}>
                  <Text style={{ color: '#B91C1C', fontWeight: '700', fontSize: 13 }}>Remover</Text>
                </Pressable>
              </View>
            </View>
            );
          })}
        </>
      )}

      {/* Modal: Decidir juntos (Compra Consciente) */}
      <Modal visible={decisionLive !== null} animationType="slide" transparent>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '90%' }}>
            <ScrollView>
              {decisionLive && (() => {
                const item = decisionLive;
                const price = referencePrice(item);
                const verdict = verdictFor(price, lastMonthSummary);
                const vLabel = VERDICT_LABELS[verdict];
                const release = canRelease(item, state.conscious);
                const dual = needsDualApproval(item, state.conscious);
                const pipa = item.pipa ?? { preciso: null, imediatamente: null, possoPagar: null, menorPreco: null };
                const verdictBg = verdict === 'verde' ? '#ECFDF5' : verdict === 'amarelo' ? '#FFFBEB' : verdict === 'vermelho' ? '#FEF2F2' : '#F3F4F6';
                return (
                  <>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Icon name="chat" size={20} color={INK} />
                      <Text style={{ fontSize: 20, fontWeight: '800' }}>Decidir juntos</Text>
                    </View>
                    <Text style={{ fontSize: 17, fontWeight: '700', marginTop: 4 }}>{item.name}</Text>
                    <Text style={styles.small}>
                      <Icon name={STATUS_LABELS[item.status].icon} size={13} color={MUTED} /> {STATUS_LABELS[item.status].label}{item.status === 'resfriando' ? ` — ${coolingRemaining(item).label}` : ''}
                      {price ? ` · ${formatBRL(price)}` : ''}{item.reason ? ` · ${item.reason}` : ''}
                    </Text>

                    <View style={[styles.card, { backgroundColor: verdictBg, marginTop: 12 }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <StatusDot color={verdict === 'verde' ? '#22C55E' : verdict === 'amarelo' ? '#EAB308' : verdict === 'vermelho' ? '#EF4444' : '#9CA3AF'} size={12} />
                        <Text style={{ fontWeight: '800', fontSize: 16 }}>
                          {vLabel.title}
                        </Text>
                      </View>
                      <Text style={[styles.small, { marginTop: 4 }]}>{vLabel.text}</Text>
                      <Text style={{ marginTop: 8, fontVariant: ['tabular-nums'] }}>
                        Mês passado: entradas {lastMonthSummary.hasIncome ? formatBRL(lastMonthSummary.income) : 'não informadas'} · saídas informadas {formatBRL(lastMonthSummary.spent)} · sobrou {lastMonthSummary.leftover != null ? formatBRL(lastMonthSummary.leftover) : '—'}
                      </Text>
                      <Text style={[styles.small, { marginTop: 2 }]}>
                        Saídas informadas = só contas cadastradas e compras marcadas no app (parcial, não é o gasto total do mês).
                      </Text>
                      <Text style={styles.small}>
                        Coisinhas no mês passado: {lastMonthSummary.coisinhasCount} compras · {formatBRL(lastMonthSummary.coisinhasTotal)}
                        {lastMonthSummary.desiresRemaining != null ? ` · orçamento de desejos restante: ${formatBRL(lastMonthSummary.desiresRemaining)}` : ''}
                      </Text>
                      <Text style={[styles.small, { marginTop: 4 }]}>O app aconselha — quem decide são vocês dois. Essenciais nunca passam por aqui.</Text>
                    </View>

                    {state.conscious.pipaEnabled && (
                      <View style={styles.card}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Icon name="checklist" size={16} color={INK} />
                          <Text style={styles.section}>Checklist PIPA — 4 perguntas rápidas</Text>
                        </View>
                        <Text style={styles.small}>Inspirado no método PIPA, de Nádia Pace (adaptação — não é o curso dela). As 4 precisam ser “sim” para liberar.</Text>
                        {PIPA_QUESTIONS.map((q) => (
                          <View key={q.key} style={{ marginTop: 10 }}>
                            <Text style={{ fontWeight: '600' }}>{q.label}</Text>
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                              <Chip label="Sim" active={pipa[q.key] === true} onPress={() => answerPipa(item.id, { ...pipa, [q.key]: true })} />
                              <Chip label="Não" active={pipa[q.key] === false} onPress={() => answerPipa(item.id, { ...pipa, [q.key]: false })} />
                            </View>
                          </View>
                        ))}
                      </View>
                    )}

                    {dual && (
                      <View style={styles.card}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Icon name="people" size={16} color={INK} />
                          <Text style={styles.section}>Aprovação em dupla</Text>
                        </View>
                        <Text style={styles.small}>Acima de {formatBRL(state.conscious.dualApprovalThreshold)}, os dois precisam concordar. Quem já concordou: {(item.approvals ?? []).map((a) => a === 'marcos' ? 'Marcos' : 'Rhayanne').join(' e ') || 'ninguém ainda'}.</Text>
                        <View style={{ marginTop: 8 }}>
                          <Btn title={(item.approvals ?? []).includes(state.currentPerson) ? 'Eu concordei — tocar para voltar atrás' : 'Eu concordo'} icon="check" onPress={() => approveWishlist(item.id)} />
                        </View>
                      </View>
                    )}

                    {item.status === 'resfriando' && (
                      <View style={{ marginTop: 4 }}>
                        <Btn title={release.ok ? 'Liberar para comprar' : 'Liberar (ainda não dá — ver acima)'} icon={release.ok ? 'checkCircle' : 'lock'} onPress={() => {
                          if (release.ok) { decideWishlist(item.id, 'liberado'); setDecisionItem(null); }
                        }} />
                        {!release.ok && (
                          <Text style={[styles.small, { marginTop: 8 }]}>{release.reasons.join(' ')}</Text>
                        )}
                        <View style={{ marginTop: 8 }}>
                          <Btn title="Adiar mais 7 dias" icon="clock" ghost onPress={() => { decideWishlist(item.id, 'adiar'); setDecisionItem(null); }} />
                        </View>
                      </View>
                    )}
                    {item.status === 'liberado' && (
                      <View style={{ marginTop: 4 }}>
                        <Btn title="Marcar como comprado" icon="bag" onPress={() => { decideWishlist(item.id, 'comprado'); setDecisionItem(null); }} />
                      </View>
                    )}
                    {item.status !== 'comprado' && (
                      <View style={{ marginTop: 8 }}>
                        <Btn title="Desistir — somar no total economizado" icon="health" ghost onPress={() => { decideWishlist(item.id, 'desistiu'); setDecisionItem(null); }} />
                      </View>
                    )}
                  </>
                );
              })()}
              <View style={{ marginTop: 12 }}><Btn title="Fechar" ghost onPress={() => setDecisionItem(null)} /></View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Gerar Lista do Mês */}
      <Modal visible={genOpen} animationType="slide" transparent>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '85%' }}>
            <ScrollView>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="sparkles" size={20} color={INK} />
                <Text style={{ fontSize: 20, fontWeight: '800' }}>Gerar Lista do Mês</Text>
              </View>
              <Text style={styles.subtitle}>Escolha qual métrica usar para montar a lista</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <Pressable onPress={() => setMetric('nossas-listas')} style={{ flex: 1, backgroundColor: metric === 'nossas-listas' ? '#ECFDF5' : '#F3F4F6', borderRadius: 12, padding: 12, alignItems: 'center' }}>
                  <Text style={{ fontWeight: '700', color: GREEN_DARK }}>1. Nossas Listas</Text>
                </Pressable>
                <Pressable onPress={() => setMetric('ia')} style={{ flex: 1, backgroundColor: metric === 'ia' ? '#F3E8FF' : '#F3F4F6', borderRadius: 12, padding: 12, alignItems: 'center' }}>
                  <Text style={{ fontWeight: '700', color: '#7C3AED' }}>2. Categorização IA</Text>
                </Pressable>
              </View>

              {metric === 'nossas-listas' && (
                <View style={{ marginTop: 12 }}>
                  <Text style={{ fontWeight: '700' }}>Selecione as listas para gerar:</Text>
                  {state.shoppingLists.map((l) => {
                    const count = new Set(state.purchases.filter((p) => p.listId === l.id).map((p) => p.itemName.toLowerCase())).size;
                    const on = selectedLists.includes(l.id);
                    return (
                      <Pressable key={l.id} onPress={() => setSelectedLists(on ? selectedLists.filter((x) => x !== l.id) : [...selectedLists, l.id])} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderColor: '#F3F4F6' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <CheckBox checked={on} size={18} />
                          <Icon name={resolveListIcon(l.icon)} size={15} color={INK} />
                          <Text>{l.name}</Text>
                        </View>
                        <Text style={styles.small}>{count} no histórico</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
              {metric === 'ia' && (
                <View style={{ marginTop: 12 }}>
                  <Text style={{ fontWeight: '700' }}>Qual tipo de lista a IA deve montar?</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                    {(['completa', 'essencial', 'quitanda', 'farmacia', 'limpeza'] as GeneratorType[]).map((t) => (
                      <Chip key={t} label={t === 'completa' ? 'Completa do Mês' : t === 'essencial' ? 'Reposição Essencial' : t[0].toUpperCase() + t.slice(1)} active={genType === t} onPress={() => setGenType(t)} />
                    ))}
                  </View>
                  <Pressable onPress={() => setAllowSuggestions(!allowSuggestions)} style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <CheckBox checked={allowSuggestions} size={18} />
                    <Text style={{ flex: 1 }}>Permitir que a IA sugira até 3 itens complementares</Text>
                  </Pressable>
                  <Text style={[styles.small, { marginTop: 8 }]}>Sem IA configurada, a categorização usa o dicionário local + o histórico do casal.</Text>
                </View>
              )}

              <View style={{ marginTop: 16 }}>
                <Btn title={metric === 'ia' ? 'Gerar com Categorização da IA' : 'Gerar com Nossas Categorias'} icon={metric === 'ia' ? 'sparkles' : 'check'} onPress={runGenerator} />
              </View>

              {proposal && (
                <View style={{ marginTop: 16 }}>
                  <Text style={{ fontWeight: '700' }}>Proposta ({proposal.source}) — {proposal.items.length} itens</Text>
                  {proposal.items.map((i, idx) => (
                    <Text key={idx} style={{ marginTop: 4 }}>• {i.name}{i.qty ? ` — ${i.qty} ${i.unit ?? 'un'}` : ''}</Text>
                  ))}
                  {proposal.items.length === 0 && <Text style={styles.empty}>Sem histórico suficiente ainda — compre alguns meses para o gerador aprender.</Text>}
                  <View style={{ marginTop: 12 }}>
                    <Btn title={`Adicionar ${proposal.items.length} itens à lista de ${monthLabel(month)}`} onPress={() => {
                      addGeneratedItems(toShoppingItems(proposal, month));
                      setGenOpen(false);
                      setProposal(null);
                    }} />
                  </View>
                </View>
              )}
              <View style={{ marginTop: 12 }}><Btn title="Fechar" ghost onPress={() => setGenOpen(false)} /></View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: revisão da nota fiscal */}
      <Modal visible={receiptOpen} animationType="slide" transparent>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '85%' }}>
            <ScrollView>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="camera" size={20} color={INK} />
                <Text style={{ fontSize: 20, fontWeight: '800' }}>Nota Fiscal lida</Text>
              </View>
              {receiptMsg ? <Text style={[styles.small, { marginTop: 4 }]}>{receiptMsg}</Text> : null}
              <View style={{ marginTop: 12 }}>
                <Field placeholder="Mercado / loja" value={receiptStore} onChangeText={setReceiptStore} />
              </View>
              {receiptItems.length === 0 && (
                <Text style={styles.empty}>Nenhum item lido. Adicione os itens manualmente na lista de compras.</Text>
              )}
              {receiptItems.map((ri, idx) => (
                <View key={idx} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderColor: '#F3F4F6' }}>
                  <Text style={{ flex: 1 }}>{ri.name}{ri.qty ? ` — ${ri.qty} ${ri.unit ?? 'un'}` : ''}</Text>
                  <Text style={{ fontWeight: '700' }}>{ri.price ? formatBRL(ri.price) : '—'}</Text>
                </View>
              ))}
              <View style={{ marginTop: 16 }}>
                <Btn title="Confirmar e dar baixa na lista" icon="check" onPress={() => {
                  applyReceiptItems(receiptItems, receiptStore || undefined);
                  setReceiptOpen(false);
                  setReceiptItems([]);
                }} />
              </View>
              <View style={{ marginTop: 8 }}><Btn title="Descartar" ghost onPress={() => setReceiptOpen(false)} /></View>
            </ScrollView>
          </View>
        </View>
      </Modal>
      <View style={{ height: 24 }} />
    </Screen>
  );
}
