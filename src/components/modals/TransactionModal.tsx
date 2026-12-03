'use client';

// ============================================================================
// MODAL DE NOVO LANÇAMENTO (DESPESA / RECEITA / TRANSFERÊNCIA)
// Inclui Vales/Flash na forma de pagamento e atalho inline `＋ Nova categoria`!
// ============================================================================

import React, { useEffect, useState } from 'react';
import { getTodayISO } from '@/lib/domain/billing';
import { formatBRL, splitCents, toCents } from '@/lib/domain/money';
import type {
  BenefitWalletItem,
  Category,
  CreateTransactionInput,
  CreditCard,
  Person,
  ScopeType,
  SplitType,
  TransactionType,
} from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface TransactionModalProps {
  open: boolean;
  defaultScope: ScopeType;
  favoriteCardId: string | null;
  categories: Category[];
  cards: CreditCard[];
  people: Person[];
  benefits: BenefitWalletItem[];
  onOpenQuickCategory: (
    scope: ScopeType,
    onCreated: (cat: Category) => void
  ) => void;
  onClose: () => void;
  onSave: (
    input: Omit<CreateTransactionInput, 'household_id' | 'owner_id' | 'paid_by_user_id'>
  ) => Promise<void>;
}

export function TransactionModal({
  open,
  defaultScope,
  favoriteCardId,
  categories,
  cards,
  people,
  benefits,
  onOpenQuickCategory,
  onClose,
  onSave,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>('DESPESA');
  const [scope, setScope] = useState<ScopeType>(defaultScope);
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(() => getTodayISO());
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Pix');
  const [cardId, setCardId] = useState<string>('');
  const [installmentTotal, setInstallmentTotal] = useState(1);

  const [splitType, setSplitType] = useState<SplitType>('EQUAL');
  const [selectedPersonIds, setSelectedPersonIds] = useState<string[]>([]);
  const [singlePersonId, setSinglePersonId] = useState<string>('');
  const [customSharesStr, setCustomSharesStr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setScope(defaultScope);
    setDate(getTodayISO());
    const scopedCats = categories.filter((c) => c.scope === defaultScope);
    setCategoryId(scopedCats[0]?.id ?? categories[0]?.id ?? '');
    setCardId(favoriteCardId ?? cards[0]?.id ?? '');

    const internalIds = people.filter((p) => !p.is_external).map((p) => p.id);
    setSelectedPersonIds(internalIds.length > 0 ? internalIds : people.map((p) => p.id));
    setSinglePersonId(people[0]?.id ?? '');
  }, [open, defaultScope, categories, favoriteCardId, cards, people]);

  useEffect(() => {
    const scopedCats = categories.filter((c) => c.scope === scope);
    if (scopedCats.length > 0 && !scopedCats.some((c) => c.id === categoryId)) {
      setCategoryId(scopedCats[0].id);
    }
  }, [scope, categories, categoryId]);

  const totalCents = toCents(amountStr);
  const usesCard = paymentMethod === 'Crédito' && cards.length > 0;

  const computedSplits = (() => {
    if (scope === 'PERSONAL' || totalCents <= 0) return [];
    if (splitType === 'SINGLE_PERSON' && singlePersonId) {
      return splitCents(totalCents, 'SINGLE_PERSON', [
        { person_id: singlePersonId },
      ]);
    }
    const activeIds =
      selectedPersonIds.length > 0
        ? selectedPersonIds
        : people.filter((p) => !p.is_external).map((p) => p.id);

    if (splitType === 'PERCENTAGE') {
      return splitCents(
        totalCents,
        'PERCENTAGE',
        activeIds.map((pid) => ({
          person_id: pid,
          weight: Number(customSharesStr[pid] ?? 50),
        }))
      );
    }
    if (splitType === 'EXACT') {
      return splitCents(
        totalCents,
        'EXACT',
        activeIds.map((pid) => ({
          person_id: pid,
          exact_cents: toCents(customSharesStr[pid] ?? '0'),
        }))
      );
    }
    return splitCents(
      totalCents,
      'EQUAL',
      activeIds.map((pid) => ({ person_id: pid }))
    );
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totalCents <= 0 || !description.trim()) return;

    setSaving(true);
    try {
      await onSave({
        scope,
        type,
        date,
        description: description.trim(),
        amount_cents: totalCents,
        category_id: categoryId || null,
        payment_method: usesCard ? 'Crédito' : paymentMethod,
        card_id: usesCard ? cardId || null : null,
        installment_total: usesCard ? installmentTotal : 1,
        split_type: scope === 'PERSONAL' ? 'SINGLE_PERSON' : splitType,
        splits: scope === 'SHARED' ? computedSplits : [],
      });
      setAmountStr('');
      setDescription('');
      setInstallmentTotal(1);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet open={open} title="📝 Novo Lançamento" onClose={onClose}>
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'DESPESA', label: '💸 Despesa', bg: 'bg-pastelpink' },
              { id: 'RECEITA', label: '💰 Receita', bg: 'bg-pastelmint' },
              { id: 'TRANSFERENCIA', label: '⇄ Transf.', bg: 'bg-pastelblue' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setType(opt.id)}
              className={`font-display text-xs sm:text-sm border-2 border-cocoa rounded-2xl min-h-[44px] transition ${
                type === opt.id ? opt.bg : 'bg-paper text-cocoasoft'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setScope('PERSONAL')}
            className={`font-display text-xs sm:text-sm border-2 border-cocoa rounded-2xl min-h-[42px] ${
              scope === 'PERSONAL' ? 'bg-pastelyellow text-cocoa' : 'bg-paper text-cocoasoft'
            }`}
          >
            👤 Só Meu (Privado)
          </button>
          <button
            type="button"
            onClick={() => setScope('SHARED')}
            className={`font-display text-xs sm:text-sm border-2 border-cocoa rounded-2xl min-h-[42px] ${
              scope === 'SHARED' ? 'bg-pastellavender text-cocoa' : 'bg-paper text-cocoasoft'
            }`}
          >
            💑 Casal / Terceiros
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">Valor (R$)</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="50.00"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">Data</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="font-display text-xs text-cocoasoft">Descrição</label>
          <input
            type="text"
            required
            placeholder="Ex: Gasolina posto, Supermercado no Flash, Compra da Mãe..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label className="font-display text-xs text-cocoasoft">Categoria</label>
              <button
                type="button"
                onClick={() =>
                  onOpenQuickCategory(scope, (created) => {
                    setCategoryId(created.id);
                  })
                }
                className="text-[11px] font-display text-cocoa underline hover:opacity-80"
              >
                ＋ Nova
              </button>
            </div>
            <select
              value={categoryId}
              onChange={(e) => {
                if (e.target.value === '__NEW__') {
                  onOpenQuickCategory(scope, (created) => {
                    setCategoryId(created.id);
                  });
                  return;
                }
                setCategoryId(e.target.value);
              }}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
            >
              {categories
                .filter((c) => c.scope === scope)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.name}
                  </option>
                ))}
              <option value="__NEW__">＋ Nova categoria...</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">Pagamento</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
            >
              <option value="Crédito">💳 Cartão de Crédito</option>
              <option value="Pix">⚡ Pix</option>
              <option value="Débito">🏦 Débito</option>
              <option value="Dinheiro">💵 Dinheiro</option>
              {benefits.length > 0 && (
                <optgroup label="🎟️ Meus Vales / Carteiras">
                  {benefits.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.emoji || '⚡'} {b.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        {usesCard && (
          <div className="grid grid-cols-2 gap-2.5 bg-pastellavender/35 border-[1.5px] border-cocoa rounded-2xl p-3">
            <div className="flex flex-col gap-1">
              <label className="font-display text-xs text-cocoasoft">Qual Cartão?</label>
              <select
                value={cardId}
                onChange={(e) => setCardId(e.target.value)}
                className="bg-white border-[1.5px] border-cocoa rounded-xl px-2.5 py-2 text-xs font-bold outline-none"
              >
                {cards.map((card) => (
                  <option key={card.id} value={card.id}>
                    💳 {card.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="font-display text-xs text-cocoasoft">Parcelas</label>
              <select
                value={installmentTotal}
                onChange={(e) => setInstallmentTotal(Number(e.target.value))}
                className="bg-white border-[1.5px] border-cocoa rounded-xl px-2.5 py-2 text-xs font-bold outline-none"
              >
                {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? '1x (à vista na fatura)' : `${n}x parcelas`}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {scope === 'SHARED' && people.length > 0 && (
          <div className="bg-pastelbluelight/55 border-[1.5px] border-cocoa rounded-2xl p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-xs text-cocoa">
                👥 De quem é este gasto?
              </span>
              <select
                value={splitType}
                onChange={(e) => setSplitType(e.target.value as SplitType)}
                className="bg-white border border-cocoa rounded-full px-2.5 py-1 text-xs font-bold outline-none"
              >
                <option value="EQUAL">Dividir Igual (ex: 50/50)</option>
                <option value="SINGLE_PERSON">100% de 1 Pessoa (ex: Mãe)</option>
                <option value="PERCENTAGE">Porcentagem (%)</option>
                <option value="EXACT">Valor Exato (R$)</option>
              </select>
            </div>

            {splitType === 'SINGLE_PERSON' ? (
              <select
                value={singlePersonId}
                onChange={(e) => setSinglePersonId(e.target.value)}
                className="bg-white border-[1.5px] border-cocoa rounded-xl px-3 py-2 text-xs font-bold outline-none"
              >
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.emoji} {p.name}
                    {p.is_external ? ' (Terceiro - não desconta do salário)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex flex-col gap-1.5">
                {people.map((p) => {
                  const checked = selectedPersonIds.includes(p.id);
                  const preview = computedSplits.find((s) => s.person_id === p.id);

                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 bg-white border border-cocoa/40 rounded-xl px-2.5 py-1.5 text-xs font-bold"
                    >
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedPersonIds((prev) => [...prev, p.id]);
                            } else if (selectedPersonIds.length > 1) {
                              setSelectedPersonIds((prev) =>
                                prev.filter((id) => id !== p.id)
                              );
                            }
                          }}
                        />
                        <span>
                          {p.emoji} {p.name}
                        </span>
                      </label>

                      {checked &&
                        (splitType === 'PERCENTAGE' || splitType === 'EXACT') && (
                          <input
                            type="number"
                            step="0.01"
                            placeholder={splitType === 'PERCENTAGE' ? '50%' : 'R$'}
                            value={customSharesStr[p.id] ?? ''}
                            onChange={(e) =>
                              setCustomSharesStr((prev) => ({
                                ...prev,
                                [p.id]: e.target.value,
                              }))
                            }
                            className="w-20 bg-paper border border-cocoa rounded-lg px-2 py-0.5 text-right text-xs"
                          />
                        )}

                      <span className="font-display text-cocoa">
                        {checked && preview ? formatBRL(preview.share_cents) : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <StickerButton
          type="submit"
          variant="mint"
          size="lg"
          disabled={saving}
          className="mt-1"
        >
          {saving ? '⏳ Salvando...' : '✅ Salvar Lançamento'}
        </StickerButton>
      </form>
    </ModalSheet>
  );
}
