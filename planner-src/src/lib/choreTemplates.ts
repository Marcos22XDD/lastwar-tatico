import type { ChoreTemplate } from './types';

/** Templates padrão do Passa o Bastão (mesmos do app Next.js). Durações editáveis no app. */
export const DEFAULT_TEMPLATES: ChoreTemplate[] = [
  {
    id: 'roupa',
    name: 'Roupa completa',
    steps: [
      { id: 'roupa-lavar', title: 'Lavar roupa na máquina', durationMin: 40, waitAfterPreviousMin: 0 },
      { id: 'roupa-estender', title: 'Estender a roupa', durationMin: 15, waitAfterPreviousMin: 0 },
      { id: 'roupa-recolher', title: 'Recolher a roupa', durationMin: 10, waitAfterPreviousMin: 120 },
    ],
  },
  {
    id: 'louca',
    name: 'Louça',
    steps: [
      { id: 'louca-lavar', title: 'Lavar a louça', durationMin: 20, waitAfterPreviousMin: 0 },
      { id: 'louca-guardar', title: 'Secar e guardar', durationMin: 10, waitAfterPreviousMin: 0 },
    ],
  },
  {
    id: 'limpeza',
    name: 'Limpeza da casa',
    steps: [
      { id: 'limpeza-varrer', title: 'Varrer e passar pano', durationMin: 30, waitAfterPreviousMin: 0 },
      { id: 'limpeza-banheiro', title: 'Limpar o banheiro', durationMin: 20, waitAfterPreviousMin: 0 },
    ],
  },
  {
    id: 'jantar',
    name: 'Jantar',
    steps: [
      { id: 'jantar-preparar', title: 'Preparar o jantar', durationMin: 45, waitAfterPreviousMin: 0 },
      { id: 'jantar-mesa', title: 'Arrumar a mesa', durationMin: 10, waitAfterPreviousMin: 0 },
    ],
  },
];
