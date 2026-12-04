# 🐾 Nosso Controle Financeiro • Casal & Pets (Eu & Samily)

Aplicação web **Full-Stack, Mobile-First (PWA) e 100% Modular** para gestão financeira artesanal de casal, construída com **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase (PostgreSQL + RLS + Realtime)**, **Recharts** e **Google Gemini API**.

---

## ✨ Os 6 Pilares do Aplicativo

1. **👤 Perfis Individuais Privados:** Login próprio para Wilton e Samily, com salário, receitas, metas e gastos pessoais 100% invisíveis um para o outro via *Row Level Security (RLS)*.
2. **💑 Contas Compartilhadas sem distorcer o salário:** Divisões `50/50`, percentuais ou exatas descontam apenas a sua cota do seu saldo livre.
3. **💳 Cartões & Faturas por Pessoa (incluindo Terceiros):** Cadastre cartões e pessoas sem login (ex: **"Mãe"**, **"Pai"**, **"Irmão"**). Compras da Mãe aparecem quebradas na fatura do cartão com parcelas (`1/5`), marcação de pago e **botão para copiar resumo formatado para WhatsApp**, sem jamais descontar do seu salário!
4. **📌 Gastos & Receitas Fixas (Checklist 1 Clique):** Cadastre aluguel, salário, internet, luz/água (com suporte a valor variável) e confirme todo mês com 1 clique. Os fixos pendentes já ficam reservados no **Saldo Livre Projetado**.
5. **🐷 Metas & Cofrinhos Inteligentes (ex: Eurotrip 2028):** Sugestão automática de quanto cada perfil consegue guardar por mês (usando RPC segura que **nunca revela salário nem gastos privados**) + **Simulador interativo até o prazo** com juros compostos (CDI/Caixinha) e gráfico Recharts.
6. **🎙️ Voz Real + Texto + 4 Gráficos Nativos + Assistente Híbrido:** Gravação real via `MediaRecorder` enviada ao Gemini (`gemini-3.1-flash-lite` com fallback automático e timeout anti-travamento), 4 gráficos nativos interativos em Recharts (clique nas barras para filtrar!), *Safe-to-Spend* diário instantâneo (0 tokens) e consultor IA sob demanda com cache.

---

## 🚀 1. Configurar ou Atualizar o Banco de Dados no Supabase

### A) Projeto já existente em produção (Migração segura sem perder dados)
Se o seu banco no Supabase **já possui contas e lançamentos** (ex: Wilton e Samily já criados):
1. No menu lateral do Supabase, clique em **SQL Editor → New Query**.
2. Copie todo o conteúdo dos arquivos de migração em [`supabase/migrations/`](./supabase/migrations/) (`20261202_onboarding_benefits_categories_and_splits_fix.sql` e `20261203_recurring_installments.sql`), cole no editor e clique em **Run**.
   - Os scripts são **100% idempotentes** e adicionam suporte ao **Onboarding Inicial**, **Carteira de Benefícios / Flash separado do salário**, **Gerenciador Completo de Categorias (RLS + Realtime)**, **Contas Fixas Parceladas** e **correção do vínculo e das cotas 50/50 das contas compartilhadas**.

