// ============================================================================
// CONFIGURAÇÃO DE ADESIVOS & POLAROIDS DE FUNDO (SCRAPBOOK)
// Para usar fotos reais em PNG/JPG:
// 1. Coloque a imagem em `public/stickers/casal.png` ou `public/stickers/gatos.png`
// 2. Preencha `imageSrc: '/stickers/casal.png'` abaixo!
// ============================================================================

export interface StickerConfigItem {
  id: string;
  kind: 'svg-sticker' | 'polaroid';
  imageSrc?: string;
  fallbackEmoji?: string;
  caption?: string;
  polaroidBgClass?: string;
  positionClass: string;
  hideOnMobile?: boolean;
}

export const STICKERS_CONFIG: StickerConfigItem[] = [
  {
    id: 'cat-top-right',
    kind: 'svg-sticker',
    imageSrc: '/stickers/cat-grey.svg',
    positionClass: 'top-16 -right-3 lg:right-4 w-24 lg:w-28 opacity-75 rotate-6 drop-shadow-md',
  },
  {
    id: 'cat-bottom-left',
    kind: 'svg-sticker',
    imageSrc: '/stickers/cat-yellow.svg',
    positionClass: 'bottom-28 -left-3 lg:left-4 w-24 lg:w-28 opacity-75 -rotate-6 drop-shadow-md',
  },
  {
    id: 'polaroid-couple',
    kind: 'polaroid',
    // Troque `undefined` por '/stickers/casal.png' quando colocar a foto real de vocês!
    imageSrc: undefined,
    fallbackEmoji: '💑',
    caption: 'Eu & Samily',
    polaroidBgClass: 'bg-pastelbluelight',
    positionClass: 'top-52 left-5 w-28 -rotate-6 opacity-85',
    hideOnMobile: true,
  },
  {
    id: 'polaroid-cats',
    kind: 'polaroid',
    // Troque `undefined` por '/stickers/gatos.png' quando colocar a foto real dos gatinhos!
    imageSrc: undefined,
    fallbackEmoji: '🐱🐾',
    caption: 'Nossos Gatos',
    polaroidBgClass: 'bg-pastelpinklight',
    positionClass: 'bottom-16 right-6 w-28 rotate-6 opacity-85',
    hideOnMobile: true,
  },
  {
    id: 'paw-right',
    kind: 'svg-sticker',
    imageSrc: '/stickers/paw-pink.svg',
    positionClass: 'top-[42%] right-3 w-11 opacity-40 -rotate-12',
  },
  {
    id: 'paw-left',
    kind: 'svg-sticker',
    imageSrc: '/stickers/paw-mint.svg',
    positionClass: 'top-[18%] left-2 w-10 opacity-35 rotate-12',
  },
];
