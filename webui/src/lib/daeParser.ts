import type {
  DaeDnsConfig,
  DaeGlobalConfig,
  DaeGroup,
  DaeKeyValue,
  DaeRoutingConfig,
  DaeRoutingRule,
} from '../types'

const DEFAULT_GLOBAL: DaeGlobalConfig = {
  tproxy_port: '12345',
  tproxy_port_protect: true,
  so_mark_from_dae: '2097152',
  log_level: 'info',
  disable_waiting_network: true,
  enable_local_tcp_fast_redirect: false,
  wan_interface: 'auto',
  lan_interface: '',
  auto_config_kernel_parameter: true,
  tcp_check_url: "'http://cp.cloudflare.com,1.1.1.1,2606:4700:4700::1111'",
  tcp_check_http_method: 'HEAD',
  udp_check_dns: "'dns.google:53,8.8.8.8,2001:4860:4860::8888'",
  check_interval: '30s',
  check_tolerance: '50ms',
  dial_mode: 'domain+',
  allow_insecure: false,
  sniffing_timeout: '100ms',
  tls_implementation: 'tls',
  utls_imitate: 'chrome_auto',
  tls_fragment: false,
  tls_fragment_length: '50-100',
  tls_fragment_interval: '10-20',
  mptcp: false,
  bandwidth_max_tx: '',
  bandwidth_max_rx: '',
  fallback_resolver: "'223.5.5.5:53'",
  extra: {},
}

function stripInlineComment(line: string): { code: string; comment: string } {
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === "'" && !inDouble) inSingle = !inSingle
    else if (ch === '"' && !inSingle) inDouble = !inDouble
    else if (ch === '#' && !inSingle && !inDouble) {
      return {
        code: line.slice(0, i).trim(),
        comment: line.slice(i + 1).trim(),
      }
    }
  }
  return { code: line.trim(), comment: '' }
}

function unquote(v: string): string {
  const s = v.trim()
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
    return s.slice(1, -1)
  }
  return s
}

function quoteIfNeeded(v: string): string {
  const s = v.trim()
  if (!s) return "''"
  if (s.startsWith("'") || s.startsWith('"')) return s
  return `'${s}'`
}

function parseBool(v: string, fallback: boolean): boolean {
  const s = v.trim().toLowerCase()
  if (s === 'true') return true
  if (s === 'false') return false
  return fallback
}

// Parse 01-global.dae
export function parseGlobal(text: string): DaeGlobalConfig {
  const cfg: DaeGlobalConfig = { ...DEFAULT_GLOBAL, extra: {} }
  const lines = text.split('\n')
  let depth = 0
  for (const raw of lines) {
    const { code } = stripInlineComment(raw)
    if (!code) continue
    if (code.includes('{')) {
      depth++
      continue
    }
    if (code.includes('}')) {
      depth = Math.max(0, depth - 1)
      continue
    }
    if (depth < 1) continue
    const idx = code.indexOf(':')
    if (idx === -1) continue
    const k = code.slice(0, idx).trim()
    const v = code.slice(idx + 1).trim()
    switch (k) {
      case 'tproxy_port': cfg.tproxy_port = v; break
      case 'tproxy_port_protect': cfg.tproxy_port_protect = parseBool(v, true); break
      case 'so_mark_from_dae': cfg.so_mark_from_dae = v; break
      case 'log_level': cfg.log_level = (v as DaeGlobalConfig['log_level']) || 'info'; break
      case 'disable_waiting_network': cfg.disable_waiting_network = parseBool(v, false); break
      case 'enable_local_tcp_fast_redirect': cfg.enable_local_tcp_fast_redirect = parseBool(v, false); break
      case 'wan_interface': cfg.wan_interface = v; break
      case 'lan_interface': cfg.lan_interface = v; break
      case 'auto_config_kernel_parameter': cfg.auto_config_kernel_parameter = parseBool(v, true); break
      case 'tcp_check_url': cfg.tcp_check_url = v; break
      case 'tcp_check_http_method': cfg.tcp_check_http_method = v; break
      case 'udp_check_dns': cfg.udp_check_dns = v; break
      case 'check_interval': cfg.check_interval = v; break
      case 'check_tolerance': cfg.check_tolerance = v; break
      case 'dial_mode': cfg.dial_mode = (v as DaeGlobalConfig['dial_mode']) || 'domain+'; break
      case 'allow_insecure': cfg.allow_insecure = parseBool(v, false); break
      case 'sniffing_timeout': cfg.sniffing_timeout = v; break
      case 'tls_implementation': cfg.tls_implementation = (v as DaeGlobalConfig['tls_implementation']) || 'tls'; break
      case 'utls_imitate': cfg.utls_imitate = v; break
      case 'tls_fragment': cfg.tls_fragment = parseBool(v, false); break
      case 'tls_fragment_length': cfg.tls_fragment_length = v; break
      case 'tls_fragment_interval': cfg.tls_fragment_interval = v; break
      case 'mptcp': cfg.mptcp = parseBool(v, false); break
      case 'bandwidth_max_tx': cfg.bandwidth_max_tx = unquote(v); break
      case 'bandwidth_max_rx': cfg.bandwidth_max_rx = unquote(v); break
      case 'fallback_resolver': cfg.fallback_resolver = v; break
      default: cfg.extra[k] = v
    }
  }
  return cfg
}

