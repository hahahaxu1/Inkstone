# Inkstone（砚）

Inkstone 是一款面向 Windows 的本地优先 Markdown 编辑器，围绕实时预览、源码编辑、完整文档工作流和原创纸感编辑室界面构建。文档、图片与配置默认保存在本机，不依赖账号、云同步或在线服务。

![Inkstone 主界面](design/screenshots/folio-light-editor.png)

*实时预览、工作区、标签页与专注写作界面。*

## 功能亮点

### 编辑体验

- ProseMirror 实时预览与 CodeMirror 6 源码模式双向切换。
- 实时预览和源码模式共享光标位置，切换后自动定位当前编辑行。
- 编辑/只读与实时预览/源码两组状态可独立组合。
- 支持专注模式、打字机模式、查找替换、字数统计和阅读时间。
- 提供块级移动、列表缩进、自动配对、智能标点与 Markdown 输入规则。
- 粘贴纯文本 Markdown 自动渲染格式；代码块末尾按方向键或点击下方空白可进入新段落。
- 点击正文下方空白区域可快速定位文档末尾，空文档则定位开头。

![源码模式](design/screenshots/folio-light-source.png)

*实时预览与源码模式可双向切换，并自动定位当前编辑行。*

### Markdown 与文档结构

- 完整支持常用 GFM：标题、段落、列表、任务列表、引用、表格、代码围栏、链接、图片、删除线与分隔线。
- 支持 Front Matter、脚注、引用式链接、原始 HTML 与目录节点。
- 支持 GitHub Alert 提示块。
- 支持行内公式、公式块以及 `\(...\)`、`\[...\]` LaTeX 分隔符。
- 支持 Mermaid、ZenUML、flowchart 与 sequence 图表。
- 表格支持行列增删、移动、对齐、粘贴和调整尺寸。
- 代码块支持语言选择、语法高亮、行号、自动换行、复制和缩进。

![表格与图表](design/screenshots/folio-light-table.png)

*表格编辑工具、Mermaid 图表与实时排版。*

### 文件与编码

- 支持 UTF-8、UTF-16、GB18030、Big5、Shift-JIS、Windows-1252 等编码。
- 保留 BOM 与 LF/CRLF 行尾，可按偏好补齐文件末尾换行。
- 原子保存、最小改动写入、自动保存和崩溃恢复快照。
- 外部修改检测、大小/时间/哈希确认、重新载入或覆盖冲突处理。
- 未保存文档关闭保护，支持批量关闭确认。
- 标签、光标、滚动位置、工作区与会话状态可恢复。

### 工作区与导航

- 多标签、多窗口和最近关闭文档恢复。
- 文件树、文档列表和大纲面板。
- 大纲支持标题筛选、H1–H6 层级限制、折叠和当前标题高亮。
- 快速打开，支持工作区模糊文件搜索。
- 全目录流式搜索，支持大小写、全字和正则表达式。
- 最近文件、最近文件夹和固定文件夹。
- 文件新建、重命名、复制、移动与回收站删除。
- 真实目录监听，外部文件变化后自动刷新工作区。

### 图片与媒体

- 粘贴或拖放本地图片，自动写入文档同级 `assets`、同目录或自定义目录。
- 图片工具条支持打开、替换、复制路径、上传、缩放和移除。
- 支持图片管理器批量复制、移动与上传。
- 支持 PicGo、PicList 和自定义命令上传图片。
- 使用受限本地资产协议加载图片，避免页面直接访问任意文件路径。

![图片节点与图片工具条](design/screenshots/folio-light-image.png)

*插入图片后可直接替换、复制、缩放或移除。*

### 剪贴板与导入导出

- 支持 Markdown、HTML、纯文本和 RTF 多格式剪贴板。
- 支持 HTML、PNG、JPEG 和 WebView2 原生 PDF 导出。
- PDF 支持纸张、页边距、背景、页眉页脚和标题书签。
- 支持 Pandoc 检测及 DOCX、ODT、EPUB、LaTeX 等格式导入导出。
- 支持自定义导出命令、预设、参数、参考文档和输出目录。
- 自定义命令执行前显示完整命令并要求确认，不自动执行 Front Matter 中的命令。

![导出文档](design/screenshots/folio-light-export.png)

*PDF、HTML、Word、EPUB、LaTeX 与长图导出入口。*

### 外观与交互

- 内置亮色、暗色和跟随系统三种外观。
- 支持自定义 `theme.json` 与主题 CSS。
- 正文栏宽度、字体大小、缩进宽度和状态栏统计可配置。
- 全站采用统一设计令牌和主题化控件。
- 编辑区、标签页、文件树、大纲、图片和拼写建议使用按上下文定制的右键菜单。
- 代码块语言、图表类型等菜单支持鼠标、方向键、Home/End、Enter 和 Escape 操作。
- 中英文界面切换与自定义快捷键。

![深色主题](design/screenshots/folio-dark-editor.png)

*亮色、暗色与跟随系统主题统一使用设计令牌。*

### Windows 集成

- 支持 HKCU Markdown 文件关联。
- 支持 Explorer“新建 Markdown”菜单。
- 支持 Open With 与 Windows Jump List。
- 提供用户级 `inkstone` 命令行入口。
- NSIS 当前用户安装，无需管理员权限。
- 卸载时清理应用与 HKCU 集成，不删除用户文档、配置或自定义主题。

## 隐私与本地优先

- 不包含账号、云同步、激活、遥测或自动更新。
- 文档、图片、恢复快照和配置仅保存在本机。
- 网络访问只用于用户主动配置的图片上传或远程图片显示。
- 原始 HTML 经过安全清理，不允许脚本、事件处理器、危险 URL 或未受限 iframe。

## 技术栈

- Tauri 2 + Rust
- WebView2
- React 19 + TypeScript
- ProseMirror
- CodeMirror 6
- MathJax、Mermaid、ZenUML
- Vite + Vitest

## 本地开发

### 环境要求

- Windows 10 22H2 或 Windows 11 x64
- Node.js 22+
- Rust 1.90+ 与 MSVC toolchain
- Visual Studio 2022 Build Tools 与 Windows SDK
- WebView2 Runtime

项目构建脚本默认从本机固定目录读取 Rust 和 Visual Studio Build Tools。在其他开发机上使用时，需要调整 `scripts/tauri.ps1` 中的工具链路径，或直接使用 PATH 中已有的 `npm run tauri`。

```powershell
npm install
npm run tauri:windows -- dev
```

### 验证

```powershell
npm run verify
npm run test:runtime
npm run test:memory
```

- `verify`：TypeScript/Vite 构建、前端测试、Rust 测试、rustfmt 与 clippy。
- `test:runtime`：真实 WebView2 运行态与交互回归。
- `test:memory`：前台、最小化和恢复后的 WebView2 进程树内存对比。

### 构建

```powershell
npm run tauri:windows -- build --no-bundle
npm run tauri:windows -- build
```

NSIS 安装包输出到：

```text
src-tauri/target/release/bundle/nsis/
```

## 自定义主题

主题位于 Inkstone 配置目录下的 `themes` 文件夹，每个主题使用独立子目录：

```text
themes/
  folio-night/
    theme.json
    theme.css
```

`theme.json` 至少提供 `id`、`name` 和 `css`。主题 CSS 通过 `:root` 变量覆盖 Inkstone 设计令牌。

```json
{
  "id": "folio-night",
  "name": "Folio Night",
  "css": "theme.css"
}
```

## 平台范围

* 当前目标平台为 Windows x64。
* Inkstone 使用原创界面与主题协议，并按行为兼容常见 Markdown 编辑工作流。
