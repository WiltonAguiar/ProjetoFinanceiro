'use client';

import React, { useEffect } from 'react';
import { StickerButton } from './StickerButton';

interface ModalSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
  zIndexClass?: string;
}

export function ModalSheet({
  open,
  title,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
  zIndexClass = 'z-50',
}: ModalSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 bg-cocoa/45 backdrop-blur-[2px] ${zIndexClass} flex items-end md:items-center justify-center md:p-5`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`modal-sheet-anim w-full ${maxWidthClass} max-h-[92vh] overflow-y-auto bg-white border-2 border-cocoa border-b-0 md:border-b-2 rounded-t-[26px] md:rounded-[26px] p-5 pb-7 shadow-xl`}
      >
        <div className="w-11 h-1.5 bg-cocoa/25 rounded-full mx-auto mb-3.5 md:hidden" />
        <div className="flex items-center justify-between gap-2 mb-4">
          <h3 className="font-display text-lg sm:text-xl text-cocoa">{title}</h3>
          <StickerButton
            variant="white"
            size="icon"
            onClick={onClose}
            aria-label="Fechar janela"
            className="!w-10 !h-10 !min-w-[40px]"
          >
            ✕
          </StickerButton>
        </div>
        {children}
      </div>
    </div>
  );
}
