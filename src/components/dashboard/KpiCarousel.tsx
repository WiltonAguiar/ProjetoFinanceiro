'use client';

// ============================================================================
// CARROSSEL DE KPIs (SNAP NO CELULAR / GRID 3 COLUNAS NO DESKTOP)
// Exibe Saldo Atual, Saldo Livre Projetado (descontando fixos), Entradas/Saídas
// e Meta Mensal + atalho da Meta Fixada (ex: Eurotrip 2028)
// ============================================================================

import { formatBRL } from '@/lib/domain/money';
import type { GoalComputedSummary } from '@/lib/domain/goals';
import type {
  PersonalFinancialSummary,
  SharedFinancialSummary,
} from '@/lib/domain/summary';
import type { ScopeType } from '@/types/finance';

interface KpiCarouselProps {
  viewScope: ScopeType;
  personalSummary: PersonalFinancialSummary | null;
  sharedSummary: SharedFinancialSummary;
  monthlyGoalCents: number;
  pinnedGoalSummary: GoalComputedSummary | null;
  onOpenGoalsTab: () => void;
}

export function KpiCarousel({
  viewScope,
  personalSummary,
  sharedSummary,
  monthlyGoalCents,
  pinnedGoalSummary,
  onOpenGoalsTab,
}: KpiCarouselProps) {
  const isPersonal = viewScope === 'PERSONAL';

  const currentBalance = isPersonal
    ? personalSummary?.currentBalanceCents ?? 0
    : sharedSummary.netSharedBalanceCents;

  const projectedBalance = isPersonal
    ? personalSummary?.projectedFreeBalanceCents ?? 0
    : sharedSummary.netSharedBalanceCents -
      sharedSummary.pendingSharedFixedExpenseCents;

  const pendingFixed = isPersonal
    ? personalSummary?.pendingFixedExpenseCents ?? 0
    : sharedSummary.pendingSharedFixedExpenseCents;

  const savedInGoalsMonth = isPersonal
    ? personalSummary?.netGoalSavedMonthCents ?? 0
    : sharedSummary.sharedGoalSavedMonthCents;

  const totalIn = isPersonal
    ? personalSummary?.totalIncomeCents ?? 0
    : sharedSummary.sharedIncomeCents;

  const totalOut = isPersonal
    ? personalSummary?.totalExpenseCents ?? 0
    : sharedSummary.coupleSharedExpenseCents;

  const txCount = isPersonal
    ? personalSummary?.txCount ?? 0
    : sharedSummary.txCount;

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
    <section
      aria-label="Resumo financeiro"
      className="flex md:grid md:grid-cols-3 gap-3.5 overflow-x-auto md:overflow-visible snap-x snap-mandatory pb-2 md:pb-0 no-scrollbar"
    >
      {/* CARD 1: SALDO ATUAL + SALDO LIVRE PROJETADO */}
      <article className="flex-none w-[86%] md:w-auto snap-start bg-pastelmintlight border-2 border-cocoa rounded-[22px_16px_22px_16px] p-5 shadow-card hover:-translate-y-0.5 hover:shadow-cardhover transition flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between">
          <span className="font-display text-sm text-cocoasoft">
            {isPersonal ? 'Meu Saldo Livre Projetado' : 'Saldo Compartilhado'}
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
            {pendingFixed > 0 ? ` • Fixos a vencer: -${formatBRL(pendingFixed)}` : ''}
          </p>
        </div>

        <div className="flex items-center justify-between text-xs font-bold text-cocoasoft pt-1 border-t border-cocoa/15">
          <span>
            🐷 Guardado no mês: {formatBRL(Math.max(0, savedInGoalsMonth))}
          </span>
          {isPersonal && personalSummary && (
            <span>{personalSummary.savingsRatePercent}% livre</span>
          )}
        </div>
      </article>

      {/* CARD 2: ENTRADAS & SAÍDAS (SEM DISTORÇÃO DE TERCEIROS) */}
      <article className="flex-none w-[86%] md:w-auto snap-start bg-pastelpinklight border-2 border-cocoa rounded-[22px_16px_22px_16px] p-5 shadow-card hover:-translate-y-0.5 hover:shadow-cardhover transition flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between">
          <span className="font-display text-sm text-cocoasoft">
            {isPersonal ? 'Minhas Entradas & Gastos' : 'Fluxo do Casal'}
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
              Saídas Reais
            </small>
            <strong className="font-display text-sm sm:text-base text-red-700">
              {formatBRL(totalOut)}
            </strong>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs font-bold text-cocoasoft">
          {isPersonal && personalSummary ? (
            <span>
              Pessoal: {formatBRL(personalSummary.myPersonalExpenseCents)} • Casal:{' '}
              {formatBRL(personalSummary.mySharedExpenseShareCents)}
            </span>
          ) : (
            <span>
              {txCount} lançamento(s)
              {sharedSummary.externalThirdPartyCents > 0
                ? ` • Terceiros: ${formatBRL(sharedSummary.externalThirdPartyCents)}`
                : ''}
            </span>
          )}
        </div>
      </article>

      {/* CARD 3: META MENSAL + DESTAQUE COFRINHO FIXADO (EUROTRIP 2028) */}
      <article className="flex-none w-[86%] md:w-auto snap-start bg-pastelyellowlight border-2 border-cocoa rounded-[22px_16px_22px_16px] p-5 shadow-card hover:-translate-y-0.5 hover:shadow-cardhover transition flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between">
          <span className="font-display text-sm text-cocoasoft">
            {pinnedGoalSummary
              ? `${pinnedGoalSummary.goal.emoji} ${pinnedGoalSummary.goal.name}`
              : 'Meta de Economia'}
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
          <>
            <div className="font-display text-2xl font-semibold text-cocoa">
              {goalPct}% da meta mensal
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
              <span>Objetivo: {formatBRL(monthlyGoalCents)}/mês</span>
              <span>{goalPct >= 80 ? 'Ótimo 💚' : 'Em progresso 💛'}</span>
            </div>
          </>
        )}
      </article>
    </section>
  );
}
