'use client';

// ============================================================================
// MODAL DE CADASTRO DE PESSOAS EXTERNAS SEM LOGIN (MÃE, PAI, IRMÃO...)
// Suporta callback `onSaved` para auto-selecionar na barra inteligente!
// ============================================================================

import React, { useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import type { Person } from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface PersonModalProps {
  open: boolean;
  zIndexClass?: string;
  onClose: () => void;
  onSave: (input: {
    name: string;
    emoji: string;
    color: string;
  }) => Promise<Person | null>;
  onSaved?: (person: Person) => void;
}

export function PersonModal({
  open,
  zIndexClass = 'z-[65]',
  onClose,
  onSave,
  onSaved,
}: PersonModalProps) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('👩');
  const [color, setColor] = useState('#FFD8BE');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const created = await onSave({
        name: name.trim(),
        emoji: emoji.trim() || '👤',
        color,
      });
      if (created && onSaved) {
        onSaved(created);
      }
      setName('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      open={open}
      title="👤 Cadastrar Pessoa para Faturas"
      onClose={onClose}
      zIndexClass={zIndexClass}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
        <p className="text-xs font-semibold text-cocoasoft bg-pastelyellowlight border border-cocoa rounded-xl p-2.5">
          💡 Cadastre familiares ou amigos sem login (ex: <strong>Mãe</strong>,{' '}
          <strong>Pai</strong>, <strong>Irmão</strong>). As compras atribuídas a eles
          aparecem organizadas na fatura do cartão, mas{' '}
          <strong>nunca descontam do seu salário</strong>!
        </p>

        <div className="grid grid-cols-[1fr_92px] gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">Nome</label>
            <input
              type="text"
              required
              placeholder="Ex: Mãe, Pai, Irmão..."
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

        <div className="flex flex-col gap-1">
          <label className="font-display text-xs text-cocoasoft">Cor do Adesivo</label>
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

        <StickerButton
          type="submit"
          variant="peach"
          size="lg"
          disabled={saving}
          className="mt-1"
        >
          {saving ? '⏳ Salvando...' : '✨ Adicionar Pessoa'}
        </StickerButton>
      </form>
    </ModalSheet>
  );
}
