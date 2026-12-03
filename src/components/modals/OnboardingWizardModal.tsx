'use client';

// ============================================================================
// WIZARD DE ONBOARDING FINANCEIRO EM 4 PASSOS (`OnboardingWizardModal.tsx`)
// Passo 1: Perfil & Salário (1 ou 2 parcelas + rendas extras)
// Passo 2: Vales & Carteiras (ex: Cartão Flash com saldo atual + recarga + rollover)
// Passo 3: Cartão Principal + Contas Fixas Iniciais (com divisão 50/50 / % / R$ e +Categoria)
// Passo 4: Meta Mensal & Raio-X Instantâneo (Salário vs Vales separados vs Fixos)
// ============================================================================

import React, { useEffect, useState } from 'react';
import { centsToReais, formatBRL, splitCents, toCents } from '@/lib/domain/money';
import { getRecurringUserShareCents } from '@/lib/domain/recurring';
import type { OnboardingSubmissionPayload } from '@/lib/repositories/profile.repo';
import type {
  BenefitType,
  BenefitWalletItem,
  Category,
  CreditCard,
  DefaultSplitRule,
  Person,
  RecurringItem,
  ScopeType,
  SplitType,
  UserProfile,
} from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface DraftFixedBill {
  tempId: string;
  description: string;
  amountReaisStr: string;
  dueDay: number;
  isVariable: boolean;
  scope: ScopeType;
  categoryId: string;
  splitType: 'EQUAL' | 'PERCENTAGE' | 'EXACT';
  myPercent: number;
  myExactReaisStr: string;
}

interface OnboardingWizardModalProps {
  open: boolean;
  profile: UserProfile;
  cards: CreditCard[];
  categories: Category[];
  people: Person[];
  existingRecurring: RecurringItem[];
  myPersonId: string | null;
  onSkip: () => void;
  onCreateCard: (input: {
    scope: ScopeType;
    name: string;
    color: string;
    closing_day: number;
    due_day: number;
    limit_cents: number;
  }) => Promise<CreditCard | null>;
  onOpenQuickCategory: (
    scope: ScopeType,
    onCreated: (cat: Category) => void
  ) => void;
  onSaveOnboarding: (
    payload: Omit<OnboardingSubmissionPayload, 'userId' | 'householdId'>
  ) => Promise<void>;
}

