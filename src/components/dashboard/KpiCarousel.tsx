'use client';

// ============================================================================
// CARROSSEL DE KPIs DEDICADO POR CONTEXTO:
// - `👤 Meu Perfil`: Saldo Livre Projetado em Dinheiro (descontando SÓ minha cota!),
//   Entradas & Saídas detalhadas + Mini-Cards de Carteiras de Vales (ex: ⚡ Flash)
// - `💑 Compartilhado`: Total de Contas do Casal no Mês (Pago + Fixos Pendentes),
//   Divisão Total do Casal (Wilton R$ / % vs Samily R$ / %) + Meta Compartilhada!
// ============================================================================

import { formatBRL } from '@/lib/domain/money';
import type { GoalComputedSummary } from '@/lib/domain/goals';
import type {
  PersonalFinancialSummary,
  SharedFinancialSummary,
} from '@/lib/domain/summary';
import type { BenefitBalanceSummary, ScopeType } from '@/types/finance';

interface KpiCarouselProps {
  viewScope: ScopeType;
  personalSummary: PersonalFinancialSummary | null;
  sharedSummary: SharedFinancialSummary;
  benefitBalances: BenefitBalanceSummary[];
  monthlyGoalCents: number;
  pinnedGoalSummary: GoalComputedSummary | null;
  onOpenGoalsTab: () => void;
  onOpenOnboarding: () => void;
}

