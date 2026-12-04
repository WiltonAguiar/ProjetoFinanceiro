'use client';

// PÁGINA PRINCIPAL: COMPOSIÇÃO LIMPA E MODULAR DOS WIDGETS
import { useFinanceDashboard } from '@/hooks/useFinanceDashboard';
import { AppHeader } from '@/components/layout/AppHeader';
import { FloatingActionButton } from '@/components/layout/FloatingActionButton';
import { ScrapbookBackground } from '@/components/layout/ScrapbookBackground';
import { SetupGuideView } from '@/components/layout/SetupGuideView';
import { ViewTabs } from '@/components/layout/ViewTabs';
import { AnalyticsPanel } from '@/components/dashboard/AnalyticsPanel';
import { BudgetMetersCard } from '@/components/dashboard/BudgetMetersCard';
import { CardsByPersonView } from '@/components/dashboard/CardsByPersonView';
import { CoupleSettlementCard } from '@/components/dashboard/CoupleSettlementCard';
import { GoalsView } from '@/components/dashboard/GoalsView';
import { KpiCarousel } from '@/components/dashboard/KpiCarousel';
import { RecurringBillsCard } from '@/components/dashboard/RecurringBillsCard';
import { SmartAdvisorCard } from '@/components/dashboard/SmartAdvisorCard';
import { SmartCommandBar } from '@/components/dashboard/SmartCommandBar';
import { TransactionList } from '@/components/dashboard/TransactionList';
import { DashboardModals } from '@/components/modals/DashboardModals';
import { Toast } from '@/components/ui/Toast';

