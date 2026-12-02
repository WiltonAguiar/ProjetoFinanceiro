'use client';

// ============================================================================
// BARRAS DE LIMITE POR CATEGORIA (ORÇAMENTO DO MÊS)
// ============================================================================

import { formatBRL } from '@/lib/domain/money';
import type { CategorySpendItem } from '@/types/finance';
import { PaperCard } from '@/components/ui/PaperCard';
import { StickerButton } from '@/components/ui/StickerButton';

interface BudgetMetersCardProps {
  items: CategorySpendItem[];
  onSelectCategoryFilter: (categoryId: string) => void;
  onOpenCategoryModal: () => void;
}

export function BudgetMetersCard({
  items,
  onSelectCategoryFilter,
  onOpenCategoryModal,
}: BudgetMetersCardProps) {
  const meteredItems = items.filter((i) => i.limitCents > 0);

  return (
    <PaperCard className="flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg flex items-center gap-2 text-cocoa">
          🎯 Limites das Categorias
        </h2>
        <StickerButton
          variant="yellow"
          size="sm"
          onClick={onOpenCategoryModal}
          className="!px-3 !py-1 !min-h-[34px] !text-xs"
        >
          ＋ Categoria
        </StickerButton>
      </div>

      {meteredItems.length === 0 ? (
        <p className="text-xs font-semibold text-cocoasoft py-4 text-center">
          Nenhuma categoria com teto mensal configurada neste escopo ainda.
        </p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {meteredItems.map((cat) => {
            const fillWidth = Math.min(100, Math.max(0, cat.percentOfLimit));
            const barColor =
              cat.percentOfLimit >= 100
                ? '#F28B82'
                : cat.percentOfLimit >= 80
                ? '#FFD54F'
                : cat.color;

            return (
              <button
                key={cat.categoryId}
                type="button"
                onClick={() => onSelectCategoryFilter(cat.categoryId)}
                title="Clique para filtrar os lançamentos desta categoria"
                className="flex flex-col gap-1 text-left hover:opacity-90 transition"
              >
                <div className="flex justify-between text-xs font-bold text-cocoa">
                  <span className="truncate">
                    {cat.emoji} {cat.name}
                  </span>
                  <span className="shrink-0">
                    {formatBRL(cat.spentCents)} / {formatBRL(cat.limitCents)} (
                    {cat.percentOfLimit}%)
                  </span>
                </div>
                <div className="w-full h-2.5 bg-paper border-[1.5px] border-cocoa rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${fillWidth}%`, background: barColor }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </PaperCard>
  );
}
