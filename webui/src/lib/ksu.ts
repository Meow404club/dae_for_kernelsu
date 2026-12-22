import { exec, toast as ksuToast } from 'kernelsu'
import type {
  AdgFilterItem,
  AdgQueryLogItem,
  AdgRewriteItem,
  AdgStats,
  AndroidApp,
  BackupInfo,
  ConfigFileInfo,
  EnvCheckData,
  ModuleConf,
  OverviewData,
} from '../types'

const BRIDGE = '/data/adb/modules/dae_for_kernelsu/scripts/api_bridge.sh'

interface BridgeResponse<T> {
  code: number
  data: T
  error: string | null
}

// Detect whether we are running inside KernelSU Manager WebView
export function isKernelSU(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { ksu?: unknown }).ksu !== 'undefined'
}

export function notify(message: string): void {
  if (isKernelSU()) {
    try {
      ksuToast(message)
      return
    } catch {
      // fall through
    }
  }
  console.log('[toast]', message)
}

function shQuote(arg: string): string {
  return `'${arg.replace(/'/g, "'\\''")}'`
}

// --- Browser Dev Mock State ---
const mockFiles: Record<string, string> = {
  'config.dae': `include {\n    config.d/*.dae\n}\n`,
  '01-global.dae': `global {\n    tproxy_port: 12345\n    tproxy_port_protect: true\n    so_mark_from_dae: 2097152\n    log_level: info\n    disable_waiting_network: true\n    enable_local_tcp_fast_redirect: false\n    wan_interface: auto\n    auto_config_kernel_parameter: true\n    tcp_check_url: 'http://cp.cloudflare.com,1.1.1.1,2606:4700:4700::1111'\n    tcp_check_http_method: HEAD\n    udp_check_dns: 'dns.google:53,8.8.8.8,2001:4860:4860::8888'\n    check_interval: 30s\n    check_tolerance: 50ms\n    dial_mode: domain+\n    allow_insecure: false\n    sniffing_timeout: 100ms\n    tls_implementation: tls\n    utls_imitate: chrome_auto\n    tls_fragment: false\n    tls_fragment_length: 50-100\n    tls_fragment_interval: 10-20\n    mptcp: false\n    fallback_resolver: '223.5.5.5:53'\n}\n`,
  '02-subscription.dae': `subscription {\n    main_sub: 'https://example.com/api/v1/client/subscribe?token=demo'\n}\n`,
  '03-node.dae': `node {\n    hk_01: 'vless://uuid@hk.example.com:443?security=tls&type=ws#HK-01'\n    jp_01: 'ss://aes-256-gcm:pass@jp.example.com:8388#JP-01'\n}\n`,
  '04-group.dae': `group {\n    proxy {\n        filter: !name(keyword: 'Expire', keyword: 'Traffic')\n        policy: min_moving_avg\n    }\n    streaming {\n        filter: name(keyword: 'HK', keyword: 'JP', keyword: 'US')\n        policy: min\n    }\n}\n`,
  '05-dns.dae': `dns {\n    upstream {\n        alidns: 'udp://223.5.5.5:53'\n        googledns: 'tcp+udp://8.8.8.8:53'\n    }\n    routing {\n        request {\n            qname(geosite:category-ads-all) -> reject\n            qname(geosite:cn) -> alidns\n            fallback: googledns\n        }\n        response {\n            upstream(googledns) -> accept\n            ip(geoip:private) && !qname(geosite:cn) -> googledns\n            fallback: accept\n        }\n    }\n}\n`,
  '06-routing.dae': `routing {\n    dip(223.5.5.5, 119.29.29.29) -> must_direct\n    pname(NetworkManager, systemd-resolved, dnsmasq) -> must_direct\n    dip(224.0.0.0/3, 'ff00::/8') -> direct\n    dip(geoip:private) -> direct\n    dip(geoip:cn) -> direct\n    domain(geosite:cn) -> direct\n    l4proto(udp) && dport(443) -> block\n    fallback: proxy\n}\n`,
  'AdGuardHome.yaml': `http:\n  address: 127.0.0.1:3000\ndns:\n  bind_hosts:\n    - 127.0.0.1\n  port: 5353\n`,
}