### B) Projeto novo do zero
1. Crie uma conta e um novo projeto gratuito em [supabase.com](https://supabase.com).
2. *(Dica para facilitar o login imediato)*: No menu lateral do Supabase, vá em **Authentication → Providers → Email** e desmarque **"Confirm email"** (assim vocês entram direto ao criar a conta).
3. No menu lateral, clique em **SQL Editor → New Query**.
4. Copie todo o conteúdo do arquivo [`supabase/schema.sql`](./supabase/schema.sql), cole no editor e clique em **Run**.
   - O script é **100% idempotente** e configura todas as 11 tabelas, RLS estrito, as 3 funções RPC e o Realtime.
5. Vá em **Project Settings → API** e copie:
   - `Project URL` (`NEXT_PUBLIC_SUPABASE_URL`)
   - `anon public` / `Publishable` key (`NEXT_PUBLIC_SUPABASE_ANON_KEY`)

---

## 💑 2. Criar as 2 Contas (Wilton & Samily) e Configurar Tudo

1. **Sua conta (1º acesso):**
   - Abra `/login`, clique em **✨ Criar Conta**, digite seu nome (`Wilton`), e-mail e senha (deixe o código de convite em branco).
   - Automaticamente o sistema executa `bootstrap_user_workspace`, criando o lar **Eu & Samily**, o cartão **Nubank**, as categorias iniciais com palavras-chave e o cofrinho fixado **✈️ Eurotrip 2028**!
2. **Vincular a conta da Samily:**
   - No topo direito do seu painel, clique em **⚙️ Configurações** e clique em **📋 Copiar** ao lado do **Código de Convite do Lar** (ex: `CASAL-A1B2C3`).
   - Envie esse código para a Samily.
   - A Samily acessa `/login` → **✨ Criar Conta**, preenche o nome dela (`Samily`), e-mail, senha e cola o código no campo **Código de Convite do Casal** (ou cola depois dentro de `⚙️ Configurações`).
   - Pronto! Vocês agora compartilham tudo que for marcado como `💑 Casal`, enquanto o que for `👤 Pessoal` continua privado de cada um!
3. **Cadastrar Fixos, Cartões, Terceiros ("Mãe") e Eurotrip 2028:**
   - **Fixos:** Clique em `＋ Novo Fixo` no card *Fixos & Recorrentes* (ou diga por voz: *"Todo dia 5 pago 1800 de aluguel compartilhado"*).
   - **Pessoas sem login ("Mãe", "Pai"):** Clique em `👤 + Pessoa` (ou apenas lance na barra de IA: *"Compra de R$ 500 da Mãe no Nubank em 2x"* — ela é criada automaticamente!).
   - **Eurotrip 2028:** Abra a aba **🐷 Metas & Cofrinhos**, clique em **✏️ Editar** para ajustar valor alvo ou data limite e clique em **🔮 Simular até o prazo** para testar aportes e rendimentos.

---

## 💻 3. Rodar Localmente e Fazer Deploy na Vercel

### Rodando no seu computador:
```bash
# 1. Instale as dependências
npm install

# 2. Crie seu arquivo .env.local copiando o .env.example
copy .env.example .env.local

# 3. Preencha NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY e GEMINI_API_KEY no .env.local

# 4. Inicie o servidor local
npm run dev
```
Acesse `http://localhost:3000`. No celular, abra no Chrome (Android) ou Safari (iOS) e toque em **"Adicionar à Tela de Início"** para instalar como **PWA**!

### Fazendo Deploy na Vercel:
1. Suba este repositório para o seu GitHub (o `.gitignore` já protege seu `.env.local`).
2. Importe o repositório na [Vercel](https://vercel.com/new).
3. Em **Environment Variables**, adicione as 4 variáveis do `.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` (`gemini-3.1-flash-lite`)
4. Clique em **Deploy**!

---

## 🛠️ 4. Mapa de Alterações Rápidas (Arquitetura Desacoplada)

Quer personalizar qualquer detalhe no futuro sem quebrar nada? Consulte exatamente qual arquivo abrir:

| O que você quer alterar | Arquivo exato para abrir |
| :--- | :--- |
| **Trocar cores pastel ou bordas cacau** | [`src/app/globals.css`](./src/app/globals.css) (variáveis `:root`) e [`tailwind.config.ts`](./tailwind.config.ts) |
| **Trocar fontes (`Fredoka` / `Quicksand`)** | [`src/app/layout.tsx`](./src/app/layout.tsx) |
| **Trocar adesivos SVG por fotos reais PNG de vocês e dos gatos** | Coloque as fotos em [`public/stickers/`](./public/stickers/) e edite [`src/config/stickers.config.ts`](./src/config/stickers.config.ts) |
| **Ligar / desligar módulos inteiros (Feature Flags), textos padrão ou presets de CDI** | [`src/config/app.config.ts`](./src/config/app.config.ts) |
| **Personalizar o Onboarding Inicial (Salário, Vales/Flash, Cartão e Fixos)** | [`src/components/modals/OnboardingWizardModal.tsx`](./src/components/modals/OnboardingWizardModal.tsx) e [`src/lib/repositories/profile.repo.ts`](./src/lib/repositories/profile.repo.ts) |
| **Gerenciar Categorias, cores pastel e palavras-chave** | [`src/components/modals/CategoryManagerModal.tsx`](./src/components/modals/CategoryManagerModal.tsx) e [`src/components/modals/CategoryModal.tsx`](./src/components/modals/CategoryModal.tsx) |
| **Ajustar barra híbrida (IA + Manual Rápido + seletores fixáveis)** | [`src/components/dashboard/SmartCommandBar.tsx`](./src/components/dashboard/SmartCommandBar.tsx) |
| **Ajustar cálculo de Vales / Cartão Flash separados do dinheiro** | [`src/lib/domain/summary.ts`](./src/lib/domain/summary.ts) (`calculateBenefitBalances`) e [`src/components/dashboard/KpiCarousel.tsx`](./src/components/dashboard/KpiCarousel.tsx) |
| **Ajustar os 4 gráficos nativos interativos (Recharts)** | [`src/components/dashboard/AnalyticsPanel.tsx`](./src/components/dashboard/AnalyticsPanel.tsx) |
| **Ajustar regras de checklist de contas fixas mensais** | [`src/lib/domain/recurring.ts`](./src/lib/domain/recurring.ts) e [`src/components/dashboard/RecurringBillsCard.tsx`](./src/components/dashboard/RecurringBillsCard.tsx) |
| **Ajustar regras de divisão em centavos (`splitCents`) ou formatação BRL** | [`src/lib/domain/money.ts`](./src/lib/domain/money.ts) |
| **Ajustar cálculo de fechamento de fatura e parcelas** | [`src/lib/domain/billing.ts`](./src/lib/domain/billing.ts) e [`src/components/dashboard/CardsByPersonView.tsx`](./src/components/dashboard/CardsByPersonView.tsx) |
| **Ajustar cálculo de saldo pessoal, compartilhado e resumo WhatsApp** | [`src/lib/domain/summary.ts`](./src/lib/domain/summary.ts) |
| **Ajustar cálculos de cofrinhos, sugestão por perfil e simulador de juros** | [`src/lib/domain/goals.ts`](./src/lib/domain/goals.ts) e [`src/components/dashboard/GoalSimulatorPanel.tsx`](./src/components/dashboard/GoalSimulatorPanel.tsx) |
| **Ajustar Safe-to-Spend diário e simulador "Posso comprar isso?"** | [`src/lib/domain/advisor.ts`](./src/lib/domain/advisor.ts) e [`src/components/dashboard/SmartAdvisorCard.tsx`](./src/components/dashboard/SmartAdvisorCard.tsx) |
| **Editar comportamento, instruções ou schemas da IA** | [`src/lib/ai/prompts.ts`](./src/lib/ai/prompts.ts) |
| **Trocar o modelo Gemini ou substituir por outro provedor de IA** | Variável `GEMINI_MODEL` no `.env.local` ou [`src/lib/ai/gemini.provider.ts`](./src/lib/ai/gemini.provider.ts) |
