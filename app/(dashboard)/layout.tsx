'use client'

import { useState } from 'react'
import { Sidebar } from '@/components/layout/sidebar'
import { Topbar } from '@/components/layout/topbar'
import { motion, AnimatePresence } from 'framer-motion'
import { AppProvider } from '@/lib/app-store'
import { useAppStore } from '@/lib/app-store'
import { PlannerProvider } from '@/lib/planner-store'
import { FocusProvider } from '@/lib/focus'
import { CommandPaletteProvider } from '@/components/command-palette'
import { AlertCircle, Database, X } from 'lucide-react'

function DataStatus() {
  const { dataMode, loading, syncError, clearSyncError } = useAppStore()
  if (!syncError && !loading) return null

  return (
    <div className={syncError
      ? 'flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700'
      : 'flex items-center gap-2 border-b border-emerald-100 bg-emerald-50 px-4 py-2 text-xs text-emerald-700'
    }>
      {syncError ? <AlertCircle className="h-3.5 w-3.5 shrink-0" /> : <Database className="h-3.5 w-3.5 shrink-0 animate-pulse" />}
      <span className="flex-1">
        {syncError ?? (dataMode === 'database' ? 'Loading your ScholarFlow data…' : 'Loading demo data…')}
      </span>
      {syncError && (
        <button type="button" onClick={clearSyncError} aria-label="Dismiss synchronization error">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <AppProvider>
      <PlannerProvider>
      <FocusProvider>
      <CommandPaletteProvider>
      <div className="flex h-dvh overflow-hidden bg-slate-50">
        {/* Keyboard users can jump past the sidebar and top bar */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-emerald-700 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
        >
          Skip to content
        </a>
        {/* Mobile backdrop */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-40 bg-black/50 lg:hidden"
              onClick={() => setMobileOpen(false)}
            />
          )}
        </AnimatePresence>

        <Sidebar
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed((v) => !v)}
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
        />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Topbar onMobileMenuClick={() => setMobileOpen((v) => !v)} />
          <DataStatus />
          <motion.main
            id="main-content"
            tabIndex={-1}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="flex-1 overflow-y-auto focus:outline-none"
          >
            {/* Keeps lines readable on very wide monitors */}
            <div className="mx-auto w-full max-w-[1760px]">{children}</div>
          </motion.main>
        </div>
      </div>
      </CommandPaletteProvider>
      </FocusProvider>
      </PlannerProvider>
    </AppProvider>
  )
}
