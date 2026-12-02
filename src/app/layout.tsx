import type { Metadata, Viewport } from 'next';
import { Fredoka, Quicksand } from 'next/font/google';
import './globals.css';

const fredoka = Fredoka({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-fredoka',
  display: 'swap',
});

const quicksand = Quicksand({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-quicksand',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Nosso Controle Financeiro • Casal & Pets 🐾',
  description:
    'Diário inteligente e artesanal de finanças pessoais, compartilhadas, cartões por pessoa e cofrinhos do casal.',
  manifest: '/manifest.json',
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Casal & Pets',
  },
};

export const viewport: Viewport = {
  themeColor: '#FAF3E0',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className={`${fredoka.variable} ${quicksand.variable}`}>
      <body className="min-h-screen overflow-x-hidden pb-24 antialiased">
        {children}
      </body>
    </html>
  );
}
