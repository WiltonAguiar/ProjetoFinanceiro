'use client';

// ============================================================================
// CHECKLIST MENSAL DE GASTOS FIXOS E COMPRAS PARCELADAS (1 CLIQUE + PARCELAS)
// - Mostra Contas Fixas Contínuas, Fixas Parceladas e Compras Parceladas no Cartão!
// - Em `👤 Meu Perfil`: destaca `Sua parte` (ex: R$ 900 • 50% de R$ 1.800)
// - Em `💑 Compartilhado`: destaca `Valor Total` + `Wilton R$ 900 • Samily R$ 900`
// ============================================================================

import { useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import { centsToReais, formatBRL, toCents } from '@/lib/domain/money';
import { computeRecurringSplits } from '@/lib/domain/recurring';
import type {
  CreditCard,
  Person,
  RecurringChecklistItem,
  RecurringItem,
  ScopeType,
  Transaction,
} from '@/types/finance';
import { PaperCard } from '@/components/ui/PaperCard';
import { StickerButton } from '@/components/ui/StickerButton';

interface RecurringBillsCardProps {
  viewScope: ScopeType;
  checklist: RecurringChecklistItem[];
  people: Person[];
  cards: CreditCard[];
  onConfirmItem: (item: RecurringItem, overrideCents?: number) => Promise<void>;
  onEditItem: (item: RecurringItem) => void;
  onDeleteItem: (id: string) => Promise<void>;
  onDeleteStandaloneInstallment: (tx: Transaction) => Promise<void>;
  onOpenNewRecurring: () => void;
}

export function RecurringBillsCard({
  viewScope,
  checklist,
  people,
  cards,
  onConfirmItem,
  onEditItem,
  onDeleteItem,
  onDeleteStandaloneInstallment,
  onOpenNewRecurring,
}: RecurringBillsCardProps) {
  const [variablePopoverId, setVariablePopoverId] = useState<string | null>(null);
  const [variableInputVal, setVariableInputVal] = useState<string>('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  if (!APP_CONFIG.features.enableRecurringBills) {
    return null;
  }

  const pendingCount = checklist.filter((c) => c.status !== 'PAID').length;
  const installmentCount = checklist.filter(
    (c) => c.installmentTotal && c.installmentTotal > 1
  ).length;
  const personMap = new Map(people.map((p) => [p.id, p]));
  const cardMap = new Map(cards.map((c) => [c.id, c]));

  const handleOneClick = async (entry: RecurringChecklistItem) => {
    if (entry.item.is_variable_amount && variablePopoverId !== entry.item.id) {
      setVariablePopoverId(entry.item.id);
      setVariableInputVal(centsToReais(entry.item.amount_cents).toFixed(2));
      return;
    }

    setConfirmingId(entry.item.id);
    try {
      const override =
        variablePopoverId === entry.item.id
          ? toCents(variableInputVal)
          : undefined;
      await onConfirmItem(entry.item, override);
      setVariablePopoverId(null);
    } finally {
      setConfirmingId(null);
    }
  };

  return (
    <PaperCard className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg flex items-center gap-2 text-cocoa">
            📌{' '}
            {viewScope === 'PERSONAL'
              ? 'Meus Fixos & Parcelados do Mês'
              : 'Contas Fixas & Parceladas do Casal'}
          </h2>
          <p className="text-xs font-semibold text-cocoasoft">
            {pendingCount === 0
              ? installmentCount > 0
                ? `Tudo em dia neste mês! (${installmentCount} parcelamento(s) ativo(s)) 🎉`
                : 'Tudo confirmado neste mês! 🎉'
              : `${pendingCount} item(ns) aguardando confirmação${
                  installmentCount > 0
                    ? ` • ${installmentCount} parcelamento(s) ativo(s)`
                    : ''
                } (sua parte já está reservada no saldo projetado)`}
          </p>
        </div>

        <StickerButton
          variant="yellow"
          size="sm"
          onClick={onOpenNewRecurring}
        >
          ＋ Fixo / Parcelado
        </StickerButton>
      </div>

      {checklist.length === 0 ? (
        <div className="bg-paper border-2 border-dashed border-cocoasoft rounded-2xl p-4 text-center text-xs sm:text-sm font-semibold text-cocoasoft">
          Cadastre Salário, Aluguel, Internet, Luz ou Compras Parceladas no Cartão —
          tudo fica organizado mês a mês aqui!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {checklist.map((entry) => {
            const isPaid = entry.status === 'PAID';
            const isOverdue = entry.status === 'OVERDUE';
            const isIncome = entry.item.type === 'RECEITA';
            const isShared = entry.item.scope === 'SHARED';
            const isBenefit = Boolean(entry.item.metadata?.is_benefit);
            const hasInstallments = Boolean(
              entry.installmentTotal && entry.installmentTotal > 1
            );
            const isLastInstallment =
              hasInstallments && entry.installmentNumber === entry.installmentTotal;
            const linkedCard = entry.item.card_id
              ? cardMap.get(entry.item.card_id) ?? null
              : null;

            const coupleBreakdownLabel = entry.splitsPreview
              .map((sp) => `${sp.personName} ${formatBRL(sp.shareCents)}`)
              .join(' • ');

            // Prévia recalculada ao vivo para conta variável
            const previewOverrideCents =
              variablePopoverId === entry.item.id
                ? toCents(variableInputVal)
                : entry.effectiveAmountCents;
            const variableSplitPreview =
              variablePopoverId === entry.item.id && isShared && previewOverrideCents > 0
                ? computeRecurringSplits(entry.item, previewOverrideCents, people)
                    .map(
                      (s) =>
                        `${personMap.get(s.person_id)?.name ?? 'Membro'}: ${formatBRL(
                          s.share_cents
                        )}`
                    )
                    .join(' • ')
                : null;

            return (
              <div
                key={entry.item.id}
                className={`border-[1.5px] border-cocoa rounded-2xl p-3 flex flex-col gap-2 transition ${
                  isPaid
                    ? 'bg-pastelmintlight/60 opacity-90'
                    : isOverdue
                    ? 'bg-pastelpinklight/70'
                    : 'bg-cardwarm'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display text-sm text-cocoa flex items-center gap-1.5 flex-wrap">
                      <span>
                        {isBenefit
                          ? '🎟️'
                          : isIncome
                          ? '💰'
                          : linkedCard
                          ? '💳'
                          : '🧾'}
                      </span>
                      <span className="truncate">{entry.item.description}</span>

                      {hasInstallments && (
                        <span
                          className={`text-[10px] border border-cocoa rounded-full px-2 py-0.2 ${
                            isLastInstallment ? 'bg-pastelmint' : 'bg-pastellavender'
                          }`}
                        >
                          {isLastInstallment
                            ? `🎉 Última ${entry.installmentNumber}/${entry.installmentTotal}`
                            : `🔢 Parcela ${entry.installmentNumber}/${entry.installmentTotal}`}
                        </span>
                      )}

                      {linkedCard && (
                        <span className="text-[10px] bg-white border border-cocoa rounded-full px-2 py-0.2">
                          💳 {linkedCard.name}
                        </span>
                      )}

                      {isShared && (
                        <span className="text-[10px] bg-pastelblue border border-cocoa rounded-full px-2 py-0.2">
                          💑 Casal
                        </span>
                      )}

                      {entry.item.is_variable_amount && (
                        <span className="text-[10px] bg-pastelyellow border border-cocoa rounded-full px-2 py-0.2">
                          ⚡ Variável
                        </span>
                      )}
                    </div>

                    {/* Transparência de valores conforme a aba ativa */}
                    {viewScope === 'PERSONAL' && isShared ? (
                      <div className="mt-1">
                        <strong className="font-display text-sm sm:text-base text-cocoa">
                          {formatBRL(entry.myShareCents)}
                        </strong>
                        <span className="block text-[11px] font-bold text-cocoasoft">
                          Dia {String(entry.item.due_day).padStart(2, '0')} • 💑 Sua
                          parte ({entry.myPercent}% de{' '}
                          {formatBRL(entry.effectiveAmountCents)})
                        </span>
                      </div>
                    ) : isShared ? (
                      <div className="mt-1">
                        <strong className="font-display text-sm sm:text-base text-cocoa">
                          {formatBRL(entry.effectiveAmountCents)}
                        </strong>
                        <span className="block text-[11px] font-bold text-cocoasoft">
                          Dia {String(entry.item.due_day).padStart(2, '0')}
                          {coupleBreakdownLabel ? ` • ${coupleBreakdownLabel}` : ''}
                        </span>
                      </div>
                    ) : (
                      <div className="text-xs font-bold text-cocoasoft mt-1 flex flex-wrap gap-2 items-center">
                        <span>Dia {String(entry.item.due_day).padStart(2, '0')}</span>
                        <span>•</span>
                        <strong
                          className={`font-display text-sm ${
                            isIncome ? 'text-green-700' : 'text-cocoa'
                          }`}
                        >
                          {formatBRL(entry.effectiveAmountCents)}
                        </strong>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isPaid ? (
                      <span className="inline-flex items-center gap-1 bg-pastelmint border border-cocoa rounded-full px-2.5 py-1 font-display text-xs text-cocoa">
                        {linkedCard ? '💳 Na fatura' : '✅ Pago'}
                      </span>
                    ) : (
                      <StickerButton
                        variant={isOverdue ? 'pink' : 'mint'}
                        size="sm"
                        disabled={confirmingId === entry.item.id}
                        onClick={() => void handleOneClick(entry)}
                        className="!px-3 !py-1 !min-h-[34px] !text-xs"
                      >
                        {confirmingId === entry.item.id
                          ? '...'
                          : isOverdue
                          ? '⚠️ Confirmar'
                          : '✅ Confirmar'}
                      </StickerButton>
                    )}

                    {!entry.isStandaloneCardInstallment && (
                      <button
                        type="button"
                        title="Editar conta fixa / parcelas"
                        onClick={() => onEditItem(entry.item)}
                        className="text-xs font-bold text-cocoasoft hover:text-cocoa px-1 py-1"
                      >
                        ✏️
                      </button>
                    )}

                    <button
                      type="button"
                      title={
                        entry.isStandaloneCardInstallment
                          ? 'Remover todas as parcelas desta compra'
                          : 'Excluir conta fixa / parcelada'
                      }
                      onClick={() => {
                        if (
                          entry.isStandaloneCardInstallment &&
                          entry.matchedTransaction
                        ) {
                          void onDeleteStandaloneInstallment(entry.matchedTransaction);
                        } else {
                          void onDeleteItem(entry.item.id);
                        }
                      }}
                      className="text-xs font-bold text-cocoamuted hover:text-red-700 px-1 py-1"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* Micro-popover para conta variável com prévia recalculada das cotas */}
                {variablePopoverId === entry.item.id && !isPaid && (
                  <div className="bg-white border-2 border-cocoa rounded-xl p-2.5 flex flex-col gap-2 mt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-xs font-display text-cocoasoft shrink-0">
                        Valor exato da fatura neste mês (R$):
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={variableInputVal}
                        onChange={(e) => setVariableInputVal(e.target.value)}
                        className="w-28 bg-paper border-[1.5px] border-cocoa rounded-lg px-2 py-1 text-xs font-bold outline-none"
                      />
                      <StickerButton
                        variant="mint"
                        size="sm"
                        onClick={() => void handleOneClick(entry)}
                        className="!px-3 !py-1 !min-h-[32px] !text-xs"
                      >
                        Confirmar
                      </StickerButton>
                      <button
                        type="button"
                        onClick={() => setVariablePopoverId(null)}
                        className="text-xs font-bold text-cocoamuted px-1"
                      >
                        Cancelar
                      </button>
                    </div>
                    {variableSplitPreview && (
                      <p className="text-[11px] font-bold text-cocoasoft">
                        ⚖️ Divisão recalculada: {variableSplitPreview}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </PaperCard>
  );
}
