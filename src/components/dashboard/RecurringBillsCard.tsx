'use client';

// ============================================================================
// CHECKLIST MENSAL DE GASTOS E RECEITAS FIXAS (1 CLIQUE + VALOR VARIÁVEL)
// ============================================================================

import { useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import { centsToReais, formatBRL, toCents } from '@/lib/domain/money';
import type { RecurringChecklistItem, RecurringItem } from '@/types/finance';
import { PaperCard } from '@/components/ui/PaperCard';
import { StickerButton } from '@/components/ui/StickerButton';

interface RecurringBillsCardProps {
  checklist: RecurringChecklistItem[];
  onConfirmItem: (item: RecurringItem, overrideCents?: number) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onOpenNewRecurring: () => void;
}

export function RecurringBillsCard({
  checklist,
  onConfirmItem,
  onDeleteItem,
  onOpenNewRecurring,
}: RecurringBillsCardProps) {
  const [variablePopoverId, setVariablePopoverId] = useState<string | null>(null);
  const [variableInputVal, setVariableInputVal] = useState<string>('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  if (!APP_CONFIG.features.enableRecurringBills) {
    return null;
  }

  const pendingCount = checklist.filter((c) => c.status !== 'PAID').length;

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
            📌 Fixos &amp; Recorrentes do Mês
          </h2>
          <p className="text-xs font-semibold text-cocoasoft">
            {pendingCount === 0
              ? 'Tudo confirmado neste mês! 🎉'
              : `${pendingCount} item(ns) aguardando confirmação (já reservados no saldo projetado)`}
          </p>
        </div>

        <StickerButton
          variant="yellow"
          size="sm"
          onClick={onOpenNewRecurring}
        >
          ＋ Novo Fixo
        </StickerButton>
      </div>

      {checklist.length === 0 ? (
        <div className="bg-paper border-2 border-dashed border-cocoasoft rounded-2xl p-4 text-center text-xs sm:text-sm font-semibold text-cocoasoft">
          Cadastre Salário, Aluguel, Internet, Luz ou Streaming uma única vez e
          confirme todo mês com 1 clique!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {checklist.map((entry) => {
            const isPaid = entry.status === 'PAID';
            const isOverdue = entry.status === 'OVERDUE';
            const isIncome = entry.item.type === 'RECEITA';

            return (
              <div
                key={entry.item.id}
                className={`border-[1.5px] border-cocoa rounded-2xl p-3 flex flex-col gap-2 transition ${
                  isPaid
                    ? 'bg-pastelmintlight/60 opacity-85'
                    : isOverdue
                    ? 'bg-pastelpinklight/70'
                    : 'bg-cardwarm'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display text-sm text-cocoa flex items-center gap-1.5 flex-wrap">
                      <span>{isIncome ? '💰' : '🧾'}</span>
                      <span className="truncate">{entry.item.description}</span>
                      {entry.item.scope === 'SHARED' && (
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

                    <div className="text-xs font-bold text-cocoasoft mt-0.5 flex flex-wrap gap-2">
                      <span>Dia {String(entry.item.due_day).padStart(2, '0')}</span>
                      <span>•</span>
                      <span className={isIncome ? 'text-green-700' : 'text-cocoa'}>
                        Total: {formatBRL(entry.effectiveAmountCents)}
                      </span>
                      {entry.item.scope === 'SHARED' && (
                        <span>(Sua cota: {formatBRL(entry.myShareCents)})</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isPaid ? (
                      <span className="inline-flex items-center gap-1 bg-pastelmint border border-cocoa rounded-full px-2.5 py-1 font-display text-xs text-cocoa">
                        ✅ Pago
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
                          ? '⚠️ Venceu • Confirmar'
                          : '✅ Confirmar'}
                      </StickerButton>
                    )}

                    <button
                      type="button"
                      title="Excluir recorrência"
                      onClick={() => void onDeleteItem(entry.item.id)}
                      className="text-xs font-bold text-cocoamuted hover:text-red-700 px-1.5 py-1"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* Micro-popover para ajustar valor exato de conta variável (ex: Luz / Água) */}
                {variablePopoverId === entry.item.id && !isPaid && (
                  <div className="bg-white border-2 border-cocoa rounded-xl p-2.5 flex items-center gap-2 mt-1">
                    <label className="text-xs font-display text-cocoasoft shrink-0">
                      Valor exato (R$):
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
                      Lançar
                    </StickerButton>
                    <button
                      type="button"
                      onClick={() => setVariablePopoverId(null)}
                      className="text-xs font-bold text-cocoamuted px-1"
                    >
                      Cancelar
                    </button>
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