const mockOverview: OverviewData = {
  dae: { running: true, pid: 14822, mem_kb: 42368, uptime_s: 8420, bin_ok: true, version: 'dae v0.8.0 (mock)' },
  adg: { enabled: false, mode: 'dae_to_adg', running: false, pid: null, mem_kb: 0, uptime_s: 0, bin_ok: true, version: 'AdGuard Home v0.107.56 (mock)', bind_addr: '127.0.0.1', dns_port: 5353, web_port: 3000 },
  watcher: { running: true },
  wan: 'wlan0,rmnet_data0',
  lan: 'ap0',
  kernel: '6.1.75-android14-11-gki',
  btf: true,
  private_dns: 'off',
  auto_start: true,
  hotspot_proxy: false,
  net_watcher_enabled: true,
}

const mockConf: ModuleConf = {
  AUTO_START: true,
  ADG_ENABLED: false,
  ADG_MODE: 'dae_to_adg',
  ADG_DNS_PORT: 5353,
  ADG_WEB_PORT: 3000,
  ADG_BIND_ADDR: '127.0.0.1',
  HOTSPOT_PROXY: false,
  NET_WATCHER_ENABLED: true,
  WAN_INTERFACE_MODE: 'auto',
  LAN_INTERFACE_MODE: 'auto',
  GEODATA_AUTO_UPDATE: false,
  GEODATA_SOURCE: 'loyalsoldier',
  DAE_GEOIP_URL: 'https://github.com/Loyalsoldier/v2ray-rules-dat/releases/latest/download/geoip.dat',
  DAE_GEOSITE_URL: 'https://github.com/Loyalsoldier/v2ray-rules-dat/releases/latest/download/geosite.dat',
}

async function runBridge<T>(args: string[], stdinText?: string): Promise<T> {
  if (!isKernelSU()) {
    return mockBridge<T>(args, stdinText)
  }
  let cmd = `sh ${shQuote(BRIDGE)} ${args.map(shQuote).join(' ')}`
  if (stdinText !== undefined) {
    // Use base64 to safely transfer arbitrary multiline content over shell exec
    const b64 = btoa(unescape(encodeURIComponent(stdinText)))
    cmd = `printf '%s' ${shQuote(b64)} | base64 -d | ${cmd}`
  }
  const { errno, stdout, stderr } = await exec(cmd)
  if (!stdout.trim()) {
    throw new Error(stderr || `Command failed with exit code ${errno}`)
  }
  const parsed = JSON.parse(stdout) as BridgeResponse<T>
  if (parsed.code !== 0) {
    throw new Error(parsed.error || 'Unknown bridge error')
  }
  return parsed.data
}

