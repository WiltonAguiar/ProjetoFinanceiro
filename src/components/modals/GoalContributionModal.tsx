'use client';

// ============================================================================
// MODAL DE APORTE (GUARDAR) OU RESGATE (RETIRAR) EM COFRINHO
// ============================================================================

import React, { useEffect, useState } from 'react';
import { getTodayISO } from '@/lib/domain/billing';
import { toCents } from '@/lib/domain/money';
import type { ContributionType, SavingsGoal } from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface GoalContributionModalProps {
  open: boolean;
  target: { goal: SavingsGoal; defaultType: ContributionType } | null;
  onClose: () => void;
  onSave: (input: {
    goal_id: string;
    type: ContributionType;
    amount_cents: number;
    date: string;
    note?: string;
  }) => Promise<void>;
}

export function GoalContributionModal({
  open,
  target,
  onClose,
  onSave,
}: GoalContributionModalProps) {
  const [type, setType] = useState<ContributionType>('DEPOSIT');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(() => getTodayISO());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !target) return;
    setType(target.defaultType);
    setDate(getTodayISO());
    setAmountStr('');
    setNote('');
  }, [open, target]);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountCents = toCents(amountStr);
    if (amountCents <= 0) return;

    setSaving(true);
    try {
      await onSave({
        goal_id: target.goal.id,
        type,
        amount_cents: amountCents,
        date,
        note: note.trim() || undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      open={open}
      title={`${target.goal.emoji} ${target.goal.name}`}
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setType('DEPOSIT')}
            className={`font-display border-2 border-cocoa rounded-2xl min-h-[44px] text-sm ${
              type === 'DEPOSIT' ? 'bg-pastelmint' : 'bg-paper text-cocoasoft'
            }`}
          >
            ＋ Guardar no Cofrinho
          </button>
          <button
            type="button"
            onClick={() => setType('WITHDRAWAL')}
            className={`font-display border-2 border-cocoa rounded-2xl min-h-[44px] text-sm ${
              type === 'WITHDRAWAL' ? 'bg-pastelpink' : 'bg-paper text-cocoasoft'
            }`}
          >
            － Resgatar Valor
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
              placeholder="400.00"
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
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="font-display text-xs text-cocoasoft">
            Observação (opcional)
          </label>
          <input
            type="text"
            placeholder="Ex: Aporte do mês na Caixinha CDI"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
          />
        </div>

        <StickerButton
          type="submit"
          variant={type === 'DEPOSIT' ? 'mint' : 'pink'}
          size="lg"
          disabled={saving}
          className="mt-1"
        >
          {saving
            ? '⏳ Registrando...'
            : type === 'DEPOSIT'
            ? '🐷 Confirmar Aporte'
            : '💸 Confirmar Resgate'}
        </StickerButton>
      </form>
    </ModalSheet>
  );
}
