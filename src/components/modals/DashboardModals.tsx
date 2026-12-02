'use client';

// ============================================================================
// ORQUESTRADOR LIMPO DOS MODAIS DO DASHBOARD
// Mantém `src/app/page.tsx` enxuto e desacoplado (< 150 linhas)
// ============================================================================

import type { useFinanceDashboard } from '@/hooks/useFinanceDashboard';
import { CardModal } from './CardModal';
import { CategoryModal } from './CategoryModal';
import { GoalContributionModal } from './GoalContributionModal';
import { GoalModal } from './GoalModal';
import { ImportStatementModal } from './ImportStatementModal';
import { PersonModal } from './PersonModal';
import { RecurringModal } from './RecurringModal';
import { SettingsModal } from './SettingsModal';
import { TransactionModal } from './TransactionModal';

type DashboardController = ReturnType<typeof useFinanceDashboard>;

export function DashboardModals({ ctrl }: { ctrl: DashboardController }) {
  const close = () => {
    ctrl.setActiveModal(null);
    ctrl.setEditingGoal(null);
    ctrl.setContributionGoal(null);
  };

  return (
    <>
      <TransactionModal
        open={ctrl.activeModal === 'TRANSACTION'}
        defaultScope={ctrl.viewScope}
        favoriteCardId={ctrl.profile?.favorite_card_id ?? null}
        categories={ctrl.categories}
        cards={ctrl.cards}
        people={ctrl.people}
        onClose={close}
        onSave={ctrl.handleCreateTransaction}
      />

      <RecurringModal
        open={ctrl.activeModal === 'RECURRING'}
        defaultScope={ctrl.viewScope}
        categories={ctrl.categories}
        cards={ctrl.cards}
        onClose={close}
        onSave={ctrl.handleCreateRecurring}
      />

      <CardModal
        open={ctrl.activeModal === 'CARD'}
        onClose={close}
        onSave={ctrl.handleCreateCard}
      />

      <PersonModal
        open={ctrl.activeModal === 'PERSON'}
        onClose={close}
        onSave={ctrl.handleCreatePerson}
      />

      <CategoryModal
        open={ctrl.activeModal === 'CATEGORY'}
        defaultScope={ctrl.viewScope}
        onClose={close}
        onSave={ctrl.handleCreateCategory}
      />

      <GoalModal
        open={ctrl.activeModal === 'GOAL'}
        editingGoal={ctrl.editingGoal}
        onClose={close}
        onSave={ctrl.handleSaveGoal}
      />

      <GoalContributionModal
        open={ctrl.activeModal === 'GOAL_CONTRIBUTION'}
        target={ctrl.contributionGoal}
        onClose={close}
        onSave={ctrl.handleAddGoalContribution}
      />

      {ctrl.profile && ctrl.household && (
        <ImportStatementModal
          open={ctrl.activeModal === 'IMPORT'}
          defaultScope={ctrl.viewScope}
          householdId={ctrl.household.id}
          userId={ctrl.profile.user_id}
          categories={ctrl.categories}
          people={ctrl.people}
          onClose={close}
          onImport={ctrl.handleImportStatement}
          onToast={ctrl.showToast}
        />
      )}

      <SettingsModal
        open={ctrl.activeModal === 'SETTINGS'}
        profile={ctrl.profile}
        household={ctrl.household}
        cards={ctrl.cards}
        onClose={close}
        onSave={ctrl.handleSaveSettings}
        onJoinByInviteCode={ctrl.handleJoinHouseholdByCode}
        onToast={ctrl.showToast}
      />
    </>
  );
}
