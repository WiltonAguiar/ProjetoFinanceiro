'use client';

// ============================================================================
// ABA [ 💳 CARTÕES & PESSOAS ]
// Alterna entre Agrupar por Cartão e Agrupar por Pessoa (incluindo Mãe, Pai...)
// Permite marcar cota como paga e copiar resumo formatado para WhatsApp!
// ============================================================================

import { useState } from 'react';
import { formatBRL } from '@/lib/domain/money';
import { formatWhatsAppInvoiceText } from '@/lib/domain/summary';
import type {
  CardInvoiceSummary,
  CreditCard,
  Person,
  PersonInvoiceSummary,
} from '@/types/finance';
import { PaperCard } from '@/components/ui/PaperCard';
import { StickerButton } from '@/components/ui/StickerButton';

interface CardsByPersonViewProps {
  selectedMonth: string;
  cards: CreditCard[];
  people: Person[];
  byCard: CardInvoiceSummary[];
  byPerson: PersonInvoiceSummary[];
  onSettleSplits: (splitIds: string[], settled: boolean) => Promise<void>;
  onOpenCardModal: () => void;
  onOpenPersonModal: () => void;
  onDeleteCard: (cardId: string) => Promise<void>;
  onDeletePerson: (personId: string) => Promise<void>;
  onToast: (msg: string, isWarn?: boolean) => void;
}

