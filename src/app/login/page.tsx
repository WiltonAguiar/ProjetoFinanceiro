'use client';

// ============================================================================
// TELA DE LOGIN & CADASTRO FOFA NO ESTILO SCRAPBOOK
// Suporta criar conta individual e já vincular opcionalmente ao Código do Casal
// ============================================================================

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import {
  bootstrapWorkspaceRepo,
  joinHouseholdByCodeRepo,
  signInWithPasswordRepo,
  signUpWithPasswordRepo,
} from '@/lib/repositories/profile.repo';
import { ScrapbookBackground } from '@/components/layout/ScrapbookBackground';
import { SetupGuideView } from '@/components/layout/SetupGuideView';
import { PaperCard } from '@/components/ui/PaperCard';
import { StickerButton } from '@/components/ui/StickerButton';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'LOGIN' | 'SIGNUP'>('LOGIN');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);

  if (!isSupabaseConfigured()) {
    return (
      <>
        <ScrapbookBackground />
        <SetupGuideView />
      </>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setLoading(true);

    try {
      if (mode === 'LOGIN') {
        await signInWithPasswordRepo(email, password);
        router.replace('/');
      } else {
        const result = await signUpWithPasswordRepo({
          email,
          password,
          displayName: displayName.trim() || 'Wilton',
          inviteCode: inviteCode.trim() || undefined,
        });

        if (result.session) {
          if (inviteCode.trim()) {
            await joinHouseholdByCodeRepo(inviteCode.trim());
          } else {
            await bootstrapWorkspaceRepo(displayName.trim() || 'Wilton');
          }
          router.replace('/');
        } else {
          setFeedback({
            text: '💌 Conta criada! Verifique seu e-mail caso a confirmação de e-mail esteja ativa no Supabase, ou desative "Confirm email" em Authentication -> Providers -> Email.',
          });
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao autenticar sua conta.';
      setFeedback({ text: `⚠️ ${msg}`, isError: true });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative">
      <ScrapbookBackground />

      <PaperCard className="relative z-10 w-full max-w-md flex flex-col gap-4 p-6">
        <div className="flex flex-col items-center text-center gap-2">
          <div className="w-16 h-16 bg-pastelpinklight border-2 border-cocoa rounded-2xl flex items-center justify-center text-3xl shadow-sticker -rotate-3">
            🐾
          </div>
          <h1 className="font-display text-2xl text-cocoa">
            Nosso Controle Financeiro
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-cocoasoft">
            Eu &amp; Samily • Espaço privado de cada um + metas do casal
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 bg-paper border-2 border-cocoa rounded-full p-1">
          <button
            type="button"
            onClick={() => {
              setMode('LOGIN');
              setFeedback(null);
            }}
            className={`font-display text-sm py-2 rounded-full transition ${
              mode === 'LOGIN'
                ? 'bg-pastelmint border-[1.5px] border-cocoa text-cocoa'
                : 'text-cocoasoft'
            }`}
          >
            🔑 Entrar
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('SIGNUP');
              setFeedback(null);
            }}
            className={`font-display text-sm py-2 rounded-full transition ${
              mode === 'SIGNUP'
                ? 'bg-pastelpink border-[1.5px] border-cocoa text-cocoa'
                : 'text-cocoasoft'
            }`}
          >
            ✨ Criar Conta
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
          {mode === 'SIGNUP' && (
            <div className="flex flex-col gap-1">
              <label className="font-display text-xs text-cocoasoft">
                Seu Nome (ex: Wilton ou Samily)
              </label>
              <input
                type="text"
                required
                placeholder="Como seu nome aparecerá nos cards"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="bg-paper border-2 border-cocoa rounded-2xl px-3.5 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
              />
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">E-mail</label>
            <input
              type="email"
              required
              placeholder="voce@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3.5 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-display text-xs text-cocoasoft">Senha</label>
            <input
              type="password"
              required
              minLength={6}
              placeholder="Mínimo 6 caracteres"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="bg-paper border-2 border-cocoa rounded-2xl px-3.5 py-2.5 min-h-[46px] text-sm font-semibold outline-none focus:bg-white"
            />
          </div>

          {mode === 'SIGNUP' && (
            <div className="flex flex-col gap-1">
              <label className="font-display text-xs text-cocoasoft">
                Código de Convite do Casal (opcional)
              </label>
              <input
                type="text"
                placeholder="Ex: CASAL-A1B2C3 (deixe vazio se você for o 1º)"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                className="bg-pastelyellowlight border-2 border-dashed border-cocoa rounded-2xl px-3.5 py-2.5 min-h-[44px] text-xs font-bold uppercase outline-none focus:bg-white"
              />
            </div>
          )}

          {feedback && (
            <div
              className={`border-2 border-cocoa rounded-2xl p-3 text-xs font-semibold ${
                feedback.isError ? 'bg-pastelpinklight' : 'bg-pastelmintlight'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <StickerButton
            type="submit"
            variant={mode === 'LOGIN' ? 'mint' : 'pink'}
            size="lg"
            disabled={loading}
            className="mt-1"
          >
            {loading
              ? '⏳ Aguarde...'
              : mode === 'LOGIN'
              ? '🐾 Entrar no Nosso Diário'
              : '💌 Criar Meu Perfil'}
          </StickerButton>
        </form>
      </PaperCard>
    </div>
  );
}
