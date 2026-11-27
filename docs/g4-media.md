# G4 媒体、剪贴板与导入导出

## 图片与资产

- Rust 图片导入命令支持文档同级 `assets`、文档同级目录、自定义工作区目录与 YAML 前置规则。
- 支持 `typora-copy-images-to`、`inkstone-image-folder` 与 `image-folder` 安全规则；不支持从 YAML 自动执行命令。
- 文件名使用安全 stem 与内容哈希，重复图片复用同一文件。
- 自定义 `inkstone-asset` 协议仅通过注册 token 提供本地图片。
- 图片节点支持缩放、替换、上传、复制图片、复制路径、打开/定位和删除引用。
- 批量图片管理器支持复制、移动和上传全部本地图片，并更新 Markdown 引用；移动源文件使用回收站。
- 编辑器支持文件选择、拖入、粘贴与多图插入；未保存文档会给出明确提示。

## 剪贴板

- ProseMirror 复制/剪切根据偏好输出富文本、Markdown 或纯文本。
- 富文本模式同时写入 `text/plain`、`text/html`、`text/markdown` 和 `text/rtf`。
- 图片节点可把本地图片写入 Windows 图片剪贴板。

## 导出

- HTML（含样式/无样式）写入独立完整文档。
- PNG/JPEG 输出宽度与 JPEG 质量可配置。
- PDF 使用隐藏 WebView2 与原生打印设置，支持纸张、四边距、背景、页眉页脚、页眉标题与页脚内容。
- PDF 完成后通过 `lopdf` 写入文档标题书签并设置书签导航模式。
- Pandoc 自动检测、配置路径、版本显示与可执行文件覆盖。
- DOCX、ODT、EPUB、RTF、LaTeX、MediaWiki、RST、Textile、OPML、Native、GitHub Markdown、CommonMark、严格 Markdown、Pandoc/LaTeX PDF 与自定义 target。
- 支持参考文档、PDF 引擎、输出路径、额外参数和持久化导出预设。
- 自定义导出命令不经过默认 shell，程序与参数分开执行；支持 `${input}`、`${output}`、`${title}`、`${name}`、`${dir}`，运行前必须显式确认。
- YAML 只读取白名单导出字段，不自动执行 YAML 中的命令。

## 导入

- Pandoc 原生文件选择与 DOCX、ODT、EPUB、LaTeX、Org、Wiki、Textile、OPML、HTML、RST reader。
- 导入结果进入新的未命名未保存标签，避免覆盖原始二进制文档。

## 运行态证据

- 自定义主题、Hunspell 拼写建议、图片拖入、图片节点渲染、HTML、自定义导出命令与 PDF 均在 Release 应用中实际执行。
- PDF 文件头、标题书签对象与输出文件均已验证。