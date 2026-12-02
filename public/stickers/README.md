# 🐾 Pasta de Adesivos e Fotos (Scrapbook)

Coloque aqui as fotos reais em `.png`, `.jpg` ou `.webp` de vocês e dos gatinhos para personalizar o fundo do aplicativo!

## Como trocar um adesivo ou Polaroid:

1. Copie sua foto para esta pasta `public/stickers/` (por exemplo: `casal.png` ou `gatos.png`).
2. Abra o arquivo `src/config/stickers.config.ts`.
3. Nos itens do tipo `polaroid` ou `sticker`, basta preencher o campo `imageSrc`:
   ```ts
   {
     id: 'polaroid-couple',
     kind: 'polaroid',
     caption: 'Eu & Samily',
     imageSrc: '/stickers/casal.png', // <-- adicione o caminho aqui!
     fallbackEmoji: '💑',
     ...
   }
   ```
4. Salve o arquivo e o fundo atualizará instantaneamente! Se quiser desligar todos os adesivos, mude `enableScrapbookBackground: false` em `src/config/app.config.ts`.
