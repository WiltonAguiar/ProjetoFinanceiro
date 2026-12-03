'use client';

// ============================================================================
// PAINEL CENTRAL DE GESTÃO DE CATEGORIAS (PESSOAIS E DO CASAL)
// Lista, cria, edita e exclui com segurança!
// ============================================================================

import { formatBRL } from '@/lib/domain/money';
import type { Category, ScopeType } from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface CategoryManagerModalProps {
  open: boolean;
  categories: Category[];
  onClose: () => void;
  onOpenCreate: (scope: ScopeType) => void;
  onOpenEdit: (category: Category) => void;
  onDelete: (category: Category) => Promise<void>;
}

export function CategoryManagerModal({
  open,
  categories,
  onClose,
  onOpenCreate,
  onOpenEdit,
  onDelete,
}: CategoryManagerModalProps) {
  const personalCats = categories.filter((c) => c.scope === 'PERSONAL');
  const sharedCats = categories.filter((c) => c.scope === 'SHARED');

  const renderSection = (
    title: string,
    subtitle: string,
    scope: ScopeType,
    list: Category[]
  ) => (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="font-display text-sm sm:text-base text-cocoa">{title}</h4>
          <p className="text-[11px] font-semibold text-cocoasoft">{subtitle}</p>
        </div>
        <StickerButton
          variant={scope === 'PERSONAL' ? 'pink' : 'mint'}
          size="sm"
          onClick={() => onOpenCreate(scope)}
          className="!px-3 !py-1 !min-h-[34px] !text-xs"
        >
          ＋ Nova
        </StickerButton>
      </div>

      {list.length === 0 ? (
        <div className="bg-paper border border-dashed border-cocoa rounded-2xl p-3 text-xs font-semibold text-cocoasoft text-center">
          Nenhuma categoria cadastrada nesta seção.
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {list.map((cat) => (
            <div
              key={cat.id}
              className="bg-cardwarm border-[1.5px] border-cocoa rounded-2xl p-3 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-10 h-10 rounded-2xl border-2 border-cocoa flex items-center justify-center text-lg shrink-0"
                  style={{ background: cat.color }}
                >
                  {cat.emoji}
                </span>
                <div className="min-w-0">
                  <div className="font-display text-sm text-cocoa truncate">
                    {cat.name}
                  </div>
                  <div className="text-[11px] font-bold text-cocoasoft flex flex-wrap gap-1.5">
                    <span>
                      {cat.monthly_limit_cents > 0
                        ? `Teto: ${formatBRL(cat.monthly_limit_cents)}/mês`
                        : 'Sem teto mensal'}
                    </span>
                    {cat.keywords && cat.keywords.length > 0 && (
                      <span className="truncate max-w-[200px]">
                        • Tags: {cat.keywords.slice(0, 4).join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenEdit(cat)}
                  className="text-xs font-bold bg-paper border border-cocoa rounded-xl px-2.5 py-1 text-cocoa hover:bg-pastelyellow transition"
                >
                  ✏️ Editar
                </button>
                <button
                  type="button"
                  onClick={() => void onDelete(cat)}
                  className="text-xs font-bold text-cocoamuted hover:text-red-700 px-2 py-1"
                  title="Excluir categoria"
                >
                  🗑️
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <ModalSheet
      open={open}
      title="🏷️ Gerenciar Categorias"
      onClose={onClose}
      maxWidthClass="max-w-xl"
    >
      <div className="flex flex-col gap-5">
        {renderSection(
          '👤 Minhas Categorias (Pessoais)',
          'Privadas: apenas você vê e usa nos seus lançamentos individuais',
          'PERSONAL',
          personalCats
        )}

        <hr className="border-dashed border-cocoa/25" />

        {renderSection(
          '💑 Categorias do Casal (Compartilhadas)',
          'Visíveis para ambos nas contas e gráficos compartilhados',
          'SHARED',
          sharedCats
        )}
      </div>
    </ModalSheet>
  );
}
