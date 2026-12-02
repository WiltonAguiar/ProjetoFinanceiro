'use client';

// ============================================================================
// PAINEL ANALÍTICO 100% NATIVO EM RECHARTS (ZERO IFRAME / ZERO POWER BI)
// 4 Gráficos Interativos:
// 1. Gastos por Categoria (Barras clicáveis -> filtram lançamentos abaixo)
// 2. Distribuição do Mês (Rosca / Donut com %)
// 3. Evolução dos Últimos 6 Meses (Entradas vs Saídas)
// 4. Comprometimento de Faturas Futuras (Empilhado: Eu vs Parceiro vs Terceiros)
// ============================================================================

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { centsToReais, formatBRL, formatCompactBRL } from '@/lib/domain/money';
import type {
  CategorySpendItem,
  FutureInvoicePoint,
  MonthlyEvolutionPoint,
} from '@/types/finance';
import { PaperCard } from '@/components/ui/PaperCard';

interface AnalyticsPanelProps {
  categoryBreakdown: CategorySpendItem[];
  evolution6Months: MonthlyEvolutionPoint[];
  futureInvoices: FutureInvoicePoint[];
  activeCategoryFilterId: string;
  onToggleCategoryFilter: (categoryId: string) => void;
}

interface PaperTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  payload?: Record<string, unknown>;
}

function PaperChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: PaperTooltipPayloadItem[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="bg-white border-2 border-cocoa rounded-2xl px-3.5 py-2.5 shadow-card text-xs font-semibold text-cocoa">
      {label && <div className="font-display text-cocoa mb-1">{label}</div>}
      {payload.map((entry, idx) => {
        const valReais = Number(entry.value ?? 0);
        const pct = entry.payload?.percentOfTotal as number | undefined;
        return (
          <div key={idx} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full border border-cocoa inline-block"
                style={{ background: entry.color || '#F8BBD0' }}
              />
              {entry.name}:
            </span>
            <strong className="font-display">
              {formatBRL(Math.round(valReais * 100))}
              {typeof pct === 'number' && !label ? ` (${pct}%)` : ''}
            </strong>
          </div>
        );
      })}
    </div>
  );
}

