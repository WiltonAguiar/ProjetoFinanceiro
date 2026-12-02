// ============================================================================
// CONFIGURAÇÃO CENTRAL DO APLICATIVO E FEATURE FLAGS
// Altere qualquer booleano em `features` para ligar/desligar módulos na UI
// ============================================================================

import type { ComfortProfile } from '@/types/finance';

export const APP_CONFIG = {
  brand: {
    title: 'Nosso Controle Financeiro',
    subtitle: 'Casal & Pets • Diário Inteligente',
    coupleDefaultLabel: 'Eu & Samily',
    logoEmoji: '🐾',
  },

  // Feature Flags: mude para false caso queira ocultar qualquer módulo sem mexer em código
  features: {
    enableVoiceInput: true,
    enableRecurringBills: true,
    enableCardsByPersonView: true,
    enableGoalsModule: true,
    enableGoalSimulator: true,
    enableSmartAdvisor: true,
    enableStatementImport: true,
    enableScrapbookBackground: true,
  },

  defaults: {
    favoriteCardName: 'Nubank',
    personalMonthlyGoalCents: 100000, // R$ 1.000,00
    sharedMonthlyGoalCents: 150000, // R$ 1.500,00
    paymentMethods: ['Pix', 'Crédito', 'Débito', 'Dinheiro'],
    pastelPalette: [
      { label: 'Rosa Doce', hex: '#F8BBD0' },
      { label: 'Menta Pastel', hex: '#B2DFDB' },
      { label: 'Amarelo Manteiga', hex: '#FFF5BA' },
      { label: 'Azul Nuvem', hex: '#D6E6F2' },
      { label: 'Pêssego', hex: '#FFD8BE' },
      { label: 'Lavanda', hex: '#E1D5E7' },
    ],
  },

  comfortProfiles: {
    CONSERVATIVE: {
      id: 'CONSERVATIVE' as ComfortProfile,
      label: 'Conservador (40%)',
      multiplier: 0.4,
      description: 'Deixa maior folga para imprevistos do mês',
    },
    BALANCED: {
      id: 'BALANCED' as ComfortProfile,
      label: 'Equilibrado (60%)',
      multiplier: 0.6,
      description: 'Equilíbrio ideal entre curtir o presente e bater a meta',
    },
    FOCUSED: {
      id: 'FOCUSED' as ComfortProfile,
      label: 'Focado (80%)',
      multiplier: 0.8,
      description: 'Aceleração máxima rumo ao objetivo',
    },
  },

  yieldPresets: [
    { label: 'Sem rendimento (0% a.a.)', annualRatePercent: 0 },
    { label: 'Poupança (~6,5% a.a.)', annualRatePercent: 6.5 },
    { label: 'Caixinha / 100% CDI (~10,5% a.a.)', annualRatePercent: 10.5 },
    { label: 'Tesouro / CDB (~12% a.a.)', annualRatePercent: 12 },
  ],

  quickCommandChips: [
    {
      label: '⛽ Gasolina R$ 50 50/50 Nubank',
      example: 'R$ 50 de gasolina no Nubank, metade pra mim e metade pra Samily',
    },
    {
      label: '🐱 Ração R$ 145 pix casal',
      example: 'Ração dos gatos R$ 145 no pix dividido pro casal',
    },
    {
      label: '👩 R$ 500 da Mãe no Nubank',
      example: 'Compra de R$ 500 da Mãe no cartão Nubank em 2x',
    },
    {
      label: '✈️ Guardar R$ 400 Eurotrip',
      example: 'Guardei R$ 400 na Eurotrip 2028',
    },
    {
      label: '🔎 Quanto a Mãe deve?',
      example: 'Quanto a Mãe deve no cartão neste mês?',
    },
  ],
} as const;
