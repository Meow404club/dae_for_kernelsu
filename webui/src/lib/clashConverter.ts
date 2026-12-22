import { load as parseYaml } from 'js-yaml'
import type { DaeKeyValue } from '../types'

interface ClashProxy {
  name?: string
  type?: string
  server?: string
  port?: number | string
  uuid?: string
  password?: string
  username?: string
  cipher?: string
  udp?: boolean
  tls?: boolean
  sni?: string
  servername?: string
  'skip-cert-verify'?: boolean
  network?: string
  flow?: string
  alpn?: string[]
  'client-fingerprint'?: string
  obfs?: string
  'obfs-password'?: string
  'ws-opts'?: {
    path?: string
    headers?: Record<string, string>
  }
  'grpc-opts'?: {
    'grpc-service-name'?: string
  }
  'reality-opts'?: {
    'public-key'?: string
    'short-id'?: string
  }
  'congestion-controller'?: string
  'udp-relay-mode'?: string
  'reduce-rtt'?: boolean
  'disable-sni'?: boolean
  alterId?: number
}

function sanitizeTag(raw: string, used: Set<string>, fallbackIdx: number): string {
  // Keep ASCII alnum + underscore so dae identifier is always valid
  let base = raw
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32)
  if (!base || /^[0-9]/.test(base)) {
    base = `node_${fallbackIdx}_${base}`.replace(/_+$/, '')
  }
  let tag = base
  let n = 2
  while (used.has(tag)) {
    tag = `${base}_${n++}`
  }
  used.add(tag)
  return tag
}

