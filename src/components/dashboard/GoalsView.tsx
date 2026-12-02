'use client';

// ============================================================================
// ABA [ 🐷 METAS & COFRINHOS ] (EUROTRIP 2028 E DEMAIS METAS)
// ============================================================================

import { useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import type { GoalComputedSummary } from '@/lib/domain/goals';
import { formatBRL } from '@/lib/domain/money';
import type {
  ContributionType,
  MemberGoalCapacity,
  SavingsGoal,
} from '@/types/finance';
import { PaperCard } from '@/components/ui/PaperCard';
import { StickerButton } from '@/components/ui/StickerButton';
import { GoalSimulatorPanel } from './GoalSimulatorPanel';

interface GoalsViewProps {
  goalSummaries: GoalComputedSummary[];
  capacities: MemberGoalCapacity[];
  onOpenNewGoal: () => void;
  onEditGoal: (goal: SavingsGoal) => void;
  onDeleteGoal: (goalId: string) => Promise<void>;
  onOpenContribution: (goal: SavingsGoal, type: ContributionType) => void;
}

export function GoalsView({
  goalSummaries,
  capacities,
  onOpenNewGoal,
  onEditGoal,
  onDeleteGoal,
  onOpenContribution,
}: GoalsViewProps) {
  const [openSimulatorGoalId, setOpenSimulatorGoalId] = useState<string | null>(
    () => goalSummaries[0]?.goal.id ?? null
  );

  return (
    <div className="flex flex-col gap-4">
      <PaperCard className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-cocoa flex items-center gap-2">
            🐷 Metas &amp; Cofrinhos Inteligentes
          </h2>
          <p className="text-xs font-semibold text-cocoasoft">
            Aportes saem do Saldo Livre, mas nunca distorcem seus gráficos de despesas!
          </p>
        </div>

        <StickerButton variant="yellow" onClick={onOpenNewGoal}>
          ＋ Novo Cofrinho
        </StickerButton>
      </PaperCard>

      {goalSummaries.length === 0 ? (
        <PaperCard className="text-center py-8 text-sm font-semibold text-cocoasoft">
          Nenhum cofrinho criado ainda. Clique em &ldquo;＋ Novo Cofrinho&rdquo; para
          planejar sua próxima viagem ou reserva!
        </PaperCard>
      ) : (
        goalSummaries.map((gs) => {
          const isSimOpen = openSimulatorGoalId === gs.goal.id;

          return (
            <PaperCard key={gs.goal.id} className="flex flex-col gap-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-12 h-12 rounded-2xl border-2 border-cocoa flex items-center justify-center text-2xl shrink-0"
                    style={{ background: gs.goal.color }}
                  >
                    {gs.goal.emoji}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-display text-lg sm:text-xl text-cocoa">
                        {gs.goal.name}
                      </h3>
                      <span className="text-[11px] font-display px-2.5 py-0.5 rounded-full border border-cocoa bg-paper">
                        {gs.goal.scope === 'SHARED' ? '💑 Meta do Casal' : '👤 Pessoal'}
                      </span>
                      {gs.goal.is_pinned && (
                        <span className="text-[11px] font-display px-2 py-0.5 rounded-full border border-cocoa bg-pastelyellow">
                          ⭐ Fixada na Home
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-cocoasoft mt-0.5">
                      {gs.targetMonthLabel
                        ? `Prazo: ${gs.targetMonthLabel} (${gs.monthsRemaining} meses restantes)`
                        : 'Sem data limite fixa'}
                      {gs.requiredMonthlyCents !== null && gs.remainingCents > 0
                        ? ` • Ritmo ideal: ${formatBRL(gs.requiredMonthlyCents)}/mês`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onEditGoal(gs.goal)}
                    className="text-xs font-bold text-cocoasoft hover:text-cocoa px-2 py-1 rounded-lg bg-paper border border-cocoa"
                  >
                    ✏️ Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteGoal(gs.goal.id)}
                    className="text-xs font-bold text-cocoamuted hover:text-red-700 px-2 py-1"
                  >
                    🗑️
                  </button>
                </div>
              </div>

              {/* Barra de progresso principal */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between">
                  <strong className="font-display text-xl sm:text-2xl text-cocoa">
                    {formatBRL(gs.accumulatedCents)}{' '}
                    <span className="text-xs sm:text-sm font-body font-bold text-cocoasoft">
                      de {formatBRL(gs.goal.target_cents)}
                    </span>
                  </strong>
                  <span className="font-display text-sm text-cocoa">
                    {gs.progressPercent}%
                  </span>
                </div>

                <div className="w-full h-4 bg-paper border-2 border-cocoa rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${gs.progressPercent}%`,
                      background: gs.goal.color,
                    }}
                  />
                </div>
              </div>

              {/* Placar de aportes por pessoa */}
              {gs.leaderboard.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {gs.leaderboard.map((lb) => (
                    <div
                      key={lb.user_id}
                      className="inline-flex items-center gap-2 bg-cardwarm border-[1.5px] border-cocoa rounded-full px-3 py-1 text-xs font-bold"
                    >
                      <span>{lb.emoji}</span>
                      <span>{lb.name}:</span>
                      <strong className="font-display text-cocoa">
                        {formatBRL(lb.netCents)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}

              {/* Ações rápidas */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <StickerButton
                  variant="mint"
                  size="sm"
                  onClick={() => onOpenContribution(gs.goal, 'DEPOSIT')}
                >
                  ＋ Guardar
                </StickerButton>
                <StickerButton
                  variant="pink"
                  size="sm"
                  onClick={() => onOpenContribution(gs.goal, 'WITHDRAWAL')}
                >
                  － Resgatar
                </StickerButton>

                {APP_CONFIG.features.enableGoalSimulator && (
                  <StickerButton
                    variant="lavender"
                    size="sm"
                    onClick={() =>
                      setOpenSimulatorGoalId(isSimOpen ? null : gs.goal.id)
                    }
                  >
                    {isSimOpen ? '🔼 Ocultar Simulador' : '🔮 Simular até o prazo'}
                  </StickerButton>
                )}
              </div>

              {APP_CONFIG.features.enableGoalSimulator && isSimOpen && (
                <GoalSimulatorPanel
                  goalSummary={gs}
                  capacities={
                    gs.goal.scope === 'SHARED'
                      ? capacities
                      : capacities.slice(0, 1)
                  }
                />
              )}
            </PaperCard>
          );
        })
      )}
    </div>
  );
}
