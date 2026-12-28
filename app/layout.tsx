import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import { AuthProvider } from '@/lib/auth-context'
import { Toaster } from 'sonner'
import { MotionProvider } from '@/components/motion-provider'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

export const metadata: Metadata = {
  title: {
    default: 'ScholarFlow – AI-Powered Student Academic Portal',
    template: '%s · ScholarFlow',
  },
  description:
    'ScholarFlow is your all-in-one AI-powered academic portal. Manage courses, track grades, organize tasks, and get AI-driven study assistance — all in one place.',
  keywords: ['student portal', 'academic planner', 'AI study assistant', 'grade tracker', 'university app'],
  authors: [{ name: 'ScholarFlow' }],
  appleWebApp: { capable: true, title: 'ScholarFlow', statusBarStyle: 'default' },
  openGraph: {
    title: 'ScholarFlow – AI-Powered Student Academic Portal',
    description: 'Your all-in-one academic platform for university students.',
    type: 'website',
  },
}

export const viewport: Viewport = {
  themeColor: '#059669',
  width: 'device-width',
  initialScale: 1,
}

// Runs before the page is drawn, so dark mode and text size never flash
const themeScript = `
(() => {
  const THEME_KEY = 'sf-theme';
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  function getStoredTheme() {
    try {
      const stored = localStorage.getItem(THEME_KEY);
      if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
    } catch {}
    return 'system';
  }
  function applyTheme(theme) {
    const dark = theme === 'dark' || (theme === 'system' && media.matches);
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
    root.setAttribute('data-theme', theme);
  }
  applyTheme(getStoredTheme());
  media.addEventListener('change', () => {
    if (getStoredTheme() === 'system') applyTheme('system');
  });
  try {
    const size = localStorage.getItem('sf-text-size');
    if (size === 'large' || size === 'larger') root.setAttribute('data-text-size', size);
    if (localStorage.getItem('sf-reduce-motion') === 'true') root.setAttribute('data-reduce-motion', '');
  } catch {}
})();
`

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${inter.variable} font-sans antialiased`}>
        <AuthProvider>
          <MotionProvider>{children}</MotionProvider>
          <Toaster richColors closeButton position="bottom-right" />
        </AuthProvider>
      </body>
    </html>
  )
}
