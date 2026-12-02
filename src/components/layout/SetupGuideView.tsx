'use client';

// ============================================================================
// TELA AMIGÁVEL DE SETUP GUIADO QUANDO `.env.local` AINDA NÃO FOI PREENCHIDO
// ============================================================================

import { PaperCard } from '@/components/ui/PaperCard';

export function SetupGuideView() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative z-10">
      <PaperCard className="max-w-2xl w-full flex flex-col gap-4 border-2 border-cocoa">
        <div className="flex items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-pastelpinklight border-2 border-cocoa flex items-center justify-center text-3xl shadow-sticker -rotate-3">
            🐾
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl text-cocoa">
              Falta só conectar o `.env.local`!
            </h1>
            <p className="text-sm font-semibold text-cocoasoft">
              Nosso Controle Financeiro • Eu &amp; Samily
            </p>
          </div>
        </div>

        <div className="bg-pastelyellowlight border-2 border-dashed border-cocoa rounded-2xl p-4 text-sm font-semibold space-y-2">
          <p>
            O aplicativo detectou que as chaves do <strong>Supabase</strong> ainda não
            estão configuradas localmente. Siga estes 3 passinhos rápidos:
          </p>
          <ol className="list-decimal list-inside space-y-1.5 text-cocoa">
            <li>
              Crie um projeto gratuito no <strong>Supabase</strong>, abra o{' '}
              <em>SQL Editor</em> e execute todo o conteúdo de{' '}
              <code className="bg-white px-1.5 py-0.5 rounded border border-cocoa/30">
                supabase/schema.sql
              </code>
              .
            </li>
            <li>
              Na raiz desta pasta, copie{' '}
              <code className="bg-white px-1.5 py-0.5 rounded border border-cocoa/30">
                .env.example
              </code>{' '}
              para{' '}
              <code className="bg-white px-1.5 py-0.5 rounded border border-cocoa/30">
                .env.local
              </code>
              .
            </li>
            <li>
              Preencha suas chaves e reinicie{' '}
              <code className="bg-white px-1.5 py-0.5 rounded border border-cocoa/30">
                npm run dev
              </code>
              :
            </li>
          </ol>
        </div>

        <pre className="bg-paper border-2 border-cocoa rounded-2xl p-3.5 text-xs sm:text-sm font-mono overflow-x-auto text-cocoa">
{`NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIs...
GEMINI_API_KEY=AIzaSy...
GEMINI_MODEL=gemini-2.5-flash`}
        </pre>

        <div className="bg-pastelmintlight border-2 border-cocoa rounded-2xl p-3.5 text-xs sm:text-sm font-semibold text-cocoa">
          💡 <strong>Dica:</strong> Assim que você fizer o primeiro login, o sistema cria
          automaticamente o cartão <strong>Nubank</strong>, as categorias do casal e o
          cofrinho fixado <strong>✈️ Eurotrip 2028</strong>! Depois basta enviar o{' '}
          <em>Código de Convite</em> (em ⚙️ Configurações) para a Samily vincular a conta
          dela.
        </div>
      </PaperCard>
    </div>
  );
}
