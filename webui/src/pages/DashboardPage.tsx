import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  Cpu,
  Database,
  Globe,
  Pause,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Shield,
  ShieldCheck,
  Stethoscope,
  Wifi,
} from 'lucide-react'
import { api, notify } from '../lib/ksu'
import type { AdgStats, OverviewData } from '../types'
import { Badge, Button, Card, Switch } from '../components/ui'

function formatUptime(sec: number): string {
  if (!sec || sec <= 0) return '0s'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  if (h > 0) return `${h}h${m}m`
  if (m > 0) return `${m}m${s}s`
  return `${s}s`
}

function formatMem(kb: number): string {
  if (!kb) return '0 MB'
  return `${(kb / 1024).toFixed(1)} MB`
}

function shortKernel(k: string | undefined): string {
  if (!k) return '—'
  // Keep meaningful version & tag, e.g. "6.6.126-android15" instead of overflowing
  const parts = k.split('-')
  return parts.length >= 2 ? `${parts[0]}-${parts[1]}` : k
}

export function DashboardPage({ onJumpTab }: { onJumpTab: (tab: 'adg' | 'settings') => void }) {
  const [data, setData] = useState<OverviewData | null>(null)
  const [adgStats, setAdgStats] = useState<AdgStats | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    try {
      const ov = await api.getOverview()
      setData(ov)
      if (ov.adg.running) {
        try {
          const st = await api.adgStats()
          setAdgStats(st)
        } catch {
          setAdgStats(null)
        }
      } else {
        setAdgStats(null)
      }
    } catch (e) {
      notify(`刷新状态失败: ${String(e)}`)
    }
  }

  useEffect(() => {
    refresh()
    const t = setInterval(() => {
      if (!document.hidden) refresh()
    }, 10000)
    return () => clearInterval(t)
  }, [])

  const handleDaeToggle = async (next: boolean) => {
    setBusy(true)
    try {
      await api.daeAction(next ? 'start' : 'stop')
      notify(next ? 'dae 已启动' : 'dae 已停止')
      await refresh()
    } catch (e) {
      notify(`操作失败: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const handleDaeAction = async (act: 'reload' | 'suspend' | 'restart') => {
    setBusy(true)
    try {
      await api.daeAction(act)
      notify(`dae ${act} 完成`)
      await refresh()
    } catch (e) {
      notify(`操作失败: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const handleAdgToggle = async (next: boolean) => {
    setBusy(true)
    try {
      await api.adgToggle(next)
      notify(next ? 'AdGuard Home 已开启并联动 DNS' : 'AdGuard Home 已关闭并恢复 dae DNS')
      await refresh()
    } catch (e) {
      notify(`ADG 切换失败: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const handleHotspotToggle = async (next: boolean) => {
    setBusy(true)
    try {
      await api.setModuleConf('HOTSPOT_PROXY', next)
      notify(next ? '热点透明代理已开启' : '热点透明代理已关闭')
      await refresh()
    } catch (e) {
      notify(`切换失败: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const handleGeodata = async () => {
    setBusy(true)
    try {
      await api.geodataUpdate()
      notify('GeoIP / GeoSite 更新完成')
    } catch (e) {
      notify(`更新失败: ${String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const blockRate =
    adgStats && adgStats.num_dns_queries > 0
      ? ((adgStats.num_blocked_filtering / adgStats.num_dns_queries) * 100).toFixed(1)
      : '0.0'

  const wanList = (data?.wan || '').split(',').filter(Boolean)
  const primaryWan = wanList[0] || '未连接'
  const lanLabel = data?.lan ? `LAN: ${data.lan}` : 'LAN: 无热点'

  return (
    <div className="space-y-3">
      {/* Private DNS warning */}
      {data && data.private_dns && data.private_dns !== 'off' && data.private_dns !== 'unknown' && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">检测到系统「私人 DNS」已开启 ({data.private_dns})</p>
            <p className="mt-0.5 opacity-90">
              Android 私人 DNS (DoT 853) 会绕过 53 端口拦截，建议在系统设置中关闭。
            </p>
          </div>
        </div>
      )}

      {/* Main dae Control Card */}
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                data?.dae.running
                  ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              <Globe className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-[15px] font-bold">dae 透明代理</h2>
                <Badge variant={data?.dae.running ? 'success' : 'neutral'}>
                  {data?.dae.running ? '运行中' : '已停止'}
                </Badge>
              </div>
              <p className="mt-0.5 truncate whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
                {data?.dae.running
                  ? `PID ${data.dae.pid} · ${formatMem(data.dae.mem_kb)} · ${formatUptime(data.dae.uptime_s)}`
                  : data?.dae.bin_ok === false
                    ? '未检测到 dae 二进制'
                    : 'eBPF 透明代理未启动'}
              </p>
            </div>
          </div>
          <Switch tone="emerald" checked={!!data?.dae.running} disabled={busy} onChange={handleDaeToggle} />
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2">
          <Button size="sm" variant="secondary" disabled={busy || !data?.dae.running} onClick={() => handleDaeAction('reload')}>
            <RefreshCw className="h-3.5 w-3.5" /> 热重载
          </Button>
          <Button size="sm" variant="secondary" disabled={busy || !data?.dae.running} onClick={() => handleDaeAction('suspend')}>
            <Pause className="h-3.5 w-3.5" /> 挂起
          </Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => handleDaeAction('restart')}>
            <RotateCw className="h-3.5 w-3.5" /> 重启
          </Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={refresh}>
            <RotateCcw className="h-3.5 w-3.5" /> 刷新
          </Button>
        </div>
      </Card>

      {/* ADG Toggle Card */}
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                data?.adg.running
                  ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {data?.adg.running ? <ShieldCheck className="h-5 w-5" /> : <Shield className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="truncate text-[15px] font-semibold">AdGuard Home</h3>
                <Badge variant={data?.adg.running ? 'success' : 'neutral'}>
                  {data?.adg.running ? `:${data.adg.dns_port}` : data?.adg.enabled ? '待启动' : '已关闭'}
                </Badge>
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                开启后接管 DNS 并自动防回环
              </p>
            </div>
          </div>
          <Switch tone="emerald" checked={!!data?.adg.enabled} disabled={busy} onChange={handleAdgToggle} />
        </div>

        {adgStats && (
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="rounded-xl bg-slate-50 p-2 text-center dark:bg-slate-800/60">
              <div className="text-sm font-bold">{adgStats.num_dns_queries.toLocaleString()}</div>
              <div className="text-[11px] text-slate-500">DNS 查询</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-2 text-center dark:bg-slate-800/60">
              <div className="text-sm font-bold text-rose-600 dark:text-rose-400">
                {adgStats.num_blocked_filtering.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500">拦截 {blockRate}%</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-2 text-center dark:bg-slate-800/60">
              <div className="text-sm font-bold">{(adgStats.avg_processing_time * 1000).toFixed(1)}ms</div>
              <div className="text-[11px] text-slate-500">平均耗时</div>
            </div>
          </div>
        )}
      </Card>

      {/* Independent Hotspot Proxy Card (aligned with cards above) */}
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                data?.hotspot_proxy
                  ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              <Wifi className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-[15px] font-semibold">热点共享透明代理</h3>
              <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                代理连接本机热点的设备流量
              </p>
            </div>
          </div>
          <Switch tone="emerald" checked={!!data?.hotspot_proxy} disabled={busy} onChange={handleHotspotToggle} />
        </div>
      </Card>

      {/* Symmetrical Status Cards */}
      <div className="grid grid-cols-2 gap-3">
        <Card className="flex flex-col justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Cpu className="h-3.5 w-3.5 shrink-0" /> 内核 / BTF
          </div>
          <div className="truncate font-mono text-sm font-semibold" title={data?.kernel}>
            {shortKernel(data?.kernel)}
          </div>
          <div>
            <Badge variant={data?.btf ? 'success' : 'danger'}>
              {data?.btf ? 'BTF 已支持' : '缺少 BTF'}
            </Badge>
          </div>
        </Card>

        <Card className="flex flex-col justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Wifi className="h-3.5 w-3.5 shrink-0" /> 活跃网卡
          </div>
          <div className="truncate font-mono text-sm font-semibold" title={data?.wan}>
            {primaryWan}
          </div>
          <div>
            <Badge variant={data?.lan ? 'info' : 'neutral'}>{lanLabel}</Badge>
          </div>
        </Card>
      </div>

      {/* Quick Actions */}
      <Card>
        <div className="mb-2.5 text-xs font-semibold text-slate-500">快捷工具</div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="sm" disabled={busy} onClick={handleGeodata}>
            <Database className="h-3.5 w-3.5" /> 更新 GeoIP/Site
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onJumpTab('adg')}>
            <Shield className="h-3.5 w-3.5" /> ADG 规则与日志
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onJumpTab('settings')}>
            <Stethoscope className="h-3.5 w-3.5" /> 内核环境诊断
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => api.configBackup().then((r) => notify(`已创建备份 ${r.created}`)).catch((e) => notify(String(e)))}
          >
            <Archive className="h-3.5 w-3.5" /> 立即备份配置
          </Button>
        </div>
      </Card>
    </div>
  )
}
