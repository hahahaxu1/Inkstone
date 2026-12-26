# G5 主题、集成与发布

## 发布结论

Inkstone 0.1.2 Windows x64 已完成智能粘贴与代码块边界导航修复、完整验证和 Release 重建。发布构建为本地离线版本，不包含账号、云同步、激活、遥测或自动更新。本轮安装器烟雾按安全策略跳过，因为本机存在用户正常安装的 Inkstone 0.1.0，测试流程不得覆盖或卸载用户安装。

## 最终产物

| 产物 | 大小 | SHA-256 |
|---|---:|---|
| `src-tauri/target/release/inkstone.exe` | 13,752,832 bytes (13.12 MiB) | `3657E4A6309B26CF727986A967D87550C82DDF2B2BDA34357021B70CCD5C9505` |
| `src-tauri/target/release/bundle/nsis/Inkstone_0.1.2_x64-setup.exe` | 9,658,721 bytes (9.21 MiB) | `037E0F231D6320B089A6541B15A13FD9E5FFF7714CF86369C1A8F9ADE2874207` |

机器可读发布清单见 `docs/release-manifest.json`。

## 最新回归修复

- 实时预览粘贴纯文本 Markdown 自动解析并渲染标题、强调、列表、代码块与行内公式等格式；`Ctrl+Shift+V` 仍保持纯文本粘贴，富文本 HTML 粘贴继续按格式解析。
- 代码块最后一行按 `ArrowDown`、首行按 `ArrowUp` 可跳出块边界；位于文档末尾时自动创建并聚焦下方段落，点击末尾代码块下方空白区域也会创建可编辑段落，选中的块级原子节点同样支持方向键跳出。
- 无序、有序和任务列表现在通过专用 `splitListItem` 命令续行；输入内容后回车立即生成同级下一项，空末尾项回车仅退出空项并保留前序列表。
- 重构智能破折号规则，`---`、`***`、`___` 均可直接生成分隔线，不再被 `--` 的标点转换截获。
- 补齐任务列表、行内代码、下划线、上下标和行内公式输入规则；修复 `**粗体**` 输入过程中被误判为斜体，以及代码围栏需空格触发的问题。
- 新增独立 `npm run test:syntax` WebView2 运行态回归，覆盖 13 项语法与编辑交互场景，包括代码块末尾方向键创建下方段落与 Markdown 粘贴渲染格式。

- 实时预览与源码模式切换时取消旧滚动位置恢复，并在切换后连续定位当前光标所在行，确保双向切换后光标行可见。
- 点击编辑区正文下方空白区域时，光标明确移动到文档末尾；空文档点击空白区域时固定到开头，不再沿用旧的零散选区。
- 编辑区右键主菜单精简为 249px，高频繁格式与插入操作分别收纳到主题化二级菜单；支持鼠标悬停、点击、方向键进入，ArrowLeft/Escape 返回主菜单。
- 工作区文档侧栏使用独立工作区菜单，文件、文件夹和侧栏空白区操作不同；大纲侧栏提供“查找、全部展开、全部收起”，不再显示“高亮当前标题”和视图模式选项。
- 搜索、恢复、标题栏、状态栏和偏好窗口不显示自定义右键菜单；原生菜单仍被统一拦截。图片节点和拼写建议保留专用菜单。
- 代码块语言和图表类型不再使用原生 `<select>`，统一替换为主题化 listbox；支持鼠标、方向键、Home/End、Enter、Escape、只读禁用和点击外部关闭。
- 节点下拉菜单在亮色、暗色和自定义主题下复用全站设计令牌，不再出现 WebView2 原生下拉外观。
- 行内公式点击后可正常进入编辑器节点选中态；聚焦时隐藏浮动复制/编辑工具条，移除额外轮廓，并禁止 WebView2 原生蓝色文字选择高亮。
- 数学公式继续支持双击编辑和复制 TeX，渲染内容的不可选择状态不影响上述操作。
- 未选择工作区时，侧栏文档列表占满剩余高度，“还没有打开的文档 / 标签数”状态行与侧栏底部精确对齐；文档列表取消横向滚动条。
- “工作区”标签、打开顺序、平铺方式和右侧数量使用统一 24px 行高及 `align-items: center`，运行态中心线误差为 0px。
- 修复 CJK 引号强调兼容规则跨语法匹配：单星号规则不再把粗体结尾 `**` 与行内代码中的乘法 `*` 配成 `<em>`，并且反引号代码片段完全跳过强调预处理。
- 行内公式工具条增加 250ms 悬停宽限，指针离开公式后有足够时间移入复制/编辑按钮，随后自动淡出。
- 从 MathJax 初始化配置关闭 Explorer，并在捕获阶段拦截公式的 `pointerdown`、`pointerup`、`click`、`mousedown`、`dblclick` 与 `selectstart`；只读模式同时让公式渲染层不接收指针事件。
- 只读单击/双击公式后均保持 33px 行内高度，不产生原生选区、不弹出编辑器或撑高段落；运行态逐个验证了夹具中的 3 个公式和真实文档中的全部 9 个行内公式。
- 打字机模式下点击代码块会将代码块顶部定位到视口约 46% 位置，并支持重复点击重新居中。
- 真实文档中的 `**指数平滑**（`1 - Math.exp(-dt * k)`）` 现正确渲染为粗体与行内代码，不再出现 `</em>` 或残留 `**`。
- 为不含星号或引号标点的大文档增加快速返回路径，恢复 10 万词解析性能预算。
- `\(...\)` 与 `\[...\]` 默认按 Typora 语义识别为 LaTeX 公式；偏好设置保留关闭选项。
- MathJax 使用同步 `tex2svg` 生成真实 `MJX-CONTAINER`，并为内置资源放行 blob worker；真实技术文档中的 9 个行内公式全部生成 SVG。
- 实时预览代码块移除“代码块”标签，并启用主题化代码语法高亮。
- 实时预览与源码模式共享同一光标位置。
- 图片工具条使用 6 个原创单色 SVG 图标按钮，固定单行尺寸并由截图验证无压缩、无重叠。
- 修复源码模式撤销后切回实时预览时选区绑定旧文档导致的白屏异常，并增加回归测试。
- 大纲跳转定位在视口约 30% 的中间偏上位置。
- 编辑器、侧边栏、大纲、状态栏、偏好设置、导出对话框及节点菜单全部使用自定义主题化下拉菜单。
- 修复专注模式隐藏标签栏后主编辑区高度为 0 的网格行错位；真实文档测试中编辑区高度恢复为 898px。
- 支持 CJK 引号粗体、紧凑侧栏状态、关闭工作区、侧栏按钮切换、固定“未命名”标签和空文档左侧光标。

