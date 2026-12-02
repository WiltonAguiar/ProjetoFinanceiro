'use client';

// ============================================================================
// ASSISTENTE HÍBRIDO DE SUGESTÕES DE GASTO (SMART ADVISOR CARD)
// Camada 1: Motor matemático instantâneo (Safe-to-spend diário + Simulador de compra)
// Camada 2: Consultor IA sob demanda com cache no Supabase
// ============================================================================

import { useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import {
  simulatePurchaseViability,
  type SmartAdvisorComputed,
} from '@/lib/domain/advisor';
import { formatBRL, toCents } from '@/lib/domain/money';
import type { FutureInvoicePoint, InsightsCachePayload } from '@/types/finance';
import { PaperCard } from '@/components/ui/PaperCard';
import { StickerButton } from '@/components/ui/StickerButton';

interface SmartAdvisorCardProps {
  advisorMetrics: SmartAdvisorComputed | null;
  projectedFreeBalanceCents: number;
  monthlyGoalCents: number;
  futureInvoices: FutureInvoicePoint[];
  aiCache: InsightsCachePayload | null;
  aiLoading: boolean;
  onRequestAIAdvisor: () => Promise<void>;
}

export function SmartAdvisorCard({
  advisorMetrics,
  projectedFreeBalanceCents,
  monthlyGoalCents,
  futureInvoices,
  aiCache,
  aiLoading,
  onRequestAIAdvisor,
}: SmartAdvisorCardProps) {
  const [showPurchaseSim, setShowPurchaseSim] = useState(false);
  const [simPriceStr, setSimPriceStr] = useState('300');
  const [simInstallments, setSimInstallments] = useState(3);

  if (!APP_CONFIG.features.enableSmartAdvisor || !advisorMetrics) {
    return null;
  }

  const simPriceCents = toCents(simPriceStr);
  const purchaseVerdict =
    showPurchaseSim && simPriceCents > 0
      ? simulatePurchaseViability({
          amountCents: simPriceCents,
          installments: simInstallments,
          projectedFreeBalanceCents,
          monthlyGoalCents,
          daysRemainingInMonth: advisorMetrics.daysRemainingInMonth,
          futureInvoices,
        })
      : null;

  return (
    <PaperCard className="flex flex-col justify-between gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg flex items-center gap-2 text-cocoa">
          🐱 Consultor Inteligente &amp; Ritmo Diário
        </h2>
        <span className="inline-flex items-center gap-1.5 bg-pastelmintlight text-cocoa border-[1.5px] border-cocoa rounded-full px-3 py-1 font-display text-xs">
          🛡️ Seguro hoje:{' '}
          <strong>{formatBRL(advisorMetrics.dailySafeToSpendCents)}/dia</strong>
        </span>
      </div>

      {/* Camada 1: Alertas instantâneos do motor matemático */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {advisorMetrics.alerts.map((alert) => (
          <div
            key={alert.id}
            className={`border-[1.5px] border-cocoa rounded-2xl p-3 text-xs font-semibold ${
              alert.severity === 'ALERT'
                ? 'bg-pastelpinklight'
                : alert.severity === 'WARN'
                ? 'bg-pastelyellowlight'
                : 'bg-paper'
            }`}
          >
            <div className="font-display text-sm text-cocoa mb-0.5">
              {alert.emoji} {alert.title}
            </div>
            <p className="text-cocoasoft leading-relaxed">{alert.description}</p>
          </div>
        ))}
      </div>

      {/* Simulador rápido "Posso comprar isso?" */}
      {showPurchaseSim && (
        <div className="bg-pastelbluelight/65 border-2 border-cocoa rounded-2xl p-3.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="font-display text-sm text-cocoa">
              🛍️ Simulador Rápido: &ldquo;Posso comprar isso?&rdquo;
            </span>
            <button
              type="button"
              onClick={() => setShowPurchaseSim(false)}
              className="text-xs font-bold text-cocoasoft hover:text-cocoa"
            >
              ✕ fechar
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-display text-cocoasoft">
                Valor total da compra (R$)
              </label>
              <input
                type="number"
                min="1"
                step="10"
                value={simPriceStr}
                onChange={(e) => setSimPriceStr(e.target.value)}
                className="bg-white border-[1.5px] border-cocoa rounded-xl px-3 py-1.5 text-sm font-bold outline-none"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-display text-cocoasoft">
                Parcelas no cartão
              </label>
              <select
                value={simInstallments}
                onChange={(e) => setSimInstallments(Number(e.target.value))}
                className="bg-white border-[1.5px] border-cocoa rounded-xl px-3 py-1.5 text-sm font-bold outline-none"
              >
                {[1, 2, 3, 4, 5, 6, 10, 12].map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? 'À vista (1x)' : `${n}x sem juros`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {purchaseVerdict && (
            <div
              className={`border-[1.5px] border-cocoa rounded-xl p-2.5 text-xs font-semibold ${
                purchaseVerdict.level === 'SAFE'
                  ? 'bg-pastelmintlight'
                  : purchaseVerdict.level === 'CAUTION'
                  ? 'bg-pastelyellowlight'
                  : 'bg-pastelpinklight'
              }`}
            >
              <div className="font-display text-sm mb-0.5">
                {purchaseVerdict.badgeText}
              </div>
              <p className="text-cocoa">{purchaseVerdict.explanation}</p>
            </div>
          )}
        </div>
      )}

      {/* Camada 2: Dicas sob demanda do Gemini (com cache) */}
      {aiCache && (
        <div className="bg-paper border-2 border-dashed border-cocoa rounded-2xl p-3.5 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-xs sm:text-sm text-cocoa">
              ✨ Conselhos Personalizados da IA
            </span>
            <span className="text-[11px] font-bold text-cocoamuted">
              Salvo em cache
            </span>
          </div>
          <p className="text-xs sm:text-sm font-semibold text-cocoa">
            {aiCache.summary}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 mt-1">
            {aiCache.tips.map((tip, idx) => (
              <div
                key={idx}
                className="bg-white border-[1.5px] border-cocoa rounded-xl p-2.5 text-xs"
              >
                <div className="font-display text-cocoa mb-0.5">
                  {tip.emoji} {tip.title}
                </div>
                <p className="text-cocoasoft font-semibold">{tip.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <StickerButton
          variant="blue"
          size="sm"
          onClick={() => setShowPurchaseSim((s) => !s)}
        >
          🛍️ Posso comprar isso?
        </StickerButton>

        <StickerButton
          variant="lavender"
          size="sm"
          disabled={aiLoading}
          onClick={() => void onRequestAIAdvisor()}
        >
          {aiLoading
            ? '✨ Gerando dicas...'
            : aiCache
            ? '🔄 Atualizar conselhos da IA'
            : '✨ Pedir conselhos da IA'}
        </StickerButton>
      </div>
    </PaperCard>
  );
}
