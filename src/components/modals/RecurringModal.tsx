'use client';

// ============================================================================
// MODAL FLEXÍVEL DE GASTOS E RECEITAS FIXAS (CRIAR E EDITAR)
// Suporta Valor Total + Conta Variável + Divisão 50/50, Proporcional (%) e Valor Exato!
// ============================================================================

import React, { useEffect, useState } from 'react';
import { centsToReais, formatBRL, splitCents, toCents } from '@/lib/domain/money';
import type {
  BenefitWalletItem,
  Category,
  CreditCard,
  DefaultSplitRule,
  Person,
  RecurringItem,
  RecurringType,
  ScopeType,
  SplitType,
} from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface RecurringModalProps {
  open: boolean;
  defaultScope: ScopeType;
  editingItem?: RecurringItem | null;
  categories: Category[];
  cards: CreditCard[];
  people: Person[];
  currentUserId: string;
  myPersonId: string | null;
  benefits: BenefitWalletItem[];
  onOpenQuickCategory: (
    scope: ScopeType,
    onCreated: (cat: Category) => void
  ) => void;
  onClose: () => void;
  onSave: (input: {
    id?: string;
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
  editingItem,
  categories,
  cards,
  people,
  currentUserId,
  myPersonId,
  benefits,
  onOpenQuickCategory,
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

  // Estado da divisão flexível quando `SHARED`
  const [splitType, setSplitType] = useState<'EQUAL' | 'PERCENTAGE' | 'EXACT'>('EQUAL');
  const [myPercent, setMyPercent] = useState<number>(50);
  const [myExactReaisStr, setMyExactReaisStr] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const internalCouple = people.filter((p) => !p.is_external);
  const mePerson =
    internalCouple.find((p) => p.id === myPersonId) ??
    internalCouple.find((p) => p.linked_user_id === currentUserId) ??
    internalCouple[0] ??
    null;
  const partnerPerson =
    internalCouple.find((p) => p.id !== mePerson?.id) ?? null;

  const coupleLabel =
    mePerson && partnerPerson
      ? `${mePerson.name} & ${partnerPerson.name}`
      : 'Wilton & Samily';

  useEffect(() => {
    if (!open) return;

    if (editingItem) {
      setType(editingItem.type);
      setScope(editingItem.scope);
      setDescription(editingItem.description);
      setAmountStr(String(centsToReais(editingItem.amount_cents)));
      setDueDay(editingItem.due_day);
      setIsVariableAmount(editingItem.is_variable_amount);
      setCategoryId(editingItem.category_id ?? '');
      setPaymentMethod(editingItem.payment_method || 'Pix');
      setCardId(editingItem.card_id ?? cards[0]?.id ?? '');

      if (
        editingItem.split_type === 'PERCENTAGE' ||
        editingItem.split_type === 'EXACT' ||
        editingItem.split_type === 'EQUAL'
      ) {
        setSplitType(editingItem.split_type);
      } else {
        setSplitType('EQUAL');
      }

      const myRule = (editingItem.default_splits ?? []).find(
        (r) =>
          (mePerson && r.person_id === mePerson.id) ||
          r.user_id === currentUserId
      );
      if (editingItem.split_type === 'PERCENTAGE' && myRule?.percent !== undefined) {
        setMyPercent(myRule.percent);
      } else {
        setMyPercent(50);
      }
      if (editingItem.split_type === 'EXACT' && myRule?.share_cents !== undefined) {
        setMyExactReaisStr(String(centsToReais(myRule.share_cents)));
      } else {
        setMyExactReaisStr(String(centsToReais(Math.round(editingItem.amount_cents / 2))));
      }
    } else {
      setType('DESPESA');
      setScope(defaultScope);
      setDescription('');
      setAmountStr('');
      setDueDay(10);
      setIsVariableAmount(false);
      const scopedCats = categories.filter((c) => c.scope === defaultScope);
      setCategoryId(scopedCats[0]?.id ?? '');
      setPaymentMethod('Pix');
      setCardId(cards[0]?.id ?? '');
      setSplitType('EQUAL');
      setMyPercent(50);
      setMyExactReaisStr('');
    }
  }, [open, editingItem, defaultScope, categories, cards, mePerson, currentUserId]);

  const totalCents = toCents(amountStr);
  const clampedMyPercent = Math.max(0, Math.min(100, Math.round(myPercent)));
  const partnerPercent = 100 - clampedMyPercent;

  // Cálculo ao vivo das partes em centavos
  const equalPreview = splitCents(totalCents, 'EQUAL', [
    { person_id: mePerson?.id ?? 'me' },
    { person_id: partnerPerson?.id ?? 'partner' },
  ]);

  const mySharePreviewCents = (() => {
    if (totalCents <= 0) return 0;
    if (splitType === 'EQUAL') return equalPreview[0]?.share_cents ?? 0;
    if (splitType === 'PERCENTAGE') {
      return Math.round((totalCents * clampedMyPercent) / 100);
    }
    const typedExact = toCents(myExactReaisStr);
    return Math.min(totalCents, Math.max(0, typedExact));
  })();

  const partnerSharePreviewCents = Math.max(0, totalCents - mySharePreviewCents);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || totalCents <= 0) return;

    setSaving(true);
    try {
      const scopedCats = categories.filter((c) => c.scope === scope);
      const effectiveCat = categoryId || scopedCats[0]?.id || null;

      let defaultSplits: DefaultSplitRule[] = [];
      if (scope === 'SHARED') {
        if (splitType === 'EQUAL') {
          if (mePerson && partnerPerson) {
            defaultSplits = [
              {
                person_id: mePerson.id,
                user_id: mePerson.linked_user_id,
                percent: 50,
                share_cents: equalPreview[0].share_cents,
              },
              {
                person_id: partnerPerson.id,
                user_id: partnerPerson.linked_user_id,
                percent: 50,
                share_cents: equalPreview[1].share_cents,
              },
            ];
          }
        } else if (splitType === 'PERCENTAGE') {
          if (mePerson) {
            defaultSplits.push({
              person_id: mePerson.id,
              user_id: mePerson.linked_user_id ?? currentUserId,
              percent: clampedMyPercent,
            });
          }
          if (partnerPerson) {
            defaultSplits.push({
              person_id: partnerPerson.id,
              user_id: partnerPerson.linked_user_id,
              percent: partnerPercent,
            });
          }
        } else if (splitType === 'EXACT') {
          if (mePerson) {
            defaultSplits.push({
              person_id: mePerson.id,
              user_id: mePerson.linked_user_id ?? currentUserId,
              share_cents: mySharePreviewCents,
            });
          }
          if (partnerPerson) {
            defaultSplits.push({
              person_id: partnerPerson.id,
              user_id: partnerPerson.linked_user_id,
              share_cents: partnerSharePreviewCents,
            });
          }
        }
      }

      await onSave({
        id: editingItem?.id,
        scope,
        type,
        description: description.trim(),
        amount_cents: totalCents,
        is_variable_amount: isVariableAmount,
        due_day: dueDay,
        category_id: effectiveCat,
        card_id: paymentMethod === 'Crédito' ? cardId || cards[0]?.id || null : null,
        payment_method: paymentMethod,
        split_type: scope === 'SHARED' ? splitType : 'SINGLE_PERSON',
        default_splits: defaultSplits,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      open={open}
      title={editingItem ? '✏️ Editar Conta / Receita Fixa' : '📌 Nova Conta ou Receita Fixa'}
      onClose={onClose}
    >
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

        {/* Escopo em pílulas claras */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setScope('PERSONAL')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[42px] px-2 ${
              scope === 'PERSONAL' ? 'bg-pastelyellow text-cocoa' : 'bg-paper text-cocoasoft'
            }`}
          >
            👤 Só minha (Pessoal)
          </button>
          <button
            type="button"
            onClick={() => setScope('SHARED')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[42px] px-2 ${
              scope === 'SHARED' ? 'bg-pastelblue text-cocoa' : 'bg-paper text-cocoasoft'
            }`}
          >
            💑 {coupleLabel} (Compartilhada)
          </button>
        </div>

        <div className="flex flex-col gap-1">
          <label className="font-display text-xs text-cocoasoft">Descrição</label>
          <input
            type="text"
            required
            placeholder="Ex: Aluguel, Internet, Conta de Luz, Academia..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Valor Total da Conta (R$)
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="1800.00"
              value={amountStr}
              onChange={(e) => {
                setAmountStr(e.target.value);
                if (splitType === 'EXACT' && !myExactReaisStr) {
                  const c = toCents(e.target.value);
                  setMyExactReaisStr(String(centsToReais(Math.round(c / 2))));
                }
              }}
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
            ⚡ Valor varia todo mês (ex: luz, água, gás) — usa este valor como estimativa e
            pede o valor exato ao confirmar
          </span>
        </label>

        {/* BLOCO DE DIVISÃO DESTA CONTA QUANDO COMPARTILHADA */}
        {scope === 'SHARED' && (
          <div className="bg-pastelbluelight/60 border-2 border-cocoa rounded-2xl p-3.5 flex flex-col gap-2.5">
            <span className="font-display text-xs sm:text-sm text-cocoa">
              ⚖️ Divisão desta conta (desconta apenas sua parte no seu saldo!)
            </span>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'EQUAL', label: '⚖️ 50 / 50' },
                  { id: 'PERCENTAGE', label: '📊 Proporcional %' },
                  { id: 'EXACT', label: '💵 Valor Exato' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSplitType(m.id);
                    if (m.id === 'EXACT' && totalCents > 0 && !myExactReaisStr) {
                      setMyExactReaisStr(String(centsToReais(Math.round(totalCents / 2))));
                    }
                  }}
                  className={`font-display text-[11px] sm:text-xs py-2 px-1.5 rounded-xl border-[1.5px] border-cocoa transition ${
                    splitType === m.id ? 'bg-pastelmint text-cocoa' : 'bg-white text-cocoasoft'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {splitType === 'PERCENTAGE' && (
              <div className="bg-white border-[1.5px] border-cocoa rounded-xl p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>
                    Minha parte ({mePerson?.name ?? 'Eu'}): {clampedMyPercent}%
                  </span>
                  <span>
                    {partnerPerson?.name ?? 'Parceiro(a)'}: {partnerPercent}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={clampedMyPercent}
                  onChange={(e) => setMyPercent(Number(e.target.value))}
                  className="w-full accent-cocoa cursor-pointer"
                />
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-1 text-xs font-bold">
                    <span>Eu %:</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={clampedMyPercent}
                      onChange={(e) =>
                        setMyPercent(Math.max(0, Math.min(100, Number(e.target.value))))
                      }
                      className="w-16 bg-paper border border-cocoa rounded-lg px-2 py-1 text-center"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-1 text-xs font-bold">
                    <span>Par %:</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={partnerPercent}
                      onChange={(e) => {
                        const pPct = Math.max(0, Math.min(100, Number(e.target.value)));
                        setMyPercent(100 - pPct);
                      }}
                      className="w-16 bg-paper border border-cocoa rounded-lg px-2 py-1 text-center"
                    />
                  </div>
                </div>
              </div>
            )}

            {splitType === 'EXACT' && (
              <div className="bg-white border-[1.5px] border-cocoa rounded-xl p-2.5 flex items-center justify-between gap-2">
                <label className="text-xs font-display text-cocoa">
                  Minha parte exata (R$):
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={centsToReais(totalCents) || undefined}
                  placeholder="900.00"
                  value={myExactReaisStr}
                  onChange={(e) => setMyExactReaisStr(e.target.value)}
                  className="w-32 bg-paper border-[1.5px] border-cocoa rounded-xl px-2.5 py-1.5 text-sm font-bold text-right outline-none"
                />
              </div>
            )}

            {/* Resumo ao vivo das duas cotas */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-white border border-cocoa rounded-xl p-2">
                <span className="block text-[10px] font-bold text-cocoasoft">
                  👤 Minha parte ({mePerson?.name ?? 'Eu'})
                </span>
                <strong className="font-display text-sm text-cocoa">
                  {formatBRL(mySharePreviewCents)}{' '}
                  {totalCents > 0
                    ? `(${Math.round((mySharePreviewCents / totalCents) * 100)}%)`
                    : ''}
                </strong>
              </div>
              <div className="bg-white border border-cocoa rounded-xl p-2">
                <span className="block text-[10px] font-bold text-cocoasoft">
                  💑 Parte de {partnerPerson?.name ?? 'Parceiro(a)'}
                </span>
                <strong className="font-display text-sm text-cocoa">
                  {formatBRL(partnerSharePreviewCents)}{' '}
                  {totalCents > 0
                    ? `(${Math.round((partnerSharePreviewCents / totalCents) * 100)}%)`
                    : ''}
                </strong>
              </div>
            </div>
          </div>
        )}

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
              <option value="__NEW__">＋ Criar nova categoria...</option>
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
              {benefits.map((b) => (
                <option key={b.id} value={b.name}>
                  {b.emoji || '🎟️'} {b.name}
                </option>
              ))}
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
          {saving
            ? '⏳ Salvando...'
            : editingItem
            ? '💾 Salvar Alterações'
            : '📌 Salvar Conta Fixa'}
        </StickerButton>
      </form>
    </ModalSheet>
  );
}