export function KpiCarousel({
  viewScope,
  personalSummary,
  sharedSummary,
  benefitBalances,
  monthlyGoalCents,
  pinnedGoalSummary,
  onOpenGoalsTab,
  onOpenOnboarding,
}: KpiCarouselProps) {
  const isPersonal = viewScope === 'PERSONAL';

  // ==========================================================================
  // VISÃO 2: DASHBOARD COMPARTILHADO DO CASAL (BLOCO 6)
  // ==========================================================================
  if (!isPersonal) {
    return (
      <section
        aria-label="Resumo financeiro do casal"
        className="flex md:grid md:grid-cols-3 gap-3.5 overflow-x-auto md:overflow-visible snap-x snap-mandatory pb-2 md:pb-0 no-scrollbar"
      >
        {/* CARD 1 CASAL: TOTAL DE CONTAS DO CASAL NO MÊS */}
        <article className="flex-none w-[86%] md:w-auto snap-start bg-pastelmintlight border-2 border-cocoa rounded-[22px_16px_22px_16px] p-5 shadow-card hover:-translate-y-0.5 transition flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="font-display text-sm text-cocoasoft">
              Total de Contas do Casal no Mês
            </span>
            <span className="w-9 h-9 bg-white border-2 border-cocoa rounded-xl flex items-center justify-center text-lg shadow-[0_0_0_2px_#FFFFFF]">
              🏠
            </span>
          </div>

          <div>
            <div className="font-display text-2xl sm:text-3xl font-semibold text-cocoa tracking-tight">
              {formatBRL(sharedSummary.totalProjectedCoupleExpenseCents)}
            </div>
            <p className="text-xs font-bold text-cocoasoft mt-0.5">
              Já confirmado: {formatBRL(sharedSummary.coupleSharedExpenseCents)}
              {sharedSummary.pendingSharedFixedExpenseCents > 0
                ? ` • Fixos a vencer: ${formatBRL(
                    sharedSummary.pendingSharedFixedExpenseCents
                  )}`
                : ' • Sem fixos pendentes'}
            </p>
          </div>

          <div className="flex items-center justify-between text-xs font-bold text-cocoasoft pt-1 border-t border-cocoa/15">
            <span>{sharedSummary.txCount} lançamento(s) do casal</span>
            {sharedSummary.externalThirdPartyCents > 0 && (
              <span>
                Terceiros: {formatBRL(sharedSummary.externalThirdPartyCents)}
              </span>
            )}
          </div>
        </article>

        {/* CARD 2 CASAL: DIVISÃO TOTAL DO CASAL (WILTON vs SAMILY) */}
        <article className="flex-none w-[86%] md:w-auto snap-start bg-pastelpinklight border-2 border-cocoa rounded-[22px_16px_22px_16px] p-5 shadow-card hover:-translate-y-0.5 transition flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="font-display text-sm text-cocoasoft">
              Divisão Total do Casal
            </span>
            <span className="w-9 h-9 bg-white border-2 border-cocoa rounded-xl flex items-center justify-center text-lg shadow-[0_0_0_2px_#FFFFFF]">
              ⚖️
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {sharedSummary.memberShares.length >= 2 ? (
              sharedSummary.memberShares.slice(0, 2).map((ms) => (
                <div
                  key={ms.person.id}
                  className="bg-white border-[1.5px] border-cocoa rounded-xl px-2.5 py-1.5"
                >
                  <small className="block text-[11px] font-bold text-cocoasoft truncate">
                    {ms.person.emoji} {ms.person.name} ({ms.sharePercent}%)
                  </small>
                  <strong className="font-display text-sm sm:text-base text-cocoa">
                    {formatBRL(ms.totalMonthShareCents)}
                  </strong>
                </div>
              ))
            ) : (
              <div className="col-span-2 bg-white border-[1.5px] border-cocoa rounded-xl px-3 py-2 text-xs font-bold text-cocoasoft">
                Cota 50/50 padrão:{' '}
                {formatBRL(
                  Math.round(sharedSummary.totalProjectedCoupleExpenseCents / 2)
                )}{' '}
                para cada perfil
              </div>
            )}
          </div>

          <div className="text-xs font-bold text-cocoasoft">
            Soma contas 50/50 + proporcionais + fixos compartilhados
          </div>
        </article>

        {/* CARD 3 CASAL: META COMPARTILHADA FIXADA (EUROTRIP 2028) */}
        <article className="flex-none w-[86%] md:w-auto snap-start bg-pastelyellowlight border-2 border-cocoa rounded-[22px_16px_22px_16px] p-5 shadow-card hover:-translate-y-0.5 transition flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="font-display text-sm text-cocoasoft">
              {pinnedGoalSummary
                ? `${pinnedGoalSummary.goal.emoji} ${pinnedGoalSummary.goal.name}`
                : 'Meta Mensal do Casal'}
            </span>
            <button
              type="button"
              onClick={onOpenGoalsTab}
              className="w-9 h-9 bg-white border-2 border-cocoa rounded-xl flex items-center justify-center text-lg shadow-[0_0_0_2px_#FFFFFF] hover:scale-105 transition"
            >
              ⭐
            </button>
          </div>

          {pinnedGoalSummary ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <div className="font-display text-xl sm:text-2xl font-semibold text-cocoa">
                  {formatBRL(pinnedGoalSummary.accumulatedCents)}
                </div>
                <span className="font-display text-xs bg-white border border-cocoa rounded-full px-2 py-0.5">
                  {pinnedGoalSummary.progressPercent}%
                </span>
              </div>
              <div className="w-full h-3.5 bg-white border-2 border-cocoa rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${pinnedGoalSummary.progressPercent}%`,
                    background: 'linear-gradient(90deg, #B2DFDB, #F8BBD0)',
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-xs font-bold text-cocoasoft">
                <span>Alvo: {formatBRL(pinnedGoalSummary.goal.target_cents)}</span>
                <button
                  type="button"
                  onClick={onOpenGoalsTab}
                  className="underline hover:text-cocoa"
                >
                  Simular prazo →
                </button>
              </div>
            </>
          ) : (
            <div className="font-display text-lg text-cocoa">
              Objetivo: {formatBRL(monthlyGoalCents)}/mês
            </div>
          )}
        </article>
      </section>
    );
  }

  // ==========================================================================
  // VISÃO 1: DASHBOARD PESSOAL (`👤 Meu Perfil`) + CARTEIRAS DE VALES (FLASH)
  // ==========================================================================
  const currentBalance = personalSummary?.currentBalanceCents ?? 0;
  const projectedBalance = personalSummary?.projectedFreeBalanceCents ?? 0;
  const pendingFixed = personalSummary?.pendingFixedExpenseCents ?? 0;
  const savedInGoalsMonth = personalSummary?.netGoalSavedMonthCents ?? 0;
  const totalIn = personalSummary?.totalIncomeCents ?? 0;
  const totalOut = personalSummary?.totalExpenseCents ?? 0;

  const goalPct =
    monthlyGoalCents > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((projectedBalance + Math.max(0, savedInGoalsMonth)) /
                monthlyGoalCents) *
                100
            )
          )
        )
      : 0;

  return (
    <div className="flex flex-col gap-3">
      <section
        aria-label="Resumo financeiro pessoal"
        className="flex md:grid md:grid-cols-3 gap-3.5 overflow-x-auto md:overflow-visible snap-x snap-mandatory pb-2 md:pb-0 no-scrollbar"
      >
        {/* CARD 1: MEU SALDO LIVRE PROJETADO EM DINHEIRO */}
        <article className="flex-none w-[86%] md:w-auto snap-start bg-pastelmintlight border-2 border-cocoa rounded-[22px_16px_22px_16px] p-5 shadow-card hover:-translate-y-0.5 transition flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="font-display text-sm text-cocoasoft">
              Meu Saldo Livre Projetado
            </span>
            <span className="w-9 h-9 bg-white border-2 border-cocoa rounded-xl flex items-center justify-center text-lg shadow-[0_0_0_2px_#FFFFFF]">
              🐷
            </span>
          </div>

          <div>
            <div
              className={`font-display text-2xl sm:text-3xl font-semibold tracking-tight ${
                projectedBalance < 0 ? 'text-red-700' : 'text-cocoa'
              }`}
            >
              {formatBRL(projectedBalance)}
            </div>
            <p className="text-xs font-bold text-cocoasoft mt-0.5">
              Saldo hoje: {formatBRL(currentBalance)}
              {pendingFixed > 0
                ? ` • Minha cota nos fixos: -${formatBRL(pendingFixed)}`
                : ''}
            </p>
          </div>

          <div className="flex items-center justify-between text-xs font-bold text-cocoasoft pt-1 border-t border-cocoa/15">
            <span>
              🐷 Guardado em metas: {formatBRL(Math.max(0, savedInGoalsMonth))}
            </span>
            {personalSummary && (
              <span>{personalSummary.savingsRatePercent}% livre</span>
            )}
          </div>
        </article>

        {/* CARD 2: MINHAS ENTRADAS & SAÍDAS EM DINHEIRO */}
        <article className="flex-none w-[86%] md:w-auto snap-start bg-pastelpinklight border-2 border-cocoa rounded-[22px_16px_22px_16px] p-5 shadow-card hover:-translate-y-0.5 transition flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="font-display text-sm text-cocoasoft">
              Minhas Entradas &amp; Saídas
            </span>
            <span className="w-9 h-9 bg-white border-2 border-cocoa rounded-xl flex items-center justify-center text-lg shadow-[0_0_0_2px_#FFFFFF]">
              💌
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-white border-[1.5px] border-cocoa rounded-xl px-2.5 py-1.5">
              <small className="block text-[11px] font-bold text-cocoasoft">
                Entradas
              </small>
              <strong className="font-display text-sm sm:text-base text-green-700">
                {formatBRL(totalIn)}
              </strong>
            </div>
            <div className="bg-white border-[1.5px] border-cocoa rounded-xl px-2.5 py-1.5">
              <small className="block text-[11px] font-bold text-cocoasoft">
                Saídas (Dinheiro)
              </small>
              <strong className="font-display text-sm sm:text-base text-red-700">
                {formatBRL(totalOut)}
              </strong>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs font-bold text-cocoasoft">
            {personalSummary && (
              <span>
                Pessoal: {formatBRL(personalSummary.myPersonalExpenseCents)} • Minha
                parte casal: {formatBRL(personalSummary.mySharedExpenseShareCents)}
              </span>
            )}
          </div>
        </article>

        {/* CARD 3: MINHA META MENSAL + COFRINHO */}
        <article className="flex-none w-[86%] md:w-auto snap-start bg-pastelyellowlight border-2 border-cocoa rounded-[22px_16px_22px_16px] p-5 shadow-card hover:-translate-y-0.5 transition flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <span className="font-display text-sm text-cocoasoft">
              Minha Meta Mensal
            </span>
            <button
              type="button"
              onClick={onOpenGoalsTab}
              title="Abrir Metas & Cofrinhos"
              className="w-9 h-9 bg-white border-2 border-cocoa rounded-xl flex items-center justify-center text-lg shadow-[0_0_0_2px_#FFFFFF] hover:scale-105 transition"
            >
              ⭐
            </button>
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <div className="font-display text-xl sm:text-2xl font-semibold text-cocoa">
              {formatBRL(monthlyGoalCents)}/mês
            </div>
            <span className="font-display text-xs bg-white border border-cocoa rounded-full px-2 py-0.5">
              {goalPct}%
            </span>
          </div>

          <div className="w-full h-3.5 bg-white border-2 border-cocoa rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${goalPct}%`,
                background: 'linear-gradient(90deg, #B2DFDB, #F8BBD0)',
              }}
            />
          </div>

          <div className="flex items-center justify-between text-xs font-bold text-cocoasoft">
            {pinnedGoalSummary ? (
              <button
                type="button"
                onClick={onOpenGoalsTab}
                className="underline hover:text-cocoa truncate"
              >
                {pinnedGoalSummary.goal.emoji} {pinnedGoalSummary.goal.name}:{' '}
                {pinnedGoalSummary.progressPercent}% →
              </button>
            ) : (
              <span>Meta individual privada</span>
            )}
          </div>
        </article>
      </section>

      {/* CARTEIRAS DE VALES FLEXÍVEIS SEPARADOS DO DINHEIRO (EX: CARTÃO FLASH - BLOCO 7) */}
      {benefitBalances.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {benefitBalances.map((bb) => {
            const fillPct = Math.min(100, Math.max(0, bb.usedPercent));
            return (
              <div
                key={bb.benefit.id}
                className="bg-white border-2 border-cocoa rounded-2xl px-4 py-3 shadow-card flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm text-cocoa flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-pastelpeach border border-cocoa text-xs">
                      {bb.benefit.emoji || '⚡'} {bb.benefit.name}
                    </span>
                    <span className="text-[11px] text-cocoasoft font-body font-bold">
                      (Separado do salário)
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={onOpenOnboarding}
                    title="Editar saldo ou recarga do vale"
                    className="text-[11px] font-bold text-cocoasoft hover:text-cocoa underline"
                  >
                    editar
                  </button>
                </div>

                <div className="flex items-baseline justify-between">
                  <strong
                    className={`font-display text-xl ${
                      bb.remainingCents < 0 ? 'text-red-700' : 'text-cocoa'
                    }`}
                  >
                    {formatBRL(bb.remainingCents)}
                  </strong>
                  <span className="text-[11px] font-bold text-cocoasoft">
                    Gasto {formatBRL(bb.spentMonthCents)} de{' '}
                    {formatBRL(bb.totalAvailableCents)}
                  </span>
                </div>

                <div className="w-full h-2 bg-paper border border-cocoa rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${fillPct}%`,
                      background:
                        bb.remainingCents < 0
                          ? '#F28B82'
                          : bb.benefit.color || '#FFD8BE',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