## 验证结果

- `npm run verify`：TypeScript/Vite 构建通过；前端 14 个测试文件、81 个测试通过；Rust 37 个测试通过；65 个 UI 源文件无 emoji；rustfmt 与 Clippy `-D warnings` 通过；10 万词解析/序列化性能测试通过。
- `npm audit --omit=dev`：生产依赖漏洞为 0。
- `npm run test:syntax`：在隔离调试构建（仅运行态标识覆盖，同一 0.1.2 源码树）的真实 WebView2 中 13/13 通过，覆盖标题、引用、列表续行、空列表项退出、任务列表、分隔线、代码围栏、行内标记、行内与块公式、代码块末尾向下创建段落与 Markdown 粘贴渲染。
- 0.1.2 Release 构建完成并校验可执行文件与安装包的版本元数据和 SHA-256；由于本机用户实例占用单实例锁，未重复执行启动烟雾与全量 UI 烟雾。
- 0.1.0 基线全量运行态烟雾保持 93/93 通过，覆盖编辑区主菜单、格式/插入二级菜单、标签页、文件/文件夹、工作区侧栏、大纲、图片和拼写建议菜单，以及搜索/恢复/标题栏/状态栏/偏好窗口无菜单场景。
- 模式切换回归：实时预览→源码、源码→实时预览均保持当前光标行可见；正文下方空白点击定位文档末尾，空文档定位开头。
- 运行态继续覆盖：代码块主题化语言菜单、图表主题化类型菜单、亮暗节点菜单、公式聚焦无浮层/无轮廓/无原生选择高亮、公式工具条悬停宽限、只读单击/双击公式稳定、打字机模式代码块居中、CJK 粗体与代码内乘号回归、文档标题行中心线对齐、无工作区底部对齐、数学 SVG、跨模式撤销、光标共享、专注模式、图片工具条和导出流程。
- 安装器烟雾：本轮跳过。检测到用户正常安装 `D:\dev\tools\md\Inkstone`（0.1.0）；测试脚本拒绝覆盖或卸载现有安装。
- 性能烟雾：文档 1,003,079 bytes；进程启动 124.6 ms；Inkstone 主进程私有内存 7,401,472 bytes；主进程工作集 34,807,808 bytes；WebView2 进程树私有内存 388,284,416 bytes、工作集 504,647,680 bytes。
- 最新运行时烟雾的可编辑启动为 917 ms、输入 p95 为 14.2 ms，均满足目标。
- `docs/runtime-syntax-latest.json` 保存 0.1.2 源码隔离调试构建的 13 项运行态回归证据，`docs/installer-smoke-latest.json` 保存本轮安全跳过记录；`docs/runtime-ui-latest.json` 与 `docs/performance-latest.json` 保存 0.1.0 基线最终自动化证据。
- Windows parity matrix 共 92 个实现项全部为 `IMPLEMENTED`；7 个明确边界为账号/遥测/自动更新、macOS 专属能力、Typora 主题 DOM 兼容、UI emoji 和专有资产复制。

