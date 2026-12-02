'use client';

// ============================================================================
// BARRA DE COMANDO INTELIGENTE (TEXTO + ÁUDIO REAL VIA MEDIARECORDER)
// Detecta automaticamente MIME suportado (audio/webm Chrome/Android, audio/mp4 iOS)
// ============================================================================

import React, { useEffect, useRef, useState } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import { formatBRL } from '@/lib/domain/money';
import type {
  CreditCard,
  DashboardViewTab,
  SmartCommandResponse,
} from '@/types/finance';
import { StickerButton } from '@/components/ui/StickerButton';

interface SmartCommandBarProps {
  activeView: DashboardViewTab;
  selectedMonth: string;
  favoriteCard: CreditCard | null;
  onOpenSettings: () => void;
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
  onOpenSettings,
  onCommandCompleted,
  onToast,
}: SmartCommandBarProps) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [aiResponse, setAiResponse] = useState<SmartCommandResponse | null>(null);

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

  const submitTextCommand = async (customText?: string) => {
    const commandText = (customText ?? text).trim();
    if (!commandText || busy) return;

    setBusy(true);
    try {
      const res = await fetch('/api/ai/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: commandText,
          activeView,
          selectedMonth,
        }),
      });
      const data = (await res.json()) as SmartCommandResponse & { error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Não foi possível interpretar o comando.');
      }

      setAiResponse(data);
      setText('');
      if (data.intent !== 'ANSWER_QUERY') {
        await onCommandCompleted();
      }
      if (data.warnings && data.warnings.length > 0) {
        onToast(data.warnings[0], true);
      } else {
        onToast(`✨ ${data.title}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao processar comando';
      onToast(`⚠️ ${msg}`, true);
    } finally {
      setBusy(false);
    }
  };

  const submitAudioBlob = async (blob: Blob, mimeType: string) => {
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('audio', blob, 'comando-voz.webm');
      formData.append('mimeType', mimeType || blob.type || 'audio/webm');
      formData.append('activeView', activeView);
      formData.append('selectedMonth', selectedMonth);

      const res = await fetch('/api/ai/command', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as SmartCommandResponse & { error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Não consegui interpretar o áudio.');
      }

      setAiResponse(data);
      if (data.intent !== 'ANSWER_QUERY') {
        await onCommandCompleted();
      }
      if (data.warnings && data.warnings.length > 0) {
        onToast(data.warnings[0], true);
      } else {
        onToast(`🎙️ "${data.transcript}" • Registrado!`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao enviar áudio';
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

  return (
    <section
      aria-label="Barra inteligente com IA"
      className="glow-border rounded-[24px] p-[3px] shadow-card"
    >
      <div className="bg-white border-2 border-cocoa rounded-[21px] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-display text-sm sm:text-base flex items-center gap-1.5 text-cocoa">
            ✨ Lançar por texto/voz, dividir conta ou perguntar à IA
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            title="Clique para mudar o cartão padrão"
            className="inline-flex items-center gap-1.5 bg-pastellavender border-[1.5px] border-cocoa rounded-full px-3 py-1 text-xs font-bold hover:-translate-y-0.5 transition-transform"
          >
            💳 Cartão Padrão:{' '}
            <strong>{favoriteCard?.name || APP_CONFIG.defaults.favoriteCardName}</strong>
          </button>
        </div>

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
                  : 'Ex: "R$ 50 de gasolina no Nubank 50/50" ou "R$ 500 da Mãe no Nubank"'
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

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-cocoamuted">Exemplos rápidos:</span>
          {APP_CONFIG.quickCommandChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={busy || recording}
              onClick={() => {
                setText(chip.example);
              }}
              className="text-xs font-bold bg-paper border-[1.5px] border-dashed border-cocoasoft rounded-full px-2.5 py-1 text-cocoasoft hover:bg-pastelyellowlight hover:text-cocoa transition"
            >
              {chip.label}
            </button>
          ))}
        </div>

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
