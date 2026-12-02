'use client';

// ============================================================================
// MODAL DE IMPORTAÇÃO DE EXTRATO (.OFX / .CSV) COM DEDUPLICAÇÃO FITID/HASH
// ============================================================================

import React, { useState } from 'react';
import { splitCents } from '@/lib/domain/money';
import { parseStatementFile } from '@/lib/domain/parsers';
import { matchCategoryByRules } from '@/lib/domain/rules';
import type {
  Category,
  CreateTransactionInput,
  Person,
  ScopeType,
} from '@/types/finance';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { StickerButton } from '@/components/ui/StickerButton';

interface ImportStatementModalProps {
  open: boolean;
  defaultScope: ScopeType;
  householdId: string;
  userId: string;
  categories: Category[];
  people: Person[];
  onClose: () => void;
  onImport: (items: CreateTransactionInput[]) => Promise<void>;
  onToast: (msg: string, isWarn?: boolean) => void;
}

export function ImportStatementModal({
  open,
  defaultScope,
  householdId,
  userId,
  categories,
  people,
  onClose,
  onImport,
  onToast,
}: ImportStatementModalProps) {
  const [scope, setScope] = useState<ScopeType>(defaultScope);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const handleImportClick = async () => {
    if (!file) {
      onToast('📄 Selecione um arquivo .OFX ou .CSV primeiro!', true);
      return;
    }

    setBusy(true);
    try {
      const content = await file.text();
      const parsed = parseStatementFile(file.name, content);

      if (parsed.length === 0) {
        onToast('⚠️ Nenhuma movimentação válida encontrada no arquivo.', true);
        return;
      }

      const internalPeople = people.filter((p) => !p.is_external);

      const payloads: CreateTransactionInput[] = parsed.map((p) => {
        const matchedCat = matchCategoryByRules({
          description: p.description,
          type: p.type,
          scope,
          categories,
        });

        const splits =
          scope === 'SHARED' && internalPeople.length > 0
            ? splitCents(
                p.amount_cents,
                'EQUAL',
                internalPeople.map((per) => ({ person_id: per.id }))
              )
            : [];

        return {
          household_id: householdId,
          owner_id: userId,
          scope,
          paid_by_user_id: userId,
          split_type: scope === 'SHARED' ? 'EQUAL' : 'SINGLE_PERSON',
          date: p.date,
          type: p.type,
          category_id: matchedCat?.id ?? null,
          description: p.description,
          amount_cents: p.amount_cents,
          payment_method: p.source === 'IMPORT_OFX' ? 'Extrato OFX' : 'Extrato CSV',
          source: p.source,
          dedup_hash: p.dedup_hash,
          splits,
        };
      });

      await onImport(payloads);
      setFile(null);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalSheet
      open={open}
      title="📄 Importar Extrato Bancário"
      onClose={onClose}
    >
      <div className="flex flex-col gap-3.5">
        <p className="text-xs sm:text-sm font-semibold text-cocoasoft">
          Envie um arquivo <strong>.OFX</strong> ou <strong>.CSV</strong> (
          <code>data,descricao,valor</code>). A trava inteligente de{' '}
          <strong>FITID / Hash</strong> bloqueia automaticamente lançamentos
          repetidos e já classifica pelas palavras-chave das suas categorias!
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setScope('PERSONAL')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[42px] ${
              scope === 'PERSONAL' ? 'bg-pastelpink' : 'bg-paper text-cocoasoft'
            }`}
          >
            👤 Conta Pessoal (Privada)
          </button>
          <button
            type="button"
            onClick={() => setScope('SHARED')}
            className={`font-display text-xs border-2 border-cocoa rounded-2xl min-h-[42px] ${
              scope === 'SHARED' ? 'bg-pastelmint' : 'bg-paper text-cocoasoft'
            }`}
          >
            💑 Conta Conjunta (50/50)
          </button>
        </div>

        <input
          type="file"
          accept=".ofx,.csv,.txt"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="bg-paper border-2 border-cocoa rounded-2xl px-3 py-2.5 text-sm font-semibold"
        />

        <StickerButton
          variant="blue"
          size="lg"
          disabled={busy || !file}
          onClick={() => void handleImportClick()}
        >
          {busy ? '⏳ Importando...' : '🔍 Ler e Importar sem Duplicar'}
        </StickerButton>
      </div>
    </ModalSheet>
  );
}