export default function HomePage() {
  const ctrl = useFinanceDashboard();

  if (!ctrl.supabaseReady) {
    return (
      <>
        <ScrapbookBackground />
        <SetupGuideView />
      </>
    );
  }

  if (ctrl.loadError && !ctrl.profile) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <ScrapbookBackground />
        <Toast toast={ctrl.toast} />
        <div className="relative z-10 max-w-md w-full bg-white border-2 border-cocoa rounded-3xl p-6 shadow-card flex flex-col gap-3 text-center">
          <div className="text-3xl">😿</div>
          <h2 className="font-display text-lg text-cocoa">Ops, algo travou ao abrir seu diário</h2>
          <p className="text-xs font-semibold text-cocoasoft bg-pastelpinklight border border-cocoa rounded-xl p-3">
            {ctrl.loadError}
          </p>
          <div className="flex gap-2 justify-center">
            <button type="button" onClick={() => void ctrl.reloadWorkspace()} className="btn-sticker bg-pastelmint px-4 py-2 text-sm">
              🔄 Tentar novamente
            </button>
            <button type="button" onClick={() => void ctrl.handleSignOut()} className="btn-sticker bg-white px-4 py-2 text-sm">
              🔑 Ir para Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (ctrl.loading || !ctrl.profile) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <ScrapbookBackground />
        <Toast toast={ctrl.toast} />
        <div className="relative z-10 bg-white border-2 border-cocoa rounded-3xl px-7 py-6 shadow-card font-display text-lg text-cocoa flex items-center gap-3">
          <span className="text-2xl animate-bounce">🐾</span> Carregando diário financeiro...
        </div>
      </div>
    );
  }

  const monthlyGoalCents =
    ctrl.viewScope === 'PERSONAL'
      ? ctrl.profile.monthly_goal_cents
      : ctrl.household?.shared_monthly_goal_cents ?? 150000;
  const projectedFreeCents =
    ctrl.viewScope === 'PERSONAL'
      ? ctrl.personalSummary?.projectedFreeBalanceCents ?? 0
      : ctrl.sharedSummary.netSharedBalanceCents - ctrl.sharedSummary.pendingSharedFixedExpenseCents;

  return (
    <>
      <ScrapbookBackground />
      <Toast toast={ctrl.toast} />

      <main className="relative z-10 w-full max-w-6xl mx-auto px-3.5 py-4 md:px-6 md:py-6 flex flex-col gap-5">
        <AppHeader
          profile={ctrl.profile}
          household={ctrl.household}
          people={ctrl.people}
          selectedMonth={ctrl.selectedMonth}
          selectableMonths={ctrl.selectableMonths}
          onChangeMonth={ctrl.setSelectedMonth}
          onOpenSettings={() => ctrl.setActiveModal('SETTINGS')}
          onSignOut={() => void ctrl.handleSignOut()}
        />

        {!ctrl.profile.onboarding_completed && ctrl.onboardingDismissed && (
          <div className="bg-pastelyellow border-2 border-cocoa rounded-2xl px-4 py-2.5 shadow-card flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold">
            <span>📒 Configure seu salário, vales (ex: Flash) e fixos iniciais em 1 minuto!</span>
            <button
              type="button"
              onClick={() => ctrl.setActiveModal('ONBOARDING')}
              className="btn-sticker bg-white px-3.5 py-1 text-xs"
            >
              🚀 Concluir planejamento
            </button>
          </div>
        )}

        <ViewTabs activeView={ctrl.activeView} onChangeView={ctrl.setActiveView} />

        <SmartCommandBar
          activeView={ctrl.activeView}
          selectedMonth={ctrl.selectedMonth}
          favoriteCard={ctrl.favoriteCard}
          cards={ctrl.cards}
          categories={ctrl.categories}
          people={ctrl.people}
          benefits={ctrl.userBenefits}
          myPersonId={ctrl.myPerson?.id ?? null}
          onOpenSettings={() => ctrl.setActiveModal('SETTINGS')}
          onOpenQuickCategory={(scope, onCreated) => ctrl.openQuickCategoryCreator(scope, onCreated)}
          onOpenQuickPerson={(onCreated) => ctrl.openQuickPersonCreator(onCreated)}
          onManualCreateTransaction={ctrl.handleCreateTransaction}
          onCommandCompleted={ctrl.reloadWorkspace}
          onToast={ctrl.showToast}
        />

        {ctrl.activeView === 'CARDS_PEOPLE' ? (
          <CardsByPersonView
            selectedMonth={ctrl.selectedMonth}
            cards={ctrl.cards}
            people={ctrl.people}
            byCard={ctrl.invoices.byCard}
            byPerson={ctrl.invoices.byPerson}
            onSettleSplits={ctrl.handleSettleSplits}
            onOpenCardModal={() => ctrl.setActiveModal('CARD')}
            onOpenPersonModal={() => ctrl.setActiveModal('PERSON')}
            onDeleteCard={ctrl.handleDeleteCard}
            onDeletePerson={ctrl.handleDeletePerson}
            onToast={ctrl.showToast}
          />
        ) : ctrl.activeView === 'GOALS' ? (
          <GoalsView
            goalSummaries={ctrl.goalSummaries}
            capacities={ctrl.goalCapacities}
            onOpenNewGoal={() => { ctrl.setEditingGoal(null); ctrl.setActiveModal('GOAL'); }}
            onEditGoal={(g) => { ctrl.setEditingGoal(g); ctrl.setActiveModal('GOAL'); }}
            onDeleteGoal={ctrl.handleDeleteGoal}
            onOpenContribution={(goal, defaultType) => {
              ctrl.setContributionGoal({ goal, defaultType });
              ctrl.setActiveModal('GOAL_CONTRIBUTION');
            }}
          />
        ) : (
          <>
            <KpiCarousel
              viewScope={ctrl.viewScope}
              personalSummary={ctrl.personalSummary}
              sharedSummary={ctrl.sharedSummary}
              benefitBalances={ctrl.benefitBalances}
              monthlyGoalCents={monthlyGoalCents}
              pinnedGoalSummary={ctrl.pinnedGoalSummary}
              onOpenGoalsTab={() => ctrl.setActiveView('GOALS')}
              onOpenOnboarding={() => ctrl.setActiveModal('ONBOARDING')}
            />
            <RecurringBillsCard
              viewScope={ctrl.viewScope}
              checklist={ctrl.recurringChecklist}
              people={ctrl.people}
              cards={ctrl.cards}
              onConfirmItem={ctrl.handleConfirmRecurring}
              onEditItem={(item) => { ctrl.setEditingRecurring(item); ctrl.setActiveModal('RECURRING'); }}
              onDeleteItem={ctrl.handleDeleteRecurring}
              onDeleteStandaloneInstallment={(tx) => ctrl.handleDeleteTransaction(tx, true)}
              onOpenNewRecurring={() => { ctrl.setEditingRecurring(null); ctrl.setActiveModal('RECURRING'); }}
            />
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 flex flex-col gap-4">
                <SmartAdvisorCard
                  advisorMetrics={ctrl.advisorMetrics}
                  projectedFreeBalanceCents={projectedFreeCents}
                  monthlyGoalCents={monthlyGoalCents}
                  futureInvoices={ctrl.futureInvoices6Months}
                  aiCache={ctrl.aiAdvisorCache}
                  aiLoading={ctrl.advisorLoading}
                  onRequestAIAdvisor={ctrl.handleRequestAIAdvisor}
                />
                <CoupleSettlementCard
                  settlement={ctrl.settlementSummary}
                  onOpenCardsTab={() => ctrl.setActiveView('CARDS_PEOPLE')}
                  onOpenPersonModal={() => ctrl.setActiveModal('PERSON')}
                  onOpenCardModal={() => ctrl.setActiveModal('CARD')}
                  onOpenImportModal={() => ctrl.setActiveModal('IMPORT')}
                />
              </div>
              <div className="lg:col-span-5">
                <BudgetMetersCard
                  items={ctrl.categoryBreakdown}
                  onSelectCategoryFilter={ctrl.setCategoryFilterId}
                  onOpenNewCategory={() => ctrl.openQuickCategoryCreator(ctrl.viewScope)}
                  onOpenCategoryManager={() => ctrl.setActiveModal('CATEGORY_MANAGER')}
                />
              </div>
            </section>
            <AnalyticsPanel
              categoryBreakdown={ctrl.categoryBreakdown}
              evolution6Months={ctrl.evolution6Months}
              futureInvoices={ctrl.futureInvoices6Months}
              activeCategoryFilterId={ctrl.categoryFilterId}
              onToggleCategoryFilter={ctrl.setCategoryFilterId}
            />
            <TransactionList
              viewScope={ctrl.viewScope}
              transactions={ctrl.monthTransactions}
              categories={ctrl.categories}
              cards={ctrl.cards}
              people={ctrl.people}
              benefits={ctrl.userBenefits}
              myUserId={ctrl.profile.user_id}
              myPersonId={ctrl.myPerson?.id ?? null}
              activeCategoryFilterId={ctrl.categoryFilterId}
              onChangeCategoryFilter={ctrl.setCategoryFilterId}
              onQuickChangeCategory={ctrl.handleQuickCategoryChange}
              onDeleteTransaction={ctrl.handleDeleteTransaction}
              onOpenNewTxModal={() => ctrl.setActiveModal('TRANSACTION')}
            />
          </>
        )}
      </main>
      <FloatingActionButton onClick={() => ctrl.setActiveModal('TRANSACTION')} />
      <DashboardModals ctrl={ctrl} />
    </>
  );
}
