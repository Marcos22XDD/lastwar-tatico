import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { Icon } from '../../src/components/icons';

function TabIcon({ name, color, size }: { name: 'home' | 'baton' | 'cart' | 'tasks' | 'more'; color: unknown; size: number }) {
  // tabBarIcon entrega ColorValue (string | number processado); o tema usa
  // strings hex, então número aqui só aparece se o tema mudar — cai no cinza.
  return <Icon name={name} size={size} color={typeof color === 'string' ? color : '#6B7280'} />;
}

function TabLabel({ label }: { label: string }) {
  return <Text style={{ fontSize: 11, fontWeight: '700' }}>{label}</Text>;
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#059669',
        tabBarInactiveTintColor: '#6B7280',
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Hoje', tabBarIcon: ({ color, size }) => <TabIcon name="home" color={color} size={size} />, tabBarLabel: () => <TabLabel label="Hoje" /> }} />
      <Tabs.Screen name="bastao" options={{ title: 'Bastão', tabBarIcon: ({ color, size }) => <TabIcon name="baton" color={color} size={size} />, tabBarLabel: () => <TabLabel label="Bastão" /> }} />
      <Tabs.Screen name="compras" options={{ title: 'Compras', tabBarIcon: ({ color, size }) => <TabIcon name="cart" color={color} size={size} />, tabBarLabel: () => <TabLabel label="Compras" /> }} />
      <Tabs.Screen name="tarefas" options={{ title: 'Tarefas', tabBarIcon: ({ color, size }) => <TabIcon name="tasks" color={color} size={size} />, tabBarLabel: () => <TabLabel label="Tarefas" /> }} />
      <Tabs.Screen name="mais" options={{ title: 'Mais', tabBarIcon: ({ color, size }) => <TabIcon name="more" color={color} size={size} />, tabBarLabel: () => <TabLabel label="Mais" /> }} />
    </Tabs>
  );
}
