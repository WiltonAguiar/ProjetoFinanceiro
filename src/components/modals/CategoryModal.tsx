'use client';

// ============================================================================
// MODAL DE NOVA CATEGORIA (COM PALAVRAS-CHAVE PARA AUTO-CLASSIFICAÇÃO)
// ============================================================================

import React, { useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import { toCents } from '@/lib/domain/money';
import type { ScopeType } from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface CategoryModalProps {
  open: boolean;
  defaultScope: ScopeType;
  onClose: () => void;
  onSave: (input: {
    scope: ScopeType;
    name: string;
    emoji: string;
    monthly_limit_cents: number;
    color: string;
    keywords: string[];
  }) => Promise<void>;
}

export function CategoryModal({
  open,
  defaultScope,
  onClose,
  onSave,
}: CategoryModalProps) {
  const [scope, setScope] = useState<ScopeType>(defaultScope);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🐾');
  const [limitStr, setLimitStr] = useState('400');
  const [color, setColor] = useState('#F8BBD0');
  const [keywordsStr, setKeywordsStr] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setSaving(true);
    try {
      const keywords = keywordsStr
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);

      await onSave({
        scope,
        name: name.trim(),
        emoji: emoji.trim() || '🏷️',
        monthly_limit_cents: toCents(limitStr),
        color,
        keywords,
      });
      setName('');
      setKeywordsStr('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet open={open} title="🏷️ Nova Categoria" onClose={onClose}>
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setScope('PERSONAL')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[40px] ${
              scope === 'PERSONAL' ? 'bg-pastelpink' : 'bg-paper text-cocoasoft'
            }`}
          >
            👤 Categoria Pessoal
          </button>
          <button
            type="button"
            onClick={() => setScope('SHARED')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[40px] ${
              scope === 'SHARED' ? 'bg-pastelmint' : 'bg-paper text-cocoasoft'
            }`}
          >
            💑 Categoria do Casal
          </button>
        </div>

        <div className="grid grid-cols-[1fr_92px] gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">Nome</label>
            <input
              type="text"
              required
              placeholder="Ex: Veterinário, Cafeterias..."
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
              required
              value={emoji}
              onChange={(e) => setEmoji(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-center text-lg outline-none focus:bg-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Limite Mensal (R$ • 0 = sem teto)
            </label>
            <input
              type="number"
              min="0"
              step="10"
              value={limitStr}
              onChange={(e) => setLimitStr(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none"
            />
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

        <div className="flex flex-col gap-1">
          <label className="font-display text-xs text-cocoasoft">
            Palavras-chave automáticas (separadas por vírgula)
          </label>
          <input
            type="text"
            placeholder="Ex: cobasi, petz, vacina, sachê"
            value={keywordsStr}
            onChange={(e) => setKeywordsStr(e.target.value)}
            className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
          />
        </div>

        <StickerButton
          type="submit"
          variant="yellow"
          size="lg"
          disabled={saving}
          className="mt-1"
        >
          {saving ? '⏳ Criando...' : '✨ Criar Categoria'}
        </StickerButton>
      </form>
    </ModalSheet>
  );
}
