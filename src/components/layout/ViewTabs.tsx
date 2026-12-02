'use client';

import { APP_CONFIG } from '@/config/app.config';
import type { DashboardViewTab } from '@/types/finance';

interface ViewTabsProps {
  activeView: DashboardViewTab;
  onChangeView: (tab: DashboardViewTab) => void;
}

export function ViewTabs({ activeView, onChangeView }: ViewTabsProps) {
  const tabs: Array<{
    id: DashboardViewTab;
    label: string;
    activeBg: string;
    enabled: boolean;
  }> = [
    {
      id: 'PERSONAL',
      label: '👤 Meu Perfil',
      activeBg: 'bg-pastelpink',
      enabled: true,
    },
    {
      id: 'SHARED',
      label: '💑 Compartilhado',
      activeBg: 'bg-pastelmint',
      enabled: true,
    },
    {
      id: 'CARDS_PEOPLE',
      label: '💳 Cartões & Pessoas',
      activeBg: 'bg-pastellavender',
      enabled: APP_CONFIG.features.enableCardsByPersonView,
    },
    {
      id: 'GOALS',
      label: '🐷 Metas & Cofrinhos',
      activeBg: 'bg-pastelyellow',
      enabled: APP_CONFIG.features.enableGoalsModule,
    },
  ];

  return (
    <nav
      aria-label="Visões do controle financeiro"
      className="flex items-center gap-2.5 overflow-x-auto pb-1.5 no-scrollbar"
    >
      {tabs
        .filter((t) => t.enabled)
        .map((tab) => {
          const isActive = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeView(tab.id)}
              className={`btn-sticker whitespace-nowrap px-4 py-2.5 min-h-[46px] text-xs sm:text-sm font-semibold ${
                isActive
                  ? `${tab.activeBg} text-cocoa scale-[1.02]`
                  : 'bg-white text-cocoasoft hover:text-cocoa'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
    </nav>
  );
}