function fmtHost(server: string): string {
  if (server.includes(':') && !server.startsWith('[')) {
    return `[${server}]`
  }
  return server
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

function proxyToUri(p: ClashProxy): string | null {
  const type = (p.type || '').toLowerCase()
  const server = String(p.server || '').trim()
  const port = String(p.port || '').trim()
  const name = encodeURIComponent(p.name || `${type}-${server}`)
  if (!server || !port) return null

  const host = `${fmtHost(server)}:${port}`

  if (type === 'vless') {
    if (!p.uuid) return null
    const params = new URLSearchParams()
    params.set('encryption', 'none')
    const net = (p.network || 'tcp').toLowerCase()
    params.set('type', net)
    const sni = p.servername || p.sni
    if (p['reality-opts']?.['public-key']) {
      params.set('security', 'reality')
      params.set('pbk', p['reality-opts']['public-key'])
      if (p['reality-opts']['short-id']) params.set('sid', p['reality-opts']['short-id'])
      if (p['client-fingerprint']) params.set('fp', p['client-fingerprint'])
    } else if (p.tls) {
      params.set('security', 'tls')
      if (p['client-fingerprint']) params.set('fp', p['client-fingerprint'])
    } else {
      params.set('security', 'none')
    }
    if (sni) params.set('sni', sni)
    if (p.flow) params.set('flow', p.flow)
    if (p['skip-cert-verify']) params.set('allowInsecure', '1')
    if (p.alpn?.length) params.set('alpn', p.alpn.join(','))
    if (net === 'ws') {
      if (p['ws-opts']?.path) params.set('path', p['ws-opts'].path)
      const h = p['ws-opts']?.headers?.Host || p['ws-opts']?.headers?.host
      if (h) params.set('host', h)
    } else if (net === 'grpc') {
      if (p['grpc-opts']?.['grpc-service-name']) {
        params.set('serviceName', p['grpc-opts']['grpc-service-name'])
      }
    }
    return `vless://${encodeURIComponent(p.uuid)}@${host}?${params.toString()}#${name}`
  }

  if (type === 'vmess') {
    if (!p.uuid) return null
    const obj: Record<string, unknown> = {
      v: '2',
      ps: p.name || host,
      add: server,
      port: Number(port),
      id: p.uuid,
      aid: p.alterId ?? 0,
      scy: p.cipher || 'auto',
      net: (p.network || 'tcp').toLowerCase(),
      type: 'none',
      host: p['ws-opts']?.headers?.Host || p['ws-opts']?.headers?.host || '',
      path: p['ws-opts']?.path || p['grpc-opts']?.['grpc-service-name'] || '',
      tls: p.tls ? 'tls' : '',
      sni: p.servername || p.sni || '',
    }
    if (p.alpn?.length) obj.alpn = p.alpn.join(',')
    if (p['client-fingerprint']) obj.fp = p['client-fingerprint']
    return `vmess://${toBase64Utf8(JSON.stringify(obj))}`
  }

  if (type === 'trojan') {
    if (!p.password) return null
    const params = new URLSearchParams()
    const sni = p.sni || p.servername
    if (sni) params.set('sni', sni)
    if (p['skip-cert-verify']) params.set('allowInsecure', '1')
    if (p.alpn?.length) params.set('alpn', p.alpn.join(','))
    const net = (p.network || 'tcp').toLowerCase()
    if (net !== 'tcp') params.set('type', net)
    if (net === 'ws') {
      if (p['ws-opts']?.path) params.set('path', p['ws-opts'].path)
      const h = p['ws-opts']?.headers?.Host || p['ws-opts']?.headers?.host
      if (h) params.set('host', h)
    } else if (net === 'grpc' && p['grpc-opts']?.['grpc-service-name']) {
      params.set('serviceName', p['grpc-opts']['grpc-service-name'])
    }
    const qs = params.toString()
    return `trojan://${encodeURIComponent(p.password)}@${host}${qs ? `?${qs}` : ''}#${name}`
  }

  if (type === 'ss') {
    if (!p.cipher || !p.password) return null
    const auth = toBase64Utf8(`${p.cipher}:${p.password}`)
    return `ss://${auth}@${host}#${name}`
  }

  if (type === 'hysteria2' || type === 'hy2') {
    if (!p.password) return null
    const params = new URLSearchParams()
    if (p.sni) params.set('sni', p.sni)
    if (p['skip-cert-verify']) params.set('insecure', '1')
    if (p.obfs) params.set('obfs', p.obfs)
    if (p['obfs-password']) params.set('obfs-password', p['obfs-password'])
    if (p.alpn?.length) params.set('alpn', p.alpn.join(','))
    const qs = params.toString()
    return `hysteria2://${encodeURIComponent(p.password)}@${host}${qs ? `?${qs}` : ''}#${name}`
  }

  if (type === 'tuic') {
    if (!p.uuid || !p.password) return null
    const params = new URLSearchParams()
    if (p.sni) params.set('sni', p.sni)
    if (p['skip-cert-verify']) params.set('allow_insecure', '1')
    if (p['congestion-controller']) params.set('congestion_control', p['congestion-controller'])
    if (p['udp-relay-mode']) params.set('udp_relay_mode', p['udp-relay-mode'])
    if (p.alpn?.length) params.set('alpn', p.alpn.join(','))
    if (p['reduce-rtt']) params.set('reduce_rtt', '1')
    if (p['disable-sni']) params.set('disable_sni', '1')
    return `tuic://${encodeURIComponent(p.uuid)}:${encodeURIComponent(p.password)}@${host}?${params.toString()}#${name}`
  }

  if (type === 'socks5') {
    const auth =
      p.username && p.password
        ? `${encodeURIComponent(p.username)}:${encodeURIComponent(p.password)}@`
        : ''
    return `socks5://${auth}${host}#${name}`
  }

  if (type === 'http') {
    const auth =
      p.username && p.password
        ? `${encodeURIComponent(p.username)}:${encodeURIComponent(p.password)}@`
        : ''
    const scheme = p.tls ? 'https' : 'http'
    return `${scheme}://${auth}${host}#${name}`
  }

  return null
}

export interface ConvertResult {
  nodes: DaeKeyValue[]
  total: number
  skipped: number
}

export function convertClashYamlToDaeNodes(yamlText: string): ConvertResult {
  const doc = parseYaml(yamlText) as { proxies?: ClashProxy[] } | null
  if (!doc || !Array.isArray(doc.proxies)) {
    throw new Error('未在 YAML 中找到 proxies 节点列表')
  }
  const used = new Set<string>()
  const nodes: DaeKeyValue[] = []
  let skipped = 0
  doc.proxies.forEach((p, idx) => {
    const uri = proxyToUri(p)
    if (!uri) {
      skipped++
      return
    }
    const tag = sanitizeTag(p.name || `node_${idx + 1}`, used, idx + 1)
    nodes.push({ tag, value: uri })
  })
  return { nodes, total: doc.proxies.length, skipped }
}
