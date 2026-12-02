'use client';

interface ToastProps {
  toast: { message: string; isWarn?: boolean } | null;
}

export function Toast({ toast }: ToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-4 left-1/2 -translate-x-1/2 z-[60] border-2 border-cocoa rounded-full px-5 py-3 font-display text-sm text-cocoa shadow-sticker max-w-[92vw] text-center transition-transform duration-300 pointer-events-none ${
        toast ? 'translate-y-0' : '-translate-y-32'
      } ${toast?.isWarn ? 'bg-pastelyellow' : 'bg-pastelmint'}`}
    >
      {toast?.message ?? ''}
    </div>
  );
}
