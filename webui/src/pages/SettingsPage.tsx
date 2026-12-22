import { useEffect, useState } from 'react'
import { CheckCircle2, FileCode2, RefreshCw, Save, SlidersHorizontal, Terminal, Trash2, XCircle, Cpu } from 'lucide-react'
import { api, notify } from '../lib/ksu'
import { parseGlobal, serializeGlobal } from '../lib/daeParser'
import type { BackupInfo, ConfigFileInfo, DaeGlobalConfig, EnvCheckData } from '../types'
import { Badge, Button, Card, Field, Switch, inputCls } from '../components/ui'

export function SettingsPage() {
  const [subTab, setSubTab] = useState<'global' | 'raw' | 'logs' | 'env'>('global')
  const [globalCfg, setGlobalCfg] = useState<DaeGlobalConfig | null>(null)
  const [files, setFiles] = useState<ConfigFileInfo[]>([])
  const [selectedFile, setSelectedFile] = useState('01-global.dae')
  const [rawContent, setRawContent] = useState('')
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [logTarget, setLogTarget] = useState<'dae' | 'adg' | 'watcher' | 'service'>('dae')
  const [logText, setLogText] = useState('')
  const [env, setEnv] = useState<EnvCheckData | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api.configRead('01-global.dae').then((r) => setGlobalCfg(parseGlobal(r.content))).catch(() => {})
    api.configList().then(setFiles).catch(() => {})
    api.configBackups().then(setBackups).catch(() => {})
    api.envCheck().then(setEnv).catch(() => {})
  }, [])

  useEffect(() => {
    if (subTab === 'raw') {
      api.configRead(selectedFile).then((r) => setRawContent(r.content)).catch((e) => notify(String(e)))
    } else if (subTab === 'logs') {
      api.readLog(logTarget).then((r) => setLogText(r.content || '(暂无日志)')).catch((e) => notify(String(e)))
    } else if (subTab === 'env') {
      api.envCheck().then(setEnv).catch(() => {})
    }
  }, [subTab, selectedFile, logTarget])

  const saveGlobal = async () => {
    if (!globalCfg) return
    setSaving(true)
    try {
      await api.configWrite('01-global.dae', serializeGlobal(globalCfg))
      notify('全局配置已保存')
    } catch (e) {
      notify(`校验/保存失败: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const saveRaw = async () => {
    setSaving(true)
    try {
      await api.configWrite(selectedFile, rawContent)
      notify(`${selectedFile} 已校验并保存`)
      api.configBackups().then(setBackups).catch(() => {})
    } catch (e) {
      notify(`保存失败: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-2xl bg-slate-200/70 p-1 text-xs font-semibold dark:bg-slate-800/80">
        {[
          { id: 'global' as const, label: '全局', icon: SlidersHorizontal },
          { id: 'raw' as const, label: '原始配置', icon: FileCode2 },
          { id: 'logs' as const, label: '日志', icon: Terminal },
          { id: 'env' as const, label: '诊断', icon: Cpu },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id)}
            className={`flex flex-1 items-center justify-center gap-1 rounded-xl py-2 transition ${
              subTab === t.id
                ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <t.icon className="h-3.5 w-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {/* Global Parameters */}
      {subTab === 'global' && globalCfg && (
        <div className="space-y-3">
          <Card className="space-y-3">
            <h3 className="text-sm font-semibold">基础与接口</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="TPROXY 端口">
                <input className={inputCls} value={globalCfg.tproxy_port} onChange={(e) => setGlobalCfg({ ...globalCfg, tproxy_port: e.target.value })} />
              </Field>
              <Field label="日志级别">
                <select className={inputCls} value={globalCfg.log_level} onChange={(e) => setGlobalCfg({ ...globalCfg, log_level: e.target.value as DaeGlobalConfig['log_level'] })}>
                  {['error', 'warn', 'info', 'debug', 'trace'].map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </Field>
              <Field label="WAN 接口">
                <input className={inputCls} value={globalCfg.wan_interface} onChange={(e) => setGlobalCfg({ ...globalCfg, wan_interface: e.target.value })} />
              </Field>
              <Field label="LAN / 热点接口">
                <input className={inputCls} placeholder="ap0" value={globalCfg.lan_interface} onChange={(e) => setGlobalCfg({ ...globalCfg, lan_interface: e.target.value })} />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
              <label className="flex items-center justify-between">
                <span>自动配置内核参数 (auto_config_kernel_parameter)</span>
                <Switch checked={globalCfg.auto_config_kernel_parameter} onChange={(v) => setGlobalCfg({ ...globalCfg, auto_config_kernel_parameter: v })} />
              </label>
              <label className="flex items-center justify-between">
                <span>保护 TPROXY 端口 (tproxy_port_protect)</span>
                <Switch checked={globalCfg.tproxy_port_protect} onChange={(v) => setGlobalCfg({ ...globalCfg, tproxy_port_protect: v })} />
              </label>
              <label className="flex items-center justify-between">
                <span>本机 TCP 快速重定向</span>
                <Switch checked={globalCfg.enable_local_tcp_fast_redirect} onChange={(v) => setGlobalCfg({ ...globalCfg, enable_local_tcp_fast_redirect: v })} />
              </label>
              <label className="flex items-center justify-between">
                <span>允许不安全 TLS (allow_insecure)</span>
                <Switch checked={globalCfg.allow_insecure} onChange={(v) => setGlobalCfg({ ...globalCfg, allow_insecure: v })} />
              </label>
            </div>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-sm font-semibold">拨号、TLS 与连通性检测</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Dial Mode">
                <select className={inputCls} value={globalCfg.dial_mode} onChange={(e) => setGlobalCfg({ ...globalCfg, dial_mode: e.target.value as DaeGlobalConfig['dial_mode'] })}>
                  {['ip', 'domain', 'domain+', 'domain++'].map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </Field>
              <Field label="TLS 实现">
                <select className={inputCls} value={globalCfg.tls_implementation} onChange={(e) => setGlobalCfg({ ...globalCfg, tls_implementation: e.target.value as DaeGlobalConfig['tls_implementation'] })}>
                  <option value="tls">tls</option>
                  <option value="utls">utls</option>
                </select>
              </Field>
              <Field label="检查间隔">
                <input className={inputCls} value={globalCfg.check_interval} onChange={(e) => setGlobalCfg({ ...globalCfg, check_interval: e.target.value })} />
              </Field>
              <Field label="容忍延迟">
                <input className={inputCls} value={globalCfg.check_tolerance} onChange={(e) => setGlobalCfg({ ...globalCfg, check_tolerance: e.target.value })} />
              </Field>
            </div>
            <Field label="TCP 检查 URL">
              <input className={`${inputCls} font-mono text-xs`} value={globalCfg.tcp_check_url} onChange={(e) => setGlobalCfg({ ...globalCfg, tcp_check_url: e.target.value })} />
            </Field>
            <Field label="UDP 检查 DNS">
              <input className={`${inputCls} font-mono text-xs`} value={globalCfg.udp_check_dns} onChange={(e) => setGlobalCfg({ ...globalCfg, udp_check_dns: e.target.value })} />
            </Field>
            <Field label="Fallback Resolver">
              <input className={`${inputCls} font-mono text-xs`} value={globalCfg.fallback_resolver} onChange={(e) => setGlobalCfg({ ...globalCfg, fallback_resolver: e.target.value })} />
            </Field>
            <label className="flex items-center justify-between text-xs">
              <span>TLS 分片 (tls_fragment)</span>
              <Switch checked={globalCfg.tls_fragment} onChange={(v) => setGlobalCfg({ ...globalCfg, tls_fragment: v })} />
            </label>
            <label className="flex items-center justify-between text-xs">
              <span>启用 MPTCP</span>
              <Switch checked={globalCfg.mptcp} onChange={(v) => setGlobalCfg({ ...globalCfg, mptcp: v })} />
            </label>
          </Card>

          <Button variant="primary" className="w-full" disabled={saving} onClick={saveGlobal}>
            <Save className="h-4 w-4" /> 保存全局配置
          </Button>
        </div>
      )}

      {/* Raw Config Editor */}
      {subTab === 'raw' && (
        <div className="space-y-3">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {files.map((f) => (
              <button
                key={f.name}
                onClick={() => setSelectedFile(f.name)}
                className={`shrink-0 rounded-xl px-3 py-1.5 font-mono text-xs font-medium transition ${
                  selectedFile === f.name
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {f.name}
              </button>
            ))}
          </div>

          <Card className="p-2">
            <textarea
              rows={16}
              spellCheck={false}
              className="w-full resize-y rounded-xl bg-slate-950 p-3 font-mono text-xs leading-relaxed text-emerald-300 focus:outline-none"
              value={rawContent}
              onChange={(e) => setRawContent(e.target.value)}
            />
          </Card>

          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => api.daeAction('validate').then(() => notify('配置校验通过')).catch((e) => notify(String(e)))}>
              校验配置
            </Button>
            <Button variant="primary" className="flex-1" disabled={saving} onClick={saveRaw}>
              <Save className="h-4 w-4" /> 校验并保存 {selectedFile}
            </Button>
          </div>

          {backups.length > 0 && (
            <Card className="space-y-2">
              <div className="text-xs font-semibold text-slate-500">历史快照备份</div>
              {backups.slice(0, 5).map((b) => (
                <div key={b.name} className="flex items-center justify-between text-xs">
                  <span className="truncate font-mono">{b.name}</span>
                  <Button size="sm" variant="secondary" onClick={() => api.configRestore(b.name).then(() => notify(`已恢复 ${b.name}`)).catch((e) => notify(String(e)))}>
                    恢复
                  </Button>
                </div>
              ))}
            </Card>
          )}
        </div>
      )}

      {/* Logs */}
      {subTab === 'logs' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5">
              {(['dae', 'adg', 'watcher', 'service'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setLogTarget(t)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold uppercase ${
                    logTarget === t
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="flex gap-1">
              <Button size="sm" variant="secondary" onClick={() => api.readLog(logTarget).then((r) => setLogText(r.content || '(暂无日志)'))}>
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
              <Button size="sm" variant="danger" onClick={() => api.clearLog(logTarget).then(() => setLogText('(已清空)'))}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
          <pre className="max-h-[60vh] overflow-auto rounded-2xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
            {logText}
          </pre>
        </div>
      )}

      {/* Env Diagnostics */}
      {subTab === 'env' && env && (
        <div className="space-y-3">
          <Card className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">内核与运行环境</h3>
              <Badge variant={env.kernel_ok && env.btf_ok ? 'success' : 'danger'}>
                {env.kernel_ok && env.btf_ok ? '满足要求' : '存在缺失项'}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>内核: <span className="font-mono font-semibold">{env.kernel_version}</span></div>
              <div>架构: <span className="font-mono font-semibold">{env.arch}</span></div>
              <div>BTF: {env.btf_ok ? '✅ 正常' : '❌ 缺失'}</div>
              <div>BPF FS: {env.bpffs_ok ? '✅ 已挂载' : '❌ 未挂载'}</div>
              <div>cgroupv2: {env.cgroupv2_ok ? '✅ 正常' : '❌ 缺失'}</div>
              <div>私人 DNS: <span className="font-mono">{env.private_dns_mode}</span></div>
              <div>dae 核心: {env.dae_bin_ok ? '✅ 已就绪' : '❌ 缺失'}</div>
              <div>ADG 核心: {env.adg_bin_ok ? '✅ 已就绪' : '⚠️ 未安装'}</div>
            </div>
          </Card>

          {env.config_readable && (
            <Card className="space-y-1.5">
              <h3 className="mb-2 text-sm font-semibold">eBPF 内核编译选项检查</h3>
              {env.kernel_configs.map((item) => (
                <div key={item.name} className="flex items-center justify-between font-mono text-xs">
                  <span className="flex items-center gap-1.5">
                    {item.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-rose-500" />
                    )}
                    {item.name}
                  </span>
                  <span className={item.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                    {item.value}
                  </span>
                </div>
              ))}
            </Card>
          )}
        </div>
      )}
    </div>
  )
}
