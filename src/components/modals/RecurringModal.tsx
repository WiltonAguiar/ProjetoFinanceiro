'use client';

// ============================================================================
// MODAL DE GASTOS E RECEITAS FIXAS (RECORRENTES)
// ============================================================================

import React, { useState } from 'react';
import { toCents } from '@/lib/domain/money';
import type {
  Category,
  CreditCard,
  DefaultSplitRule,
  RecurringType,
  ScopeType,
  SplitType,
} from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface RecurringModalProps {
  open: boolean;
  defaultScope: ScopeType;
  categories: Category[];
  cards: CreditCard[];
  onClose: () => void;
  onSave: (input: {
    scope: ScopeType;
    type: RecurringType;
    description: string;
    amount_cents: number;
    is_variable_amount: boolean;
    due_day: number;
    category_id: string | null;
    card_id: string | null;
    payment_method: string;
    split_type: SplitType;
    default_splits: DefaultSplitRule[];
  }) => Promise<void>;
}

export function RecurringModal({
  open,
  defaultScope,
  categories,
  cards,
  onClose,
  onSave,
}: RecurringModalProps) {
  const [type, setType] = useState<RecurringType>('DESPESA');
  const [scope, setScope] = useState<ScopeType>(defaultScope);
  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [dueDay, setDueDay] = useState(10);
  const [isVariableAmount, setIsVariableAmount] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Pix');
  const [cardId, setCardId] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountCents = toCents(amountStr);
    if (!description.trim() || amountCents <= 0) return;

    setSaving(true);
    try {
      const scopedCats = categories.filter((c) => c.scope === scope);
      const effectiveCat = categoryId || scopedCats[0]?.id || null;

      await onSave({
        scope,
        type,
        description: description.trim(),
        amount_cents: amountCents,
        is_variable_amount: isVariableAmount,
        due_day: dueDay,
        category_id: effectiveCat,
        card_id: paymentMethod === 'Crédito' ? cardId || cards[0]?.id || null : null,
        payment_method: paymentMethod,
        split_type: scope === 'SHARED' ? 'EQUAL' : 'SINGLE_PERSON',
        default_splits: [],
      });
      setDescription('');
      setAmountStr('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet open={open} title="📌 Novo Gasto ou Receita Fixa" onClose={onClose}>
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setType('DESPESA')}
            className={`font-display border-2 border-cocoa rounded-2xl min-h-[44px] text-sm ${
              type === 'DESPESA' ? 'bg-pastelpink' : 'bg-paper text-cocoasoft'
            }`}
          >
            🧾 Despesa Fixa
          </button>
          <button
            type="button"
            onClick={() => setType('RECEITA')}
            className={`font-display border-2 border-cocoa rounded-2xl min-h-[44px] text-sm ${
              type === 'RECEITA' ? 'bg-pastelmint' : 'bg-paper text-cocoasoft'
            }`}
          >
            💰 Salário / Receita Fixa
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setScope('PERSONAL')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[40px] ${
              scope === 'PERSONAL' ? 'bg-pastelyellow' : 'bg-paper text-cocoasoft'
            }`}
          >
            👤 Pessoal (Privado)
          </button>
          <button
            type="button"
            onClick={() => setScope('SHARED')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[40px] ${
              scope === 'SHARED' ? 'bg-pastelblue' : 'bg-paper text-cocoasoft'
            }`}
          >
            💑 Compartilhado (Casal)
          </button>
        </div>

        <div className="flex flex-col gap-1">
          <label className="font-display text-xs text-cocoasoft">Descrição</label>
          <input
            type="text"
            required
            placeholder="Ex: Aluguel, Salário, Conta de Luz, Netflix..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Valor Base (R$)
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="1800.00"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Dia do Vencimento (1 a 31)
            </label>
            <input
              type="number"
              min={1}
              max={31}
              required
              value={dueDay}
              onChange={(e) => setDueDay(Number(e.target.value))}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 bg-pastelyellowlight border-[1.5px] border-cocoa rounded-2xl p-3 text-xs font-bold cursor-pointer">
          <input
            type="checkbox"
            checked={isVariableAmount}
            onChange={(e) => setIsVariableAmount(e.target.checked)}
          />
          <span>
            ⚡ Conta de valor variável (ex: Luz, Água) — pede o valor exato na hora de
            confirmar
          </span>
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">Categoria</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none"
            >
              <option value="">Padrão do escopo</option>
              {categories
                .filter((c) => c.scope === scope)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">Pagamento</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none"
            >
              <option value="Pix">⚡ Pix / Débito Automático</option>
              <option value="Crédito">💳 Cartão de Crédito</option>
              <option value="Débito">🏦 Débito</option>
            </select>
          </div>
        </div>

        {paymentMethod === 'Crédito' && cards.length > 0 && (
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Cartão da Assinatura
            </label>
            <select
              value={cardId}
              onChange={(e) => setCardId(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[44px] text-sm font-semibold outline-none"
            >
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  💳 {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <StickerButton
          type="submit"
          variant="yellow"
          size="lg"
          disabled={saving}
          className="mt-1"
        >
          {saving ? '⏳ Salvando...' : '📌 Salvar Recorrência'}
        </StickerButton>
      </form>
    </ModalSheet>
  );
}
