'use client';

// ============================================================================
// MODAL COMPLETO DE CRIAR E EDITAR CATEGORIA (PESSOAL OU COMPARTILHADA)
// Seletor visual de emojis populares, paleta pastel clicável, limite opcional e tags!
// ============================================================================

import React, { useEffect, useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import { centsToReais, toCents } from '@/lib/domain/money';
import type { Category, ScopeType } from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface CategoryModalProps {
  open: boolean;
  defaultScope: ScopeType;
  editingCategory?: Category | null;
  zIndexClass?: string;
  onClose: () => void;
  onSave: (input: {
    id?: string;
    scope: ScopeType;
    name: string;
    emoji: string;
    monthly_limit_cents: number;
    color: string;
    keywords: string[];
  }) => Promise<Category | null>;
  onSaved?: (category: Category) => void;
}

export function CategoryModal({
  open,
  defaultScope,
  editingCategory,
  zIndexClass = 'z-[65]',
  onClose,
  onSave,
  onSaved,
}: CategoryModalProps) {
  const [scope, setScope] = useState<ScopeType>(defaultScope);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🐾');
  const [limitStr, setLimitStr] = useState('');
  const [color, setColor] = useState('#F8BBD0');
  const [keywordsStr, setKeywordsStr] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingCategory) {
      setScope(editingCategory.scope);
      setName(editingCategory.name);
      setEmoji(editingCategory.emoji || '🏷️');
      setLimitStr(
        editingCategory.monthly_limit_cents > 0
          ? String(centsToReais(editingCategory.monthly_limit_cents))
          : ''
      );
      setColor(editingCategory.color || '#F8BBD0');
      setKeywordsStr((editingCategory.keywords ?? []).join(', '));
    } else {
      setScope(defaultScope);
      setName('');
      setEmoji('🐾');
      setLimitStr('');
      setColor('#F8BBD0');
      setKeywordsStr('');
    }
  }, [open, editingCategory, defaultScope]);

  const parsedTags = keywordsStr
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setSaving(true);
    try {
      const saved = await onSave({
        id: editingCategory?.id,
        scope,
        name: name.trim(),
        emoji: emoji.trim() || '🏷️',
        monthly_limit_cents: limitStr.trim() ? toCents(limitStr) : 0,
        color,
        keywords: parsedTags,
      });
      if (saved && onSaved) {
        onSaved(saved);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      open={open}
      title={editingCategory ? '✏️ Editar Categoria' : '🏷️ Nova Categoria'}
      onClose={onClose}
      zIndexClass={zIndexClass}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
        {/* Escopo Pessoal vs Casal */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setScope('PERSONAL')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[42px] px-2 ${
              scope === 'PERSONAL' ? 'bg-pastelpink text-cocoa' : 'bg-paper text-cocoasoft'
            }`}
          >
            👤 Pessoal (só eu vejo)
          </button>
          <button
            type="button"
            onClick={() => setScope('SHARED')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[42px] px-2 ${
              scope === 'SHARED' ? 'bg-pastelmint text-cocoa' : 'bg-paper text-cocoasoft'
            }`}
          >
            💑 Compartilhada (casal)
          </button>
        </div>

        <div className="grid grid-cols-[1fr_86px] gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Nome da Categoria
            </label>
            <input
              type="text"
              required
              placeholder="Ex: Academia, Ração & Gatos, Farmácia..."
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

        {/* Emojis Populares Clicáveis */}
        <div className="flex flex-wrap gap-1.5">
          {APP_CONFIG.defaults.popularCategoryEmojis.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => setEmoji(em)}
              className={`w-9 h-9 rounded-xl border-[1.5px] border-cocoa text-base flex items-center justify-center transition ${
                emoji === em
                  ? 'bg-pastelyellow scale-105 shadow-sm'
                  : 'bg-paper hover:bg-white'
              }`}
            >
              {em}
            </button>
          ))}
        </div>

        {/* Paleta Pastel Clicável */}
        <div className="flex flex-col gap-1.5">
          <label className="font-display text-xs text-cocoasoft">
            Cor Pastel do Adesivo
          </label>
          <div className="flex flex-wrap gap-2">
            {APP_CONFIG.defaults.pastelPalette.map((p) => {
              const selected = color.toUpperCase() === p.hex.toUpperCase();
              return (
                <button
                  key={p.hex}
                  type="button"
                  title={p.label}
                  onClick={() => setColor(p.hex)}
                  style={{ background: p.hex }}
                  className={`h-8 px-3 rounded-full border-2 border-cocoa text-[11px] font-display text-cocoa transition ${
                    selected
                      ? 'ring-2 ring-cocoa scale-105'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  {selected ? `✓ ${p.label}` : p.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="font-display text-xs text-cocoasoft">
            Limite Mensal Opcional (R$ • vazio ou 0 = sem barra de alerta)
          </label>
          <input
            type="number"
            min="0"
            step="10"
            placeholder="Ex: 400 (ou deixe vazio para sem limite)"
            value={limitStr}
            onChange={(e) => setLimitStr(e.target.value)}
            className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[44px] text-sm font-semibold outline-none focus:bg-white"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="font-display text-xs text-cocoasoft">
            Palavras-chave automáticas (separadas por vírgula)
          </label>
          <input
            type="text"
            placeholder="Ex: cobasi, petz, ração, areia"
            value={keywordsStr}
            onChange={(e) => setKeywordsStr(e.target.value)}
            className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 min-h-[44px] text-sm font-semibold outline-none focus:bg-white"
          />
          {parsedTags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {parsedTags.map((t) => (
                <span
                  key={t}
                  className="text-[10px] font-bold bg-pastellavender/50 border border-cocoa rounded-full px-2 py-0.5"
                >
                  #{t}
                </span>
              ))}
            </div>
          )}
        </div>

        <StickerButton
          type="submit"
          variant="yellow"
          size="lg"
          disabled={saving}
          className="mt-1"
        >
          {saving
            ? '⏳ Salvando...'
            : editingCategory
            ? '💾 Salvar Categoria'
            : '✨ Criar Categoria'}
        </StickerButton>
      </form>
    </ModalSheet>
  );
}