export function CardsByPersonView({
  selectedMonth,
  cards,
  people,
  byCard,
  byPerson,
  onSettleSplits,
  onOpenCardModal,
  onOpenPersonModal,
  onDeleteCard,
  onDeletePerson,
  onToast,
}: CardsByPersonViewProps) {
  const [groupMode, setGroupMode] = useState<'BY_CARD' | 'BY_PERSON'>('BY_CARD');
  const [selectedCardId, setSelectedCardId] = useState<string>('ALL');
  const [selectedPersonId, setSelectedPersonId] = useState<string>('ALL');

  const copySummaryToClipboard = async (text: string, personName: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`📋 Resumo de ${personName} copiado! Só colar no WhatsApp.`);
    } catch {
      onToast('⚠️ Não foi possível copiar automaticamente.', true);
    }
  };

  const visibleCards =
    selectedCardId === 'ALL'
      ? byCard
      : byCard.filter((c) => c.card.id === selectedCardId);

  const visiblePeople =
    selectedPersonId === 'ALL'
      ? byPerson
      : byPerson.filter((p) => p.person.id === selectedPersonId);

  return (
    <div className="flex flex-col gap-4">
      {/* Barra superior de modo e cadastros */}
      <PaperCard className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-paper border-2 border-cocoa rounded-full p-1 gap-1">
          <button
            type="button"
            onClick={() => setGroupMode('BY_CARD')}
            className={`font-display text-xs sm:text-sm px-4 py-1.5 rounded-full transition ${
              groupMode === 'BY_CARD'
                ? 'bg-pastellavender border-[1.5px] border-cocoa text-cocoa'
                : 'text-cocoasoft'
            }`}
          >
            💳 Agrupar por Cartão
          </button>
          <button
            type="button"
            onClick={() => setGroupMode('BY_PERSON')}
            className={`font-display text-xs sm:text-sm px-4 py-1.5 rounded-full transition ${
              groupMode === 'BY_PERSON'
                ? 'bg-pastelpeach border-[1.5px] border-cocoa text-cocoa'
                : 'text-cocoasoft'
            }`}
          >
            👥 Agrupar por Pessoa
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <StickerButton variant="lavender" size="sm" onClick={onOpenCardModal}>
            ＋ Novo Cartão
          </StickerButton>
          <StickerButton variant="peach" size="sm" onClick={onOpenPersonModal}>
            ＋ Nova Pessoa (Mãe, Pai...)
          </StickerButton>
        </div>
      </PaperCard>

      {groupMode === 'BY_CARD' ? (
        <>
          {/* Seletor de cartões */}
          <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCardId('ALL')}
              className={`font-display text-xs border-2 border-cocoa rounded-full px-3.5 py-2 whitespace-nowrap ${
                selectedCardId === 'ALL' ? 'bg-pastelyellow' : 'bg-white'
              }`}
            >
              ✨ Todos os Cartões ({cards.length})
            </button>
            {cards.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCardId(c.id)}
                className={`font-display text-xs border-2 border-cocoa rounded-full px-3.5 py-2 whitespace-nowrap ${
                  selectedCardId === c.id ? 'bg-pastellavender' : 'bg-white'
                }`}
              >
                💳 {c.name} (Fecha dia {c.closing_day})
              </button>
            ))}
          </div>

          {visibleCards.map((cardSummary) => (
            <PaperCard key={cardSummary.card.id} className="flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b-2 border-dashed border-cocoa/20">
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-10 h-10 rounded-2xl border-2 border-cocoa flex items-center justify-center text-lg"
                    style={{ background: cardSummary.card.color }}
                  >
                    💳
                  </span>
                  <div>
                    <h3 className="font-display text-lg text-cocoa">
                      Cartão {cardSummary.card.name}
                    </h3>
                    <p className="text-xs font-bold text-cocoasoft">
                      Fecha dia {cardSummary.card.closing_day} • Vence dia{' '}
                      {cardSummary.card.due_day} • Limite{' '}
                      {formatBRL(cardSummary.card.limit_cents)}
                    </p>
                  </div>
                </div>

                <div className="text-right flex items-center gap-3">
                  <div>
                    <span className="block text-[11px] font-bold text-cocoasoft">
                      Total da Fatura no Mês
                    </span>
                    <strong className="font-display text-xl text-cocoa">
                      {formatBRL(cardSummary.totalInvoiceCents)}
                    </strong>
                  </div>
                  {cards.length > 1 && (
                    <button
                      type="button"
                      title="Excluir cartão"
                      onClick={() => void onDeleteCard(cardSummary.card.id)}
                      className="text-xs font-bold text-cocoamuted hover:text-red-700 px-2 py-1"
                    >
                      🗑️
                    </button>
                  )}
                </div>
              </div>

              {cardSummary.byPerson.length === 0 ? (
                <p className="text-xs font-semibold text-cocoasoft py-3 text-center">
                  Nenhuma compra lançada para esta fatura de {selectedMonth}.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {cardSummary.byPerson.map((pg) => {
                    const splitIds = pg.items
                      .map((i) => i.splitId)
                      .filter((id): id is string => Boolean(id));

                    const whatsappText = formatWhatsAppInvoiceText({
                      personName: pg.person.name,
                      personEmoji: pg.person.emoji,
                      cardName: cardSummary.card.name,
                      dueDay: cardSummary.card.due_day,
                      selectedMonth,
                      items: pg.items,
                      totalCents: pg.totalCents,
                      unsettledCents: pg.unsettledCents,
                    });

                    return (
                      <div
                        key={pg.person.id}
                        className="bg-cardwarm border-2 border-cocoa rounded-2xl p-3.5 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-9 h-9 rounded-full border-2 border-cocoa flex items-center justify-center text-base"
                              style={{ background: pg.person.color }}
                            >
                              {pg.person.emoji}
                            </span>
                            <div>
                              <strong className="font-display text-sm sm:text-base text-cocoa block leading-tight">
                                {pg.person.name}
                                {pg.person.is_external ? ' (Terceiro)' : ''}
                              </strong>
                              <span className="text-[11px] font-bold text-cocoasoft">
                                {pg.items.length} item(ns) nesta fatura
                              </span>
                            </div>
                          </div>

                          <div className="text-right">
                            <strong className="font-display text-base sm:text-lg text-cocoa block">
                              {formatBRL(pg.totalCents)}
                            </strong>
                            <span
                              className={`text-[11px] font-bold ${
                                pg.allSettled ? 'text-green-700' : 'text-cocoasoft'
                              }`}
                            >
                              {pg.allSettled
                                ? '✅ Tudo pago'
                                : `Aberto: ${formatBRL(pg.unsettledCents)}`}
                            </span>
                          </div>
                        </div>

                        <details className="bg-white border-[1.5px] border-cocoa/40 rounded-xl p-2.5 text-xs">
                          <summary className="font-display cursor-pointer text-cocoa select-none">
                            Ver itens detalhados ({pg.items.length})
                          </summary>
                          <div className="flex flex-col gap-1.5 mt-2 pt-2 border-t border-cocoa/15">
                            {pg.items.map((it) => (
                              <div
                                key={`${it.transactionId}-${it.personId}`}
                                className="flex items-center justify-between gap-2 font-semibold"
                              >
                                <span className="truncate">
                                  {it.description}
                                  {it.installmentLabel
                                    ? ` (${it.installmentLabel})`
                                    : ''}
                                </span>
                                <span className="shrink-0 font-display">
                                  {formatBRL(it.shareCents)}{' '}
                                  {it.isSettled ? '✅' : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        </details>

                        <div className="flex flex-wrap gap-2">
                          {splitIds.length > 0 && (
                            <StickerButton
                              variant={pg.allSettled ? 'white' : 'mint'}
                              size="sm"
                              onClick={() =>
                                void onSettleSplits(splitIds, !pg.allSettled)
                              }
                              className="flex-1 !text-xs !py-1.5 !min-h-[36px]"
                            >
                              {pg.allSettled
                                ? '↩️ Reabrir'
                                : '✅ Marcar tudo pago'}
                            </StickerButton>
                          )}

                          <StickerButton
                            variant="yellow"
                            size="sm"
                            onClick={() =>
                              void copySummaryToClipboard(
                                whatsappText,
                                pg.person.name
                              )
                            }
                            className="flex-1 !text-xs !py-1.5 !min-h-[36px]"
                          >
                            📋 Copiar resumo
                          </StickerButton>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </PaperCard>
          ))}
        </>
      ) : (
        <>
          {/* Seletor de Pessoas */}
          <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedPersonId('ALL')}
              className={`font-display text-xs border-2 border-cocoa rounded-full px-3.5 py-2 whitespace-nowrap ${
                selectedPersonId === 'ALL' ? 'bg-pastelyellow' : 'bg-white'
              }`}
            >
              ✨ Todas as Pessoas ({people.length})
            </button>
            {people.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPersonId(p.id)}
                className={`font-display text-xs border-2 border-cocoa rounded-full px-3.5 py-2 whitespace-nowrap ${
                  selectedPersonId === p.id ? 'bg-pastelpeach' : 'bg-white'
                }`}
              >
                {p.emoji} {p.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visiblePeople.map((ps) => (
              <PaperCard key={ps.person.id} className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-cocoa/20">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-10 h-10 rounded-full border-2 border-cocoa flex items-center justify-center text-lg"
                      style={{ background: ps.person.color }}
                    >
                      {ps.person.emoji}
                    </span>
                    <div>
                      <h3 className="font-display text-lg text-cocoa">
                        {ps.person.name}
                      </h3>
                      <span className="text-xs font-bold text-cocoasoft">
                        {ps.person.is_external
                          ? 'Terceiro sem login (não afeta seu salário)'
                          : 'Membro do casal'}
                      </span>
                    </div>
                  </div>

                  <div className="text-right flex items-center gap-2">
                    <div>
                      <strong className="font-display text-lg text-cocoa block">
                        {formatBRL(ps.totalCents)}
                      </strong>
                      <span className="text-[11px] font-bold text-cocoasoft">
                        Pendente: {formatBRL(ps.unsettledCents)}
                      </span>
                    </div>
                    {ps.person.is_external && (
                      <button
                        type="button"
                        title="Remover pessoa externa"
                        onClick={() => void onDeletePerson(ps.person.id)}
                        className="text-xs text-cocoamuted hover:text-red-700 px-1.5"
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                </div>

                {ps.byCard.length === 0 ? (
                  <p className="text-xs font-semibold text-cocoasoft py-2">
                    Nenhum gasto em cartão neste mês.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {ps.byCard.map((cg) => (
                      <div
                        key={cg.card.id}
                        className="bg-cardwarm border-[1.5px] border-cocoa rounded-xl p-3 flex flex-col gap-1.5"
                      >
                        <div className="flex justify-between font-display text-sm text-cocoa">
                          <span>💳 {cg.card.name}</span>
                          <span>{formatBRL(cg.totalCents)}</span>
                        </div>
                        {cg.items.map((it) => (
                          <div
                            key={`${it.transactionId}-${it.personId}`}
                            className="flex justify-between text-xs font-semibold text-cocoasoft"
                          >
                            <span className="truncate">
                              • {it.description}
                              {it.installmentLabel
                                ? ` (${it.installmentLabel})`
                                : ''}
                            </span>
                            <span>
                              {formatBRL(it.shareCents)}{' '}
                              {it.isSettled ? '✅' : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </PaperCard>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