export function serializeGlobal(cfg: DaeGlobalConfig): string {
  const lines: string[] = ['global {']
  const push = (k: string, v: string) => lines.push(`    ${k}: ${v}`)
  push('tproxy_port', cfg.tproxy_port || '12345')
  push('tproxy_port_protect', String(cfg.tproxy_port_protect))
  push('so_mark_from_dae', cfg.so_mark_from_dae || '0')
  push('log_level', cfg.log_level)
  push('disable_waiting_network', String(cfg.disable_waiting_network))
  push('enable_local_tcp_fast_redirect', String(cfg.enable_local_tcp_fast_redirect))
  if (cfg.wan_interface.trim()) push('wan_interface', cfg.wan_interface.trim())
  if (cfg.lan_interface.trim()) push('lan_interface', cfg.lan_interface.trim())
  push('auto_config_kernel_parameter', String(cfg.auto_config_kernel_parameter))
  if (cfg.tcp_check_url.trim()) push('tcp_check_url', cfg.tcp_check_url.trim())
  if (cfg.tcp_check_http_method.trim()) push('tcp_check_http_method', cfg.tcp_check_http_method.trim())
  if (cfg.udp_check_dns.trim()) push('udp_check_dns', cfg.udp_check_dns.trim())
  if (cfg.check_interval.trim()) push('check_interval', cfg.check_interval.trim())
  if (cfg.check_tolerance.trim()) push('check_tolerance', cfg.check_tolerance.trim())
  push('dial_mode', cfg.dial_mode)
  push('allow_insecure', String(cfg.allow_insecure))
  if (cfg.sniffing_timeout.trim()) push('sniffing_timeout', cfg.sniffing_timeout.trim())
  push('tls_implementation', cfg.tls_implementation)
  if (cfg.tls_implementation === 'utls' && cfg.utls_imitate.trim()) {
    push('utls_imitate', cfg.utls_imitate.trim())
  }
  push('tls_fragment', String(cfg.tls_fragment))
  if (cfg.tls_fragment) {
    if (cfg.tls_fragment_length.trim()) push('tls_fragment_length', cfg.tls_fragment_length.trim())
    if (cfg.tls_fragment_interval.trim()) push('tls_fragment_interval', cfg.tls_fragment_interval.trim())
  }
  push('mptcp', String(cfg.mptcp))
  if (cfg.bandwidth_max_tx.trim()) push('bandwidth_max_tx', quoteIfNeeded(cfg.bandwidth_max_tx))
  if (cfg.bandwidth_max_rx.trim()) push('bandwidth_max_rx', quoteIfNeeded(cfg.bandwidth_max_rx))
  if (cfg.fallback_resolver.trim()) push('fallback_resolver', quoteIfNeeded(cfg.fallback_resolver))
  for (const [k, v] of Object.entries(cfg.extra)) {
    if (v.trim()) push(k, v.trim())
  }
  lines.push('}')
  return lines.join('\n') + '\n'
}

// Parse subscription or node block
export function parseKeyValueBlock(text: string): DaeKeyValue[] {
  const items: DaeKeyValue[] = []
  let depth = 0
  for (const raw of text.split('\n')) {
    const { code } = stripInlineComment(raw)
    if (!code) continue
    if (code.includes('{')) { depth++; continue }
    if (code.includes('}')) { depth = Math.max(0, depth - 1); continue }
    if (depth < 1) continue
    const idx = code.indexOf(':')
    if (idx === -1) continue
    const tag = code.slice(0, idx).trim()
    const value = unquote(code.slice(idx + 1).trim())
    if (tag && value) items.push({ tag, value })
  }
  return items
}

export function serializeKeyValueBlock(blockName: 'subscription' | 'node', items: DaeKeyValue[]): string {
  const lines = [`${blockName} {`]
  for (const item of items) {
    if (!item.tag.trim() || !item.value.trim()) continue
    lines.push(`    ${item.tag.trim()}: '${item.value.trim().replace(/'/g, "\\'")}'`)
  }
  lines.push('}')
  return lines.join('\n') + '\n'
}

// Parse 04-group.dae
export function parseGroups(text: string): DaeGroup[] {
  const groups: DaeGroup[] = []
  let depth = 0
  let current: DaeGroup | null = null
  for (const raw of text.split('\n')) {
    const { code } = stripInlineComment(raw)
    if (!code) continue
    if (code.endsWith('{')) {
      const name = code.slice(0, -1).trim()
      if (depth === 1) {
        current = { name, filters: [], policy: 'min_moving_avg' }
      }
      depth++
      continue
    }
    if (code === '}') {
      if (depth === 2 && current) {
        groups.push(current)
        current = null
      }
      depth = Math.max(0, depth - 1)
      continue
    }
    if (depth === 2 && current) {
      const idx = code.indexOf(':')
      if (idx === -1) continue
      const k = code.slice(0, idx).trim()
      const v = code.slice(idx + 1).trim()
      if (k === 'filter') current.filters.push(v)
      else if (k === 'policy') current.policy = v
      else if (k === 'tcp_check_url') current.tcp_check_url = v
      else if (k === 'check_interval') current.check_interval = v
    }
  }
  return groups
}

