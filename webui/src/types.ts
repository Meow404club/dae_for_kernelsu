export interface DaeServiceStatus {
  running: boolean
  pid: number | null
  mem_kb: number
  uptime_s: number
  bin_ok: boolean
  version: string
}

export interface AdgServiceStatus {
  enabled: boolean
  mode: string
  running: boolean
  pid: number | null
  mem_kb: number
  uptime_s: number
  bin_ok: boolean
  version: string
  bind_addr: string
  dns_port: number
  web_port: number
}

export interface OverviewData {
  dae: DaeServiceStatus
  adg: AdgServiceStatus
  watcher: { running: boolean }
  wan: string
  lan: string
  kernel: string
  btf: boolean
  private_dns: string
  auto_start: boolean
  hotspot_proxy: boolean
  net_watcher_enabled: boolean
}

export interface KernelConfigItem {
  name: string
  value: string
  ok: boolean
}

export interface EnvCheckData {
  kernel_version: string
  arch: string
  kernel_ok: boolean
  btf_ok: boolean
  bpffs_ok: boolean
  cgroupv2_ok: boolean
  private_dns_mode: string
  private_dns_specifier: string
  config_readable: boolean
  kernel_configs: KernelConfigItem[]
  dae_bin_ok: boolean
  dae_version: string
  adg_bin_ok: boolean
  adg_version: string
  geoip_ok: boolean
  geosite_ok: boolean
}

export interface ModuleConf {
  AUTO_START: boolean
  ADG_ENABLED: boolean
  ADG_MODE: string
  ADG_DNS_PORT: number
  ADG_WEB_PORT: number
  ADG_BIND_ADDR: string
  HOTSPOT_PROXY: boolean
  NET_WATCHER_ENABLED: boolean
  WAN_INTERFACE_MODE: string
  LAN_INTERFACE_MODE: string
  GEODATA_AUTO_UPDATE: boolean
  GEODATA_SOURCE: string
  DAE_GEOIP_URL: string
  DAE_GEOSITE_URL: string
}

export interface AndroidApp {
  package: string
  uid: number
  is_system: boolean
}

export interface ConfigFileInfo {
  name: string
  path: string
  size: number
}

export interface BackupInfo {
  name: string
  size: number
}

// Structured dae config sections
export interface DaeGlobalConfig {
  tproxy_port: string
  tproxy_port_protect: boolean
  so_mark_from_dae: string
  log_level: 'error' | 'warn' | 'info' | 'debug' | 'trace'
  disable_waiting_network: boolean
  enable_local_tcp_fast_redirect: boolean
  wan_interface: string
  lan_interface: string
  auto_config_kernel_parameter: boolean
  tcp_check_url: string
  tcp_check_http_method: string
  udp_check_dns: string
  check_interval: string
  check_tolerance: string
  dial_mode: 'ip' | 'domain' | 'domain+' | 'domain++'
  allow_insecure: boolean
  sniffing_timeout: string
  tls_implementation: 'tls' | 'utls'
  utls_imitate: string
  tls_fragment: boolean
  tls_fragment_length: string
  tls_fragment_interval: string
  mptcp: boolean
  bandwidth_max_tx: string
  bandwidth_max_rx: string
  fallback_resolver: string
  extra: Record<string, string>
}

export interface DaeKeyValue {
  tag: string
  value: string
}

export interface DaeGroup {
  name: string
  filters: string[]
  policy: string
  tcp_check_url?: string
  check_interval?: string
}

export interface DaeDnsConfig {
  upstreams: DaeKeyValue[]
  requestRules: string[]
  requestFallback: string
  responseRules: string[]
  responseFallback: string
}

export interface DaeRoutingRule {
  enabled: boolean
  condition: string
  outbound: string
  comment?: string
}

export interface DaeRoutingConfig {
  rules: DaeRoutingRule[]
  fallback: string
}

// AdGuard Home summary types
export interface AdgStats {
  num_dns_queries: number
  num_blocked_filtering: number
  num_replaced_safebrowsing: number
  num_replaced_parental: number
  avg_processing_time: number
  top_queried_domains: Record<string, number>[]
  top_blocked_domains: Record<string, number>[]
}

export interface AdgQueryLogItem {
  time: string
  question: { name: string; type: string }
  status: string
  reason: string
  upstream: string
  elapsedMs: string
  client: string
}

export interface AdgFilterItem {
  id: number
  enabled: boolean
  url: string
  name: string
  rules_count?: number
  last_updated?: string
}

export interface AdgRewriteItem {
  domain: string
  answer: string
}

export type TabId = 'dashboard' | 'proxies' | 'routing' | 'adg' | 'settings'
