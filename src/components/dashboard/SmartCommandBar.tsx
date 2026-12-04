'use client';

// ============================================================================
// BARRA HÍBRIDA DE COMANDOS E LANÇAMENTOS RÁPIDOS (`SmartCommandBar.tsx`)
// Dois modos integrados:
// 1. `✨ IA (Texto / Voz)`: infere tudo ou respeita `manualOverrides` das 3 caixas!
// 2. `✍️ Manual Rápido`: salva direto no Supabase (0 tokens IA, instantâneo)!
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import { getTodayISO } from '@/lib/domain/billing';
import { formatBRL, splitCents, toCents } from '@/lib/domain/money';
import type {
  BenefitWalletItem,
  Category,
  CreateTransactionInput,
  CreditCard,
  DashboardViewTab,
  ManualCommandOverrides,
  Person,
  ScopeType,
  SmartCommandResponse,
  SplitType,
} from '@/types/finance';
import { StickerButton } from '@/components/ui/StickerButton';

interface SmartCommandBarProps {
  activeView: DashboardViewTab;
  selectedMonth: string;
  favoriteCard: CreditCard | null;
  cards: CreditCard[];
  categories: Category[];
  people: Person[];
  benefits: BenefitWalletItem[];
  myPersonId: string | null;
  onOpenSettings: () => void;
  onOpenQuickCategory: (
    scope: ScopeType,
    onCreated: (cat: Category) => void
  ) => void;
  onOpenQuickPerson: (onCreated: (person: Person) => void) => void;
  onManualCreateTransaction: (
    input: Omit<CreateTransactionInput, 'household_id' | 'owner_id' | 'paid_by_user_id'>,
    customToastMsg?: string
  ) => Promise<void>;
  onCommandCompleted: () => Promise<void>;
  onToast: (msg: string, isWarn?: boolean) => void;
}

