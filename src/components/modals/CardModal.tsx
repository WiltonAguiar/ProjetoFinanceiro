'use client';

// ============================================================================
// MODAL DE CADASTRO DE CARTÃO DE CRÉDITO
// ============================================================================

import React, { useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import { toCents } from '@/lib/domain/money';
import type { ScopeType } from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface CardModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (input: {
    scope: ScopeType;
    name: string;
    color: string;
    closing_day: number;
    due_day: number;
    limit_cents: number;
  }) => Promise<void>;
}

export function CardModal({ open, onClose, onSave }: CardModalProps) {
  const [name, setName] = useState('');
  const [scope, setScope] = useState<ScopeType>('SHARED');
  const [color, setColor] = useState('#E1D5E7');
  const [closingDay, setClosingDay] = useState(25);
  const [dueDay, setDueDay] = useState(5);
  const [limitStr, setLimitStr] = useState('5000');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave({
        scope,
        name: name.trim(),
        color,
        closing_day: closingDay,
        due_day: dueDay,
        limit_cents: toCents(limitStr),
      });
      setName('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet open={open} title="💳 Novo Cartão de Crédito" onClose={onClose}>
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label className="font-display text-xs text-cocoasoft">
            Nome do Cartão
          </label>
          <input
            type="text"
            required
            placeholder="Ex: Nubank, Itaú, Inter, C6..."
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">Visibilidade</label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as ScopeType)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none"
            >
              <option value="SHARED">💑 Visível ao Casal</option>
              <option value="PERSONAL">👤 Apenas Meu</option>
            </select>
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
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Dia Fechamento
            </label>
            <input
              type="number"
              min={1}
              max={31}
              required
              value={closingDay}
              onChange={(e) => setClosingDay(Number(e.target.value))}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Dia Vencimento
            </label>
            <input
              type="number"
              min={1}
              max={31}
              required
              value={dueDay}
              onChange={(e) => setDueDay(Number(e.target.value))}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Limite (R$)
            </label>
            <input
              type="number"
              min={0}
              step={100}
              required
              value={limitStr}
              onChange={(e) => setLimitStr(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none"
            />
          </div>
        </div>

        <StickerButton
          type="submit"
          variant="lavender"
          size="lg"
          disabled={saving}
          className="mt-1"
        >
          {saving ? '⏳ Salvando...' : '💳 Cadastrar Cartão'}
        </StickerButton>
      </form>
    </ModalSheet>
  );
}
