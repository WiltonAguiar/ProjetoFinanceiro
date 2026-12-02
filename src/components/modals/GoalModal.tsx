'use client';

// ============================================================================
// MODAL DE CRIAR / EDITAR META & COFRINHO (EX: EUROTRIP 2028)
// ============================================================================

import React, { useEffect, useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import { centsToReais, toCents } from '@/lib/domain/money';
import type { SavingsGoal, ScopeType } from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface GoalModalProps {
  open: boolean;
  editingGoal: SavingsGoal | null;
  onClose: () => void;
  onSave: (input: {
    id?: string;
    scope: ScopeType;
    name: string;
    emoji: string;
    color: string;
    target_cents: number;
    target_date: string | null;
    is_pinned: boolean;
  }) => Promise<void>;
}

export function GoalModal({
  open,
  editingGoal,
  onClose,
  onSave,
}: GoalModalProps) {
  const [scope, setScope] = useState<ScopeType>('SHARED');
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('✈️');
  const [color, setColor] = useState('#D6E6F2');
  const [targetStr, setTargetStr] = useState('25000');
  const [targetDate, setTargetDate] = useState('2028-07-01');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingGoal) {
      setScope(editingGoal.scope);
      setName(editingGoal.name);
      setEmoji(editingGoal.emoji);
      setColor(editingGoal.color);
      setTargetStr(String(centsToReais(editingGoal.target_cents)));
      setTargetDate(editingGoal.target_date ?? '');
      setIsPinned(editingGoal.is_pinned);
    } else {
      setScope('SHARED');
      setName('');
      setEmoji('🐷');
      setColor('#B2DFDB');
      setTargetStr('10000');
      setTargetDate('2028-07-01');
      setIsPinned(false);
    }
  }, [open, editingGoal]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCents = toCents(targetStr);
    if (!name.trim() || targetCents <= 0) return;

    setSaving(true);
    try {
      await onSave({
        id: editingGoal?.id,
        scope,
        name: name.trim(),
        emoji: emoji.trim() || '🐷',
        color,
        target_cents: targetCents,
        target_date: targetDate || null,
        is_pinned: isPinned,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      open={open}
      title={editingGoal ? '✏️ Editar Cofrinho' : '🐷 Novo Cofrinho / Meta'}
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setScope('SHARED')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[42px] ${
              scope === 'SHARED' ? 'bg-pastelmint' : 'bg-paper text-cocoasoft'
            }`}
          >
            💑 Meta do Casal
          </button>
          <button
            type="button"
            onClick={() => setScope('PERSONAL')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[42px] ${
              scope === 'PERSONAL' ? 'bg-pastelpink' : 'bg-paper text-cocoasoft'
            }`}
          >
            👤 Só Minha (Privada)
          </button>
        </div>

        <div className="grid grid-cols-[1fr_88px] gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Nome do Objetivo
            </label>
            <input
              type="text"
              required
              placeholder="Ex: Eurotrip 2028, Reserva de Emergência..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">Emoji</label>
            <input
              type="text"
              maxLength={4}
              value={emoji}
              onChange={(e) => setEmoji(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-center text-lg outline-none focus:bg-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Valor Alvo (R$)
            </label>
            <input
              type="number"
              min="1"
              step="100"
              required
              value={targetStr}
              onChange={(e) => setTargetStr(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Data Limite
            </label>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="font-display text-xs text-cocoasoft">Cor Pastel</label>
          <select
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none"
          >
            {APP_CONFIG.defaults.pastelPalette.map((p) => (
              <option key={p.hex} value={p.hex}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2.5 bg-pastelyellowlight border-[1.5px] border-cocoa rounded-2xl p-3 text-xs font-bold cursor-pointer">
          <input
            type="checkbox"
            checked={isPinned}
            onChange={(e) => setIsPinned(e.target.checked)}
          />
          <span>⭐ Destacar este cofrinho nos cards do topo do painel</span>
        </label>

        <StickerButton
          type="submit"
          variant="mint"
          size="lg"
          disabled={saving}
          className="mt-1"
        >
          {saving ? '⏳ Salvando...' : '✅ Salvar Cofrinho'}
        </StickerButton>
      </form>
    </ModalSheet>
  );
}
