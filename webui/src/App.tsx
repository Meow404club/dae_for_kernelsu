import { useEffect, useState } from 'react'
import { Gauge, Layers, Moon, Route, Settings, Shield, Sun } from 'lucide-react'
import type { TabId } from './types'
import { isKernelSU } from './lib/ksu'
import { DashboardPage } from './pages/DashboardPage'
import { ProxiesPage } from './pages/ProxiesPage'
import { RoutingDnsPage } from './pages/RoutingDnsPage'
import { AdgPage } from './pages/AdgPage'
import { SettingsPage } from './pages/SettingsPage'

const NAV_ITEMS: { id: TabId; label: string; icon: typeof Gauge }[] = [
  { id: 'dashboard', label: '概览', icon: Gauge },
  { id: 'proxies', label: '代理', icon: Layers },
  { id: 'routing', label: '路由/DNS', icon: Route },
  { id: 'adg', label: 'ADG', icon: Shield },
  { id: 'settings', label: '设置', icon: Settings },
]

export function App() {
  const [tab, setTab] = useState<TabId>('dashboard')
  const [dark, setDark] = useState(() => {
    if (typeof window === 'undefined') return false
    const saved = localStorage.getItem('dae_ksu_theme')
    if (saved) return saved === 'dark'
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('dae_ksu_theme', dark ? 'dark' : 'light')
  }, [dark])

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-slate-50 px-3 py-2.5 dark:border-slate-800/80 dark:bg-slate-950">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <div>
            <h1 className="text-base font-bold tracking-tight">dae for KernelSU</h1>
            <p className="text-[11px] text-slate-500">
              {isKernelSU() ? 'KernelSU Root Mode' : 'Preview / Mock Mode'}
            </p>
          </div>
          <button
            onClick={() => setDark((d) => !d)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-slate-600 border border-slate-200/70 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            aria-label="切换主题"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-2xl px-3 pb-24 pt-3">
        {tab === 'dashboard' && <DashboardPage onJumpTab={(t) => setTab(t)} />}
        {tab === 'proxies' && <ProxiesPage />}
        {tab === 'routing' && <RoutingDnsPage />}
        {tab === 'adg' && <AdgPage />}
        {tab === 'settings' && <SettingsPage />}
      </main>

      {/* Bottom Navigation */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-2xl items-center justify-around px-2 py-1.5">
          {NAV_ITEMS.map((item) => {
            const active = tab === item.id
            const Icon = item.icon
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition ${
                  active
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.3]' : ''}`} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}

export default App