export function serializeGroups(groups: DaeGroup[]): string {
  const lines = ['group {']
  for (const g of groups) {
    if (!g.name.trim()) continue
    lines.push(`    ${g.name.trim()} {`)
    for (const f of g.filters) {
      if (f.trim()) lines.push(`        filter: ${f.trim()}`)
    }
    lines.push(`        policy: ${g.policy.trim() || 'min_moving_avg'}`)
    if (g.tcp_check_url?.trim()) lines.push(`        tcp_check_url: ${g.tcp_check_url.trim()}`)
    if (g.check_interval?.trim()) lines.push(`        check_interval: ${g.check_interval.trim()}`)
    lines.push('    }')
  }
  lines.push('}')
  return lines.join('\n') + '\n'
}

// Parse 05-dns.dae
export function parseDns(text: string): DaeDnsConfig {
  const res: DaeDnsConfig = {
    upstreams: [],
    requestRules: [],
    requestFallback: 'googledns',
    responseRules: [],
    responseFallback: 'accept',
  }
  const stack: string[] = []
  for (const raw of text.split('\n')) {
    const { code } = stripInlineComment(raw)
    if (!code) continue
    if (code.endsWith('{')) {
      stack.push(code.slice(0, -1).trim())
      continue
    }
    if (code === '}') {
      stack.pop()
      continue
    }
    const ctx = stack.join('.')
    if (ctx === 'dns.upstream') {
      const idx = code.indexOf(':')
      if (idx !== -1) {
        res.upstreams.push({
          tag: code.slice(0, idx).trim(),
          value: unquote(code.slice(idx + 1).trim()),
        })
      }
    } else if (ctx === 'dns.routing.request') {
      if (code.startsWith('fallback:')) {
        res.requestFallback = code.slice('fallback:'.length).trim()
      } else {
        res.requestRules.push(code)
      }
    } else if (ctx === 'dns.routing.response') {
      if (code.startsWith('fallback:')) {
        res.responseFallback = code.slice('fallback:'.length).trim()
      } else {
        res.responseRules.push(code)
      }
    }
  }
  return res
}

export function serializeDns(dns: DaeDnsConfig): string {
  const lines = ['dns {', '    upstream {']
  for (const u of dns.upstreams) {
    if (u.tag.trim() && u.value.trim()) {
      lines.push(`        ${u.tag.trim()}: '${u.value.trim()}'`)
    }
  }
  lines.push('    }', '    routing {', '        request {')
  for (const r of dns.requestRules) {
    if (r.trim()) lines.push(`            ${r.trim()}`)
  }
  if (dns.requestFallback.trim()) lines.push(`            fallback: ${dns.requestFallback.trim()}`)
  lines.push('        }', '        response {')
  for (const r of dns.responseRules) {
    if (r.trim()) lines.push(`            ${r.trim()}`)
  }
  if (dns.responseFallback.trim()) lines.push(`            fallback: ${dns.responseFallback.trim()}`)
  lines.push('        }', '    }', '}')
  return lines.join('\n') + '\n'
}

// Parse 06-routing.dae
export function parseRouting(text: string): DaeRoutingConfig {
  const rules: DaeRoutingRule[] = []
  let fallback = 'proxy'
  let depth = 0
  for (const raw of text.split('\n')) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    const disabled = trimmed.startsWith('#!')
    const candidate = disabled ? trimmed.slice(2).trim() : trimmed
    const { code, comment } = stripInlineComment(candidate)
    if (!code) continue
    if (code.endsWith('{')) { depth++; continue }
    if (code === '}') { depth = Math.max(0, depth - 1); continue }
    if (depth < 1) continue
    if (code.startsWith('fallback:')) {
      fallback = code.slice('fallback:'.length).trim()
      continue
    }
    const arrowIdx = code.indexOf('->')
    if (arrowIdx !== -1) {
      rules.push({
        enabled: !disabled,
        condition: code.slice(0, arrowIdx).trim(),
        outbound: code.slice(arrowIdx + 2).trim(),
        comment: comment || undefined,
      })
    }
  }
  return { rules, fallback }
}

export function serializeRouting(cfg: DaeRoutingConfig): string {
  const lines = ['routing {']
  for (const r of cfg.rules) {
    if (!r.condition.trim() || !r.outbound.trim()) continue
    const prefix = r.enabled ? '    ' : '    #! '
    const suffix = r.comment ? ` # ${r.comment}` : ''
    lines.push(`${prefix}${r.condition.trim()} -> ${r.outbound.trim()}${suffix}`)
  }
  if (cfg.fallback.trim()) {
    lines.push(`    fallback: ${cfg.fallback.trim()}`)
  }
  lines.push('}')
  return lines.join('\n') + '\n'
}