function mockBridge<T>(args: string[], stdinText?: string): Promise<T> {
  const [cmd, a1, a2] = args
  switch (cmd) {
    case 'overview':
      return Promise.resolve({ ...mockOverview } as T)
    case 'env_check':
      return Promise.resolve({
        kernel_version: '6.1.75-android14-11-gki',
        arch: 'aarch64',
        kernel_ok: true,
        btf_ok: true,
        bpffs_ok: true,
        cgroupv2_ok: true,
        private_dns_mode: 'off',
        private_dns_specifier: '',
        config_readable: true,
        kernel_configs: [
          { name: 'CONFIG_BPF', value: 'y', ok: true },
          { name: 'CONFIG_BPF_SYSCALL', value: 'y', ok: true },
          { name: 'CONFIG_BPF_JIT', value: 'y', ok: true },
          { name: 'CONFIG_CGROUPS', value: 'y', ok: true },
          { name: 'CONFIG_KPROBES', value: 'y', ok: true },
          { name: 'CONFIG_NET_INGRESS', value: 'y', ok: true },
          { name: 'CONFIG_NET_EGRESS', value: 'y', ok: true },
          { name: 'CONFIG_NET_SCH_INGRESS', value: 'y', ok: true },
          { name: 'CONFIG_NET_CLS_BPF', value: 'y', ok: true },
          { name: 'CONFIG_NET_CLS_ACT', value: 'y', ok: true },
          { name: 'CONFIG_BPF_STREAM_PARSER', value: 'y', ok: true },
          { name: 'CONFIG_DEBUG_INFO_BTF', value: 'y', ok: true },
          { name: 'CONFIG_KPROBE_EVENTS', value: 'y', ok: true },
          { name: 'CONFIG_BPF_EVENTS', value: 'y', ok: true },
        ],
        dae_bin_ok: true,
        dae_version: 'dae v0.8.0 (mock)',
        adg_bin_ok: true,
        adg_version: 'AdGuard Home v0.107.56 (mock)',
        geoip_ok: true,
        geosite_ok: true,
      } as T)
    case 'get_module_conf':
      return Promise.resolve({ ...mockConf } as T)
    case 'set_module_conf':
      if (a1 && a1 in mockConf) {
        ;(mockConf as unknown as Record<string, unknown>)[a1] =
          a2 === 'true' ? true : a2 === 'false' ? false : a2
      }
      if (a1 === 'HOTSPOT_PROXY') mockOverview.hotspot_proxy = a2 === 'true'
      if (a1 === 'AUTO_START') mockOverview.auto_start = a2 === 'true'
      if (a1 === 'NET_WATCHER_ENABLED') mockOverview.net_watcher_enabled = a2 === 'true'
      return Promise.resolve({ updated: a1, value: a2 } as T)
    case 'dae_action':
      if (a1 === 'start' || a1 === 'restart' || a1 === 'resume') mockOverview.dae.running = true
      if (a1 === 'stop') mockOverview.dae.running = false
      return Promise.resolve({ action: a1, output: `mock ${a1} ok` } as T)
    case 'adg_action':
      if (a1 === 'toggle') {
        const en = a2 === 'true'
        mockOverview.adg.enabled = en
        mockOverview.adg.running = en
        mockConf.ADG_ENABLED = en
        mockOverview.adg.pid = en ? 15102 : null
        mockOverview.adg.mem_kb = en ? 36864 : 0
      } else if (a1 === 'start') {
        mockOverview.adg.running = true
      } else if (a1 === 'stop') {
        mockOverview.adg.running = false
      }
      return Promise.resolve({ ok: true } as T)
    case 'config_list':
      return Promise.resolve(
        Object.keys(mockFiles).map((name) => ({
          name,
          path: `/data/adb/dae/config/${name}`,
          size: mockFiles[name].length,
        })) as T,
      )
    case 'config_read':
      return Promise.resolve({ name: a1, content: mockFiles[a1] ?? '' } as T)
    case 'config_write':
      if (a1 && stdinText !== undefined) mockFiles[a1] = stdinText
      return Promise.resolve({ saved: true, name: a1 } as T)
    case 'config_backups':
      return Promise.resolve([
        { name: 'backup_20261222_120000.tar.gz', size: 12480 },
      ] as T)
    case 'config_backup':
      return Promise.resolve({ created: 'backup_20261222_124000.tar.gz' } as T)
    case 'app_list':
      return Promise.resolve([
        { package: 'com.tencent.mm', uid: 10234, is_system: false },
        { package: 'com.android.chrome', uid: 10218, is_system: false },
        { package: 'com.google.android.youtube', uid: 10241, is_system: false },
        { package: 'tv.danmaku.bili', uid: 10255, is_system: false },
        { package: 'com.eg.android.AlipayGphone', uid: 10260, is_system: false },
        { package: 'org.telegram.messenger', uid: 10271, is_system: false },
        { package: 'com.android.systemui', uid: 10042, is_system: true },
      ] as T)
    case 'read_log':
      return Promise.resolve({
        target: a1,
        content: `[2026-12-22 12:35:01] [info] dae started on wlan0,rmnet_data0\n[2026-12-22 12:35:02] [info] eBPF programs attached successfully\n[2026-12-22 12:35:05] [info] DNS upstream ready (adg=${mockOverview.adg.enabled ? 'on' : 'off'})`,
      } as T)
    case 'clear_log':
      return Promise.resolve({ cleared: a1 } as T)
    case 'geodata_update':
      return Promise.resolve({ geoip_size: 16420123, geosite_size: 8912345 } as T)
    case 'adg_api':
      if (a2 === '/control/stats') {
        return Promise.resolve({
          num_dns_queries: 12480,
          num_blocked_filtering: 2314,
          num_replaced_safebrowsing: 12,
          num_replaced_parental: 0,
          avg_processing_time: 0.018,
          top_queried_domains: [{ 'api.github.com': 412 }, { 'dns.google': 298 }],
          top_blocked_domains: [{ 'ads.example.com': 640 }, { 'tracker.demo.net': 312 }],
        } as T)
      }
      if (a2?.startsWith('/control/querylog')) {
        return Promise.resolve({
          data: [
            { time: '12:38:10', question: { name: 'ads.example.com', type: 'A' }, status: 'NOERROR', reason: 'FilteredBlackList', upstream: '', elapsedMs: '0.4', client: '127.0.0.1' },
            { time: '12:38:08', question: { name: 'github.com', type: 'A' }, status: 'NOERROR', reason: 'NotFilteredNotFound', upstream: 'https://dns.alidns.com/dns-query', elapsedMs: '19.2', client: '127.0.0.1' },
          ],
        } as T)
      }
      if (a2 === '/control/filtering/status') {
        return Promise.resolve({
          enabled: true,
          filters: [
            { id: 1, enabled: true, url: 'https://adguardteam.github.io/HostlistsRegistry/assets/filter_1.txt', name: 'AdGuard DNS filter', rules_count: 85420 },
          ],
          user_rules: ['||ads.example.com^'],
        } as T)
      }
      if (a2 === '/control/rewrite/list') {
        return Promise.resolve([{ domain: 'router.local', answer: '192.168.1.1' }] as T)
      }
      return Promise.resolve({} as T)
    default:
      return Promise.resolve({} as T)
  }
}

