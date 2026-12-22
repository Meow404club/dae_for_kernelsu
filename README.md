# dae for KernelSU

基于 [daeuniverse/dae](https://github.com/daeuniverse/dae) 的 Android KernelSU eBPF 透明代理模块，内置可选的 **AdGuard Home (ADG)** 联动开关，以及参考 [daeuniverse/daed](https://github.com/daeuniverse/daed) 设计的完整移动端优先 **KernelSU WebUI**。

## 特性

- **eBPF 透明代理 (`dae`)**：完整模块化配置管理（`config.dae` + `config.d/*.dae`），保存前自动调用 `dae validate` 并创建快照备份。
- **可选 AdGuard Home 联动**：一键开启/关闭 ADG，开启时自动将 `dae` DNS 指向本地 ADG (`127.0.0.1:5353`) 并注入 `pname(AdGuardHome) -> must_direct` 防死循环规则；关闭时自动恢复原生 `dae` DNS 配置。
- **Android 深度适配**：
  - Wi-Fi / 蜂窝 / 热点网卡变化自动监听与热重载（`net_watcher.sh`）
  - 热点共享透明代理快捷开关
  - 系统私人 DNS (Private DNS / DoT) 冲突检测告警
  - 分应用直连 / 代理 / 拦截规则快捷配置
  - 内核版本、BTF、`bpffs`、`cgroupv2` 及 `/proc/config.gz` 必需选项诊断
- **完整 WebUI (`module/webroot/`)**：
  - 概览控制台（启停/热重载/挂起/重启、ADG 开关与统计、快捷工具）
  - 代理管理（分组、订阅、手动节点）
  - 路由与 DNS（规则排序/启停、DNS 上游与 request/response、Android 分应用）
  - AdGuard Home（统计、过滤列表与自定义规则、查询日志、DNS 重写、原生面板入口）
  - 设置与诊断（`global` 全参数编辑、原始配置编辑器与快照回滚、日志查看、环境诊断）

## 内核要求

`dae` 强依赖 Linux **>= 5.17** 与 `CONFIG_DEBUG_INFO_BTF=y` 及完整 eBPF/TC 编译选项。详见 [todo.md](todo.md)。

## 构建与打包

本仓库已将 [daeuniverse/dae](https://github.com/daeuniverse/dae) 作为 Git 子模块接入（位于 `third_party/dae`），构建脚本会自动编译 eBPF 与 `dae` 二进制并打包进模块。

```bash
# 克隆仓库（含 dae 及 BPF headers 子模块）
git clone --recursive <repo-url>
# 或在已有仓库中初始化子模块
git submodule update --init --recursive

# 一键编译 dae (默认 arm64) + 构建 WebUI + 打包 KernelSU 模块 Zip
chmod +x scripts/build.sh
./scripts/build.sh

# 可选参数
TARGET_ARCH=amd64 ./scripts/build.sh   # 交叉编译 x86_64
BUILD_DAE=false ./scripts/build.sh     # 仅构建 WebUI 并打包（跳过 dae 编译）
```

生成的刷入包位于 `dist/dae-for-kernelsu-<version>-<arch>.zip`。

> 提示：**AdGuard Home 无需内置在模块包内**，在手机上首次开启 ADG 开关（或点击 WebUI 中的「下载最新版」）时会自动按设备架构下载并安装官方最新 Release 到 `/data/adb/dae/bin/AdGuardHome`（模块覆盖升级时自动保留）。

## 目录结构

- `third_party/dae/`：`dae` 上游 Git 子模块（含 `control/kern/headers`、`trace/kern/headers`）
- `module/`：KernelSU 模块主体、生命周期脚本、默认配置模板、控制脚本与构建输出 `bin/`、`webroot/`
- `webui/`：React 19 + TypeScript + Vite + TailwindCSS v4 + `kernelsu` SDK 前端工程
- `scripts/build.sh`：一键编译 `dae`、构建 WebUI 与打包脚本
- `todo.md`：完整架构与开发计划
