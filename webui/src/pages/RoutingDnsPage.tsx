import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Route, Save, ShieldCheck, Smartphone, Trash2, Globe2 } from 'lucide-react'
import { api, notify } from '../lib/ksu'
import {
  parseDns,
  parseRouting,
  serializeDns,
  serializeRouting,
} from '../lib/daeParser'
import type { AndroidApp, DaeDnsConfig, DaeRoutingConfig } from '../types'
import { Badge, Button, Card, Field, Switch, inputCls } from '../components/ui'

export function RoutingDnsPage() {
  const [subTab, setSubTab] = useState<'routing' | 'dns' | 'apps'>('routing')
  const [routing, setRouting] = useState<DaeRoutingConfig>({ rules: [], fallback: 'proxy' })
  const [dns, setDns] = useState<DaeDnsConfig>({
    upstreams: [],
    requestRules: [],
    requestFallback: 'googledns',
    responseRules: [],
    responseFallback: 'accept',
  })
  const [adgEnabled, setAdgEnabled] = useState(false)
  const [apps, setApps] = useState<AndroidApp[]>([])
  const [appQuery, setAppQuery] = useState('')
  const [showSystem, setShowSystem] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    Promise.all([
      api.configRead('06-routing.dae'),
      api.configRead('05-dns.dae'),
      api.getOverview(),
    ])
      .then(([r, d, ov]) => {
        setRouting(parseRouting(r.content))
        setDns(parseDns(d.content))
        setAdgEnabled(ov.adg.enabled)
      })
      .catch((e) => notify(`读取配置失败: ${String(e)}`))
  }, [])

  // Lazy-load Android app list only when the user opens the Per-App tab
  useEffect(() => {
    if (subTab === 'apps' && apps.length === 0) {
      api.appList().then(setApps).catch((e) => notify(`读取应用列表失败: ${String(e)}`))
    }
  }, [subTab, apps.length])

  const saveRouting = async () => {
    setSaving(true)
    try {
      await api.configWrite('06-routing.dae', serializeRouting(routing))
      notify('路由规则已保存')
    } catch (e) {
      notify(`保存失败: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const saveDns = async () => {
    setSaving(true)
    try {
      await api.configWrite('05-dns.dae', serializeDns(dns))
      notify('DNS 配置已保存')
    } catch (e) {
      notify(`保存失败: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const moveRule = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= routing.rules.length) return
    const next = [...routing.rules]
    const tmp = next[idx]
    next[idx] = next[target]
    next[target] = tmp
    setRouting({ ...routing, rules: next })
  }

  const addAppRule = (pkg: string, outbound: string) => {
    const cond = `pname(${pkg})`
    const existing = routing.rules.findIndex((r) => r.condition.trim() === cond)
    const next = [...routing.rules]
    if (existing >= 0) {
      next[existing] = { enabled: true, condition: cond, outbound, comment: 'per-app' }
    } else {
      next.unshift({ enabled: true, condition: cond, outbound, comment: 'per-app' })
    }
    setRouting({ ...routing, rules: next })
    notify(`已添加 ${pkg} -> ${outbound}（请点击保存）`)
  }

  const filteredApps = apps.filter((a) => {
    if (!showSystem && a.is_system) return false
    if (appQuery && !a.package.toLowerCase().includes(appQuery.toLowerCase())) return false
    return true
  })

  return (
    <div className="space-y-4">
      {/* Sub tabs */}
      <div className="flex gap-1.5 rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
        {[
          { id: 'routing' as const, label: '路由规则', icon: Route },
          { id: 'dns' as const, label: 'DNS 分流', icon: Globe2 },
          { id: 'apps' as const, label: '分应用', icon: Smartphone },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              subTab === t.id
                ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <t.icon className="h-3.5 w-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {/* Routing Rules */}
      {subTab === 'routing' && (
        <div className="space-y-3">
          {routing.rules.map((rule, idx) => (
            <Card key={idx} className={`space-y-2 p-3 ${!rule.enabled ? 'opacity-60' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={rule.enabled}
                    onChange={(v) => {
                      const next = [...routing.rules]
                      next[idx] = { ...rule, enabled: v }
                      setRouting({ ...routing, rules: next })
                    }}
                  />
                  {rule.comment && <Badge variant="neutral">{rule.comment}</Badge>}
                </div>
                <div className="flex items-center gap-0.5">
                  <Button size="sm" variant="ghost" onClick={() => moveRule(idx, -1)}>
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => moveRule(idx, 1)}>
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setRouting({ ...routing, rules: routing.rules.filter((_, i) => i !== idx) })}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  </Button>
                </div>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  className={`${inputCls} flex-1 font-mono text-xs`}
                  value={rule.condition}
                  placeholder="domain(geosite:cn) / dip(geoip:cn) / pname(...)"
                  onChange={(e) => {
                    const next = [...routing.rules]
                    next[idx] = { ...rule, condition: e.target.value }
                    setRouting({ ...routing, rules: next })
                  }}
                />
                <input
                  className={`${inputCls} font-mono text-xs sm:w-36`}
                  value={rule.outbound}
                  placeholder="direct / proxy / block"
                  onChange={(e) => {
                    const next = [...routing.rules]
                    next[idx] = { ...rule, outbound: e.target.value }
                    setRouting({ ...routing, rules: next })
                  }}
                />
              </div>
            </Card>
          ))}

          <Card>
            <Field label="默认回退 (fallback)">
              <input
                className={`${inputCls} font-mono text-xs`}
                value={routing.fallback}
                onChange={(e) => setRouting({ ...routing, fallback: e.target.value })}
              />
            </Field>
          </Card>

          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() =>
                setRouting({
                  ...routing,
                  rules: [...routing.rules, { enabled: true, condition: 'domain(geosite:cn)', outbound: 'direct' }],
                })
              }
            >
              <Plus className="h-4 w-4" /> 添加规则
            </Button>
            <Button variant="primary" className="flex-1" disabled={saving} onClick={saveRouting}>
              <Save className="h-4 w-4" /> 保存路由
            </Button>
          </div>
        </div>
      )}

      {/* DNS */}
      {subTab === 'dns' && (
        <div className="space-y-3">
          {adgEnabled && (
            <div className="flex items-center gap-2 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs text-indigo-700 dark:text-indigo-300">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>当前已开启 AdGuard Home 联动模式，dae DNS 请求会默认转发至本地 ADG。</span>
            </div>
          )}

          <Card className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">上游 DNS (upstream)</h3>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setDns({ ...dns, upstreams: [...dns.upstreams, { tag: 'newdns', value: 'udp://223.5.5.5:53' }] })}
              >
                <Plus className="h-3.5 w-3.5" /> 添加
              </Button>
            </div>
            {dns.upstreams.map((u, i) => (
              <div key={i} className="flex gap-1.5">
                <input
                  className={`${inputCls} w-28 font-mono text-xs`}
                  value={u.tag}
                  onChange={(e) => {
                    const next = [...dns.upstreams]
                    next[i] = { ...u, tag: e.target.value }
                    setDns({ ...dns, upstreams: next })
                  }}
                />
                <input
                  className={`${inputCls} flex-1 font-mono text-xs`}
                  value={u.value}
                  onChange={(e) => {
                    const next = [...dns.upstreams]
                    next[i] = { ...u, value: e.target.value }
                    setDns({ ...dns, upstreams: next })
                  }}
                />
                <Button size="sm" variant="ghost" onClick={() => setDns({ ...dns, upstreams: dns.upstreams.filter((_, j) => j !== i) })}>
                  <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                </Button>
              </div>
            ))}
          </Card>

          <Card className="space-y-2.5">
            <h3 className="text-sm font-semibold">Request 分流规则</h3>
            <textarea
              rows={5}
              className={`${inputCls} font-mono text-xs`}
              value={dns.requestRules.join('\n')}
              onChange={(e) => setDns({ ...dns, requestRules: e.target.value.split('\n') })}
            />
            <Field label="Request Fallback">
              <input
                className={`${inputCls} font-mono text-xs`}
                value={dns.requestFallback}
                onChange={(e) => setDns({ ...dns, requestFallback: e.target.value })}
              />
            </Field>
          </Card>

          <Card className="space-y-2.5">
            <h3 className="text-sm font-semibold">Response 分流规则</h3>
            <textarea
              rows={4}
              className={`${inputCls} font-mono text-xs`}
              value={dns.responseRules.join('\n')}
              onChange={(e) => setDns({ ...dns, responseRules: e.target.value.split('\n') })}
            />
            <Field label="Response Fallback">
              <input
                className={`${inputCls} font-mono text-xs`}
                value={dns.responseFallback}
                onChange={(e) => setDns({ ...dns, responseFallback: e.target.value })}
              />
            </Field>
          </Card>

          <Button variant="primary" className="w-full" disabled={saving} onClick={saveDns}>
            <Save className="h-4 w-4" /> 保存 DNS 配置
          </Button>
        </div>
      )}

      {/* Android Per-App */}
      {subTab === 'apps' && (
        <div className="space-y-3">
          <Card className="space-y-2.5">
            <input
              className={inputCls}
              placeholder="搜索应用包名 (例如 com.tencent.mm)"
              value={appQuery}
              onChange={(e) => setAppQuery(e.target.value)}
            />
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>显示系统应用 ({apps.length} 个应用)</span>
              <Switch checked={showSystem} onChange={setShowSystem} />
            </div>
          </Card>

          <div className="space-y-2">
            {filteredApps.map((app) => (
              <Card key={app.package} className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs font-semibold">{app.package}</div>
                  <div className="text-[11px] text-slate-400">
                    UID {app.uid} {app.is_system ? '· 系统应用' : ''}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="secondary" onClick={() => addAppRule(app.package, 'direct')}>直连</Button>
                  <Button size="sm" variant="secondary" onClick={() => addAppRule(app.package, 'proxy')}>代理</Button>
                  <Button size="sm" variant="danger" onClick={() => addAppRule(app.package, 'block')}>拦截</Button>
                </div>
              </Card>
            ))}
          </div>

          <Button variant="primary" className="w-full" disabled={saving} onClick={saveRouting}>
            <Save className="h-4 w-4" /> 保存应用路由规则
          </Button>
        </div>
      )}
    </div>
  )
}