export const api = {
  getOverview: () => runBridge<OverviewData>(['overview']),
  envCheck: () => runBridge<EnvCheckData>(['env_check']),
  getModuleConf: () => runBridge<ModuleConf>(['get_module_conf']),
  setModuleConf: (key: keyof ModuleConf, value: string | boolean | number) =>
    runBridge(['set_module_conf', key, String(value)]),
  daeAction: (action: 'start' | 'stop' | 'restart' | 'reload' | 'suspend' | 'resume' | 'validate') =>
    runBridge<{ action: string; output: string }>(['dae_action', action]),
  adgToggle: (enabled: boolean, mode = 'dae_to_adg') =>
    runBridge(['adg_action', 'toggle', String(enabled), mode]),
  adgAction: (action: 'start' | 'stop' | 'restart' | 'install' | 'update') =>
    runBridge<{ action: string; output: string }>(['adg_action', action]),
  adgApi: <T = unknown>(method: string, endpoint: string, body?: unknown) =>
    runBridge<T>(body ? ['adg_api', method, endpoint, JSON.stringify(body)] : ['adg_api', method, endpoint]),
  configList: () => runBridge<ConfigFileInfo[]>(['config_list']),
  configRead: (name: string) => runBridge<{ name: string; content: string }>(['config_read', name]),
  configWrite: (name: string, content: string) =>
    runBridge<{ saved: boolean; name: string }>(['config_write', name], content),
  configBackups: () => runBridge<BackupInfo[]>(['config_backups']),
  configBackup: () => runBridge<{ created: string }>(['config_backup']),
  configRestore: (name: string) => runBridge<{ restored: string }>(['config_restore', name]),
  appList: () => runBridge<AndroidApp[]>(['app_list']),
  geodataUpdate: () => runBridge<{ geoip_size: number; geosite_size: number }>(['geodata_update']),
  fetchUrl: (url: string) => runBridge<{ content: string }>(['fetch_url', url]),
  readLog: (target: 'dae' | 'adg' | 'watcher' | 'service', lines = 200) =>
    runBridge<{ target: string; content: string }>(['read_log', target, String(lines)]),
  clearLog: (target: 'dae' | 'adg' | 'watcher' | 'service') =>
    runBridge(['clear_log', target]),
  adgStats: () => runBridge<AdgStats>(['adg_api', 'GET', '/control/stats']),
  adgQueryLog: () => runBridge<{ data: AdgQueryLogItem[] }>(['adg_api', 'GET', '/control/querylog?limit=50']),
  adgFiltering: () => runBridge<{ enabled: boolean; filters: AdgFilterItem[]; user_rules: string[] }>(['adg_api', 'GET', '/control/filtering/status']),
  adgRewrites: () => runBridge<AdgRewriteItem[]>(['adg_api', 'GET', '/control/rewrite/list']),
}
