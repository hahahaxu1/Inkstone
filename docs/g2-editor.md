# G2 编辑器核心验收

## 已完成

- ProseMirror Live Preview 与 CodeMirror 6 源码模式。
- 编辑/只读与实时预览/源码两组状态正交切换。
- Markdown 块级源码范围追踪与最小改动序列化。
- 标题、列表、任务列表、引用、GitHub Alert、表格、代码围栏、脚注、引用链接、链接、原始 HTML、目录。
- 行内公式、公式块、LaTeX 分隔符、MathJax 4。
- Mermaid 11、ZenUML、flowchart.js 与旧式 sequence 图表。
- 查找替换、表格上下文工具、专注模式与打字机模式。
- 自动配对、智能标点、输入规则、块移动与列表缩进。
- 粘贴纯文本 Markdown 自动解析为富文本，`Ctrl+Shift+V` 保持纯文本粘贴。
- 代码块首尾边界支持方向键退出，文档末尾代码块自动补充可编辑段落。
- 编辑器无焦点边框、主题滚动条靠右、主题按钮垂直居中。

## 验证

- Markdown fixture 往返、表格、图表、数学与最小改动序列化测试。
- ProseMirror 编辑、当前文档查找与源码定位测试。
- 10 万词解析/序列化性能冒烟。
- 最新 `npm run verify` 通过。
- `npm run test:syntax`：隔离调试构建的真实 WebView2 运行态回归 13/13 通过，覆盖标题、引用、无序/有序/任务列表续行、空列表项退出、分隔线、代码围栏、行内标记、行内与块公式、代码块末尾向下创建段落与 Markdown 粘贴渲染。

## 已知后续项

- Live Preview 与源码模式的历史记录仍为各自独立实例。