## 视觉证据

- `design/screenshots/runtime-g5-editor-insert-submenu.png`
- `design/screenshots/runtime-g5-editor-format-submenu.png`
- `design/screenshots/runtime-g5-outline-context-menu.png`
- `design/screenshots/runtime-g5-workspace-sidebar-menu.png`
- `design/screenshots/runtime-g5-editor-context-menu.png`
- `design/screenshots/runtime-g5-tab-context-menu.png`
- `design/screenshots/runtime-g5-file-context-menu.png`
- `design/screenshots/runtime-g5-source-context-menu.png`
- `design/screenshots/runtime-g5-image-context-menu.png`
- `design/screenshots/runtime-g5-spell-context-menu.png`
- `design/screenshots/runtime-g5-dark-context-menu.png`
- `design/screenshots/runtime-g5-code-language-menu.png`
- `design/screenshots/runtime-g5-diagram-kind-menu.png`
- `design/screenshots/runtime-g5-dark-node-select.png`
- `design/screenshots/runtime-g5-math-focus.png`
- `design/screenshots/runtime-g5-document-head-alignment.png`
- `design/screenshots/runtime-g5-empty-workspace.png`
- `design/screenshots/runtime-g5-image-tools.png`
- `design/screenshots/runtime-g5-markdown-regression.png`
- `design/screenshots/runtime-g5-math-toolbar-grace.png`
- `design/screenshots/runtime-g5-readonly-math-singleclick.png`
- `design/screenshots/runtime-real-readonly-math-singleclick.png`
- `design/screenshots/runtime-g5-readonly-math-doubleclick.png`
- `design/screenshots/runtime-g5-typewriter-code-block.png`
- `design/screenshots/runtime-real-markdown-regression.png`
- `design/screenshots/runtime-math-real-document.png`
- `design/screenshots/runtime-focus-real-document.png`
- `design/screenshots/runtime-g5-dark-select.png`
- `design/screenshots/runtime-g5-light.png`
- `design/screenshots/runtime-g5-editor.png`

## 已交付能力

- 多标签、多窗口、会话恢复、文件树/文档列表/大纲、快速打开、目录流式搜索、最近与固定位置、完整文件操作。
- Live Preview、CodeMirror 源码模式、编辑/只读分组、预览/源码分组、共享光标、最小改动保存、统一撤销、Markdown/GFM/数学/图表/图片/表格/脚注/提示块。
- 编码与 BOM 保留、LF/CRLF、原子保存、外部修改检测、自动保存与崩溃恢复。
- 图片规则、批量导入/复制/移动/上传、PicGo/PicList/自定义上传器、节点级图片操作。
- HTML、PDF、标题书签、Pandoc 目标、自定义导出命令与确认机制。
- Light/Dark/System 主题、自定义 CSS 主题、JetBrains Mono、Hunspell、双语界面、完整快捷键与偏好能力。
- HKCU Markdown ProgID、Open With、Explorer 新建 Markdown、Jump List、CLI、回收站删除与 NSIS 卸载清理。

## 验证命令

```powershell
npm run verify
npm audit --omit=dev
npm run test:syntax
npm run test:perf
npm run test:installer
node scripts/runtime-ui-smoke.mjs src-tauri\target\release\inkstone.exe
npm run tauri:windows -- build
```

## 性能目标

- 冷启动进入可编辑：917 ms，低于 1.5 s 目标。
- 输入到执行 p95：14.2 ms，低于 16.7 ms 目标。
- 10 万词 Markdown 解析/序列化测试通过 700 ms 预算。
- 10,000 文件流式搜索首结果测试通过 300 ms 预算。
- 1 MB 文档下 Inkstone 主进程私有内存 7.4 MB，低于 200 MB 预算。
- WebView2 子进程树内存单独记录；当前约 388.3 MB 私有内存，后台 Low 模式与纯中文词典按需加载已落地，仍属于持续优化项。

## 发布约束

- Windows 10 22H2 与 Windows 11 x64，当前用户级 NSIS 安装，不申请管理员权限。
- 不包含 Telemetry、账号、云同步、激活或自动更新。
- UI chrome 禁止 emoji；Markdown 正文仍完整支持 emoji。
- 卸载移除应用和 HKCU 集成，不删除用户 Markdown、配置与自定义主题。
