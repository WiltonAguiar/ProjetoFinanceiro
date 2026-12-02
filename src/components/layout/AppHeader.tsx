'use client';

import { APP_CONFIG } from '@/config/app.config';
import { formatYearMonthLabel } from '@/lib/domain/billing';
import type { Household, Person, UserProfile } from '@/types/finance';
import { StickerButton } from '@/components/ui/StickerButton';

interface AppHeaderProps {
  profile: UserProfile | null;
  household: Household | null;
  people: Person[];
  selectedMonth: string;
  selectableMonths: string[];
  onChangeMonth: (month: string) => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
}

export function AppHeader({
  profile,
  household,
  people,
  selectedMonth,
  selectableMonths,
  onChangeMonth,
  onOpenSettings,
  onSignOut,
}: AppHeaderProps) {
  const coupleMembers = people.filter((p) => !p.is_external);
  const firstInitial =
    coupleMembers[0]?.name.slice(0, 1).toUpperCase() ??
    profile?.avatar_initial ??
    'W';
  const secondInitial =
    coupleMembers[1]?.name.slice(0, 1).toUpperCase() ?? 'S';

  return (
    <header className="bg-white border-2 border-cocoa rounded-[22px] px-4 py-3.5 shadow-card flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 bg-pastelpinklight border-2 border-cocoa rounded-2xl flex items-center justify-center text-2xl shadow-sticker -rotate-3 shrink-0">
          {APP_CONFIG.brand.logoEmoji}
        </div>
        <div>
          <h1 className="font-display text-lg md:text-xl font-semibold leading-tight text-cocoa">
            {APP_CONFIG.brand.title}
          </h1>
          <p className="text-xs font-semibold text-cocoasoft">
            {APP_CONFIG.brand.subtitle}
            {profile ? ` • Olá, ${profile.display_name}!` : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between md:justify-end gap-2 w-full md:w-auto flex-wrap">
        <select
          aria-label="Selecionar mês"
          value={selectedMonth}
          onChange={(e) => onChangeMonth(e.target.value)}
          className="font-display text-sm text-cocoa bg-pastelyellow border-2 border-cocoa rounded-full px-4 py-2 min-h-[44px] cursor-pointer outline-none shadow-[2px_2px_0_rgba(74,62,61,0.15)]"
        >
          {selectableMonths.map((ym) => (
            <option key={ym} value={ym}>
              {formatYearMonthLabel(ym, false)}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            title="Configurações e Código de Convite do Casal"
            className="inline-flex items-center gap-2 bg-pastelbluelight border-2 border-cocoa rounded-full py-1 pl-1.5 pr-3 font-display text-xs sm:text-sm min-h-[44px] hover:bg-pastelblue transition"
          >
            <div className="flex">
              <span className="w-7 h-7 rounded-full border-2 border-cocoa bg-pastelpink flex items-center justify-center text-xs font-bold">
                {firstInitial}
              </span>
              <span className="w-7 h-7 rounded-full border-2 border-cocoa bg-pastelmint flex items-center justify-center text-xs font-bold -ml-2">
                {secondInitial}
              </span>
            </div>
            <span className="truncate max-w-[125px]">
              {household?.name || APP_CONFIG.brand.coupleDefaultLabel}
            </span>
          </button>

          <StickerButton
            variant="white"
            size="icon"
            title="Configurações do casal e cartão favorito"
            aria-label="Configurações"
            onClick={onOpenSettings}
          >
            ⚙️
          </StickerButton>

          <StickerButton
            variant="white"
            size="icon"
            title="Sair da conta"
            aria-label="Sair"
            onClick={onSignOut}
          >
            🚪
          </StickerButton>
        </div>
      </div>
    </header>
  );
}
