import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pattern Room',
  description: 'Make Python patterns, compose an image, and export for fabrication.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preload" href="/fonts/AnotherSansVariable.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}