export function OnboardingWizardModal({
  open,
  profile,
  cards,
  categories,
  people,
  existingRecurring,
  myPersonId,
  onSkip,
  onCreateCard,
  onOpenQuickCategory,
  onSaveOnboarding,
}: OnboardingWizardModalProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [saving, setSaving] = useState(false);

  // Passo 1: Perfil & Salário
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [salaryStr, setSalaryStr] = useState('');
  const [salaryPayday, setSalaryPayday] = useState(5);
  const [splitSalaryInTwo, setSplitSalaryInTwo] = useState(false);
  const [salaryAdvanceDay, setSalaryAdvanceDay] = useState(15);
  const [salaryAdvancePercent, setSalaryAdvancePercent] = useState(40);
  const [extraIncomes, setExtraIncomes] = useState<
    Array<{ description: string; amountStr: string; dueDay: number }>
  >([]);

  // Passo 2: Vales e Benefícios (ex: Cartão Flash)
  const [hasBenefits, setHasBenefits] = useState(false);
  const [benefitsList, setBenefitsList] = useState<
    Array<{
      id: string;
      name: string;
      type: BenefitType;
      monthlyAmountStr: string;
      initialBalanceStr: string;
      rechargeDay: number;
      separateFromCash: boolean;
      rollover: boolean;
      emoji: string;
    }>
  >([]);

  // Passo 3: Cartão Principal & Fixos Iniciais
  const [favoriteCardId, setFavoriteCardId] = useState(
    profile.favorite_card_id ?? cards[0]?.id ?? ''
  );
  const [showNewCardForm, setShowNewCardForm] = useState(false);
  const [newCardName, setNewCardName] = useState('');
  const [newCardClosing, setNewCardClosing] = useState(25);
  const [newCardDue, setNewCardDue] = useState(5);
  const [newCardLimitStr, setNewCardLimitStr] = useState('5000');

  const [draftBills, setDraftBills] = useState<DraftFixedBill[]>([]);

  // Passo 4: Meta & Privacidade
  const [monthlyGoalStr, setMonthlyGoalStr] = useState('1000');
  const [shareCapacity, setShareCapacity] = useState(true);

  const internalCouple = people.filter((p) => !p.is_external);
  const mePerson =
    internalCouple.find((p) => p.id === myPersonId) ??
    internalCouple.find((p) => p.linked_user_id === profile.user_id) ??
    internalCouple[0] ??
    null;
  const partnerPerson =
    internalCouple.find((p) => p.id !== mePerson?.id) ?? null;

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setDisplayName(profile.display_name);
    setSalaryStr(
      profile.salary_cents > 0 ? String(centsToReais(profile.salary_cents)) : ''
    );
    setSalaryPayday(profile.salary_payday ?? 5);
    setFavoriteCardId(profile.favorite_card_id ?? cards[0]?.id ?? '');
    setMonthlyGoalStr(String(centsToReais(profile.monthly_goal_cents || 100000)));
    setShareCapacity(profile.share_capacity_for_goals);

    if (profile.benefits && profile.benefits.length > 0) {
      setHasBenefits(true);
      setBenefitsList(
        profile.benefits.map((b) => ({
          id: b.id,
          name: b.name,
          type: b.type,
          monthlyAmountStr: String(centsToReais(b.monthly_amount_cents)),
          initialBalanceStr: String(centsToReais(b.initial_balance_cents ?? 0)),
          rechargeDay: b.recharge_day || 1,
          separateFromCash: b.separate_from_cash !== false,
          rollover: b.rollover !== false,
          emoji: b.emoji || '⚡',
        }))
      );
    } else {
      setHasBenefits(false);
      setBenefitsList([]);
    }
    setDraftBills([]);
  }, [open, profile, cards]);

  const addBenefitPreset = (
    presetName: string,
    presetType: BenefitType,
    emoji: string
  ) => {
    setHasBenefits(true);
    setBenefitsList((prev) => [
      ...prev,
      {
        id: `ben-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: presetName,
        type: presetType,
        monthlyAmountStr: '800',
        initialBalanceStr: '0',
        rechargeDay: 1,
        separateFromCash: true,
        rollover: true,
        emoji,
      },
    ]);
  };

  const addDraftBill = (
    presetDesc = '',
    presetScope: ScopeType = 'SHARED'
  ) => {
    const defaultCat =
      categories.find((c) => c.scope === presetScope) ?? categories[0];
    setDraftBills((prev) => [
      ...prev,
      {
        tempId: `bill-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        description: presetDesc,
        amountReaisStr: '',
        dueDay: 10,
        isVariable: /luz|agua|água|energia/i.test(presetDesc),
        scope: presetScope,
        categoryId: defaultCat?.id ?? '',
        splitType: 'EQUAL',
        myPercent: 50,
        myExactReaisStr: '',
      },
    ]);
  };

  const handleQuickCardCreate = async () => {
    if (!newCardName.trim()) return;
    const created = await onCreateCard({
      scope: 'SHARED',
      name: newCardName.trim(),
      color: '#E1D5E7',
      closing_day: newCardClosing,
      due_day: newCardDue,
      limit_cents: toCents(newCardLimitStr),
    });
    if (created) {
      setFavoriteCardId(created.id);
      setNewCardName('');
      setShowNewCardForm(false);
    }
  };

  // ==========================================================================
  // CÁLCULOS DO RAIO-X EM TEMPO REAL (PASSO 4)
  // ==========================================================================
  const salaryCents = toCents(salaryStr);
  const extraIncomeCents = extraIncomes.reduce(
    (a, i) => a + toCents(i.amountStr),
    0
  );
  const nonSeparateBenefitsCents = hasBenefits
    ? benefitsList
        .filter((b) => !b.separateFromCash)
        .reduce((a, b) => a + toCents(b.monthlyAmountStr), 0)
    : 0;

  const totalCashInflowCents =
    salaryCents + extraIncomeCents + nonSeparateBenefitsCents;

  const totalSeparateBenefitsCents = hasBenefits
    ? benefitsList
        .filter((b) => b.separateFromCash)
        .reduce(
          (a, b) =>
            a + toCents(b.monthlyAmountStr) + toCents(b.initialBalanceStr),
          0
        )
    : 0;

  // Minha cota nas despesas fixas já existentes + rascunhos adicionados no Passo 3
  const existingFixedShareCents = existingRecurring
    .filter((r) => r.is_active && r.type === 'DESPESA')
    .reduce(
      (acc, r) =>
        acc +
        getRecurringUserShareCents(
          r,
          profile.user_id,
          myPersonId,
          internalCouple.length
        ),
      0
    );

  const draftFixedMyShareCents = draftBills.reduce((acc, b) => {
    const total = toCents(b.amountReaisStr);
    if (total <= 0) return acc;
    if (b.scope === 'PERSONAL') return acc + total;
    if (b.splitType === 'PERCENTAGE') {
      return acc + Math.round((total * b.myPercent) / 100);
    }
    if (b.splitType === 'EXACT') {
      return acc + Math.min(total, Math.max(0, toCents(b.myExactReaisStr)));
    }
    return acc + splitCents(total, 'EQUAL', [{ person_id: '0' }, { person_id: '1' }])[0].share_cents;
  }, 0);

  const totalMyFixedCents = existingFixedShareCents + draftFixedMyShareCents;
  const estimatedMonthlySurplusCents = totalCashInflowCents - totalMyFixedCents;
  const goalCents = toCents(monthlyGoalStr);

  const handleFinish = async () => {
    setSaving(true);
    try {
      const formattedBenefits: BenefitWalletItem[] = hasBenefits
        ? benefitsList
            .filter((b) => b.name.trim())
            .map((b) => ({
              id: b.id,
              name: b.name.trim(),
              type: b.type,
              monthly_amount_cents: toCents(b.monthlyAmountStr),
              initial_balance_cents: toCents(b.initialBalanceStr),
              recharge_day: Math.max(1, Math.min(31, b.rechargeDay || 1)),
              separate_from_cash: b.separateFromCash,
              rollover: b.rollover,
              emoji: b.emoji || '⚡',
              color: '#FFD8BE',
            }))
        : [];

      const formattedBills: OnboardingSubmissionPayload['initialFixedBills'] =
        draftBills
          .filter((b) => b.description.trim() && toCents(b.amountReaisStr) > 0)
          .map((b) => {
            const total = toCents(b.amountReaisStr);
            let defaultSplits: DefaultSplitRule[] = [];
            let finalSplitType: SplitType =
              b.scope === 'PERSONAL' ? 'SINGLE_PERSON' : b.splitType;

            if (b.scope === 'SHARED') {
              if (b.splitType === 'EQUAL' && mePerson && partnerPerson) {
                const eq = splitCents(total, 'EQUAL', [
                  { person_id: mePerson.id },
                  { person_id: partnerPerson.id },
                ]);
                defaultSplits = [
                  {
                    person_id: mePerson.id,
                    user_id: mePerson.linked_user_id,
                    percent: 50,
                    share_cents: eq[0].share_cents,
                  },
                  {
                    person_id: partnerPerson.id,
                    user_id: partnerPerson.linked_user_id,
                    percent: 50,
                    share_cents: eq[1].share_cents,
                  },
                ];
              } else if (b.splitType === 'PERCENTAGE') {
                const pct = Math.max(0, Math.min(100, b.myPercent));
                if (mePerson) {
                  defaultSplits.push({
                    person_id: mePerson.id,
                    user_id: profile.user_id,
                    percent: pct,
                  });
                }
                if (partnerPerson) {
                  defaultSplits.push({
                    person_id: partnerPerson.id,
                    user_id: partnerPerson.linked_user_id,
                    percent: 100 - pct,
                  });
                }
              } else if (b.splitType === 'EXACT') {
                const myEx = Math.min(total, Math.max(0, toCents(b.myExactReaisStr)));
                if (mePerson) {
                  defaultSplits.push({
                    person_id: mePerson.id,
                    user_id: profile.user_id,
                    share_cents: myEx,
                  });
                }
                if (partnerPerson) {
                  defaultSplits.push({
                    person_id: partnerPerson.id,
                    user_id: partnerPerson.linked_user_id,
                    share_cents: Math.max(0, total - myEx),
                  });
                }
              }
            }

            return {
              description: b.description.trim(),
              amount_cents: total,
              due_day: b.dueDay,
              is_variable_amount: b.isVariable,
              scope: b.scope,
              category_id: b.categoryId || null,
              payment_method: 'Pix',
              card_id: null,
              split_type: finalSplitType,
              default_splits: defaultSplits,
            };
          });

      const incomeCat =
        categories.find(
          (c) => c.scope === 'PERSONAL' && /salario|salário|receita/i.test(c.name)
        ) ??
        categories.find((c) => c.scope === 'PERSONAL') ??
        null;

      await onSaveOnboarding({
        displayName: displayName.trim() || profile.display_name,
        salaryCents,
        salaryPayday,
        splitSalaryInTwo,
        salaryAdvanceDay,
        salaryAdvancePercent,
        extraIncomes: extraIncomes.map((ei) => ({
          description: ei.description,
          amountCents: toCents(ei.amountStr),
          dueDay: ei.dueDay,
        })),
        benefits: formattedBenefits,
        favoriteCardId: favoriteCardId || null,
        monthlyGoalCents: goalCents,
        shareCapacityForGoals: shareCapacity,
        initialFixedBills: formattedBills,
        incomeCategoryId: incomeCat?.id ?? null,
      });
      onSkip(); // fecha o modal após concluir
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      open={open}
      title={`📒 Seu Planejamento Inicial (${step}/4)`}
      onClose={onSkip}
      maxWidthClass="max-w-xl"
    >
      <div className="flex flex-col gap-4">
        {/* Barra de progresso 1/4 a 4/4 + botão Pular por agora */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex-1 h-3 bg-paper border-2 border-cocoa rounded-full overflow-hidden">
            <div
              className="h-full bg-pastelmint transition-all duration-300"
              style={{ width: `${(step / 4) * 100}%` }}
            />
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="text-xs font-display text-cocoasoft underline hover:text-cocoa shrink-0"
          >
            Pular por agora
          </button>
        </div>

        {/* ====================================================================
            PASSO 1: SEU PERFIL & SALÁRIO PRIVADO
           ==================================================================== */}
        {step === 1 && (
          <div className="flex flex-col gap-3">
            <div className="bg-pastelpinklight/60 border-[1.5px] border-cocoa rounded-2xl p-3 text-xs font-semibold text-cocoa">
              🔒 <strong>100% Privado:</strong> Seu salário e seus vales ficam visíveis
              apenas para você no seu perfil individual.
            </div>

            <div className="flex flex-col gap-1">
              <label className="font-display text-xs text-cocoasoft">
                Seu Nome de Exibição
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex: Wilton / Tinho ou Samily"
                className="bg-paper border-2 border-cocoa rounded-2xl px-3.5 py-2.5 min-h-[44px] text-sm font-semibold outline-none focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label className="font-display text-xs text-cocoasoft">
                  Salário Líquido Mensal (R$)
                </label>
                <input
                  type="number"
                  min="0"
                  step="50"
                  placeholder="Ex: 4500.00"
                  value={salaryStr}
                  onChange={(e) => setSalaryStr(e.target.value)}
                  className="bg-paper border-2 border-cocoa rounded-2xl px-3.5 py-2.5 min-h-[44px] text-sm font-bold outline-none focus:bg-white"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-display text-xs text-cocoasoft">
                  Dia do Pagamento (1..31)
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={salaryPayday}
                  onChange={(e) => setSalaryPayday(Number(e.target.value))}
                  className="bg-paper border-2 border-cocoa rounded-2xl px-3.5 py-2.5 min-h-[44px] text-sm font-semibold outline-none focus:bg-white"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 bg-pastelyellowlight border-[1.5px] border-cocoa rounded-2xl p-3 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={splitSalaryInTwo}
                onChange={(e) => setSplitSalaryInTwo(e.target.checked)}
              />
              <span>
                Recebo em 2 parcelas no mês (ex: Vale/Adiantamento dia 15 + Salário dia 30)
              </span>
            </label>

            {splitSalaryInTwo && (
              <div className="grid grid-cols-2 gap-2.5 bg-white border-[1.5px] border-cocoa rounded-2xl p-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-display text-cocoasoft">
                    Dia do Adiantamento
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={salaryAdvanceDay}
                    onChange={(e) => setSalaryAdvanceDay(Number(e.target.value))}
                    className="bg-paper border border-cocoa rounded-xl px-2.5 py-1.5 text-xs font-bold"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-display text-cocoasoft">
                    % do Adiantamento (ex: 40%)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={90}
                    value={salaryAdvancePercent}
                    onChange={(e) => setSalaryAdvancePercent(Number(e.target.value))}
                    className="bg-paper border border-cocoa rounded-xl px-2.5 py-1.5 text-xs font-bold"
                  />
                </div>
              </div>
            )}

            {extraIncomes.map((ei, idx) => (
              <div
                key={idx}
                className="grid grid-cols-[1fr_100px_70px_auto] gap-2 items-center bg-cardwarm border border-cocoa rounded-2xl p-2"
              >
                <input
                  type="text"
                  placeholder="Descrição (ex: Bolsa / Extra)"
                  value={ei.description}
                  onChange={(e) =>
                    setExtraIncomes((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, description: e.target.value } : item
                      )
                    )
                  }
                  className="bg-white border border-cocoa rounded-xl px-2.5 py-1.5 text-xs font-semibold"
                />
                <input
                  type="number"
                  placeholder="R$"
                  value={ei.amountStr}
                  onChange={(e) =>
                    setExtraIncomes((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, amountStr: e.target.value } : item
                      )
                    )
                  }
                  className="bg-white border border-cocoa rounded-xl px-2 py-1.5 text-xs font-bold"
                />
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={ei.dueDay}
                  onChange={(e) =>
                    setExtraIncomes((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, dueDay: Number(e.target.value) } : item
                      )
                    )
                  }
                  className="bg-white border border-cocoa rounded-xl px-2 py-1.5 text-xs font-bold"
                />
                <button
                  type="button"
                  onClick={() =>
                    setExtraIncomes((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="text-xs text-red-700 font-bold px-1"
                >
                  ✕
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={() =>
                setExtraIncomes((prev) => [
                  ...prev,
                  { description: '', amountStr: '', dueDay: 10 },
                ])
              }
              className="self-start text-xs font-display text-cocoa underline hover:opacity-80"
            >
              ＋ Adicionar outra renda fixa mensal
            </button>
          </div>
        )}

        {/* ====================================================================
            PASSO 2: VALES & BENEFÍCIOS COM SALDO PRÓPRIO (EX: CARTÃO FLASH)
           ==================================================================== */}
        {step === 2 && (
          <div className="flex flex-col gap-3">
            <p className="font-display text-sm text-cocoa">
              🎟️ Você recebe algum vale ou cartão de benefícios? (Flash, VA, VR,
              Flexível...)
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setHasBenefits(true);
                  if (benefitsList.length === 0) {
                    addBenefitPreset('Flash', 'FLEX', '⚡');
                  }
                }}
                className={`font-display text-sm border-2 border-cocoa rounded-2xl min-h-[44px] ${
                  hasBenefits ? 'bg-pastelmint text-cocoa' : 'bg-paper text-cocoasoft'
                }`}
              >
                ✅ Sim, recebo vale!
              </button>
              <button
                type="button"
                onClick={() => setHasBenefits(false)}
                className={`font-display text-sm border-2 border-cocoa rounded-2xl min-h-[44px] ${
                  !hasBenefits ? 'bg-pastelpink text-cocoa' : 'bg-paper text-cocoasoft'
                }`}
              >
                Não recebo
              </button>
            </div>

            {hasBenefits && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => addBenefitPreset('Flash', 'FLEX', '⚡')}
                    className="text-xs font-display bg-pastelpeach border border-cocoa rounded-full px-3 py-1"
                  >
                    ＋ ⚡ Cartão Flash
                  </button>
                  <button
                    type="button"
                    onClick={() => addBenefitPreset('Vale Alimentação', 'VA', '🛒')}
                    className="text-xs font-display bg-pastelyellow border border-cocoa rounded-full px-3 py-1"
                  >
                    ＋ 🛒 Vale Alimentação
                  </button>
                  <button
                    type="button"
                    onClick={() => addBenefitPreset('Vale Refeição', 'VR', '🍽️')}
                    className="text-xs font-display bg-pastelblue border border-cocoa rounded-full px-3 py-1"
                  >
                    ＋ 🍽️ Vale Refeição
                  </button>
                </div>

                <div className="flex flex-col gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                  {benefitsList.map((ben, idx) => (
                    <div
                      key={ben.id}
                      className="bg-cardwarm border-2 border-cocoa rounded-2xl p-3 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1">
                          <input
                            type="text"
                            maxLength={3}
                            value={ben.emoji}
                            onChange={(e) =>
                              setBenefitsList((prev) =>
                                prev.map((b, i) =>
                                  i === idx ? { ...b, emoji: e.target.value } : b
                                )
                              )
                            }
                            className="w-10 bg-white border border-cocoa rounded-xl py-1 text-center"
                          />
                          <input
                            type="text"
                            placeholder="Nome (ex: Flash)"
                            value={ben.name}
                            onChange={(e) =>
                              setBenefitsList((prev) =>
                                prev.map((b, i) =>
                                  i === idx ? { ...b, name: e.target.value } : b
                                )
                              )
                            }
                            className="flex-1 bg-white border border-cocoa rounded-xl px-2.5 py-1.5 text-xs font-bold"
                          />
                          <select
                            value={ben.type}
                            onChange={(e) =>
                              setBenefitsList((prev) =>
                                prev.map((b, i) =>
                                  i === idx
                                    ? { ...b, type: e.target.value as BenefitType }
                                    : b
                                )
                              )
                            }
                            className="bg-white border border-cocoa rounded-xl px-2 py-1.5 text-xs font-bold"
                          >
                            <option value="FLEX">FLEX</option>
                            <option value="VA">VA</option>
                            <option value="VR">VR</option>
                            <option value="VT">VT</option>
                            <option value="OUTRO">OUTRO</option>
                          </select>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setBenefitsList((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-xs font-bold text-red-700 px-1.5"
                        >
                          🗑️
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div className="flex flex-col gap-0.5">
                          <label className="text-[10px] font-display text-cocoasoft">
                            Recarga Mensal (R$)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="10"
                            value={ben.monthlyAmountStr}
                            onChange={(e) =>
                              setBenefitsList((prev) =>
                                prev.map((b, i) =>
                                  i === idx
                                    ? { ...b, monthlyAmountStr: e.target.value }
                                    : b
                                )
                              )
                            }
                            className="bg-white border border-cocoa rounded-xl px-2 py-1 text-xs font-bold"
                          />
                        </div>

                        <div className="flex flex-col gap-0.5">
                          <label className="text-[10px] font-display text-cocoasoft">
                            Saldo já no cartão (R$)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="10"
                            value={ben.initialBalanceStr}
                            onChange={(e) =>
                              setBenefitsList((prev) =>
                                prev.map((b, i) =>
                                  i === idx
                                    ? { ...b, initialBalanceStr: e.target.value }
                                    : b
                                )
                              )
                            }
                            className="bg-white border border-cocoa rounded-xl px-2 py-1 text-xs font-bold"
                          />
                        </div>

                        <div className="flex flex-col gap-0.5">
                          <label className="text-[10px] font-display text-cocoasoft">
                            Dia da Recarga
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={31}
                            value={ben.rechargeDay}
                            onChange={(e) =>
                              setBenefitsList((prev) =>
                                prev.map((b, i) =>
                                  i === idx
                                    ? { ...b, rechargeDay: Number(e.target.value) }
                                    : b
                                )
                              )
                            }
                            className="bg-white border border-cocoa rounded-xl px-2 py-1 text-xs font-bold"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-3 text-[11px] font-bold text-cocoa pt-1">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ben.separateFromCash}
                            onChange={(e) =>
                              setBenefitsList((prev) =>
                                prev.map((b, i) =>
                                  i === idx
                                    ? { ...b, separateFromCash: e.target.checked }
                                    : b
                                )
                              )
                            }
                          />
                          <span>Separar do saldo em dinheiro (carteira própria)</span>
                        </label>

                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ben.rollover}
                            onChange={(e) =>
                              setBenefitsList((prev) =>
                                prev.map((b, i) =>
                                  i === idx ? { ...b, rollover: e.target.checked } : b
                                )
                              )
                            }
                          />
                          <span>Acumula saldo não gasto</span>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* ====================================================================
            PASSO 3: CARTÃO PRINCIPAL & CONTAS FIXAS INICIAIS
           ==================================================================== */}
        {step === 3 && (
          <div className="flex flex-col gap-3">
            <div className="bg-pastellavender/35 border-[1.5px] border-cocoa rounded-2xl p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label className="font-display text-xs text-cocoa">
                  💳 Seu Cartão de Crédito Principal
                </label>
                <button
                  type="button"
                  onClick={() => setShowNewCardForm((s) => !s)}
                  className="text-xs font-display underline text-cocoa"
                >
                  {showNewCardForm ? 'Cancelar' : '＋ Novo cartão'}
                </button>
              </div>

              <select
                value={favoriteCardId}
                onChange={(e) => setFavoriteCardId(e.target.value)}
                className="bg-white border-[1.5px] border-cocoa rounded-xl px-3 py-2 text-xs font-bold outline-none"
              >
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    💳 {c.name} (Fecha dia {c.closing_day} • Vence dia {c.due_day})
                  </option>
                ))}
              </select>

              {showNewCardForm && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-white border border-cocoa rounded-xl p-2.5 mt-1">
                  <input
                    type="text"
                    placeholder="Nome (ex: Itaú)"
                    value={newCardName}
                    onChange={(e) => setNewCardName(e.target.value)}
                    className="bg-paper border border-cocoa rounded-lg px-2 py-1 text-xs font-bold"
                  />
                  <input
                    type="number"
                    min={1}
                    max={31}
                    placeholder="Fecha"
                    value={newCardClosing}
                    onChange={(e) => setNewCardClosing(Number(e.target.value))}
                    className="bg-paper border border-cocoa rounded-lg px-2 py-1 text-xs font-bold"
                  />
                  <input
                    type="number"
                    min={1}
                    max={31}
                    placeholder="Vence"
                    value={newCardDue}
                    onChange={(e) => setNewCardDue(Number(e.target.value))}
                    className="bg-paper border border-cocoa rounded-lg px-2 py-1 text-xs font-bold"
                  />
                  <StickerButton
                    variant="lavender"
                    size="sm"
                    onClick={() => void handleQuickCardCreate()}
                    className="!min-h-[32px] !py-1 !text-xs"
                  >
                    Salvar Cartão
                  </StickerButton>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs sm:text-sm text-cocoa">
                  📌 Adicionar Contas Fixas Principais (opcional)
                </span>
                <button
                  type="button"
                  onClick={() => addDraftBill('', 'SHARED')}
                  className="text-xs font-display underline text-cocoa"
                >
                  ＋ Conta em branco
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '🏠 Aluguel', desc: 'Aluguel', scope: 'SHARED' as ScopeType },
                  { label: '🌐 Internet', desc: 'Internet', scope: 'SHARED' as ScopeType },
                  { label: '💡 Luz', desc: 'Conta de Luz', scope: 'SHARED' as ScopeType },
                  { label: '🏋️ Academia', desc: 'Academia', scope: 'PERSONAL' as ScopeType },
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => addDraftBill(p.desc, p.scope)}
                    className="text-xs font-bold bg-paper border border-cocoa rounded-full px-2.5 py-1 hover:bg-pastelyellow"
                  >
                    ＋ {p.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-2 max-h-[260px] overflow-y-auto pr-1">
                {draftBills.map((bill, idx) => {
                  const billTotalCents = toCents(bill.amountReaisStr);
                  const myPartCents =
                    bill.scope === 'PERSONAL'
                      ? billTotalCents
                      : bill.splitType === 'PERCENTAGE'
                      ? Math.round((billTotalCents * bill.myPercent) / 100)
                      : bill.splitType === 'EXACT'
                      ? Math.min(billTotalCents, toCents(bill.myExactReaisStr))
                      : Math.round(billTotalCents / 2);

                  return (
                    <div
                      key={bill.tempId}
                      className="bg-cardwarm border-[1.5px] border-cocoa rounded-2xl p-2.5 flex flex-col gap-2"
                    >
                      <div className="grid grid-cols-[1fr_95px_64px_auto] gap-1.5 items-center">
                        <input
                          type="text"
                          placeholder="Descrição (ex: Aluguel)"
                          value={bill.description}
                          onChange={(e) =>
                            setDraftBills((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, description: e.target.value } : item
                              )
                            )
                          }
                          className="bg-white border border-cocoa rounded-xl px-2.5 py-1.5 text-xs font-bold"
                        />
                        <input
                          type="number"
                          placeholder="Total R$"
                          value={bill.amountReaisStr}
                          onChange={(e) =>
                            setDraftBills((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, amountReaisStr: e.target.value }
                                  : item
                              )
                            )
                          }
                          className="bg-white border border-cocoa rounded-xl px-2 py-1.5 text-xs font-bold"
                        />
                        <input
                          type="number"
                          min={1}
                          max={31}
                          title="Dia vencimento"
                          value={bill.dueDay}
                          onChange={(e) =>
                            setDraftBills((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, dueDay: Number(e.target.value) }
                                  : item
                              )
                            )
                          }
                          className="bg-white border border-cocoa rounded-xl px-2 py-1.5 text-xs font-bold"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraftBills((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-xs font-bold text-red-700 px-1"
                        >
                          ✕
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftBills((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, scope: 'PERSONAL' } : item
                                )
                              )
                            }
                            className={`px-2 py-0.5 rounded-full border border-cocoa font-display ${
                              bill.scope === 'PERSONAL' ? 'bg-pastelpink' : 'bg-white'
                            }`}
                          >
                            👤 Só minha
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftBills((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, scope: 'SHARED' } : item
                                )
                              )
                            }
                            className={`px-2 py-0.5 rounded-full border border-cocoa font-display ${
                              bill.scope === 'SHARED' ? 'bg-pastelblue' : 'bg-white'
                            }`}
                          >
                            💑 Casal
                          </button>
                        </div>

                        <select
                          value={bill.categoryId}
                          onChange={(e) => {
                            if (e.target.value === '__NEW__') {
                              onOpenQuickCategory(bill.scope, (created) => {
                                setDraftBills((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, categoryId: created.id } : item
                                  )
                                );
                              });
                              return;
                            }
                            setDraftBills((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, categoryId: e.target.value } : item
                              )
                            );
                          }}
                          className="bg-white border border-cocoa rounded-lg px-2 py-0.5 font-bold"
                        >
                          {categories
                            .filter((c) => c.scope === bill.scope)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.emoji} {c.name}
                              </option>
                            ))}
                          <option value="__NEW__">＋ Nova categoria...</option>
                        </select>
                      </div>

                      {bill.scope === 'SHARED' && (
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-pastelbluelight/50 rounded-xl px-2.5 py-1.5 text-[11px] font-bold">
                          <select
                            value={bill.splitType}
                            onChange={(e) =>
                              setDraftBills((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        splitType: e.target.value as
                                          | 'EQUAL'
                                          | 'PERCENTAGE'
                                          | 'EXACT',
                                      }
                                    : item
                                )
                              )
                            }
                            className="bg-white border border-cocoa rounded-lg px-2 py-0.5"
                          >
                            <option value="EQUAL">⚖️ 50 / 50</option>
                            <option value="PERCENTAGE">📊 Minha %</option>
                            <option value="EXACT">💵 Minha parte R$</option>
                          </select>

                          {bill.splitType === 'PERCENTAGE' && (
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={bill.myPercent}
                              onChange={(e) =>
                                setDraftBills((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, myPercent: Number(e.target.value) }
                                      : item
                                  )
                                )
                              }
                              className="w-16 bg-white border border-cocoa rounded-lg px-1.5 py-0.5 text-center"
                            />
                          )}

                          {bill.splitType === 'EXACT' && (
                            <input
                              type="number"
                              step="0.01"
                              placeholder="Minha R$"
                              value={bill.myExactReaisStr}
                              onChange={(e) =>
                                setDraftBills((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, myExactReaisStr: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="w-24 bg-white border border-cocoa rounded-lg px-1.5 py-0.5 text-right"
                            />
                          )}

                          <span className="font-display text-cocoa">
                            Minha parte: {formatBRL(myPartCents)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ====================================================================
            PASSO 4: META MENSAL & RAIO-X INSTANTÂNEO
           ==================================================================== */}
        {step === 4 && (
          <div className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1">
              <label className="font-display text-xs text-cocoasoft">
                🐷 Quanto você deseja guardar por mês? (R$)
              </label>
              <input
                type="number"
                min="0"
                step="50"
                value={monthlyGoalStr}
                onChange={(e) => setMonthlyGoalStr(e.target.value)}
                className="bg-paper border-2 border-cocoa rounded-2xl px-3.5 py-2.5 min-h-[46px] text-base font-bold outline-none focus:bg-white"
              />
            </div>

            <label className="flex items-center gap-2.5 bg-pastelmintlight border-[1.5px] border-cocoa rounded-2xl p-3 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={shareCapacity}
                onChange={(e) => setShareCapacity(e.target.checked)}
              />
              <span>
                🔒 Participar da sugestão automática nas Metas do Casal (sem nunca revelar
                seu salário nem seus gastos privados)
              </span>
            </label>

            {/* Raio-X Instantâneo */}
            <div className="bg-cardwarm border-2 border-cocoa rounded-2xl p-4 flex flex-col gap-2 text-xs font-bold">
              <div className="font-display text-sm text-cocoa mb-1">
                🐾 Seu Raio-X Inicial do Mês
              </div>

              <div className="flex justify-between">
                <span className="text-cocoasoft">💰 Entradas em Dinheiro:</span>
                <span className="text-green-700 font-display">
                  + {formatBRL(totalCashInflowCents)}
                </span>
              </div>

              {totalSeparateBenefitsCents > 0 && (
                <div className="flex justify-between">
                  <span className="text-cocoasoft">
                    🎟️ Carteiras de Vales (separadas do dinheiro):
                  </span>
                  <span className="text-cocoa font-display">
                    {formatBRL(totalSeparateBenefitsCents)}
                  </span>
                </div>
              )}

              <div className="flex justify-between">
                <span className="text-cocoasoft">
                  📌 Minha Parte nos Fixos Planejados:
                </span>
                <span className="text-red-700 font-display">
                  - {formatBRL(totalMyFixedCents)}
                </span>
              </div>

              <div className="flex justify-between pt-2 border-t border-dashed border-cocoa/30 text-sm">
                <span className="font-display text-cocoa">
                  ✨ Sobra Mensal Estimada em Dinheiro:
                </span>
                <strong
                  className={`font-display ${
                    estimatedMonthlySurplusCents < 0 ? 'text-red-700' : 'text-cocoa'
                  }`}
                >
                  {formatBRL(estimatedMonthlySurplusCents)}
                </strong>
              </div>
            </div>
          </div>
        )}

        {/* Rodapé de Navegação */}
        <div className="flex items-center justify-between gap-2 pt-2">
          {step > 1 ? (
            <StickerButton
              variant="white"
              size="md"
              onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}
            >
              ← Voltar
            </StickerButton>
          ) : (
            <div />
          )}

          {step < 4 ? (
            <StickerButton
              variant="mint"
              size="md"
              onClick={() => setStep((s) => (s + 1) as 2 | 3 | 4)}
            >
              Próximo passo →
            </StickerButton>
          ) : (
            <StickerButton
              variant="mint"
              size="lg"
              disabled={saving}
              onClick={() => void handleFinish()}
            >
              {saving ? '⏳ Salvando...' : '🚀 Salvar e iniciar planejamento'}
            </StickerButton>
          )}
        </div>
      </div>
    </ModalSheet>
  );
}
