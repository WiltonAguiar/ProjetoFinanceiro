'use client';

// ============================================================================
// LISTA FILTRÁVEL DE LANÇAMENTOS DO MÊS
// Exibe badge `⚡ Flash` para compras no vale separado e cota exata em `SHARED`!
// ============================================================================

import { formatBRL } from '@/lib/domain/money';
import { normalizeText } from '@/lib/domain/rules';
import {
  getPersonShareInTransaction,
  getSeparateBenefitNameSet,
} from '@/lib/domain/summary';
import type {
  BenefitWalletItem,
  Category,
  CreditCard,
  Person,
  ScopeType,
  Transaction,
} from '@/types/finance';
import { PaperCard } from '@/components/ui/PaperCard';
import { StickerButton } from '@/components/ui/StickerButton';

interface TransactionListProps {
  viewScope: ScopeType;
  transactions: Transaction[];
  categories: Category[];
  cards: CreditCard[];
  people: Person[];
  benefits: BenefitWalletItem[];
  myUserId: string;
  myPersonId: string | null;
  activeCategoryFilterId: string;
  onChangeCategoryFilter: (catId: string) => void;
  onQuickChangeCategory: (txId: string, nextCatId: string) => Promise<void>;
  onDeleteTransaction: (tx: Transaction, deleteAllInstallments: boolean) => Promise<void>;
  onOpenNewTxModal: () => void;
}

