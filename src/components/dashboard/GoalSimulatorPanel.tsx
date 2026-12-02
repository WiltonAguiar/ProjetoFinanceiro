'use client';

// ============================================================================
// SIMULADOR INTERATIVO DE PROJEÇÃO ATÉ O PRAZO + SUGESTÃO POR PERFIL
// Exibe quanto cada perfil pode guardar (Conservador/Equilibrado/Focado) sem
// vazar salário, permite ajustar sliders + rendimento e plota curva Recharts!
// ============================================================================

import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { APP_CONFIG } from '@/config/app.config';
import {
  computeSuggestedContributionsByProfile,
  simulateGoalProjection,
  type GoalComputedSummary,
} from '@/lib/domain/goals';
import { centsToReais, formatBRL, formatCompactBRL, toCents } from '@/lib/domain/money';
import type { ComfortProfile, MemberGoalCapacity } from '@/types/finance';

interface GoalSimulatorPanelProps {
  goalSummary: GoalComputedSummary;
  capacities: MemberGoalCapacity[];
}

export function GoalSimulatorPanel({
  goalSummary,
  capacities,
}: GoalSimulatorPanelProps) {
  const [comfort, setComfort] = useState<ComfortProfile>('BALANCED');
  const [annualYield, setAnnualYield] = useState<number>(10.5);
  const [customContributionsCents, setCustomContributionsCents] = useState<
    Record<string, number>
  >({});

  const suggestedData = useMemo(
    () => computeSuggestedContributionsByProfile(capacities, comfort),
    [capacities, comfort]
  );

  // Pré-preenche os sliders sempre que o perfil de conforto mudar
  useEffect(() => {
    if (suggestedData.members.length > 0) {
      const next: Record<string, number> = {};
      for (const m of suggestedData.members) {
        next[m.user_id] = m.suggested_monthly_cents;
      }
      setCustomContributionsCents(next);
    } else {
      setCustomContributionsCents({
        solo: goalSummary.requiredMonthlyCents ?? 50000,
      });
    }
  }, [suggestedData, goalSummary.requiredMonthlyCents]);

  const totalSimulatedMonthlyCents = Object.values(
    customContributionsCents
  ).reduce((a, b) => a + b, 0);

  const simulation = useMemo(
    () =>
      simulateGoalProjection({
        currentAccumulatedCents: goalSummary.accumulatedCents,
        targetCents: goalSummary.goal.target_cents,
        targetDateISO: goalSummary.goal.target_date,
        monthlyContributionCents: totalSimulatedMonthlyCents,
        annualYieldPercent: annualYield,
      }),
    [
      goalSummary.accumulatedCents,
      goalSummary.goal.target_cents,
      goalSummary.goal.target_date,
      totalSimulatedMonthlyCents,
      annualYield,
    ]
  );

  const chartData = simulation.points.map((pt) => ({
    label: pt.label,
    Projetado: centsToReais(pt.projectedCents),
    Aportado: centsToReais(pt.principalCents),
  }));

  const targetReais = centsToReais(goalSummary.goal.target_cents);

  return (
    <div className="bg-paper border-2 border-cocoa rounded-2xl p-4 flex flex-col gap-4 mt-2">
      {/* 1. Sugestão automática por perfil com privacidade */}
      <div className="bg-white border-[1.5px] border-cocoa rounded-2xl p-3.5 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-display text-sm text-cocoa">
            💡 Capacidade Mensal Sugerida (Privacidade Protegida 🔒)
          </span>

          <div className="inline-flex bg-paper border border-cocoa rounded-full p-0.5 gap-1">
            {(
              ['CONSERVATIVE', 'BALANCED', 'FOCUSED'] as ComfortProfile[]
            ).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setComfort(mode)}
                className={`font-display text-[11px] px-2.5 py-1 rounded-full transition ${
                  comfort === mode
                    ? 'bg-pastelyellow border border-cocoa text-cocoa'
                    : 'text-cocoasoft'
                }`}
              >
                {APP_CONFIG.comfortProfiles[mode].label}
              </button>
            ))}
          </div>
        </div>

        {suggestedData.members.length > 0 ? (
          <p className="text-xs font-semibold text-cocoa">
            Sugestão baseada na situação atual:{' '}
            {suggestedData.members.map((m, idx) => (
              <span key={m.user_id}>
                {idx > 0 ? ' • ' : ''}
                <strong>
                  {m.display_name} ~{formatBRL(m.suggested_monthly_cents)}/mês
                </strong>
              </span>
            ))}{' '}
            <span className="text-cocoasoft">
              (Total sugerido:{' '}
              {formatBRL(suggestedData.totalSuggestedMonthlyCents)}/mês)
            </span>
          </p>
        ) : (
          <p className="text-xs font-semibold text-cocoasoft">
            Cadastre seus ganhos/gastos fixos ou transações para ativar o cálculo
            automático de sobra mensal por perfil!
          </p>
        )}
      </div>

      {/* 2. Sliders interativos por pessoa + Rendimento */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {(suggestedData.members.length > 0
          ? suggestedData.members
          : [
              {
                user_id: 'solo',
                display_name: 'Aporte Mensal Simulado',
                avatar_initial: '🐷',
                estimated_surplus_cents: 200000,
                suggested_monthly_cents:
                  goalSummary.requiredMonthlyCents ?? 50000,
              },
            ]
        ).map((member) => {
          const valCents = customContributionsCents[member.user_id] ?? 0;
          const maxSliderReais = Math.max(
            3000,
            Math.ceil(centsToReais(member.estimated_surplus_cents) * 1.5)
          );

          return (
            <div
              key={member.user_id}
              className="bg-white border-[1.5px] border-cocoa rounded-2xl p-3 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs sm:text-sm text-cocoa">
                  👤 {member.display_name} / mês
                </span>
                <div className="flex items-center gap-1">
                  <span className="text-xs font-bold text-cocoasoft">R$</span>
                  <input
                    type="number"
                    min="0"
                    step="25"
                    value={centsToReais(valCents)}
                    onChange={(e) =>
                      setCustomContributionsCents((prev) => ({
                        ...prev,
                        [member.user_id]: toCents(e.target.value),
                      }))
                    }
                    className="w-24 bg-paper border border-cocoa rounded-lg px-2 py-1 text-right font-display text-xs text-cocoa outline-none"
                  />
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={maxSliderReais}
                step={25}
                value={centsToReais(valCents)}
                onChange={(e) =>
                  setCustomContributionsCents((prev) => ({
                    ...prev,
                    [member.user_id]: toCents(e.target.value),
                  }))
                }
                className="w-full accent-cocoa cursor-pointer"
              />
            </div>
          );
        })}

        {/* Rendimento anual estimado */}
        <div className="bg-white border-[1.5px] border-cocoa rounded-2xl p-3 flex flex-col justify-between gap-2 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display text-xs sm:text-sm text-cocoa">
              📈 Rendimento Estimado do Cofrinho (% ao ano)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {APP_CONFIG.yieldPresets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setAnnualYield(preset.annualRatePercent)}
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-full border border-cocoa transition ${
                    annualYield === preset.annualRatePercent
                      ? 'bg-pastelmint text-cocoa'
                      : 'bg-paper text-cocoasoft'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Veredito em Tempo Real */}
      <div
        className={`border-2 border-cocoa rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 ${
          simulation.willReachTarget ? 'bg-pastelmintlight' : 'bg-pastelpinklight'
        }`}
      >
        <div className="space-y-1">
          <div className="font-display text-base sm:text-lg text-cocoa">
            🔮 Em {simulation.deadlineLabel} vocês teriam{' '}
            <span className="underline">
              {formatBRL(simulation.projectedAtDeadlineCents)}
            </span>
          </div>
          <p className="text-xs font-bold text-cocoasoft">
            Guardando {formatBRL(totalSimulatedMonthlyCents)}/mês por{' '}
            {simulation.horizonMonths} meses
            {simulation.totalYieldCents > 0
              ? ` (sendo +${formatBRL(simulation.totalYieldCents)} de rendimentos!)`
              : ''}
          </p>
        </div>

        <div className="text-xs font-display px-3.5 py-2 rounded-xl bg-white border-[1.5px] border-cocoa text-cocoa">
          {simulation.willReachTarget ? (
            <span>
              🎉 Supera a meta em{' '}
              {formatBRL(Math.abs(simulation.surplusOrDeficitCents))}!
            </span>
          ) : (
            <span>
              ⏳ Faltariam +{formatBRL(simulation.extraMonthlyNeededCents)}/mês
              {simulation.estimatedCompletionLabel
                ? ` (ou atingiriam em ${simulation.estimatedCompletionLabel})`
                : ''}
            </span>
          )}
        </div>
      </div>

      {/* 4. Gráfico Nativo de Projeção até a Data Limite */}
      <div className="bg-white border-[1.5px] border-cocoa rounded-2xl p-3.5">
        <div className="font-display text-xs text-cocoasoft mb-2">
          Curva de Acúmulo Mês a Mês vs. Linha da Meta (
          {formatBRL(goalSummary.goal.target_cents)})
        </div>
        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(74, 62, 61, 0.12)"
              />
              <XAxis
                dataKey="label"
                tick={{ fill: '#4A3E3D', fontSize: 10, fontWeight: 700 }}
                axisLine={{ stroke: '#4A3E3D' }}
              />
              <YAxis
                tickFormatter={(v) => formatCompactBRL(Math.round(Number(v) * 100))}
                tick={{ fill: '#4A3E3D', fontSize: 10, fontWeight: 700 }}
                axisLine={{ stroke: '#4A3E3D' }}
                width={64}
              />
              <Tooltip
                formatter={(val: number) =>
                  formatBRL(Math.round(Number(val) * 100))
                }
              />
              <ReferenceLine
                y={targetReais}
                stroke="#4A3E3D"
                strokeDasharray="6 4"
                strokeWidth={2}
                label={{
                  value: 'Meta',
                  position: 'insideTopRight',
                  fill: '#4A3E3D',
                  fontSize: 11,
                }}
              />
              <Area
                type="monotone"
                dataKey="Projetado"
                stroke="#4A3E3D"
                strokeWidth={2.5}
                fill="#B2DFDB"
                fillOpacity={0.75}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