export function AnalyticsPanel({
  categoryBreakdown,
  evolution6Months,
  futureInvoices,
  activeCategoryFilterId,
  onToggleCategoryFilter,
}: AnalyticsPanelProps) {
  const spentCategories = categoryBreakdown.filter((c) => c.spentCents > 0);

  const catChartData = spentCategories.map((c) => ({
    categoryId: c.categoryId,
    shortName: `${c.emoji} ${c.name}`,
    name: c.name,
    spentReais: centsToReais(c.spentCents),
    color: c.color,
    percentOfTotal: c.percentOfTotal,
  }));

  const evolutionChartData = evolution6Months.map((p) => ({
    label: p.label,
    Entradas: centsToReais(p.incomeCents),
    Saídas: centsToReais(p.expenseCents),
  }));

  const futureChartData = futureInvoices.map((f) => ({
    label: f.label,
    'Minha parte': centsToReais(f.myShareCents),
    'Parceiro(a)': centsToReais(f.partnerShareCents),
    Terceiros: centsToReais(f.externalShareCents),
  }));

  const activeFilterObj = categoryBreakdown.find(
    (c) => c.categoryId === activeCategoryFilterId
  );

  return (
    <PaperCard as="section" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg flex items-center gap-2 text-cocoa">
            📊 Painel Analítico Interativo
          </h2>
          <p className="text-xs font-semibold text-cocoasoft">
            Clique em qualquer barra de categoria para filtrar os lançamentos abaixo
          </p>
        </div>

        {activeFilterObj && (
          <button
            type="button"
            onClick={() => onToggleCategoryFilter('ALL')}
            className="inline-flex items-center gap-1.5 bg-pastelpink border-[1.5px] border-cocoa rounded-full px-3 py-1 font-display text-xs text-cocoa hover:opacity-90"
          >
            🔍 Filtrando: {activeFilterObj.emoji} {activeFilterObj.name} • ✕ Limpar
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* GRÁFICO 1: BARRAS POR CATEGORIA (CLICÁVEL) */}
        <div className="lg:col-span-7 bg-cardwarm border-[1.5px] border-cocoa/35 rounded-2xl p-3.5 flex flex-col">
          <h3 className="font-display text-sm text-cocoasoft mb-2">
            1. Gastos por Categoria no Mês (toque na barra para filtrar)
          </h3>
          <div className="h-[235px] w-full">
            {catChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs font-semibold text-cocoasoft">
                Sem despesas registradas neste mês ainda 🐾
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={catChartData}
                  margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(74, 62, 61, 0.12)"
                  />
                  <XAxis
                    dataKey="shortName"
                    tick={{ fill: '#4A3E3D', fontSize: 11, fontWeight: 700 }}
                    axisLine={{ stroke: '#4A3E3D' }}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompactBRL(Math.round(Number(v) * 100))}
                    tick={{ fill: '#4A3E3D', fontSize: 11, fontWeight: 700 }}
                    axisLine={{ stroke: '#4A3E3D' }}
                    width={64}
                  />
                  <Tooltip content={<PaperChartTooltip />} />
                  <Bar
                    dataKey="spentReais"
                    name="Gasto"
                    radius={[10, 10, 0, 0]}
                    stroke="#4A3E3D"
                    strokeWidth={2}
                    className="cursor-pointer"
                    onClick={(data) => {
                      const clickedId = (
                        data as unknown as { categoryId?: string }
                      )?.categoryId;
                      if (clickedId) {
                        onToggleCategoryFilter(
                          activeCategoryFilterId === clickedId ? 'ALL' : clickedId
                        );
                      }
                    }}
                  >
                    {catChartData.map((entry) => (
                      <Cell
                        key={entry.categoryId}
                        fill={entry.color}
                        fillOpacity={
                          activeCategoryFilterId === 'ALL' ||
                          activeCategoryFilterId === entry.categoryId
                            ? 1
                            : 0.35
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* GRÁFICO 2: DISTRIBUIÇÃO DO MÊS (ROSCA / DONUT) */}
        <div className="lg:col-span-5 bg-cardwarm border-[1.5px] border-cocoa/35 rounded-2xl p-3.5 flex flex-col">
          <h3 className="font-display text-sm text-cocoasoft mb-2">
            2. Distribuição do Mês (%)
          </h3>
          <div className="h-[235px] w-full">
            {catChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs font-semibold text-cocoasoft">
                Aguardando primeiros gastos do mês 🍩
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={catChartData}
                    dataKey="spentReais"
                    nameKey="shortName"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={2}
                    stroke="#4A3E3D"
                    strokeWidth={2}
                  >
                    {catChartData.map((entry) => (
                      <Cell key={entry.categoryId} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<PaperChartTooltip />} />
                  <Legend
                    wrapperStyle={{ fontSize: '11px', fontWeight: 700 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* GRÁFICO 3: EVOLUÇÃO DOS ÚLTIMOS 6 MESES */}
        <div className="lg:col-span-6 bg-cardwarm border-[1.5px] border-cocoa/35 rounded-2xl p-3.5 flex flex-col">
          <h3 className="font-display text-sm text-cocoasoft mb-2">
            3. Evolução Últimos 6 Meses (Entradas vs. Saídas)
          </h3>
          <div className="h-[225px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={evolutionChartData}
                margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(74, 62, 61, 0.12)"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#4A3E3D', fontSize: 11, fontWeight: 700 }}
                  axisLine={{ stroke: '#4A3E3D' }}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactBRL(Math.round(Number(v) * 100))}
                  tick={{ fill: '#4A3E3D', fontSize: 11, fontWeight: 700 }}
                  axisLine={{ stroke: '#4A3E3D' }}
                  width={64}
                />
                <Tooltip content={<PaperChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '11px', fontWeight: 700 }} />
                <Bar
                  dataKey="Entradas"
                  fill="#B2DFDB"
                  stroke="#4A3E3D"
                  strokeWidth={1.8}
                  radius={[8, 8, 0, 0]}
                />
                <Bar
                  dataKey="Saídas"
                  fill="#F8BBD0"
                  stroke="#4A3E3D"
                  strokeWidth={1.8}
                  radius={[8, 8, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* GRÁFICO 4: COMPROMETIMENTO DE FATURAS FUTURAS (PRÓXIMOS 6 MESES EMPILHADO) */}
        <div className="lg:col-span-6 bg-cardwarm border-[1.5px] border-cocoa/35 rounded-2xl p-3.5 flex flex-col">
          <h3 className="font-display text-sm text-cocoasoft mb-2">
            4. Comprometimento de Faturas Futuras (Próximos 6 Meses)
          </h3>
          <div className="h-[225px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={futureChartData}
                margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(74, 62, 61, 0.12)"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#4A3E3D', fontSize: 11, fontWeight: 700 }}
                  axisLine={{ stroke: '#4A3E3D' }}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactBRL(Math.round(Number(v) * 100))}
                  tick={{ fill: '#4A3E3D', fontSize: 11, fontWeight: 700 }}
                  axisLine={{ stroke: '#4A3E3D' }}
                  width={64}
                />
                <Tooltip content={<PaperChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '11px', fontWeight: 700 }} />
                <Bar
                  dataKey="Minha parte"
                  stackId="inv"
                  fill="#F8BBD0"
                  stroke="#4A3E3D"
                  strokeWidth={1.5}
                />
                <Bar
                  dataKey="Parceiro(a)"
                  stackId="inv"
                  fill="#B2DFDB"
                  stroke="#4A3E3D"
                  strokeWidth={1.5}
                />
                <Bar
                  dataKey="Terceiros"
                  stackId="inv"
                  fill="#FFF5BA"
                  stroke="#4A3E3D"
                  strokeWidth={1.5}
                  radius={[8, 8, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </PaperCard>
  );
}
