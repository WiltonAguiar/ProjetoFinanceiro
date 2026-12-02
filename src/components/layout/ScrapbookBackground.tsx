import { APP_CONFIG } from '@/config/app.config';
import { STICKERS_CONFIG } from '@/config/stickers.config';

export function ScrapbookBackground() {
  if (!APP_CONFIG.features.enableScrapbookBackground) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
      aria-hidden="true"
    >
      {STICKERS_CONFIG.map((item) => {
        const visibility = item.hideOnMobile ? 'hidden xl:block' : 'block';

        if (item.kind === 'polaroid') {
          return (
            <div
              key={item.id}
              className={`${visibility} absolute ${item.positionClass}`}
            >
              <div className="polaroid-tape relative bg-white border-2 border-cocoa rounded-xl p-2 pb-4 shadow-md text-center">
                <div
                  className={`${
                    item.polaroidBgClass ?? 'bg-pastelbluelight'
                  } rounded-md h-20 flex items-center justify-center text-3xl overflow-hidden`}
                >
                  {item.imageSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageSrc}
                      alt={item.caption ?? 'Polaroid'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{item.fallbackEmoji ?? '🐾'}</span>
                  )}
                </div>
                {item.caption && (
                  <div className="font-display text-xs text-cocoasoft mt-1.5">
                    {item.caption}
                  </div>
                )}
              </div>
            </div>
          );
        }

        if (!item.imageSrc) return null;

        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={item.id}
            src={item.imageSrc}
            alt=""
            className={`${visibility} absolute ${item.positionClass}`}
          />
        );
      })}
    </div>
  );
}
