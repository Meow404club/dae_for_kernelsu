import { useEffect, useState } from 'react'
import { Download, ExternalLink, Filter, ListChecks, RefreshCw, Shield, ShieldCheck } from 'lucide-react'
import { api, notify } from '../lib/ksu'
import type {
  AdgFilterItem,
  AdgQueryLogItem,
  AdgRewriteItem,
  AdgServiceStatus,
  AdgStats,
} from '../types'
import { Badge, Button, Card, Switch, inputCls } from '../components/ui'

export function AdgPage() {
  const [status, setStatus] = useState<AdgServiceStatus | null>(null)
  const [stats, setStats] = useState<AdgStats | null>(null)
  const [logs, setLogs] = useState<AdgQueryLogItem[]>([])
  const [filters, setFilters] = useState<AdgFilterItem[]>([])
  const [userRules, setUserRules] = useState<string[]>([])
  const [rewrites, setRewrites] = useState<AdgRewriteItem[]>([])
  const [newRewrite, setNewRewrite] = useState({ domain: '', answer: '' })
  const [subTab, setSubTab] = useState<'overview' | 'filters' | 'logs' | 'rewrites'>('overview')
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    try {
      const ov = await api.getOverview()
      setStatus(ov.adg)
      if (ov.adg.running) {
        const [st, ql, fl, rw] = await Promise.all([
          api.adgStats().catch(() => null),
          api.adgQueryLog().catch(() => ({ data: [] })),
          api.adgFiltering().catch(() => ({ enabled: false, filters: [], user_rules: [] })),
          api.adgRewrites().catch(() => []),
        ])
        setStats(st)
        setLogs(ql.data || [])
        setFilters(fl.filters || [])
        setUserRules(fl.user_rules || [])
        setRewrites(Array.isArray(rw) ? rw : [])
      }
    } catch (e) {
      notify(`ADG 状态加载失败: ${String(e)}`)
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  const toggleAdg = async (next: boolean) => {
    setBusy(true)
    try {
      await api.adgToggle(next)
      notify(next ? 'AdGuard Home 已启用' : 'AdGuard Home 已关闭')
      await refresh()
    } catch (e) {
      notify(`操作失败: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const saveUserRules = async () => {
    try {
      await api.adgApi('POST', '/control/filtering/set_rules', { rules: userRules })
      notify('自定义规则已更新')
    } catch (e) {
      notify(`保存失败: ${String(e)}`)
    }
  }

  const addRewrite = async () => {
    if (!newRewrite.domain || !newRewrite.answer) return
    try {
      await api.adgApi('POST', '/control/rewrite/add', newRewrite)
      setNewRewrite({ domain: '', answer: '' })
      notify('DNS 重写已添加')
      await refresh()
    } catch (e) {
      notify(`添加失败: ${String(e)}`)
    }
  }

  const installOrUpdateAdg = async () => {
    setBusy(true)
    notify('正在下载最新 AdGuard Home...')
    try {
      const res = await api.adgAction('update')
      notify(res.output || 'AdGuard Home 已更新到最新版本')
      await refresh()
    } catch (e) {
      notify(`下载失败: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${status?.enabled ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'}`}>
              {status?.enabled ? <ShieldCheck className="h-5 w-5" /> : <Shield className="h-5 w-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold">AdGuard Home</h2>
                <Badge variant={status?.running ? 'success' : 'neutral'}>
                  {status?.running ? '运行中' : '未运行'}
                </Badge>
              </div>
              <p className="text-xs text-slate-500">
                DNS {status?.bind_addr || '127.0.0.1'}:{status?.dns_port || 5353} · Web :{status?.web_port || 3000}
              </p>
            </div>
          </div>
          <Switch checked={!!status?.enabled} disabled={busy} onChange={toggleAdg} />
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={busy} onClick={refresh}>
            <RefreshCw className="h-3.5 w-3.5" /> 刷新
          </Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={installOrUpdateAdg}>
            <Download className="h-3.5 w-3.5" /> {status?.bin_ok ? '更新最新版' : '下载最新版'}
          </Button>
          {status?.running && (
            <a
              href={`http://${status.bind_addr}:${status.web_port}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100"
            >
              <ExternalLink className="h-3.5 w-3.5" /> 原生面板
            </a>
          )}
        </div>
      </Card>

      {!status?.running ? (
        <Card className="py-10 text-center text-sm text-slate-500">
          请先打开右上角开关启动 AdGuard Home，再管理过滤规则、DNS 重写与查询日志。
        </Card>
      ) : (
        <>
          <div className="flex gap-1 rounded-2xl bg-slate-200/70 p-1 text-xs font-semibold dark:bg-slate-800/80">
            {[
              { id: 'overview' as const, label: '统计' },
              { id: 'filters' as const, label: '过滤规则' },
              { id: 'logs' as const, label: '查询日志' },
              { id: 'rewrites' as const, label: 'DNS 重写' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id)}
                className={`flex-1 rounded-xl py-2 transition ${
                  subTab === t.id
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {subTab === 'overview' && stats && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Card className="p-3.5">
                  <div className="text-xs text-slate-500">总 DNS 查询</div>
                  <div className="mt-1 text-xl font-bold">{stats.num_dns_queries.toLocaleString()}</div>
                </Card>
                <Card className="p-3.5">
                  <div className="text-xs text-slate-500">过滤拦截</div>
                  <div className="mt-1 text-xl font-bold text-rose-600 dark:text-rose-400">
                    {stats.num_blocked_filtering.toLocaleString()}
                  </div>
                </Card>
              </div>
              <Card className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-500">Top 拦截域名</h3>
                {stats.top_blocked_domains.map((item, i) => {
                  const [dom, cnt] = Object.entries(item)[0] || ['', 0]
                  return (
                    <div key={i} className="flex justify-between font-mono text-xs">
                      <span className="truncate">{dom}</span>
                      <span className="text-rose-500">{cnt}</span>
                    </div>
                  )
                })}
              </Card>
            </div>
          )}

          {subTab === 'filters' && (
            <div className="space-y-3">
              {filters.map((f) => (
                <Card key={f.id} className="flex items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-semibold">
                      <Filter className="h-3.5 w-3.5 text-indigo-500" />
                      <span className="truncate">{f.name}</span>
                    </div>
                    <div className="truncate text-[11px] text-slate-400">{f.url}</div>
                    {f.rules_count !== undefined && (
                      <div className="text-[11px] text-slate-500">{f.rules_count.toLocaleString()} 条规则</div>
                    )}
                  </div>
                  <Badge variant={f.enabled ? 'success' : 'neutral'}>{f.enabled ? '已启用' : '已禁用'}</Badge>
                </Card>
              ))}

              <Card className="space-y-2">
                <div className="flex items-center gap-1.5 text-sm font-semibold">
                  <ListChecks className="h-4 w-4" /> 自定义规则 (AdBlock 语法)
                </div>
                <textarea
                  rows={6}
                  className={`${inputCls} font-mono text-xs`}
                  value={userRules.join('\n')}
                  onChange={(e) => setUserRules(e.target.value.split('\n'))}
                  placeholder="||ads.example.com^"
                />
                <Button variant="primary" size="sm" onClick={saveUserRules}>保存自定义规则</Button>
              </Card>
            </div>
          )}

          {subTab === 'logs' && (
            <div className="space-y-2">
              {logs.map((l, i) => (
                <Card key={i} className="p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-xs font-semibold">{l.question.name}</span>
                    <Badge variant={l.reason.includes('Blocked') || l.reason.includes('FilteredBlack') ? 'danger' : 'success'}>
                      {l.question.type}
                    </Badge>
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                    <span>{l.time} · {l.reason}</span>
                    <span>{l.elapsedMs}ms</span>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {subTab === 'rewrites' && (
            <div className="space-y-3">
              <Card className="space-y-2">
                <div className="flex gap-2">
                  <input
                    className={`${inputCls} font-mono text-xs`}
                    placeholder="域名 (如 router.local)"
                    value={newRewrite.domain}
                    onChange={(e) => setNewRewrite({ ...newRewrite, domain: e.target.value })}
                  />
                  <input
                    className={`${inputCls} font-mono text-xs`}
                    placeholder="指向 IP/域名"
                    value={newRewrite.answer}
                    onChange={(e) => setNewRewrite({ ...newRewrite, answer: e.target.value })}
                  />
                </div>
                <Button size="sm" variant="primary" onClick={addRewrite}>添加重写</Button>
              </Card>
              {rewrites.map((r, i) => (
                <Card key={i} className="flex items-center justify-between p-3 font-mono text-xs">
                  <span>{r.domain}</span>
                  <span className="text-indigo-500">→ {r.answer}</span>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
