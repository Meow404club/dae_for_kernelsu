import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRightLeft,
  Check,
  Layers,
  Plus,
  Rss,
  Save,
  Search,
  Server,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react'
import { api, notify } from '../lib/ksu'
import { convertClashYamlToDaeNodes } from '../lib/clashConverter'
import {
  parseGroups,
  parseKeyValueBlock,
  serializeGroups,
  serializeKeyValueBlock,
} from '../lib/daeParser'
import type { DaeGroup, DaeKeyValue } from '../types'
import { Badge, Button, Card, Field, inputCls } from '../components/ui'

const POLICIES = ['min_moving_avg', 'min', 'min_avg10', 'random', 'fixed(0)']

function detectProto(uri: string): string {
  const idx = uri.indexOf('://')
  return idx > 0 ? uri.slice(0, idx).toUpperCase() : 'UNKNOWN'
}

function getNodeDisplayName(n: DaeKeyValue): string {
  const hashIdx = n.value.indexOf('#')
  if (hashIdx > 0) {
    try {
      const dec = decodeURIComponent(n.value.slice(hashIdx + 1))
      if (dec.trim()) return dec.trim()
    } catch {
      return n.value.slice(hashIdx + 1)
    }
  }
  return n.tag
}

function getNodeHost(uri: string): string {
  try {
    const u = new URL(uri)
    if (u.host) return u.host
  } catch {
    // ignore (e.g. base64 vmess)
  }
  const at = uri.indexOf('@')
  if (at > 0) {
    const rest = uri.slice(at + 1)
    return rest.split(/[?#]/)[0] || ''
  }
  return ''
}

function getPinnedNodeTag(g?: DaeGroup): string | null {
  if (!g) return null
  for (const f of g.filters) {
    const m = f.match(/^name\(\s*'([^']+)'\s*\)$/)
    if (m) return m[1]
  }
  return null
}

export function ProxiesPage() {
  const [subTab, setSubTab] = useState<'select' | 'groups' | 'subs' | 'nodes'>('select')
  const [subs, setSubs] = useState<DaeKeyValue[]>([])
  const [nodes, setNodes] = useState<DaeKeyValue[]>([])
  const [groups, setGroups] = useState<DaeGroup[]>([])
  const [activeGroupIdx, setActiveGroupIdx] = useState(0)
  const [nodeQuery, setNodeQuery] = useState('')
  const [saving, setSaving] = useState(false)

  const loadAll = async () => {
    try {
      const [s, n, g] = await Promise.all([
        api.configRead('02-subscription.dae'),
        api.configRead('03-node.dae'),
        api.configRead('04-group.dae'),
      ])
      setSubs(parseKeyValueBlock(s.content))
      setNodes(parseKeyValueBlock(n.content))
      setGroups(parseGroups(g.content))
    } catch (e) {
      notify(`读取代理配置失败: ${String(e)}`)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const activeGroup = groups[activeGroupIdx] || groups[0]
  const pinnedTag = getPinnedNodeTag(activeGroup)

  const filteredNodes = useMemo(() => {
    const q = nodeQuery.trim().toLowerCase()
    if (!q) return nodes
    return nodes.filter((n) => {
      const name = getNodeDisplayName(n).toLowerCase()
      const host = getNodeHost(n.value).toLowerCase()
      return (
        n.tag.toLowerCase().includes(q) ||
        name.includes(q) ||
        host.includes(q) ||
        detectProto(n.value).toLowerCase().includes(q)
      )
    })
  }, [nodes, nodeQuery])

  const selectNodeForGroup = async (tag: string | null) => {
    if (!activeGroup) {
      notify('请先在「分组」中创建分组（如 proxy）')
      return
    }
    setSaving(true)
    try {
      const next = groups.map((g, i) => {
        if (i !== activeGroupIdx) return g
        if (tag === null) {
          // Restore automatic selection
          const cleaned = g.filters.filter((f) => !/^name\(\s*'[^']+'\s*\)$/.test(f.trim()))
          return {
            ...g,
            filters: cleaned.length > 0 ? cleaned : ["!name(keyword: 'Expire', keyword: 'Traffic')"],
            policy: g.policy === 'fixed(0)' ? 'min_moving_avg' : g.policy,
          }
        }
        return {
          ...g,
          filters: [`name('${tag}')`],
          policy: 'fixed(0)',
        }
      })
      await api.configWrite('04-group.dae', serializeGroups(next))
      setGroups(next)
      await api.daeAction('reload').catch(() => {})
      notify(tag ? `已切换 [${activeGroup.name}] → ${tag}` : `已切换 [${activeGroup.name}] 为自动测速`)
    } catch (e) {
      notify(`切换失败: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const saveSubs = async () => {
    setSaving(true)
    try {
      await api.configWrite('02-subscription.dae', serializeKeyValueBlock('subscription', subs))
      notify('订阅配置已保存')
    } catch (e) {
      notify(`保存失败: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const saveNodes = async () => {
    setSaving(true)
    try {
      await api.configWrite('03-node.dae', serializeKeyValueBlock('node', nodes))
      notify('节点配置已保存')
    } catch (e) {
      notify(`保存失败: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const saveGroups = async () => {
    setSaving(true)
    try {
      await api.configWrite('04-group.dae', serializeGroups(groups))
      notify('分组配置已保存')
    } catch (e) {
      notify(`保存失败: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const convertClashSub = async (url: string) => {
    if (!url.trim()) {
      notify('请先填写订阅 URL')
      return
    }
    setSaving(true)
    notify('正在拉取并转换 Clash 订阅...')
    try {
      const { content } = await api.fetchUrl(url.trim())
      const res = convertClashYamlToDaeNodes(content)
      if (res.nodes.length === 0) {
        notify('未转换出可用节点')
        return
      }
      await api.configWrite('03-node.dae', serializeKeyValueBlock('node', res.nodes))
      setNodes(res.nodes)
      notify(`已转换 ${res.nodes.length}/${res.total} 个节点（跳过 ${res.skipped} 个）`)
      setSubTab('select')
    } catch (e) {
      notify(`转换失败: ${String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Sub-navigation pills */}
      <div className="flex gap-1 rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800/80">
        {[
          { id: 'select' as const, label: '选择节点', icon: Zap },
          { id: 'groups' as const, label: `分组 (${groups.length})`, icon: Layers },
          { id: 'subs' as const, label: `订阅 (${subs.length})`, icon: Rss },
          { id: 'nodes' as const, label: `编辑 (${nodes.length})`, icon: Server },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id)}
            className={`flex flex-1 items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold transition ${
              subTab === t.id
                ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <t.icon className="h-3.5 w-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {/* Node Selector */}
      {subTab === 'select' && (
        <div className="space-y-3">
          {/* Group selector chips */}
          {groups.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {groups.map((g, i) => (
                <button
                  key={g.name}
                  onClick={() => setActiveGroupIdx(i)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    i === activeGroupIdx
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {g.name}
                </button>
              ))}
            </div>
          )}

          {/* Auto mode + Search */}
          <Card className="space-y-2.5 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                  <span>当前策略：{pinnedTag ? `手动固定 (${pinnedTag})` : activeGroup?.policy || '自动'}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  共 {nodes.length} 个节点 · 点击节点卡片立即切换并热重载
                </div>
              </div>
              <Button
                size="sm"
                variant={!pinnedTag ? 'primary' : 'secondary'}
                disabled={saving}
                onClick={() => selectNodeForGroup(null)}
              >
                自动测速
              </Button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className={`${inputCls} pl-9`}
                placeholder="搜索节点名称 / 地区 / 协议 / 域名..."
                value={nodeQuery}
                onChange={(e) => setNodeQuery(e.target.value)}
              />
            </div>
          </Card>

          {nodes.length === 0 ? (
            <Card className="py-10 text-center text-xs text-slate-400">
              暂无可用节点，请先前往「订阅」转换 Clash 订阅或在「编辑」页添加节点。
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filteredNodes.slice(0, 120).map((n) => {
                const selected = pinnedTag === n.tag
                const name = getNodeDisplayName(n)
                const host = getNodeHost(n.value)
                return (
                  <button
                    key={n.tag}
                    disabled={saving}
                    onClick={() => selectNodeForGroup(n.tag)}
                    className={`flex items-center justify-between gap-2 rounded-2xl border p-3 text-left transition active:scale-[0.99] disabled:opacity-60 ${
                      selected
                        ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-500/10'
                        : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {name}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <Badge variant={selected ? 'info' : 'neutral'}>{detectProto(n.value)}</Badge>
                        {host && <span className="truncate font-mono text-[10px] text-slate-400">{host}</span>}
                      </div>
                    </div>
                    {selected && (
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white">
                        <Check className="h-3.5 w-3.5" />
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          )}
          {filteredNodes.length > 120 && (
            <p className="text-center text-[11px] text-slate-400">
              已显示前 120 / {filteredNodes.length} 个节点，请使用搜索框快速筛选。
            </p>
          )}
        </div>
      )}

      {/* Groups */}
      {subTab === 'groups' && (
        <div className="space-y-3">
          {groups.map((g, idx) => (
            <Card key={idx} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <input
                  className={`${inputCls} max-w-[180px] font-semibold`}
                  value={g.name}
                  placeholder="分组名称"
                  onChange={(e) => {
                    const next = [...groups]
                    next[idx] = { ...g, name: e.target.value }
                    setGroups(next)
                  }}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setGroups(groups.filter((_, i) => i !== idx))}
                >
                  <Trash2 className="h-4 w-4 text-rose-500" />
                </Button>
              </div>

              <Field label="调度策略 (policy)">
                <select
                  className={inputCls}
                  value={g.policy}
                  onChange={(e) => {
                    const next = [...groups]
                    next[idx] = { ...g, policy: e.target.value }
                    setGroups(next)
                  }}
                >
                  {POLICIES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                  {!POLICIES.includes(g.policy) && <option value={g.policy}>{g.policy}</option>}
                </select>
              </Field>

              <Field label="筛选条件 (filter)" hint="支持 subtag / name(keyword/regex)">
                <div className="space-y-1.5">
                  {g.filters.map((f, fi) => (
                    <div key={fi} className="flex gap-1.5">
                      <input
                        className={`${inputCls} font-mono text-xs`}
                        value={f}
                        placeholder="subtag(main_sub) && !name(keyword: 'Expire')"
                        onChange={(e) => {
                          const next = [...groups]
                          const nf = [...g.filters]
                          nf[fi] = e.target.value
                          next[idx] = { ...g, filters: nf }
                          setGroups(next)
                        }}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          const next = [...groups]
                          next[idx] = { ...g, filters: g.filters.filter((_, j) => j !== fi) }
                          setGroups(next)
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const next = [...groups]
                      next[idx] = { ...g, filters: [...g.filters, "name(keyword: '')"] }
                      setGroups(next)
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> 添加筛选规则
                  </Button>
                </div>
              </Field>

              <div className="grid grid-cols-2 gap-2">
                <Field label="检查间隔 (可选)">
                  <input
                    className={inputCls}
                    placeholder="30s"
                    value={g.check_interval || ''}
                    onChange={(e) => {
                      const next = [...groups]
                      next[idx] = { ...g, check_interval: e.target.value }
                      setGroups(next)
                    }}
                  />
                </Field>
                <Field label="TCP 检查 URL (可选)">
                  <input
                    className={inputCls}
                    placeholder="'http://cp.cloudflare.com,1.1.1.1'"
                    value={g.tcp_check_url || ''}
                    onChange={(e) => {
                      const next = [...groups]
                      next[idx] = { ...g, tcp_check_url: e.target.value }
                      setGroups(next)
                    }}
                  />
                </Field>
              </div>
            </Card>
          ))}

          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setGroups([...groups, { name: `group_${groups.length + 1}`, filters: [], policy: 'min_moving_avg' }])}
            >
              <Plus className="h-4 w-4" /> 新增分组
            </Button>
            <Button variant="primary" className="flex-1" disabled={saving} onClick={saveGroups}>
              <Save className="h-4 w-4" /> 保存分组
            </Button>
          </div>
        </div>
      )}

      {/* Subscriptions */}
      {subTab === 'subs' && (
        <div className="space-y-3">
          {subs.map((s, idx) => (
            <Card key={idx} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <input
                  className={`${inputCls} max-w-[160px] font-mono text-xs font-semibold`}
                  value={s.tag}
                  placeholder="订阅标识 (subtag)"
                  onChange={(e) => {
                    const next = [...subs]
                    next[idx] = { ...s, tag: e.target.value }
                    setSubs(next)
                  }}
                />
                <Button size="sm" variant="ghost" onClick={() => setSubs(subs.filter((_, i) => i !== idx))}>
                  <Trash2 className="h-4 w-4 text-rose-500" />
                </Button>
              </div>
              <input
                className={`${inputCls} font-mono text-xs`}
                value={s.value}
                placeholder="https://example.com/subscribe?token=..."
                onChange={(e) => {
                  const next = [...subs]
                  next[idx] = { ...s, value: e.target.value }
                  setSubs(next)
                }}
              />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={saving}
                  onClick={() => convertClashSub(s.value)}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" /> 转换 Clash 订阅为节点
                </Button>
              </div>
            </Card>
          ))}
          {subs.length === 0 && (
            <Card className="py-8 text-center text-xs text-slate-400">暂无订阅，点击下方新增</Card>
          )}
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setSubs([...subs, { tag: `sub_${subs.length + 1}`, value: '' }])}
            >
              <Plus className="h-4 w-4" /> 新增订阅
            </Button>
            <Button variant="primary" className="flex-1" disabled={saving} onClick={saveSubs}>
              <Save className="h-4 w-4" /> 保存订阅
            </Button>
          </div>
        </div>
      )}

      {/* Raw Node Editor */}
      {subTab === 'nodes' && (
        <div className="space-y-3">
          {nodes.slice(0, 60).map((n, idx) => (
            <Card key={idx} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    className={`${inputCls} max-w-[140px] font-mono text-xs font-semibold`}
                    value={n.tag}
                    placeholder="节点标签"
                    onChange={(e) => {
                      const next = [...nodes]
                      next[idx] = { ...n, tag: e.target.value }
                      setNodes(next)
                    }}
                  />
                  <Badge variant="info">{detectProto(n.value)}</Badge>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setNodes(nodes.filter((_, i) => i !== idx))}>
                  <Trash2 className="h-4 w-4 text-rose-500" />
                </Button>
              </div>
              <textarea
                rows={2}
                className={`${inputCls} font-mono text-xs`}
                value={n.value}
                placeholder="vless://... | ss://... | trojan://... | hysteria2://..."
                onChange={(e) => {
                  const next = [...nodes]
                  next[idx] = { ...n, value: e.target.value }
                  setNodes(next)
                }}
              />
            </Card>
          ))}
          {nodes.length === 0 && (
            <Card className="py-8 text-center text-xs text-slate-400">暂无手动节点，支持 SS/VMess/VLESS/Trojan/TUIC/Hysteria2</Card>
          )}
          {nodes.length > 60 && (
            <p className="text-center text-[11px] text-slate-400">
              为保持流畅，仅显示前 60 / {nodes.length} 条可编辑节点；完整列表请到「选择节点」查看或在「设置 → 原始配置 → 03-node.dae」编辑。
            </p>
          )}
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setNodes([{ tag: `node_${nodes.length + 1}`, value: '' }, ...nodes])}
            >
              <Plus className="h-4 w-4" /> 新增节点
            </Button>
            <Button variant="primary" className="flex-1" disabled={saving} onClick={saveNodes}>
              <Save className="h-4 w-4" /> 保存节点
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