function detectSupportedAudioMime(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return 'audio/webm';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function SmartCommandBar({
  activeView,
  selectedMonth,
  favoriteCard,
  cards,
  categories,
  people,
  benefits,
  myPersonId,
  onOpenSettings,
  onOpenQuickCategory,
  onOpenQuickPerson,
  onManualCreateTransaction,
  onCommandCompleted,
  onToast,
}: SmartCommandBarProps) {
  const [barMode, setBarMode] = useState<'AI' | 'MANUAL'>('AI');
  const [keepLocked, setKeepLocked] = useState(false);

  // Estado modo IA
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [aiResponse, setAiResponse] = useState<SmartCommandResponse | null>(null);

  // Estado modo Manual Rápido
  const [manualType, setManualType] = useState<'DESPESA' | 'RECEITA'>('DESPESA');
  const [manualAmountStr, setManualAmountStr] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [manualInstallments, setManualInstallments] = useState(1);

  // Estado das 3 Caixas Manuais Compartilhadas pelos 2 Modos
  // paymentChoice: 'AUTO' | 'card:<id>' | 'method:Pix' | 'method:Débito' | 'method:Dinheiro' | 'benefit:<name>'
  const [paymentChoice, setPaymentChoice] = useState<string>('AUTO');
  // categoryChoice: 'AUTO' | '<categoryId>'
  const [categoryChoice, setCategoryChoice] = useState<string>('AUTO');
  // personChoice: 'AUTO' | 'ME_PERSONAL' | 'COUPLE_EQUAL' | 'person:<id>' | 'MULTI_CUSTOM'
  const [personChoice, setPersonChoice] = useState<string>('AUTO');
  const [multiPersonIds, setMultiPersonIds] = useState<string[]>([]);
  const [multiExactStr, setMultiExactStr] = useState<Record<string, string>>({});

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  // Quando entra no modo Manual Rápido, pré-seleciona opções reais caso estejam em AUTO
  useEffect(() => {
    if (barMode === 'MANUAL') {
      if (paymentChoice === 'AUTO') {
        setPaymentChoice(
          favoriteCard ? `card:${favoriteCard.id}` : 'method:Pix'
        );
      }
      if (personChoice === 'AUTO') {
        setPersonChoice(
          activeView === 'PERSONAL' ? 'ME_PERSONAL' : 'COUPLE_EQUAL'
        );
      }
      if (categoryChoice === 'AUTO' && categories.length > 0) {
        const targetScope: ScopeType =
          activeView === 'PERSONAL' ? 'PERSONAL' : 'SHARED';
        const firstScoped =
          categories.find((c) => c.scope === targetScope) ?? categories[0];
        if (firstScoped) setCategoryChoice(firstScoped.id);
      }
    }
  }, [barMode, favoriteCard, activeView, categories, paymentChoice, personChoice, categoryChoice]);

  const resetSelectionsAfterSubmit = () => {
    if (keepLocked) return;
    if (barMode === 'AI') {
      setPaymentChoice('AUTO');
      setCategoryChoice('AUTO');
      setPersonChoice('AUTO');
      setMultiPersonIds([]);
      setMultiExactStr({});
    }
  };

  const buildManualOverrides = (): ManualCommandOverrides => {
    const overrides: ManualCommandOverrides = {};

    if (paymentChoice.startsWith('card:')) {
      overrides.cardId = paymentChoice.slice(5);
      overrides.paymentMethod = 'Crédito';
    } else if (paymentChoice.startsWith('method:')) {
      overrides.cardId = null;
      overrides.paymentMethod = paymentChoice.slice(7);
    } else if (paymentChoice.startsWith('benefit:')) {
      overrides.cardId = null;
      overrides.paymentMethod = paymentChoice.slice(8);
    }

    if (categoryChoice !== 'AUTO') {
      overrides.categoryId = categoryChoice;
    }

    if (personChoice === 'ME_PERSONAL') {
      overrides.scope = 'PERSONAL';
      overrides.splitMode = 'SINGLE_PERSON';
    } else if (personChoice === 'COUPLE_EQUAL') {
      overrides.scope = 'SHARED';
      overrides.splitMode = 'EQUAL';
      overrides.personIds = people
        .filter((p) => !p.is_external)
        .map((p) => p.id);
    } else if (personChoice.startsWith('person:')) {
      const pid = personChoice.slice(7);
      overrides.scope = 'SHARED';
      overrides.splitMode = 'SINGLE_PERSON';
      overrides.personIds = [pid];
    } else if (personChoice === 'MULTI_CUSTOM' && multiPersonIds.length > 0) {
      overrides.scope = 'SHARED';
      const hasAnyExact = multiPersonIds.some(
        (id) => toCents(multiExactStr[id] ?? '0') > 0
      );
      overrides.splitMode = hasAnyExact ? 'EXACT' : 'EQUAL';
      overrides.personIds = multiPersonIds;
      if (hasAnyExact) {
        const exactMap: Record<string, number> = {};
        for (const id of multiPersonIds) {
          exactMap[id] = toCents(multiExactStr[id] ?? '0');
        }
        overrides.exactSharesCents = exactMap;
      }
    }

    return overrides;
  };

  const hasAnyOverride =
    paymentChoice !== 'AUTO' ||
    categoryChoice !== 'AUTO' ||
    personChoice !== 'AUTO';

  const submitTextCommand = async (customText?: string) => {
    const commandText = (customText ?? text).trim();
    if (!commandText || busy) return;

    setBusy(true);
    const ac = new AbortController();
    const clientTimer = setTimeout(() => ac.abort(), 26000);
    try {
      const manualOverrides = buildManualOverrides();
      const res = await fetch('/api/ai/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: commandText,
          activeView,
          selectedMonth,
          manualOverrides,
        }),
        signal: ac.signal,
      });

      const rawText = await res.text();
      let data: (SmartCommandResponse & { error?: string }) | null = null;
      try {
        data = JSON.parse(rawText) as SmartCommandResponse & { error?: string };
      } catch {
        throw new Error(
          res.status === 504
            ? 'A IA demorou demais para responder. Tente novamente ou use o Manual Rápido.'
            : 'Resposta inválida do servidor ao processar comando.'
        );
      }

      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não foi possível interpretar o comando.');
      }

      setAiResponse(data);
      setText('');
      resetSelectionsAfterSubmit();

      if (data.intent !== 'ANSWER_QUERY') {
        await onCommandCompleted();
      }
      if (data.warnings && data.warnings.length > 0) {
        onToast(data.warnings[0], true);
      } else {
        onToast(`✨ ${data.title}`);
      }
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      const msg = isAbort
        ? 'A resposta da IA excedeu o tempo limite. Tente de novo ou use o Manual Rápido!'
        : err instanceof Error
        ? err.message
        : 'Erro ao processar comando';
      onToast(`⚠️ ${msg}`, true);
    } finally {
      clearTimeout(clientTimer);
      setBusy(false);
    }
  };

  const submitAudioBlob = async (blob: Blob, mimeType: string) => {
    setBusy(true);
    const ac = new AbortController();
    const clientTimer = setTimeout(() => ac.abort(), 28000);
    try {
      const manualOverrides = buildManualOverrides();
      const formData = new FormData();
      formData.append('audio', blob, 'comando-voz.webm');
      formData.append('mimeType', mimeType || blob.type || 'audio/webm');
      formData.append('activeView', activeView);
      formData.append('selectedMonth', selectedMonth);
      formData.append('manualOverrides', JSON.stringify(manualOverrides));

      const res = await fetch('/api/ai/command', {
        method: 'POST',
        body: formData,
        signal: ac.signal,
      });

      const rawText = await res.text();
      let data: (SmartCommandResponse & { error?: string }) | null = null;
      try {
        data = JSON.parse(rawText) as SmartCommandResponse & { error?: string };
      } catch {
        throw new Error(
          res.status === 504
            ? 'O áudio demorou demais para ser processado. Tente um áudio mais curto!'
            : 'Resposta inválida ao processar áudio.'
        );
      }

      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Não consegui interpretar o áudio.');
      }

      setAiResponse(data);
      resetSelectionsAfterSubmit();

      if (data.intent !== 'ANSWER_QUERY') {
        await onCommandCompleted();
      }
      if (data.warnings && data.warnings.length > 0) {
        onToast(data.warnings[0], true);
      } else {
        onToast(`🎙️ "${data.transcript}" • Registrado!`);
      }
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      const msg = isAbort
        ? 'O envio do áudio excedeu o tempo limite. Tente novamente!'
        : err instanceof Error
        ? err.message
        : 'Falha ao enviar áudio';
      onToast(`⚠️ ${msg}`, true);
    } finally {
      clearTimeout(clientTimer);
      setBusy(false);
    }
  };

  const handleManualQuickSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountCents = toCents(manualAmountStr);
    if (amountCents <= 0 || !manualDesc.trim() || busy) {
      onToast('⚠️ Preencha valor e descrição para salvar!', true);
      return;
    }

    setBusy(true);
    try {
      const overrides = buildManualOverrides();
      const scope: ScopeType =
        overrides.scope ?? (activeView === 'PERSONAL' ? 'PERSONAL' : 'SHARED');

      const selectedCard = overrides.cardId
        ? cards.find((c) => c.id === overrides.cardId) ?? null
        : null;

      const paymentMethod = selectedCard
        ? 'Crédito'
        : overrides.paymentMethod || 'Pix';

      const selectedCat =
        (overrides.categoryId
          ? categories.find((c) => c.id === overrides.categoryId)
          : null) ??
        categories.find((c) => c.scope === scope) ??
        categories[0] ??
        null;

      let splitType: SplitType = 'SINGLE_PERSON';
      let splits: Array<{
        person_id: string;
        share_cents: number;
        is_settled?: boolean;
      }> = [];
      let whoLabel = 'Meu Perfil';

      if (scope === 'SHARED') {
        const targetIds =
          overrides.personIds && overrides.personIds.length > 0
            ? overrides.personIds
            : people.filter((p) => !p.is_external).map((p) => p.id);

        if (targetIds.length === 1) {
          splitType = 'SINGLE_PERSON';
          splits = splitCents(amountCents, 'SINGLE_PERSON', [
            { person_id: targetIds[0] },
          ]);
          const p = people.find((pe) => pe.id === targetIds[0]);
          whoLabel = p?.name ?? '1 pessoa';
        } else if (overrides.splitMode === 'EXACT' && overrides.exactSharesCents) {
          splitType = 'EXACT';
          splits = splitCents(
            amountCents,
            'EXACT',
            targetIds.map((id) => ({
              person_id: id,
              exact_cents: overrides.exactSharesCents?.[id] ?? 0,
            }))
          );
          whoLabel = `${targetIds.length} pessoas`;
        } else {
          splitType = 'EQUAL';
          splits = splitCents(
            amountCents,
            'EQUAL',
            targetIds.map((id) => ({ person_id: id }))
          );
          whoLabel = 'Casal (50/50)';
        }
      }

      const payLabel = selectedCard ? `Cartão ${selectedCard.name}` : paymentMethod;
      const catLabel = selectedCat ? `${selectedCat.emoji} ${selectedCat.name}` : 'Geral';

      await onManualCreateTransaction(
        {
          scope,
          type: manualType,
          date: getTodayISO(),
          description: manualDesc.trim(),
          amount_cents: amountCents,
          category_id: selectedCat?.id ?? null,
          category_locked: Boolean(overrides.categoryId),
          card_id: selectedCard?.id ?? null,
          installment_total: selectedCard ? manualInstallments : 1,
          payment_method: paymentMethod,
          split_type: splitType,
          source: 'QUICK_MANUAL',
          splits,
        },
        `✅ ${manualDesc.trim()} (${formatBRL(amountCents)}) • ${payLabel} • ${catLabel} • ${whoLabel}`
      );

      setManualAmountStr('');
      setManualDesc('');
      setManualInstallments(1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar lançamento';
      onToast(`⚠️ ${msg}`, true);
    } finally {
      setBusy(false);
    }
  };

  const toggleRecording = async () => {
    if (busy) return;

    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof MediaRecorder === 'undefined'
    ) {
      onToast('🎙️ Seu navegador não suporta gravação de áudio neste modo.', true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = detectSupportedAudioMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const finalMime = recorder.mimeType || preferredMime || 'audio/webm';
        const audioBlob = new Blob(chunksRef.current, { type: finalMime });
        if (audioBlob.size > 200) {
          void submitAudioBlob(audioBlob, finalMime);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setSeconds(0);
      setRecording(true);
      timerRef.current = setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
      onToast('🎙️ Gravando... Fale seu gasto ou pergunta e clique para enviar!');
    } catch {
      onToast('⚠️ Permita acesso ao microfone para lançar por voz.', true);
    }
  };

  const sharedCategories = categories.filter((c) => c.scope === 'SHARED');
  const personalCategories = categories.filter((c) => c.scope === 'PERSONAL');
  const isManualCardSelected = paymentChoice.startsWith('card:');

  const inferredQuickScope: ScopeType =
    personChoice === 'ME_PERSONAL'
      ? 'PERSONAL'
      : personChoice !== 'AUTO'
      ? 'SHARED'
      : activeView === 'PERSONAL'
      ? 'PERSONAL'
      : 'SHARED';

  return (
    <section
      aria-label="Barra inteligente e manual rápido"
      className="glow-border rounded-[24px] p-[3px] shadow-card"
    >
      <div className="bg-white border-2 border-cocoa rounded-[21px] p-4 flex flex-col gap-3">
        {/* Topo com Seletor de Modo (IA vs Manual Rápido) + Cartão Padrão */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex bg-paper border-2 border-cocoa rounded-full p-0.5 gap-1">
            <button
              type="button"
              onClick={() => setBarMode('AI')}
              className={`font-display text-xs sm:text-sm px-3.5 py-1 rounded-full transition ${
                barMode === 'AI'
                  ? 'bg-pastelmint border-[1.5px] border-cocoa text-cocoa'
                  : 'text-cocoasoft hover:text-cocoa'
              }`}
            >
              ✨ IA (Texto / Voz)
            </button>
            <button
              type="button"
              onClick={() => setBarMode('MANUAL')}
              className={`font-display text-xs sm:text-sm px-3.5 py-1 rounded-full transition ${
                barMode === 'MANUAL'
                  ? 'bg-pastelyellow border-[1.5px] border-cocoa text-cocoa'
                  : 'text-cocoasoft hover:text-cocoa'
              }`}
            >
              ✍️ Manual Rápido
            </button>
          </div>

          <div className="flex items-center gap-2">
            {(hasAnyOverride || barMode === 'MANUAL') && (
              <button
                type="button"
                onClick={() => setKeepLocked((v) => !v)}
                title="Fixar cartão, categoria e pessoa para vários lançamentos seguidos"
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-display border-[1.5px] border-cocoa transition ${
                  keepLocked ? 'bg-pastelpink text-cocoa' : 'bg-paper text-cocoasoft'
                }`}
              >
                {keepLocked ? '🔒 Seleção fixa' : '🔓 Limpar após salvar'}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              title="Clique para mudar o cartão padrão"
              className="inline-flex items-center gap-1.5 bg-pastellavender border-[1.5px] border-cocoa rounded-full px-3 py-1 text-xs font-bold hover:-translate-y-0.5 transition-transform"
            >
              💳 Padrão:{' '}
              <strong>
                {favoriteCard?.name || APP_CONFIG.defaults.favoriteCardName}
              </strong>
            </button>
          </div>
        </div>

        {/* MODO 1: IA (TEXTO / VOZ) */}
        {barMode === 'AI' ? (
          <div className="flex flex-col md:flex-row gap-2.5 md:items-center">
            <div className="flex-1 flex items-center gap-2 bg-paper border-2 border-cocoa rounded-2xl py-1.5 pl-3.5 pr-2 focus-within:bg-white focus-within:ring-4 focus-within:ring-pastelmint/60 transition">
              <input
                type="text"
                value={text}
                disabled={busy || recording}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void submitTextCommand();
                  }
                }}
                placeholder={
                  recording
                    ? `🔴 Gravando áudio (${seconds}s)... clique no botão vermelho para enviar`
                    : 'Ex: "120 ração", "Abasteci 150 no Flash" ou "Quanto ainda tenho no Flash?"'
                }
                className="w-full bg-transparent border-none outline-none font-body font-semibold text-sm sm:text-base text-cocoa placeholder:text-cocoamuted placeholder:font-medium min-h-[38px]"
              />

              {APP_CONFIG.features.enableVoiceInput && (
                <button
                  type="button"
                  onClick={() => void toggleRecording()}
                  disabled={busy}
                  title={recording ? 'Parar e enviar áudio' : 'Falar comando por voz'}
                  aria-label={recording ? 'Parar gravação' : 'Gravar áudio'}
                  className={`h-10 px-2.5 min-w-[42px] rounded-xl border-[1.5px] border-cocoa font-display text-sm flex items-center justify-center gap-1 cursor-pointer transition ${
                    recording
                      ? 'mic-recording'
                      : 'bg-pastelyellow text-cocoa hover:scale-105'
                  }`}
                >
                  {recording ? `⏹ ${seconds}s` : '🎙️'}
                </button>
              )}
            </div>

            <StickerButton
              variant="mint"
              size="lg"
              disabled={busy || recording || !text.trim()}
              onClick={() => void submitTextCommand()}
              className="shrink-0 !min-h-[48px] !py-2.5"
            >
              {busy ? '⏳ Pensando...' : '✨ Registrar / Perguntar'}
            </StickerButton>
          </div>
        ) : (
          /* MODO 2: MANUAL RÁPIDO (ZERO TOKENS DE IA) */
          <form
            onSubmit={(e) => void handleManualQuickSave(e)}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
          >
            <div className="sm:col-span-2 grid grid-cols-2 bg-paper border-2 border-cocoa rounded-2xl p-0.5">
              <button
                type="button"
                onClick={() => setManualType('DESPESA')}
                className={`font-display text-xs py-2 rounded-xl transition ${
                  manualType === 'DESPESA' ? 'bg-pastelpink text-cocoa' : 'text-cocoasoft'
                }`}
              >
                💸 Saída
              </button>
              <button
                type="button"
                onClick={() => setManualType('RECEITA')}
                className={`font-display text-xs py-2 rounded-xl transition ${
                  manualType === 'RECEITA' ? 'bg-pastelmint text-cocoa' : 'text-cocoasoft'
                }`}
              >
                💰 Entrada
              </button>
            </div>

            <div className="sm:col-span-2">
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="Valor R$"
                value={manualAmountStr}
                onChange={(e) => setManualAmountStr(e.target.value)}
                className="w-full bg-paper border-2 border-cocoa rounded-2xl px-3 py-2 min-h-[44px] text-sm font-bold outline-none focus:bg-white"
              />
            </div>

            <div className={isManualCardSelected ? 'sm:col-span-4' : 'sm:col-span-5'}>
              <input
                type="text"
                required
                placeholder="Descrição (ex: Mercado, Gasolina, Ração...)"
                value={manualDesc}
                onChange={(e) => setManualDesc(e.target.value)}
                className="w-full bg-paper border-2 border-cocoa rounded-2xl px-3 py-2 min-h-[44px] text-sm font-semibold outline-none focus:bg-white"
              />
            </div>

            {isManualCardSelected && (
              <div className="sm:col-span-1">
                <select
                  aria-label="Parcelas"
                  value={manualInstallments}
                  onChange={(e) => setManualInstallments(Number(e.target.value))}
                  className="w-full bg-pastellavender/45 border-2 border-cocoa rounded-2xl px-2 py-2 min-h-[44px] text-xs font-display outline-none"
                >
                  {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}x
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-3">
              <StickerButton
                type="submit"
                variant="mint"
                size="md"
                disabled={busy}
                className="w-full !min-h-[44px]"
              >
                {busy ? '⏳...' : '✅ Salvar lançamento'}
              </StickerButton>
            </div>
          </form>
        )}

        {/* ====================================================================
            AS 3 CAIXAS MANUAIS SCRAPBOOK (FUNCIONAM NA IA E NO MANUAL RÁPIDO!)
           ==================================================================== */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 bg-paper/75 border-[1.5px] border-cocoa/35 rounded-2xl p-2.5">
          {/* CAIXA 1: CARTÃO / FORMA DE PAGAMENTO / VALES */}
          <div className="flex flex-col gap-0.5">
            <label className="font-display text-[11px] text-cocoasoft px-1">
              💳 Cartão / Pagamento
            </label>
            <select
              value={paymentChoice}
              onChange={(e) => setPaymentChoice(e.target.value)}
              className="bg-white border-[1.5px] border-cocoa rounded-xl px-2.5 py-2 min-h-[40px] text-xs font-bold text-cocoa outline-none cursor-pointer"
            >
              {barMode === 'AI' && (
                <option value="AUTO">✨ Automático (IA decide)</option>
              )}
              {cards.length > 0 && (
                <optgroup label="💳 Cartões de Crédito">
                  {cards.map((c) => (
                    <option key={c.id} value={`card:${c.id}`}>
                      💳 Cartão {c.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="💵 Dinheiro / Conta">
                <option value="method:Pix">⚡ Pix</option>
                <option value="method:Débito">🏦 Débito</option>
                <option value="method:Dinheiro">💵 Dinheiro</option>
              </optgroup>
              {benefits.length > 0 && (
                <optgroup label="🎟️ Meus Vales & Benefícios">
                  {benefits.map((b) => (
                    <option key={b.id} value={`benefit:${b.name}`}>
                      {b.emoji || '⚡'} {b.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* CAIXA 2: CATEGORIA + ATALHO NOVA CATEGORIA */}
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between px-1">
              <label className="font-display text-[11px] text-cocoasoft">
                🏷️ Categoria
              </label>
              <button
                type="button"
                onClick={() =>
                  onOpenQuickCategory(inferredQuickScope, (created) => {
                    setCategoryChoice(created.id);
                  })
                }
                className="text-[10px] font-display text-cocoa underline hover:opacity-80"
              >
                ＋ Nova
              </button>
            </div>
            <select
              value={categoryChoice}
              onChange={(e) => {
                if (e.target.value === '__NEW_CAT__') {
                  onOpenQuickCategory(inferredQuickScope, (created) => {
                    setCategoryChoice(created.id);
                  });
                  return;
                }
                setCategoryChoice(e.target.value);
              }}
              className="bg-white border-[1.5px] border-cocoa rounded-xl px-2.5 py-2 min-h-[40px] text-xs font-bold text-cocoa outline-none cursor-pointer"
            >
              {barMode === 'AI' && (
                <option value="AUTO">✨ Automático (IA / Palavras-chave)</option>
              )}
              {sharedCategories.length > 0 && (
                <optgroup label="💑 Categorias do Casal">
                  {sharedCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {c.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {personalCategories.length > 0 && (
                <optgroup label="👤 Minhas Categorias (Privadas)">
                  {personalCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {c.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="__NEW_CAT__">＋ Nova categoria...</option>
            </select>
          </div>

          {/* CAIXA 3: PESSOA / AGRUPAR PARA */}
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between px-1">
              <label className="font-display text-[11px] text-cocoasoft">
                👤 Pessoa / Divisão
              </label>
              <button
                type="button"
                onClick={() =>
                  onOpenQuickPerson((created) => {
                    setPersonChoice(`person:${created.id}`);
                  })
                }
                className="text-[10px] font-display text-cocoa underline hover:opacity-80"
              >
                ＋ Pessoa
              </button>
            </div>
            <select
              value={personChoice}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '__NEW_PERSON__') {
                  onOpenQuickPerson((created) => {
                    setPersonChoice(`person:${created.id}`);
                  });
                  return;
                }
                if (val === 'MULTI_CUSTOM' && multiPersonIds.length === 0) {
                  const internalIds = people
                    .filter((p) => !p.is_external)
                    .map((p) => p.id);
                  setMultiPersonIds(
                    internalIds.length > 0 ? internalIds : myPersonId ? [myPersonId] : []
                  );
                }
                setPersonChoice(val);
              }}
              className="bg-white border-[1.5px] border-cocoa rounded-xl px-2.5 py-2 min-h-[40px] text-xs font-bold text-cocoa outline-none cursor-pointer"
            >
              {barMode === 'AI' && (
                <option value="AUTO">✨ Automático (IA decide)</option>
              )}
              <option value="ME_PERSONAL">👤 Só eu (Pessoal privado)</option>
              <option value="COUPLE_EQUAL">💑 Casal (Dividir 50/50)</option>
              {people.length > 0 && (
                <optgroup label="🎯 100% para uma Pessoa">
                  {people.map((p) => (
                    <option key={p.id} value={`person:${p.id}`}>
                      {p.emoji} 100% {p.name}
                      {p.is_external ? ' (Terceiro)' : ''}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="MULTI_CUSTOM">
                👥 Selecionar várias pessoas / valores...
              </option>
              <option value="__NEW_PERSON__">＋ Nova pessoa (Mãe, Pai...)</option>
            </select>
          </div>
        </div>

        {/* Painel expansível caso escolha seleção múltipla customizada */}
        {personChoice === 'MULTI_CUSTOM' && (
          <div className="bg-pastelbluelight/55 border-[1.5px] border-cocoa rounded-2xl p-3 flex flex-col gap-2">
            <span className="font-display text-xs text-cocoa">
              👥 Marque quem participa (deixe R$ em branco para dividir igual, ou digite
              valores exatos):
            </span>
            <div className="flex flex-wrap gap-2">
              {people.map((p) => {
                const checked = multiPersonIds.includes(p.id);
                return (
                  <div
                    key={p.id}
                    className={`inline-flex items-center gap-2 rounded-xl border border-cocoa px-2.5 py-1 text-xs font-bold ${
                      checked ? 'bg-white' : 'bg-paper/60 opacity-75'
                    }`}
                  >
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setMultiPersonIds((prev) => [...prev, p.id]);
                          } else if (multiPersonIds.length > 1) {
                            setMultiPersonIds((prev) =>
                              prev.filter((id) => id !== p.id)
                            );
                          }
                        }}
                      />
                      <span>
                        {p.emoji} {p.name}
                      </span>
                    </label>
                    {checked && (
                      <input
                        type="number"
                        step="0.01"
                        placeholder="R$ igual"
                        value={multiExactStr[p.id] ?? ''}
                        onChange={(e) =>
                          setMultiExactStr((prev) => ({
                            ...prev,
                            [p.id]: e.target.value,
                          }))
                        }
                        className="w-20 bg-paper border border-cocoa/50 rounded-lg px-1.5 py-0.5 text-right text-[11px]"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Chips rápidos (exibidos no modo IA) */}
        {barMode === 'AI' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-cocoamuted">Exemplos rápidos:</span>
            {APP_CONFIG.quickCommandChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={busy || recording}
                onClick={() => setText(chip.example)}
                className="text-xs font-bold bg-paper border-[1.5px] border-dashed border-cocoasoft rounded-full px-2.5 py-1 text-cocoasoft hover:bg-pastelyellowlight hover:text-cocoa transition"
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}

        {aiResponse && (
          <div className="bg-pastelmintlight border-2 border-cocoa rounded-2xl p-3.5 text-sm font-semibold">
            <div className="flex items-center justify-between gap-2 font-display mb-1">
              <span>🐾 {aiResponse.title}</span>
              <button
                type="button"
                onClick={() => setAiResponse(null)}
                className="text-xs font-bold text-cocoamuted hover:text-red-700 px-2 py-0.5 rounded-lg"
              >
                ✕ fechar
              </button>
            </div>
            {aiResponse.transcript && (
              <p className="text-xs text-cocoasoft italic mb-1">
                &ldquo;{aiResponse.transcript}&rdquo;
              </p>
            )}
            <p className="text-cocoa">{aiResponse.message}</p>

            {aiResponse.miniBars && aiResponse.miniBars.length > 0 && (
              <div className="flex flex-col gap-1.5 mt-2.5">
                {aiResponse.miniBars.map((bar) => (
                  <div
                    key={bar.label}
                    className="grid grid-cols-[135px_1fr_88px] items-center gap-2 text-xs"
                  >
                    <span className="truncate font-bold">
                      {bar.emoji} {bar.label}
                    </span>
                    <div className="h-2.5 bg-white border-[1.5px] border-cocoa rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, Math.max(4, bar.percent))}%`,
                          background: bar.color,
                        }}
                      />
                    </div>
                    <strong className="text-right font-display">
                      {formatBRL(bar.valueCents)}
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
