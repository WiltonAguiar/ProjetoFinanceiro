'use client';

interface FloatingActionButtonProps {
  onClick: () => void;
  label?: string;
}

export function FloatingActionButton({
  onClick,
  label = '＋ Novo Gasto',
}: FloatingActionButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn-sticker fixed right-4 bottom-5 z-40 bg-pastelpink text-cocoa px-5 py-3 min-h-[54px] text-base shadow-fab"
    >
      {label}
    </button>
  );
}
