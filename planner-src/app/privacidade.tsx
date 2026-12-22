import React from 'react';
import { Text, View } from 'react-native';
import { styles, Screen, GREEN } from '../src/components/ui';
import { Icon } from '../src/components/icons';

export default function PrivacidadeScreen() {
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={styles.title}>Privacidade</Text>
        <Icon name="shield" size={20} color={GREEN} />
      </View>
      <View style={[styles.card, { marginTop: 12 }]}>
        <Text style={{ lineHeight: 22 }}>
          O Planner do Casal guarda os dados do casal para fazer o app funcionar: tarefas, agenda, hábitos, metas, contas, saúde, tarefas do Bastão e listas de compras.
        </Text>
        <Text style={{ lineHeight: 22, marginTop: 12 }}>
          • <Text style={{ fontWeight: '700' }}>“Só meu” é só seu:</Text> saúde e anotações são privadas por padrão. Itens privados nunca são enviados ao outro parceiro — nem pelo app, nem pelo servidor (a regra está no banco de dados).
        </Text>
        <Text style={{ lineHeight: 22, marginTop: 12 }}>
          • <Text style={{ fontWeight: '700' }}>Sem venda de dados.</Text> Não vendemos, alugamos nem compartilhamos os dados do casal com anunciantes. Links de afiliado (Mercado Livre / Shopee) só abrem quando você toca em “Ir para Oferta”.
        </Text>
        <Text style={{ lineHeight: 22, marginTop: 12 }}>
          • <Text style={{ fontWeight: '700' }}>IA:</Text> a leitura da nota fiscal envia só a foto do cupom para a API do Gemini (plano gratuito). No plano gratuito, o Google pode usar os dados para melhorar os produtos. Você pode usar o app sem a IA — o preenchimento manual sempre funciona.
        </Text>
        <Text style={{ lineHeight: 22, marginTop: 12 }}>
          • <Text style={{ fontWeight: '700' }}>Exportar e apagar:</Text> em Configurações você exporta tudo em JSON. Para apagar os dados do servidor, peça a exclusão do domicílio pelo suporte — o app não apaga o servidor sozinho.
        </Text>
        <Text style={{ lineHeight: 22, marginTop: 12 }}>
          • <Text style={{ fontWeight: '700' }}>LGPD:</Text> os dados ficam no Supabase (projeto do casal) e no aparelho. O titular pode pedir acesso, correção e exclusão dos próprios dados.
        </Text>
        <Text style={[styles.small, { marginTop: 12 }]}>Versão completa em PRIVACIDADE.md, na raiz do projeto.</Text>
      </View>
      <View style={{ height: 24 }} />
    </Screen>
  );
}
