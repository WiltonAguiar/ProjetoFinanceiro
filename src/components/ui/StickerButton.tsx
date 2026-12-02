'use client';

import React from 'react';

type StickerVariant =
  | 'pink'
  | 'mint'
  | 'yellow'
  | 'blue'
  | 'lavender'
  | 'peach'
  | 'white';

const VARIANT_CLASSES: Record<StickerVariant, string> = {
  pink: 'bg-pastelpink text-cocoa',
  mint: 'bg-pastelmint text-cocoa',
  yellow: 'bg-pastelyellow text-cocoa',
  blue: 'bg-pastelblue text-cocoa',
  lavender: 'bg-pastellavender text-cocoa',
  peach: 'bg-pastelpeach text-cocoa',
  white: 'bg-white text-cocoa',
};

interface StickerButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: StickerVariant;
  size?: 'sm' | 'md' | 'lg' | 'icon';
}

export function StickerButton({
  variant = 'mint',
  size = 'md',
  className = '',
  children,
  type = 'button',
  ...rest
}: StickerButtonProps) {
  const sizeClass =
    size === 'sm'
      ? 'px-3.5 py-1.5 min-h-[38px] text-xs sm:text-sm'
      : size === 'lg'
      ? 'px-5 py-3 min-h-[50px] text-base'
      : size === 'icon'
      ? 'w-11 h-11 min-w-[44px] flex items-center justify-center text-lg'
      : 'px-4 py-2 min-h-[44px] text-sm';

  return (
    <button
      type={type}
      className={`btn-sticker inline-flex items-center justify-center gap-1.5 font-medium disabled:opacity-55 disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${sizeClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
