// ============================================================================
// PROMPTS E JSON SCHEMAS ISOLADOS DA IA (FÁCIL DE PERSONALIZAR)
// ============================================================================

import { Type, type Schema } from '@google/genai';
import type { AIAdvisorCompactSummary, AICommandContext } from './types';

export const COMMAND_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    transcript: {
      type: Type.STRING,
      description: 'Transcrição literal do áudio ou repetição limpa do comando em texto.',
    },
    intent: {
      type: Type.STRING,
      enum: [
        'CREATE_TRANSACTIONS',
        'CREATE_RECURRING',
        'CONFIRM_RECURRING',
        'GOAL_CONTRIBUTION',
        'ANSWER_QUERY',
      ],
    },
    transactions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          scope: { type: Type.STRING, enum: ['PERSONAL', 'SHARED'] },
          type: { type: Type.STRING, enum: ['DESPESA', 'RECEITA', 'TRANSFERENCIA'] },
          description: { type: Type.STRING },
          amount_reais: { type: Type.NUMBER },
          category_name: { type: Type.STRING },
          date: { type: Type.STRING },
          installment_total: { type: Type.INTEGER },
          card_name: { type: Type.STRING },
          payment_method: { type: Type.STRING },
          split_mode: {
            type: Type.STRING,
            enum: ['EQUAL', 'PERCENTAGE', 'EXACT', 'SINGLE_PERSON'],
          },
          assigned_people: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                percent: { type: Type.NUMBER },
                exact_reais: { type: Type.NUMBER },
              },
              required: ['name'],
            },
          },
        },
        required: ['scope', 'type', 'description', 'amount_reais'],
      },
    },
    recurring_to_create: {
      type: Type.OBJECT,
      properties: {
        scope: { type: Type.STRING, enum: ['PERSONAL', 'SHARED'] },
        type: { type: Type.STRING, enum: ['DESPESA', 'RECEITA'] },
        description: { type: Type.STRING },
        amount_reais: { type: Type.NUMBER },
        due_day: { type: Type.INTEGER },
        is_variable_amount: { type: Type.BOOLEAN },
        category_name: { type: Type.STRING },
        card_name: { type: Type.STRING },
        payment_method: { type: Type.STRING },
      },
      required: ['scope', 'type', 'description', 'amount_reais', 'due_day'],
    },
    recurring_to_confirm: {
      type: Type.OBJECT,
      properties: {
        recurring_description: { type: Type.STRING },
        amount_reais: { type: Type.NUMBER },
      },
      required: ['recurring_description'],
    },
    goal_contribution: {
      type: Type.OBJECT,
      properties: {
        goal_name: { type: Type.STRING },
        contribution_type: { type: Type.STRING, enum: ['DEPOSIT', 'WITHDRAWAL'] },
        amount_reais: { type: Type.NUMBER },
        note: { type: Type.STRING },
      },
      required: ['goal_name', 'contribution_type', 'amount_reais'],
    },
    query_filter: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          enum: [
            'GENERAL_OVERVIEW',
            'CATEGORY_SPEND',
            'PERSON_CARD_DEBT',
            'PENDING_RECURRING',
            'GOAL_STATUS',
          ],
        },
        target_name: { type: Type.STRING },
        card_name: { type: Type.STRING },
      },
      required: ['topic'],
    },
  },
  required: ['transcript', 'intent'],
};

export const ADVISOR_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Resumo acolhedor em 2 frases em pt-BR comentando o momento financeiro.',
    },
    tips: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          emoji: { type: Type.STRING },
          title: { type: Type.STRING },
          body: { type: Type.STRING },
          tag: { type: Type.STRING },
        },
        required: ['emoji', 'title', 'body', 'tag'],
      },
    },
  },
  required: ['summary', 'tips'],
};

export function buildCommandSystemInstruction(ctx: AICommandContext): string {
  const defaultScope = ctx.activeView === 'PERSONAL' ? 'PERSONAL' : 'SHARED';

  return [
    `Você é o interpretador financeiro estruturado do aplicativo de casal "${ctx.currentUserName} & Samily".`,
    `Data de hoje: ${ctx.todayISO}. Aba ativa do usuário: ${ctx.activeView} (escopo padrão caso não especificado: ${defaultScope}).`,
    `Cartão favorito padrão: "${ctx.favoriteCardName}". Cartões cadastrados: [${ctx.cards.join(', ')}].`,
    `Pessoas cadastradas: [${ctx.people.map((p) => `${p.name}${p.isExternal ? ' (terceiro)' : ' (casal)'}`).join(', ')}].`,
    `Categorias disponíveis: [${ctx.categories.map((c) => `${c.name} (${c.scope})`).join(', ')}].`,
    `Contas fixas pendentes neste mês: [${ctx.pendingRecurringNames.join(', ') || 'nenhuma'}].`,
    `Metas/Cofrinhos existentes: [${ctx.goalNames.join(', ') || 'Eurotrip 2028'}].`,
    '',
    'REGRAS DE INTERPRETAÇÃO ESTRITAS:',
    '1. Se a frase mencionar vários gastos (ex: "R$ 40 padaria e R$ 120 ração"), retorne todos dentro de `transactions`.',
    '2. Se mencionar divisão entre o casal ("metade pra mim e metade pra Samily", "dividido pro casal", "50/50"), use `scope: "SHARED"`, `split_mode: "EQUAL"` e inclua ambos em `assigned_people`.',
    '3. Se a compra for para outra pessoa/terceiro (ex: "R$ 500 da Mãe no Nubank"), use `scope: "SHARED"`, `split_mode: "SINGLE_PERSON"` e `assigned_people: [{ name: "Mãe" }]`.',
    '4. Se disser que uma conta se repete todo mês ("Todo dia 10 pago 1800 de aluguel"), use `intent: "CREATE_RECURRING"`.',
    '5. Se disser que acabou de pagar uma conta que já está na lista de fixos pendentes ("Paguei a conta de luz de 215"), use `intent: "CONFIRM_RECURRING"`.',
    '6. Se disser que guardou/depositou ou resgatou dinheiro de uma meta/cofrinho ("Guardei 400 na Eurotrip 2028"), use `intent: "GOAL_CONTRIBUTION"`.',
    '7. Se for uma pergunta ("Quanto minha mãe deve?", "Quais contas fixas faltam?", "Como está a Eurotrip?"), use `intent: "ANSWER_QUERY"` e preencha `query_filter`. Nunca invente números.',
  ].join('\n');
}

export function buildAdvisorUserPrompt(summary: AIAdvisorCompactSummary): string {
  return [
    'Analise este resumo financeiro já calculado matematicamente pelo sistema e gere 3 sugestões práticas, carinhosas e diretas em Português do Brasil (pt-BR).',
    'NÃO refaça contas; use os números fornecidos para orientar decisões reais do dia a dia e ajudar na meta do casal.',
    '',
    JSON.stringify(summary, null, 2),
  ].join('\n');
}
