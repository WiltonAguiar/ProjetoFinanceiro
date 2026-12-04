'use client';

// ============================================================================
// ORQUESTRADOR LIMPO DOS MODAIS DO DASHBOARD + SUB-MODAIS EMPILHADOS
// ============================================================================

import type { useFinanceDashboard } from '@/hooks/useFinanceDashboard';
import { CardModal } from './CardModal';
import { CategoryManagerModal } from './CategoryManagerModal';
import { CategoryModal } from './CategoryModal';
import { GoalContributionModal } from './GoalContributionModal';
import { GoalModal } from './GoalModal';
import { ImportStatementModal } from './ImportStatementModal';
import { OnboardingWizardModal } from './OnboardingWizardModal';
import { PersonModal } from './PersonModal';
import { RecurringModal } from './RecurringModal';
import { SettingsModal } from './SettingsModal';
import { TransactionModal } from './TransactionModal';

type DashboardController = ReturnType<typeof useFinanceDashboard>;

export function DashboardModals({ ctrl }: { ctrl: DashboardController }) {
  const close = () => {
    ctrl.setActiveModal(null);
    ctrl.setEditingGoal(null);
    ctrl.setEditingRecurring(null);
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
        benefits={ctrl.userBenefits}
        onOpenQuickCategory={(scope, onCreated) =>
          ctrl.openQuickCategoryCreator(scope, onCreated)
        }
        onClose={close}
        onSave={(input) => ctrl.handleCreateTransaction(input)}
      />

      {ctrl.profile && (
        <RecurringModal
          open={ctrl.activeModal === 'RECURRING'}
          defaultScope={ctrl.viewScope}
          selectedMonth={ctrl.selectedMonth}
          editingItem={ctrl.editingRecurring}
          categories={ctrl.categories}
          cards={ctrl.cards}
          people={ctrl.people}
          currentUserId={ctrl.profile.user_id}
          myPersonId={ctrl.myPerson?.id ?? null}
          benefits={ctrl.userBenefits}
          onOpenQuickCategory={(scope, onCreated) =>
            ctrl.openQuickCategoryCreator(scope, onCreated)
          }
          onClose={close}
          onSave={ctrl.handleSaveRecurring}
        />
      )}

      <CardModal
        open={ctrl.activeModal === 'CARD'}
        onClose={close}
        onSave={async (input) => {
          await ctrl.handleCreateCard(input);
        }}
      />

      {/* Modal de Pessoa principal ou empilhado a partir da SmartCommandBar */}
      <PersonModal
        open={ctrl.activeModal === 'PERSON' || Boolean(ctrl.quickPersonPrompt)}
        onClose={() => {
          if (ctrl.quickPersonPrompt) ctrl.setQuickPersonPrompt(null);
          else close();
        }}
        onSave={ctrl.handleCreatePerson}
        onSaved={ctrl.quickPersonPrompt?.onCreated}
      />

      {/* Painel Central de Gestão de Categorias */}
      <CategoryManagerModal
        open={ctrl.activeModal === 'CATEGORY_MANAGER'}
        categories={ctrl.categories}
        onClose={close}
        onOpenCreate={(scope) => ctrl.openQuickCategoryCreator(scope)}
        onOpenEdit={(cat) =>
          ctrl.openQuickCategoryCreator(cat.scope, undefined, cat)
        }
        onDelete={ctrl.handleDeleteCategory}
      />

      {/* Modal de Criar/Editar Categoria empilhado (nunca perde o formulário aberto!) */}
      <CategoryModal
        open={Boolean(ctrl.quickCategoryPrompt)}
        defaultScope={ctrl.quickCategoryPrompt?.defaultScope ?? ctrl.viewScope}
        editingCategory={ctrl.quickCategoryPrompt?.editingCategory}
        onClose={() => ctrl.setQuickCategoryPrompt(null)}
        onSave={ctrl.handleSaveCategory}
        onSaved={ctrl.quickCategoryPrompt?.onCreated}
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
        onOpenOnboarding={() => ctrl.setActiveModal('ONBOARDING')}
        onOpenCategoryManager={() => ctrl.setActiveModal('CATEGORY_MANAGER')}
        onSave={ctrl.handleSaveSettings}
        onJoinByInviteCode={ctrl.handleJoinHouseholdByCode}
        onToast={ctrl.showToast}
      />

      {ctrl.profile && (
        <OnboardingWizardModal
          open={ctrl.activeModal === 'ONBOARDING'}
          profile={ctrl.profile}
          cards={ctrl.cards}
          categories={ctrl.categories}
          people={ctrl.people}
          existingRecurring={ctrl.recurringItems}
          myPersonId={ctrl.myPerson?.id ?? null}
          onSkip={ctrl.handleSkipOnboarding}
          onCreateCard={ctrl.handleCreateCard}
          onOpenQuickCategory={(scope, onCreated) =>
            ctrl.openQuickCategoryCreator(scope, onCreated)
          }
          onSaveOnboarding={ctrl.handleSaveOnboarding}
        />
      )}
    </>
  );
}