export function TransactionList({
  viewScope,
  transactions,
  categories,
  cards,
  people,
  benefits,
  myUserId,
  myPersonId,
  activeCategoryFilterId,
  onChangeCategoryFilter,
  onQuickChangeCategory,
  onDeleteTransaction,
  onOpenNewTxModal,
}: TransactionListProps) {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const personMap = new Map(people.map((p) => [p.id, p]));
  const separateBenefitNames = getSeparateBenefitNameSet(benefits);

  const visibleTransactions = transactions.filter((tx) => {
    if (activeCategoryFilterId !== 'ALL') {
      const txCatKey = tx.category_id ?? 'uncategorized';
      if (txCatKey !== activeCategoryFilterId) return false;
    }

    if (viewScope === 'PERSONAL') {
      if (tx.scope === 'PERSONAL') return tx.owner_id === myUserId;
      const myShare = getPersonShareInTransaction(tx, myPersonId, people);
      return myShare > 0;
    }

    return tx.scope === 'SHARED';
  });

  const filterPills = [
    { id: 'ALL', label: '✨ Todos' },
    ...categories
      .filter((c) => (viewScope === 'PERSONAL' ? true : c.scope === 'SHARED'))
      .map((c) => ({ id: c.id, label: `${c.emoji} ${c.name}` })),
  ];

  return (
    <PaperCard as="section" className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg flex items-center gap-2 text-cocoa">
          🧾{' '}
          {viewScope === 'PERSONAL'
            ? 'Meus Lançamentos & Cotas'
            : 'Lançamentos Compartilhados'}
        </h2>
        <StickerButton variant="pink" size="sm" onClick={onOpenNewTxModal}>
          ＋ Novo Gasto
        </StickerButton>
      </div>

      <div
        className="flex gap-2 overflow-x-auto pb-1 no-scrollbar"
        aria-label="Filtrar por categoria"
      >
        {filterPills.map((pill) => {
          const isActive = activeCategoryFilterId === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => onChangeCategoryFilter(pill.id)}
              className={`font-display text-xs sm:text-sm border-2 border-cocoa rounded-full px-3.5 py-1.5 min-h-[38px] whitespace-nowrap cursor-pointer transition active:scale-95 ${
                isActive
                  ? 'bg-pastelpink shadow-[2px_2px_0_rgba(74,62,61,0.2)] text-cocoa'
                  : 'bg-white hover:bg-paper text-cocoasoft'
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {visibleTransactions.length === 0 ? (
        <div className="text-center py-8 text-cocoasoft font-semibold text-sm">
          🐾 Nenhum lançamento encontrado para este filtro neste mês.
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {visibleTransactions.map((tx) => {
            const cat = tx.category_id ? catMap.get(tx.category_id) : undefined;
            const card = tx.card_id ? cardMap.get(tx.card_id) : undefined;
            const dParts = tx.date.split('-');
            const shortDate =
              dParts.length === 3 ? `${dParts[2]}/${dParts[1]}` : tx.date;

            const isOut = tx.type === 'DESPESA';
            const isTransfer = tx.type === 'TRANSFERENCIA';
            const isPaidWithBenefit = separateBenefitNames.has(
              normalizeText(tx.payment_method)
            );

            const myShare =
              viewScope === 'PERSONAL' && tx.scope === 'SHARED'
                ? getPersonShareInTransaction(tx, myPersonId, people)
                : tx.amount_cents;

            const displayAmountCents =
              viewScope === 'PERSONAL' && tx.scope === 'SHARED'
                ? myShare
                : tx.amount_cents;

            const splitSummaryNames =
              tx.scope === 'SHARED' && tx.splits && tx.splits.length > 0
                ? tx.splits
                    .map((s) => {
                      const p = personMap.get(s.person_id);
                      return p ? `${p.name}: ${formatBRL(s.share_cents)}` : null;
                    })
                    .filter(Boolean)
                    .join(' • ')
                : null;

            return (
              <div
                key={tx.id}
                className="grid grid-cols-[auto_1fr_auto] items-center gap-3 bg-cardwarm border-[1.5px] border-cocoa rounded-2xl p-3 hover:bg-white hover:-translate-y-0.5 transition"
              >
                <div
                  className="w-11 h-11 rounded-2xl border-2 border-cocoa flex items-center justify-center text-xl shrink-0"
                  style={{ background: cat?.color ?? '#D6E6F2' }}
                >
                  {cat?.emoji ?? '🏷️'}
                </div>

                <div className="min-w-0">
                  <div className="font-display text-sm sm:text-base text-cocoa flex items-center gap-1.5 flex-wrap">
                    <span className="truncate">{tx.description}</span>
                    {tx.installment_total && tx.installment_total > 1 && (
                      <span className="text-[11px] bg-pastellavender border border-cocoa rounded-full px-2 py-0.2">
                        {tx.installment_number}/{tx.installment_total}
                      </span>
                    )}
                    {isPaidWithBenefit && viewScope === 'PERSONAL' && (
                      <span className="text-[11px] bg-pastelpeach border border-cocoa rounded-full px-2 py-0.2">
                        ⚡ {tx.payment_method}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs font-bold text-cocoasoft">
                    <select
                      aria-label="Trocar categoria rapidamente"
                      value={tx.category_id ?? ''}
                      onChange={(e) => {
                        if (e.target.value) {
                          void onQuickChangeCategory(tx.id, e.target.value);
                        }
                      }}
                      className="inline-flex items-center px-2 py-0.5 rounded-full border-[1.5px] border-cocoa text-[11px] text-cocoa cursor-pointer outline-none font-bold"
                      style={{ background: cat?.color ?? '#D6E6F2' }}
                    >
                      <option value="">🏷️ Sem categoria</option>
                      {categories
                        .filter((c) => c.scope === tx.scope)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.emoji} {c.name}
                          </option>
                        ))}
                    </select>

                    <span>📅 {shortDate}</span>
                    <span>
                      {isPaidWithBenefit
                        ? `🎟️ Vale ${tx.payment_method}`
                        : `💳 ${card ? `Cartão ${card.name}` : tx.payment_method}`}
                    </span>

                    {viewScope === 'PERSONAL' && tx.scope === 'SHARED' && (
                      <span className="bg-pastelbluelight border border-cocoa rounded-full px-2 py-0.5 text-[11px] text-cocoa">
                        💑 Sua parte: {formatBRL(myShare)} de{' '}
                        {formatBRL(tx.amount_cents)}
                        {card ? ` • ${card.name}` : ''}
                      </span>
                    )}

                    {viewScope === 'SHARED' && splitSummaryNames && (
                      <span className="bg-pastelyellowlight border border-cocoa rounded-full px-2 py-0.5 text-[11px] text-cocoa">
                        👥 {splitSummaryNames}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-right flex flex-col items-end gap-1">
                  <span
                    className={`font-display text-sm sm:text-base font-semibold whitespace-nowrap ${
                      isTransfer
                        ? 'text-cocoasoft'
                        : isOut
                        ? 'text-red-700'
                        : 'text-green-700'
                    }`}
                  >
                    {isTransfer ? '⇄ ' : isOut ? '- ' : '+ '}
                    {formatBRL(displayAmountCents)}
                  </span>

                  <div className="flex items-center gap-1">
                    {tx.installment_group_id ? (
                      <button
                        type="button"
                        onClick={() => {
                          const all = window.confirm(
                            'Deseja excluir TODAS as parcelas desta compra? (Cancelar exclui apenas esta parcela)'
                          );
                          void onDeleteTransaction(tx, all);
                        }}
                        className="text-[11px] font-bold text-cocoamuted hover:text-red-700 hover:bg-red-50 px-1.5 py-0.5 rounded-md"
                      >
                        excluir
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void onDeleteTransaction(tx, false)}
                        className="text-[11px] font-bold text-cocoamuted hover:text-red-700 hover:bg-red-50 px-1.5 py-0.5 rounded-md"
                      >
                        excluir
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PaperCard>
  );
}
