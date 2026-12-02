'use client';

// ============================================================================
// RESUMO DE ACERTO DO CASAL & TERCEIROS + ATALHOS RÁPIDOS DE GESTÃO
// ============================================================================

import { APP_CONFIG } from '@/config/app.config';
import { formatBRL } from '@/lib/domain/money';
import type { SettlementSummary } from '@/lib/domain/summary';
import { PaperCard } from '@/components/ui/PaperCard';
import { StickerButton } from '@/components/ui/StickerButton';

interface CoupleSettlementCardProps {
  settlement: SettlementSummary;
  onOpenCardsTab: () => void;
  onOpenPersonModal: () => void;
  onOpenCardModal: () => void;
  onOpenImportModal: () => void;
}

export function CoupleSettlementCard({
  settlement,
  onOpenCardsTab,
  onOpenPersonModal,
  onOpenCardModal,
  onOpenImportModal,
}: CoupleSettlementCardProps) {
  return (
    <PaperCard className="flex flex-col justify-between gap-3.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg flex items-center gap-2 text-cocoa">
          🤝 Acerto do Casal &amp; Terceiros
        </h2>
        <button
          type="button"
          onClick={onOpenCardsTab}
          className="text-xs font-display underline text-cocoasoft hover:text-cocoa"
        >
          Ver faturas →
        </button>
      </div>

      <div className="bg-pastelbluelight border-[1.5px] border-cocoa rounded-2xl p-3 text-sm font-semibold text-cocoa">
        <span className="font-display block text-xs text-cocoasoft mb-0.5">
          💑 Equilíbrio entre vocês
        </span>
        <strong>{settlement.coupleNetText}</strong>
      </div>

      {settlement.externalDebts.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="font-display text-xs text-cocoasoft">
            👨‍👩‍👧 Compras de outras pessoas nos cartões de vocês (não descontam do salário):
          </span>
          {settlement.externalDebts.map((ext) => (
            <div
              key={ext.person.id}
              className="flex items-center justify-between bg-cardwarm border-[1.5px] border-cocoa rounded-xl px-3 py-2 text-xs font-bold"
            >
              <span>
                {ext.person.emoji} {ext.person.name}
              </span>
              <span className="font-display text-cocoa">
                {ext.unsettledCents > 0
                  ? `Deve ${formatBRL(ext.unsettledCents)}`
                  : `Quitado (${formatBRL(ext.totalMonthCents)}) ✅`}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <StickerButton variant="peach" size="sm" onClick={onOpenPersonModal}>
          👤 + Pessoa (Mãe, Pai...)
        </StickerButton>
        <StickerButton variant="lavender" size="sm" onClick={onOpenCardModal}>
          💳 + Cartão
        </StickerButton>
        {APP_CONFIG.features.enableStatementImport && (
          <StickerButton variant="blue" size="sm" onClick={onOpenImportModal}>
            📄 Importar OFX/CSV
          </StickerButton>
        )}
      </div>
    </PaperCard>
  );
}
