// ============================================================================
// CLIENTE SUPABASE PARA O NAVEGADOR (CLIENT COMPONENTS / HOOKS)
// Detecta graciosamente caso `.env.local` ainda não tenha sido configurado
// ============================================================================

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

function getSupabasePublicKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    ''
  );
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const key = getSupabasePublicKey();

  if (!url || !key) return false;
  if (!url.startsWith('http://') && !url.startsWith('https://')) return false;
  if (url.includes('seu-projeto.supabase.co')) return false;
  if (key === 'sua-anon-key-publica-aqui') return false;

  return true;
}

let browserClient: SupabaseClient | null = null;

export function createSupabaseBrowserClient(): SupabaseClient {
  if (browserClient) return browserClient;

  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || 'https://placeholder.supabase.co';
  const key = getSupabasePublicKey() || 'placeholder-anon-key';

  browserClient = createBrowserClient(url, key);
  return browserClient;
}
