import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import './globals.css';
import { ThemeToggle } from '../components/theme-toggle';
import { ConversationStoreProvider } from '../components/conversation-store-provider';

export const metadata: Metadata = {
  title: 'DMVault — Your conversations. Your control. Your privacy.',
  description: 'DMVault is a privacy-first platform for selectively sharing digital conversations.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body className="min-h-screen bg-page text-foreground antialiased">
        <div className="dv-cosmic" aria-hidden="true" />
        <header className="sticky top-0 z-10 border-b border-card-border bg-page/80 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              DMVault
            </Link>
            <nav className="flex items-center gap-5 text-sm text-muted-foreground">
              <Link href="/import" className="transition-colors hover:text-foreground">
                Import
              </Link>
              <Link href="/conversations" className="transition-colors hover:text-foreground">
                Conversations
              </Link>
              <ThemeToggle />
            </nav>
          </div>
        </header>
        <main>
          <ConversationStoreProvider>{children}</ConversationStoreProvider>
        </main>
        <footer className="border-t border-card-border">
          <div className="mx-auto max-w-6xl px-6 py-10 text-sm text-muted-foreground">
            DMVault — Phase 1 foundation. Features arrive in milestones.
          </div>
        </footer>
      </body>
    </html>
  );
}
