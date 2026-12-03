'use client';

// ============================================================================
// MODAL DE CONFIGURAÇÕES DO PERFIL, ATALHOS DE SALÁRIO/VALES/CATEGORIAS E CONVITE
// ============================================================================

import React, { useEffect, useState } from 'react';
import { centsToReais, formatBRL, toCents } from '@/lib/domain/money';
import type {
  BenefitWalletItem,
  CreditCard,
  Household,
  UserProfile,
} from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface SettingsModalProps {
  open: boolean;
  profile: UserProfile | null;
  household: Household | null;
  cards: CreditCard[];
  onClose: () => void;
  onOpenOnboarding: () => void;
  onOpenCategoryManager: () => void;
  onSave: (input: {
    displayName: string;
    favoriteCardId: string | null;
    personalMonthlyGoalCents: number;
    defaultSplitPercent: number;
    shareCapacityForGoals: boolean;
    benefits: BenefitWalletItem[];
    householdName: string;
    defaultSplitMode: 'EQUAL' | 'PERCENTAGE';
    sharedMonthlyGoalCents: number;
  }) => Promise<void>;
  onJoinByInviteCode: (code: string) => Promise<void>;
  onToast: (msg: string, isWarn?: boolean) => void;
}

export function SettingsModal({
  open,
  profile,
  household,
  cards,
  onClose,
  onOpenOnboarding,
  onOpenCategoryManager,
  onSave,
  onJoinByInviteCode,
  onToast,
}: SettingsModalProps) {
  const [displayName, setDisplayName] = useState('');
  const [favoriteCardId, setFavoriteCardId] = useState('');
  const [personalGoalStr, setPersonalGoalStr] = useState('1000');
  const [defaultSplitPercent, setDefaultSplitPercent] = useState(50);
  const [shareCapacity, setShareCapacity] = useState(true);
  const [benefits, setBenefits] = useState<BenefitWalletItem[]>([]);

  const [householdName, setHouseholdName] = useState('Eu & Samily');
  const [defaultSplitMode, setDefaultSplitMode] = useState<'EQUAL' | 'PERCENTAGE'>(
    'EQUAL'
  );
  const [sharedGoalStr, setSharedGoalStr] = useState('1500');

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !profile || !household) return;
    setDisplayName(profile.display_name);
    setFavoriteCardId(profile.favorite_card_id ?? cards[0]?.id ?? '');
    setPersonalGoalStr(String(centsToReais(profile.monthly_goal_cents)));
    setDefaultSplitPercent(profile.default_split_percent);
    setShareCapacity(profile.share_capacity_for_goals);
    setBenefits(profile.benefits ?? []);

    setHouseholdName(household.name);
    setDefaultSplitMode(household.default_split_mode);
    setSharedGoalStr(String(centsToReais(household.shared_monthly_goal_cents)));
  }, [open, profile, household, cards]);

  const handleCopyInvite = async () => {
    if (!household?.invite_code) return;
    try {
      await navigator.clipboard.writeText(household.invite_code);
      onToast(`💌 Código "${household.invite_code}" copiado! Envie para seu par.`);
    } catch {
      onToast('⚠️ Copie manualmente o código exibido.', true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        displayName: displayName.trim() || 'Meu Perfil',
        favoriteCardId: favoriteCardId || null,
        personalMonthlyGoalCents: toCents(personalGoalStr),
        defaultSplitPercent,
        shareCapacityForGoals: shareCapacity,
        benefits,
        householdName: householdName.trim() || 'Eu & Samily',
        defaultSplitMode,
        sharedMonthlyGoalCents: toCents(sharedGoalStr),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleJoinSubmit = async () => {
    if (!joinCodeInput.trim()) return;
    setSaving(true);
    try {
      await onJoinByInviteCode(joinCodeInput.trim());
      setJoinCodeInput('');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Código inválido';
      onToast(`⚠️ ${msg}`, true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      open={open}
      title="⚙️ Perfil Individual &amp; Lar do Casal"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5">
        {/* Atalhos Rápidos de Planejamento & Categorias */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <StickerButton
            variant="yellow"
            size="sm"
            onClick={() => {
              onClose();
              onOpenOnboarding();
            }}
            className="w-full"
          >
            📝 Editar Salário, Vales e Planejamento
          </StickerButton>

          <StickerButton
            variant="lavender"
            size="sm"
            onClick={() => {
              onClose();
              onOpenCategoryManager();
            }}
            className="w-full"
          >
            🏷️ Gerenciar Categorias
          </StickerButton>
        </div>

        {/* Código de convite para vincular o casal */}
        <div className="bg-pastelpinklight border-2 border-cocoa rounded-2xl p-3.5 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-display text-xs text-cocoasoft block">
                💌 Código de Convite do Lar (envie para Samily/Wilton)
              </span>
              <strong className="font-display text-lg text-cocoa tracking-wider">
                {household?.invite_code || '—'}
              </strong>
            </div>
            <StickerButton
              variant="white"
              size="sm"
              onClick={() => void handleCopyInvite()}
            >
              📋 Copiar
            </StickerButton>
          </div>

          <div className="flex gap-2 pt-2 border-t border-cocoa/15">
            <input
              type="text"
              placeholder="Recebeu o código do seu par? Cole aqui..."
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value)}
              className="flex-1 bg-white border-[1.5px] border-cocoa rounded-xl px-3 py-1.5 text-xs font-bold uppercase outline-none"
            />
            <StickerButton
              variant="mint"
              size="sm"
              disabled={saving || !joinCodeInput.trim()}
              onClick={() => void handleJoinSubmit()}
            >
              Vincular
            </StickerButton>
          </div>
        </div>

        {/* Ajuste rápido de Saldo Atual dos Vales (ex: Cartão Flash) */}
        {benefits.length > 0 && (
          <div className="bg-pastelpeach/45 border-[1.5px] border-cocoa rounded-2xl p-3 flex flex-col gap-2">
            <span className="font-display text-xs text-cocoa">
              🎟️ Meus Vales &amp; Carteiras ({benefits.length})
            </span>
            {benefits.map((b, idx) => (
              <div
                key={b.id}
                className="bg-white border border-cocoa rounded-xl p-2 grid grid-cols-[1fr_110px] items-center gap-2 text-xs font-bold"
              >
                <span>
                  {b.emoji || '⚡'} {b.name} (Recarga:{' '}
                  {formatBRL(b.monthly_amount_cents)})
                </span>
                <div className="flex flex-col">
                  <small className="text-[10px] text-cocoasoft">
                    Saldo extra inicial (R$)
                  </small>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={centsToReais(b.initial_balance_cents ?? 0)}
                    onChange={(e) =>
                      setBenefits((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                initial_balance_cents: toCents(e.target.value),
                              }
                            : item
                        )
                      )
                    }
                    className="bg-paper border border-cocoa rounded-lg px-2 py-0.5 text-right"
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Meu perfil privado */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">Seu Nome</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2 text-sm font-semibold outline-none"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Cartão Favorito Padrão
            </label>
            <select
              value={favoriteCardId}
              onChange={(e) => setFavoriteCardId(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2 text-sm font-semibold outline-none"
            >
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  💳 {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Minha Meta Mensal (R$)
            </label>
            <input
              type="number"
              min="0"
              step="50"
              value={personalGoalStr}
              onChange={(e) => setPersonalGoalStr(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2 text-sm font-semibold outline-none"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Meta Mensal Casal (R$)
            </label>
            <input
              type="number"
              min="0"
              step="50"
              value={sharedGoalStr}
              onChange={(e) => setSharedGoalStr(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2 text-sm font-semibold outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Nome do Casal no Topo
            </label>
            <input
              type="text"
              value={householdName}
              onChange={(e) => setHouseholdName(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2 text-sm font-semibold outline-none"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">
              Divisão Padrão
            </label>
            <select
              value={defaultSplitMode}
              onChange={(e) =>
                setDefaultSplitMode(e.target.value as 'EQUAL' | 'PERCENTAGE')
              }
              className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2 text-sm font-semibold outline-none"
            >
              <option value="EQUAL">50% / 50% Igualitário</option>
              <option value="PERCENTAGE">Proporcional (%)</option>
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2.5 bg-pastelmintlight border-[1.5px] border-cocoa rounded-2xl p-3 text-xs font-bold cursor-pointer">
          <input
            type="checkbox"
            checked={shareCapacity}
            onChange={(e) => setShareCapacity(e.target.checked)}
          />
          <span>
            🔒 Permitir cálculo anônimo de sugestão mensal nas Metas do Casal (nunca
            revela seu salário nem seus gastos privados)
          </span>
        </label>

        <StickerButton type="submit" variant="mint" size="lg" disabled={saving}>
          {saving ? '⏳ Salvando...' : '💾 Salvar Configurações'}
        </StickerButton>
      </form>
    </ModalSheet>
  );
}
