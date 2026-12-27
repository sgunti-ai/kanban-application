import type { Metadata } from 'next';
import { IBM_Plex_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'RelayBoard — Team Story Kanban Board',
  description:
    'A Kanban board for tracking team stories with drag-and-drop workflow columns and persistent PostgreSQL storage.',
  openGraph: {
    title: 'RelayBoard — Team Story Kanban Board',
    description:
      'A Kanban board for tracking team stories with drag-and-drop workflow columns and persistent PostgreSQL storage.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'RelayBoard — Team Story Kanban Board',
    description:
      'A Kanban board for tracking team stories with drag-and-drop workflow columns and persistent PostgreSQL storage.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${ibmPlexMono.variable}`}
    >
      <body className="font-sans chromium-canvas text-stone-900 min-h-screen" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
