# WebView2 内存优化

## 当前状态

首批内存优化已完成，Release 可执行文件和 NSIS 安装包均已重新构建，完整运行态回归通过。由于本机存在用户正常安装，安装器烟雾测试按安全策略跳过，未覆盖或卸载现有安装。

## 首批优化

### 1. 后台 WebView2 Low 内存模式

窗口失焦或最小化时，通过 WebView2 官方 `ICoreWebView2_19::SetMemoryUsageTargetLevel` 将内存目标切换为 `Low`；窗口重新获得焦点时恢复 `Normal`。

实现位置：

- `src-tauri/src/webview_memory.rs`
- `src-tauri/src/lib.rs` 的全局 `on_window_event` 钩子

特点：

- 只使用 WebView2 官方内存目标 API，不注入 Chromium 实验参数。
- 不改变前台编辑路径；重新聚焦后立即恢复 Normal。
- 对多窗口按各自顶层窗口焦点独立生效。

### 2. 拼写检查按需加载

内置英文 Hunspell 词典约 550 KiB，构建 `nspell` 后的渲染进程内存占用约 33 MiB。此前空文档和纯中文文档也会立即加载词典。

现在仅在当前文档包含需要检查的文本时创建检查器：

- `en` 词典仅在文档包含至少两个连续拉丁字母时加载。
- 空白、纯标点、纯中文文档不加载英文词典。
- 混合文档一旦出现英文单词，会正常加载并保留拼写建议。
- 自定义词典语言仍按字母文本判断，不改变既有语义。

实现位置：

- `src/editor/spellcheck.ts`
- `src/components/EditorPane.tsx`
- `src/editor/spellcheck.test.ts`

### 3. 内存验证工具

`scripts/performance-smoke.ps1` 现支持：

- `-DocumentMode large|small|chinese`
- `-SpellCheck $true|$false`
- `-BrowserArguments <args>`
- `-BackgroundProfile`：前台测量后最小化 10 秒，再恢复前台
- `-OutputPath <path>`

指标包含逐进程类型、私有内存、工作集、后台降幅和恢复后数据。

```powershell
npm run test:perf
npm run test:memory
```

## 测量结果

同一台机器、隔离用户数据目录、审核型 Release 构建。下列 MB 按 1,000,000 bytes 换算。

| 场景 | 前台私有内存 | 最小化 10 秒 | 降幅 | 恢复前台 |
|---|---:|---:|---:|---:|
| 1 MB 英文文档 | 407.5 MB | 311.6 MB | 23.5% | 370.1 MB |
| 纯中文文档 | 289.9 MB | 213.2 MB | 26.4% | 264.3 MB |
| 标准 1 MB 前台基线 | 389.6 MB | - | - | - |

多次重复测量中，英文大文档的私有内存降幅约为 17%–24%，纯中文约为 26%–27%。后台降低主要来自 GPU 进程：英文场景 GPU 私有内存约从 179.9 MiB 降至后台低水平；渲染进程工作集同时显著收缩。

拼写检查 A/B（同一个小英文文档）：

- 开启：331.1 MB
- 关闭：288.8 MB
- 差值：42.4 MB，约 12.8%

因此纯中文/空文档跳过英文词典可避免这部分固定开销。

机器可读证据：

- `docs/memory-background-latest.json`
- `docs/memory-background-large.json`
- `docs/memory-background-chinese.json`
- `docs/performance-latest.json`
- `docs/runtime-ui-latest.json`

## 验证

- `npm run verify`：前端 13 个测试文件、58/58 通过；Rust 37/37 通过；TypeScript/Vite、emoji、rustfmt、clippy 全部通过。
- WebView2 运行态：93/93 项通过。
- 可编辑启动：919 ms，低于 1.5 s 目标。
- 输入 p95：14.2 ms，低于 16.7 ms 目标。
- 英文拼写建议仍正常，词典请求返回 200。
- 最小化、恢复、退出后测试进程为 0，`.test-runtime` 已清理。
- 当前 Release 可执行文件 SHA-256：`1253794CA0605D7EDE2198D3ED228F5D6378E09CAA176BA3C6E218F1E6948437`。
- 当前 NSIS 安装包 SHA-256：`E6BE0703473AB58F3EA20BB6D2B01629299CD92EA83750D6FE258E528021B329`。
- 安装器烟雾因检测到用户安装 `D:\dev\tools\md\Inkstone` 而跳过。

## 对照但未默认启用

- `--enable-low-end-device-mode`：小文档进程树私有内存约 271.2 MB，低于约 333.8 MB 基线；属于 Chromium 行为开关，可能影响栅格质量与滚动策略，暂不作为默认配置。
- `--disable-gpu`：小文档约 186.4 MB，但会显著改变渲染路径并增加 CPU 依赖，暂不作为默认配置。

## 后续候选

- 空闲一段时间后自动进入 Low，首次输入或滚动立即恢复 Normal。
- 最小化后进一步评估 `TrySuspend`/`Resume`，需先解决自动保存和恢复快照的时序。
- 将拼写检查限制在视口或可见块，降低超大英文文档的常驻内存。
- 评估按需加载代码块语言包及多窗口后台策略。
- 优化完成后重新构建 NSIS 安装包并更新发布清单与哈希。
