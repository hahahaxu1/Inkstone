import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:net";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
const workspace = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const executable = process.argv[2]
  ? resolve(process.argv[2])
  : join(workspace, "src-tauri", "target", "debug", "inkstone.exe");
if (!existsSync(executable))
  throw new Error(`Inkstone executable not found: ${executable}`);
const testRoot = resolve(workspace, ".test-runtime", "ui-smoke");
const allowedRoot = resolve(workspace, ".test-runtime") + sep;
if (!testRoot.startsWith(allowedRoot))
  throw new Error(`Unsafe test root: ${testRoot}`);
stopWebViewProcesses(join(testRoot, "webview"));
if (existsSync(testRoot))
  rmSync(testRoot, {
    recursive: true,
    force: true,
    maxRetries: 12,
    retryDelay: 250,
  });
mkdirSync(join(testRoot, "workspace"), { recursive: true });
const workspacePath = join(testRoot, "workspace");
const documentPath = join(workspacePath, "runtime-note.md");
writeFileSync(
  documentPath,
  [
    "这是一份关于**“像素风 3D 树叶飘落模拟”**的技术实现文档。",
    "",
    "# Runtime acceptance",
    "",
    "This sentence has a misspeled word.",
    "",
    "## Table",
    "",
    "| Item | State |",
    "| --- | --- |",
    "| Preview | Ready |",
    "",
    "## Math and diagram",
    "",
    "$a^2 + b^2 = c^2$",
    "",
    "```mermaid",
    "flowchart LR",
    "  A --> B",
    "```",
    "",
    "> [!NOTE]",
    "> Runtime fixture.",
    "",
    "## Code and escapes",
    "",
    "Escaped literals: \\*star-target\\* and \\_underscore-target\\_. Inline math: \\(q\\) and \\(3 \\times 3\\).",
    "",
    "## Parsing regression",
    "",
    "当树叶状态切换，或在空中受到剧烈阵风时，角速度不会瞬间突变，而是通过**指数平滑**（`1 - Math.exp(-dt * k)`）向目标角速度缓入缓出，视觉上更加柔和。",
    "",
    "```typescript",
    "const quiet = 1;",
    "```",
  ].join("\r\n") +
    "\r\n\r\n" +
    Array.from(
      { length: 36 },
      (_, index) => `${index + 1 === 30 ? "### Runtime near-bottom heading\r\n\r\n" : ""}Runtime filler paragraph ${index + 1}.`,
    ).join("\r\n\r\n"),
  "utf8",
);
const imagePath = join(testRoot, "workspace", "sample.svg");
writeFileSync(
  imagePath,
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120"><rect width="320" height="120" fill="#f7f4ed"/><text x="28" y="68" font-family="serif" font-size="28" fill="#586f63">Inkstone asset</text></svg>',
  "utf8",
);
if (process.env.INKSTONE_PERF_FIXTURE === "1") {
  const paragraph =
    "Inkstone keeps local writing fast, quiet, predictable, and focused for every long document.\r\n\r\n";
  writeFileSync(
    documentPath,
    "# Runtime acceptance\r\n\r\nThis sentence has a misspeled word.\r\n\r\n" +
      paragraph.repeat(12000),
    "utf8",
  );
}
const sleep = (ms) =>
  new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
async function freePort() {
  return new Promise((resolvePromise, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((error) => (error ? reject(error) : resolvePromise(port)));
    });
  });
}
const port = await freePort();
let child = null;
let lastChildExit = null;
let client = null;
let nextId = 1;
const pending = new Map();
function processTreeMetrics(pid) {
  const metricsPath = join(testRoot, "process-metrics.ps1");
  const script = `param([int]$RootPid)$all = Get-CimInstance Win32_Process$ids = [System.Collections.Generic.HashSet[int]]::new()[void]$ids.Add($RootPid)$changed = $truewhile ($changed) {  $changed = $false  foreach ($p in $all) {    if ($ids.Contains([int]$p.ParentProcessId) -and -not $ids.Contains([int]$p.ProcessId)) {      [void]$ids.Add([int]$p.ProcessId)      $changed = $true    }  }}$live = @($ids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })[pscustomobject]@{  workingSetBytes = [int64](($live | Measure-Object WorkingSet64 -Sum).Sum)  privateMemoryBytes = [int64](($live | Measure-Object PrivateMemorySize64 -Sum).Sum)  processCount = $live.Count  processes = @($live | ForEach-Object {    [pscustomobject]@{      name = $_.ProcessName      id = $_.Id      workingSetBytes = $_.WorkingSet64      privateMemoryBytes = $_.PrivateMemorySize64    }  })} | ConvertTo-Json -Compress -Depth 4`;
  writeFileSync(metricsPath, script, "utf8");
  const result = spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      metricsPath,
      String(pid),
    ],
    { windowsHide: true, encoding: "utf8" },
  );
  if (result.status !== 0 || !result.stdout.trim()) return null;
  try {
    return JSON.parse(result.stdout.trim());
  } catch {
    return null;
  }
}
function stopWebViewProcesses(root) {
  const scriptPath = join(workspace, ".test-runtime", "stop-webviews.ps1");
  mkdirSync(dirname(scriptPath), { recursive: true });
  const script = `param([string]$Root)$matches = Get-CimInstance Win32_Process | Where-Object {  $_.Name -eq 'msedgewebview2.exe' -and $_.CommandLine -like "*$Root*"}$matches | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
  writeFileSync(scriptPath, script, "utf8");
  spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      scriptPath,
      root,
    ],
    { windowsHide: true, stdio: "ignore" },
  );
}
function stopTree(pid) {
  if (!pid) return;
  spawnSync("taskkill.exe", ["/PID", String(pid), "/T", "/F"], {
    windowsHide: true,
    stdio: "ignore",
  });
}
async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}
async function waitForTarget() {
  const deadline = Date.now() + 20000;
  let lastError = null;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      await sleep(120);
      const processProbe = spawnSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-Command",
          `Get-Process -Id ${child.pid} -ErrorAction SilentlyContinue | Select-Object Id,ProcessName,MainWindowHandle | ConvertTo-Json -Compress`,
        ],
        { windowsHide: true, encoding: "utf8" },
      );
      throw new Error(
        `Inkstone exited before opening the WebView. exit=${JSON.stringify(lastChildExit)} probe=${processProbe.stdout.trim()}`,
      );
    }
    try {
      const targets = await getJson(`http://127.0.0.1:${port}/json/list`);
      const page = targets.find(
        (target) => target.type === "page" && target.webSocketDebuggerUrl,
      );
      if (page) return page;
    } catch (error) {
      lastError = error;
    }
    await sleep(120);
  }
  throw new Error(
    `WebView DevTools endpoint did not become ready: ${lastError ?? "timeout"}`,
  );
}
function connectCdp(url) {
  return new Promise((resolvePromise, reject) => {
    const socket = new WebSocket(url);
    const timer = setTimeout(
      () => reject(new Error("CDP connection timed out")),
      10000,
    );
    socket.addEventListener(
      "open",
      () => {
        clearTimeout(timer);
        client = socket;
        resolvePromise();
      },
      { once: true },
    );
    socket.addEventListener(
      "error",
      () => {
        clearTimeout(timer);
        reject(new Error("CDP connection failed"));
      },
      { once: true },
    );
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (message.method === "Runtime.exceptionThrown") {
        const details = message.params?.exceptionDetails;
        console.error(
          "Runtime exception: " +
            String(
              details?.exception?.description ??
                details?.text ??
                "unknown",
            ),
        );
      }
      if (message.method === "Log.entryAdded") {
        const entry = message.params?.entry;
        if (entry?.level === "error")
          console.error(
            `Browser log error: ${String(entry.text ?? "")} ${String(entry.url ?? "")}:${String(entry.lineNumber ?? "")}`,
          );
      }
      if (!message.id) return;
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      if (message.error) entry.reject(new Error(message.error.message));
      else entry.resolve(message.result);
    });
    socket.addEventListener("close", () => {
      for (const entry of pending.values())
        entry.reject(new Error("CDP connection closed"));
      pending.clear();
    });
  });
}
function send(method, params = {}) {
  if (!client) throw new Error("CDP is not connected");
  const id = nextId++;
  return new Promise((resolvePromise, reject) => {
    pending.set(id, { resolve: resolvePromise, reject });
    client.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(
      result.exceptionDetails.exception?.description ??
        result.exceptionDetails.text ??
        "Evaluation failed",
    );
  }
  return result.result?.value;
}
async function waitFor(expression, label, timeout = 10000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await evaluate(expression);
      if (last) return last;
    } catch (error) {
      last = error.message;
    }
    await sleep(120);
  }
  throw new Error(`Timed out waiting for ${label}; last=${String(last)}`);
}
async function insertText(text) {
  await send("Input.insertText", { text });
  await sleep(180);
}
async function pressCharacter(character) {
  const start = performance.now();
  await send("Input.dispatchKeyEvent", {
    type: "char",
    text: character,
    unmodifiedText: character,
    key: character,
    code: `Key${character.toUpperCase()}`,
    windowsVirtualKeyCode: character.toUpperCase().charCodeAt(0),
    nativeVirtualKeyCode: character.toUpperCase().charCodeAt(0),
  });
  return performance.now() - start;
}
async function pressUndo() {
  const base = {
    key: "z",
    code: "KeyZ",
    windowsVirtualKeyCode: 90,
    nativeVirtualKeyCode: 90,
    modifiers: 2,
  };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(220);
}
async function click(selector) {
  const clicked = await evaluate(
    `(() => { const element = document.querySelector(${JSON.stringify(selector)}); if (!element) return false; element.click(); return true; })()`,
  );
  if (!clicked) throw new Error(`Unable to click selector: ${selector}`);
  await sleep(180);
}
async function openContextMenuOn(selector) {
  const point = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      button: 2,
      clientX: rect.left + Math.min(Math.max(rect.width / 2, 8), 80),
      clientY: rect.top + Math.min(Math.max(rect.height / 2, 8), 24),
    });
    element.dispatchEvent(event);
    return true;
  })()`);
  if (!point) return null;

  const readMenu = () => evaluate(`(() => {
    const element = document.querySelector('.context-menu[role=menu]');
    if (!element) return null;
    const style = getComputedStyle(element);
    return {
      ariaLabel: element.getAttribute('aria-label') ?? '',
      position: style.position,
      background: style.backgroundColor,
      height: element.getBoundingClientRect().height,
      text: element.textContent?.replace(/\\s+/g, ' ').trim() ?? '',
      items: Array.from(element.querySelectorAll('[role=menuitem], [role=menuitemradio]')).map((item) => item.textContent?.replace(/\\s+/g, ' ').trim() ?? ''),
    };
  })()`);

  const syntheticDeadline = Date.now() + 4000;
  while (Date.now() < syntheticDeadline) {
    const menu = await readMenu();
    if (menu) {
      await sleep(180);
      return await readMenu() ?? menu;
    }
    await sleep(120);
  }

  const nativePoint = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    element.scrollIntoView({ block: 'center', inline: 'center' });
    const rect = element.getBoundingClientRect();
    return {
      x: rect.left + Math.min(Math.max(rect.width / 2, 8), 80),
      y: rect.top + Math.min(Math.max(rect.height / 2, 8), 24),
    };
  })()`);
  if (!nativePoint) return null;
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: nativePoint.x, y: nativePoint.y, button: 'none', buttons: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: nativePoint.x, y: nativePoint.y, button: 'right', buttons: 2, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: nativePoint.x, y: nativePoint.y, button: 'right', buttons: 0, clickCount: 1 });
  const nativeDeadline = Date.now() + 4000;
  while (Date.now() < nativeDeadline) {
    const menu = await readMenu();
    if (menu) {
      await sleep(180);
      return await readMenu() ?? menu;
    }
    await sleep(120);
  }
  return { ariaLabel: '', position: '', background: '', text: '', items: [] };
}
async function closeContextMenu() {
  const dispatched = await evaluate(`(() => {
    const menu = document.querySelector('.context-menu[role=menu]');
    if (!menu) return true;
    menu.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      bubbles: true,
      cancelable: true,
    }));
    return true;
  })()`);
  if (!dispatched) throw new Error('Unable to dispatch Escape to context menu');
  await waitFor('!document.querySelector(".context-menu[role=menu]")', 'context menu closes');
}
async function hasContextMenuOn(selector) {
  const dispatched = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return false;
    const rect = element.getBoundingClientRect();
    element.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      button: 2,
      clientX: rect.left + Math.min(Math.max(rect.width / 2, 8), 80),
      clientY: rect.top + Math.min(Math.max(rect.height / 2, 8), 24),
    }));
    return true;
  })()`);
  if (!dispatched) return false;
  await sleep(600);
  return Boolean(await evaluate('document.querySelector(".context-menu[role=menu]")'));
}
async function centerEditorElement(selector) {
  const centered = await evaluate(`(() => { const scroller = document.querySelector(".editor-scroll"); const node = document.querySelector(${JSON.stringify(selector)}); if (!scroller || !node) return false; scroller.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); const scrollerRect = scroller.getBoundingClientRect(); const nodeRect = node.getBoundingClientRect(); const centeredOffset = scrollerRect.top + (scroller.clientHeight - nodeRect.height) / 2; scroller.scrollTop += nodeRect.top - centeredOffset; return true; })()`);
  if (!centered) throw new Error(`Unable to center selector: ${selector}`);
  await sleep(300);
}
const checks = [];
function check(name, value, detail = "") {
  checks.push({ name, value, detail });
  if (!value)
    throw new Error(
      `Runtime check failed: ${name}${detail ? ` (${detail})` : ""}`,
    );
}
try {
  const launchStarted = performance.now();
  const profileRoot = join(testRoot, "profile");
  const webviewRoot = join(testRoot, "webview");
  stopWebViewProcesses(webviewRoot);
  const themeRoot = join(profileRoot, "config", "themes", "runtime-theme");
  mkdirSync(themeRoot, { recursive: true });
  writeFileSync(
    join(profileRoot, "config", "settings.json"),
    JSON.stringify({
      schemaVersion: 1,
      theme: "light",
      customThemeId: "runtime-theme",
      restoreLastSession: true,
      language: "zh-CN",
      latexMathDelimiters: true,
    }),
    "utf8",
  );
  writeFileSync(
    join(themeRoot, "theme.json"),
    JSON.stringify({
      id: "runtime-theme",
      name: "Runtime Theme",
      author: "Inkstone Test",
      version: "1.0.0",
      dark: false,
      description: "Runtime theme fixture",
      css: "theme.css",
    }),
    "utf8",
  );
  writeFileSync(
    join(themeRoot, "theme.css"),
    ":root { --accent: #123456; --accent-strong: #123456; }",
    "utf8",
  );
  writeFileSync(
    join(profileRoot, "config", "session.json"),
    JSON.stringify({
      openPaths: [documentPath],
      activePath: documentPath,
      workspaceRoot: workspacePath,
      editorMode: "live",
      editorAccessMode: "edit",
      sidebarVisible: true,
      documents: [{ path: documentPath, liveCursor: 0, sourceCursor: 0, scrollTop: 0 }],
    }),
    "utf8",
  );
  const appLogs = [];
  child = spawn(executable, [documentPath], {
    cwd: workspace,
    windowsHide: true,
    stdio: "ignore",
    env: {
      ...process.env,
      INKSTONE_DATA_ROOT: profileRoot,
      WEBVIEW2_USER_DATA_FOLDER: webviewRoot,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
    },
  });
  child.on("exit", (code, signal) => {
    lastChildExit = { code, signal };
  });
  child.stdout?.on("data", (chunk) => {
    const text = `stdout: ${String(chunk)}`;
    appLogs.push(text);
    process.stderr.write(text);
  });
  child.stderr?.on("data", (chunk) => {
    const text = `stderr: ${String(chunk)}`;
    appLogs.push(text);
    process.stderr.write(text);
  });
  const target = await waitForTarget();
  await connectCdp(target.webSocketDebuggerUrl);
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Log.enable");
  await waitFor(
    'document.readyState === "complete" && Boolean(document.querySelector(".inkstone-prosemirror"))',
    "live editor",
  );
  const editorReadyMs = Math.round(performance.now() - launchStarted);
  await evaluate('document.querySelector(".inkstone-prosemirror")?.focus()');
  const typingSamples = [];
  for (let index = 0; index < 36; index += 1)
    typingSamples.push(await pressCharacter("x"));
  const sortedTyping = [...typingSamples].sort((left, right) => left - right);
  const typingP95Ms =
    Math.round(
      sortedTyping[
        Math.min(
          sortedTyping.length - 1,
          Math.floor(sortedTyping.length * 0.95),
        )
      ] * 10,
    ) / 10;
  await pressUndo();
  await sleep(250);
  const processMetrics = processTreeMetrics(child.pid);
  console.log(
    "Performance metrics:",
    JSON.stringify({ editorReadyMs, typingP95Ms, ...processMetrics }),
  );
  await sleep(2000);
  await waitFor(
    'Number((document.querySelector(".editor-scroll")?.scrollHeight ?? 0) - (document.querySelector(".editor-scroll")?.clientHeight ?? 0)) > 240',
    "editor scroll range",
  );
  await evaluate(
    'window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))',
  );
  await sleep(100);
  await sleep(100);
  const liveEditor = await evaluate(`(() => {
    const editor = document.querySelector('.inkstone-prosemirror');
    const scroller = document.querySelector('.editor-scroll');
    if (!editor || !scroller) return false;
    editor.focus();
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const text = walker.nextNode();
    if (text?.nodeType === Node.TEXT_NODE) {
      const range = document.createRange();
      range.setStart(text, Math.min(6, text.textContent?.length ?? 0));
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    }
    return true;
  })()`);
  check("session-view-state-triggered", liveEditor);
  await evaluate('document.querySelector(".editor-scroll").scrollTop = 240');
  await sleep(120);
  await evaluate(
    'document.querySelector(".editor-scroll").dispatchEvent(new Event("scroll", { bubbles: true }))',
  );
  await sleep(1500);
  const persistedSession = await evaluate(
    'window.__TAURI_INTERNALS__.invoke("get_session")',
  );
  check(
    "session-scroll-persisted",
    Number(persistedSession?.documents?.[0]?.scrollTop ?? 0) > 0,
    JSON.stringify(persistedSession),
  );
  check(
    "session-cursor-persisted",
    Number(persistedSession?.documents?.[0]?.liveCursor ?? 0) > 0,
    JSON.stringify(persistedSession),
  );
  check(
    "live-preview-node",
    await evaluate('Boolean(document.querySelector(".inkstone-prosemirror"))'),
  );
  await waitFor(
    'document.querySelector("#inkstone-custom-theme") !== null',
    "custom theme injection",
  );
  check(
    "custom-theme-injection",
    await evaluate(
      'getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() === "#123456"',
    ),
  );
  check(
    "mode-groups-separated",
    await evaluate(
      'Boolean(document.querySelector(".access-mode-switch")) && Boolean(document.querySelector(".view-mode-switch"))',
    ),
  );

  const editorContextMenu = await openContextMenuOn('.inkstone-prosemirror');
  const editorContextShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(join(workspace, 'design', 'screenshots', 'runtime-g5-editor-context-menu.png'), Buffer.from(editorContextShot.data, 'base64'));
  check(
    'editor-context-menu',
    Boolean(editorContextMenu) &&
      editorContextMenu.ariaLabel === '编辑器菜单' &&
      editorContextMenu.position === 'fixed' &&
      editorContextMenu.background !== 'rgba(0, 0, 0, 0)' &&
      editorContextMenu.height < 360 &&
      editorContextMenu.items.some((item) => item.includes('剪切')) &&
      editorContextMenu.items.some((item) => item.includes('粘贴')) &&
      editorContextMenu.items.some((item) => item.includes('格式')) &&
      editorContextMenu.items.some((item) => item.includes('插入')) &&
      !editorContextMenu.items.some((item) => item.includes('粗体')) &&
      !editorContextMenu.items.some((item) => item.includes('图片')) &&
      !editorContextMenu.items.some((item) => item.includes('切换到源码模式')),
    JSON.stringify(editorContextMenu),
  );

  const formatOpened = await evaluate(`(() => { const menu = document.querySelector('.context-menu:not(.context-menu-submenu)'); const item = Array.from(menu?.querySelectorAll('[role=menuitem]') ?? []).find((entry) => entry.textContent?.includes('格式')); item?.click(); return Boolean(item); })()`);
  await waitFor('Boolean(document.querySelector(".context-menu-submenu[aria-label=格式]"))', 'format submenu');
  await sleep(180);
  const formatSubmenu = await evaluate(`(() => { const menu = document.querySelector('.context-menu-submenu[aria-label=格式]'); if (!menu) return null; return { text: menu.textContent?.replace(/\\s+/g, ' ').trim() ?? '', items: Array.from(menu.querySelectorAll('[role=menuitem], [role=menuitemradio]')).map((item) => item.textContent?.replace(/\\s+/g, ' ').trim() ?? '') }; })()`);
  const formatShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(join(workspace, 'design', 'screenshots', 'runtime-g5-editor-format-submenu.png'), Buffer.from(formatShot.data, 'base64'));
  check(
    'editor-format-submenu',
    formatOpened &&
      Boolean(formatSubmenu) &&
      formatSubmenu.items.some((item) => item.includes('粗体')) &&
      formatSubmenu.items.some((item) => item.includes('链接')) &&
      formatSubmenu.items.some((item) => item.includes('任务列表')) &&
      formatSubmenu.items.some((item) => item.includes('清除格式')),
    JSON.stringify(formatSubmenu),
  );

  const insertOpened = await evaluate(`(() => { const menu = document.querySelector('.context-menu:not(.context-menu-submenu)'); const item = Array.from(menu?.querySelectorAll('[role=menuitem]') ?? []).find((entry) => entry.textContent?.includes('插入')); item?.click(); return Boolean(item); })()`);
  await waitFor('Boolean(document.querySelector(".context-menu-submenu[aria-label=插入]"))', 'insert submenu');
  await sleep(180);
  const insertSubmenu = await evaluate(`(() => { const menu = document.querySelector('.context-menu-submenu[aria-label=插入]'); if (!menu) return null; return { text: menu.textContent?.replace(/\\s+/g, ' ').trim() ?? '', items: Array.from(menu.querySelectorAll('[role=menuitem], [role=menuitemradio]')).map((item) => item.textContent?.replace(/\\s+/g, ' ').trim() ?? '') }; })()`);
  const insertShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(join(workspace, 'design', 'screenshots', 'runtime-g5-editor-insert-submenu.png'), Buffer.from(insertShot.data, 'base64'));
  check(
    'editor-insert-submenu',
    insertOpened &&
      Boolean(insertSubmenu) &&
      insertSubmenu.items.some((item) => item.includes('图片')) &&
      insertSubmenu.items.some((item) => item.includes('表格')) &&
      insertSubmenu.items.some((item) => item.includes('公式块')) &&
      insertSubmenu.items.some((item) => item.includes('目录')),
    JSON.stringify(insertSubmenu),
  );
  await closeContextMenu();
  const tabContextMenu = await openContextMenuOn('.tab');
  const tabContextShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(join(workspace, 'design', 'screenshots', 'runtime-g5-tab-context-menu.png'), Buffer.from(tabContextShot.data, 'base64'));
  check(
    'tab-context-menu',
    Boolean(tabContextMenu) &&
      tabContextMenu.ariaLabel === '标签页菜单' &&
      tabContextMenu.items.some((item) => item.includes('保存')) &&
      tabContextMenu.items.some((item) => item.includes('关闭其他标签')) &&
      tabContextMenu.items.some((item) => item.includes('复制完整路径')) &&
      !tabContextMenu.items.some((item) => item.includes('粘贴')),
    JSON.stringify(tabContextMenu),
  );
  await closeContextMenu();

  check('titlebar-no-context-menu', !(await hasContextMenuOn('.titlebar')));
  check('statusbar-no-context-menu', !(await hasContextMenuOn('.statusbar')));
  await waitFor(
    'Boolean(document.querySelector(".code-node"))',
    "live preview code block",
    12000,
  );
  check(
    "code-block-label-hidden",
    await evaluate(
      `(() => { const header = document.querySelector(".code-node .code-node-header"); return Boolean(header) && !header.textContent.includes("代码块") && !header.textContent.includes("Code"); })()`
    ),
  );
  await waitFor(
    'Boolean(document.querySelector(".code-node .cm-line span"))',
    "code syntax highlighting",
    12000,
  );
  check(
    "code-block-syntax-highlighted",
    await evaluate('Boolean(document.querySelector(".code-node .cm-line span"))'),
  );
  await centerEditorElement(".code-node");
  await click(".code-node .inkstone-select-trigger.code-language");
  await waitFor(
    'Boolean(document.querySelector(".node-select-menu:not([hidden])"))',
    "code language themed menu",
  );
  const codeLanguageMenu = await evaluate(`(() => { const trigger = document.querySelector(".code-node .inkstone-select-trigger.code-language"); const menu = document.querySelector(".node-select-menu:not([hidden])"); if (!trigger || !menu) return null; const style = getComputedStyle(menu); const rect = menu.getBoundingClientRect(); return { nativeSelects: document.querySelectorAll(".inkstone-prosemirror select").length, expanded: trigger.getAttribute("aria-expanded"), position: style.position, background: style.backgroundColor, radius: parseFloat(style.borderRadius), width: rect.width, height: rect.height, options: Array.from(menu.querySelectorAll("[role=option]")).map((item) => item.textContent?.trim()) }; })()`);
  const codeLanguageShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-code-language-menu.png"), Buffer.from(codeLanguageShot.data, "base64"));
  check(
    "code-language-themed-select",
    Boolean(codeLanguageMenu) && codeLanguageMenu.nativeSelects === 0 && codeLanguageMenu.expanded === "true" && codeLanguageMenu.position === "fixed" && codeLanguageMenu.background !== "rgba(0, 0, 0, 0)" && codeLanguageMenu.radius >= 6 && codeLanguageMenu.width >= 150 && codeLanguageMenu.options.length >= 15,
    JSON.stringify(codeLanguageMenu),
  );
  await evaluate('(() => { const menu = document.querySelector(".node-select-menu:not([hidden])"); menu?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return Boolean(menu); })()');
  await waitFor('!document.querySelector(".node-select-menu:not([hidden])")', "code language menu closes");
  await centerEditorElement(".diagram-node");
  await click(".diagram-node .inkstone-select-trigger.diagram-kind");
  await waitFor(
    'Boolean(document.querySelector(".node-select-menu:not([hidden])"))',
    "diagram kind themed menu",
  );
  const diagramKindMenu = await evaluate(`(() => { const trigger = document.querySelector(".diagram-node .inkstone-select-trigger.diagram-kind"); const menu = document.querySelector(".node-select-menu:not([hidden])"); if (!trigger || !menu) return null; const style = getComputedStyle(menu); return { nativeSelects: document.querySelectorAll(".inkstone-prosemirror select").length, expanded: trigger.getAttribute("aria-expanded"), position: style.position, background: style.backgroundColor, radius: parseFloat(style.borderRadius), options: Array.from(menu.querySelectorAll("[role=option]")).map((item) => item.textContent?.trim()) }; })()`);
  const diagramKindShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-diagram-kind-menu.png"), Buffer.from(diagramKindShot.data, "base64"));
  check(
    "diagram-kind-themed-select",
    Boolean(diagramKindMenu) && diagramKindMenu.nativeSelects === 0 && diagramKindMenu.expanded === "true" && diagramKindMenu.position === "fixed" && diagramKindMenu.background !== "rgba(0, 0, 0, 0)" && diagramKindMenu.radius >= 6 && JSON.stringify(diagramKindMenu.options) === JSON.stringify(["mermaid", "sequence", "flow", "zenuml"]),
    JSON.stringify(diagramKindMenu),
  );
  await evaluate('(() => { const menu = document.querySelector(".node-select-menu:not([hidden])"); menu?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return Boolean(menu); })()');
  await waitFor('!document.querySelector(".node-select-menu:not([hidden])")', "diagram kind menu closes");
  const codeTypewriterBefore = await evaluate(`(() => { const scroller = document.querySelector(".editor-scroll"); const code = document.querySelector(".code-node"); if (!scroller || !code) return null; scroller.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); const scrollerRect = scroller.getBoundingClientRect(); const codeRect = code.getBoundingClientRect(); scroller.scrollTop += codeRect.top - (scrollerRect.top + 90); const nextScrollerRect = scroller.getBoundingClientRect(); const nextCodeRect = code.getBoundingClientRect(); return { ratio: (nextCodeRect.top - nextScrollerRect.top) / nextScrollerRect.height }; })()`);
  const typewriterClicked = await evaluate(`(() => { const button = Array.from(document.querySelectorAll(".editor-tool-button")).find((item) => item.title === "打字机模式"); button?.click(); return Boolean(button); })()`);
  check("typewriter-mode-clicked", typewriterClicked);
  await waitFor(
    'Array.from(document.querySelectorAll(".editor-tool-button")).some((item) => item.title === "打字机模式" && item.getAttribute("aria-pressed") === "true")',
    "typewriter mode enabled",
  );
  check("typewriter-mode-enabled", true);
  await sleep(200);
  const codeClickPoint = await evaluate('(() => { const content = document.querySelector(".code-node .cm-content"); if (!content) return null; const rect = content.getBoundingClientRect(); return { x: rect.left + Math.min(60, rect.width / 2), y: rect.top + Math.min(18, rect.height / 2) }; })()');
  if (codeClickPoint) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: codeClickPoint.x, y: codeClickPoint.y, button: "none", buttons: 0 });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: codeClickPoint.x, y: codeClickPoint.y, button: "left", buttons: 1, clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: codeClickPoint.x, y: codeClickPoint.y, button: "left", buttons: 0, clickCount: 1 });
  }
  await sleep(500);
  const codeTypewriterAfter = await evaluate(`(() => { const scroller = document.querySelector(".editor-scroll"); const code = document.querySelector(".code-node"); const button = Array.from(document.querySelectorAll(".editor-tool-button")).find((item) => item.title === "打字机模式"); if (!scroller || !code) return null; const scrollerRect = scroller.getBoundingClientRect(); const codeRect = code.getBoundingClientRect(); return { ratio: (codeRect.top - scrollerRect.top) / scrollerRect.height, codeTop: codeRect.top, viewportTop: scrollerRect.top, viewportHeight: scrollerRect.height, typewriterPressed: button?.getAttribute("aria-pressed") }; })()`);
  const typewriterShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-typewriter-code-block.png"), Buffer.from(typewriterShot.data, "base64"));
  check(
    "typewriter-code-block-click-centers",
    Boolean(codeTypewriterBefore) && Boolean(codeTypewriterAfter) && codeTypewriterAfter.typewriterPressed === "true" && codeTypewriterAfter.ratio >= 0.34 && codeTypewriterAfter.ratio <= 0.58,
    JSON.stringify({ before: codeTypewriterBefore, after: codeTypewriterAfter }),
  );
  await evaluate(`(() => { const button = Array.from(document.querySelectorAll(".editor-tool-button")).find((item) => item.title === "打字机模式"); if (button?.getAttribute("aria-pressed") === "true") button.click(); return true; })()`);
  await sleep(150);
  await waitFor(
    'document.querySelectorAll(".inkstone-prosemirror .math-inline-node").length >= 2 && Array.from(document.querySelectorAll(".inkstone-prosemirror .math-inline-node")).every((node) => Boolean(node.querySelector("mjx-container")))',
    "inline LaTeX math",
    12000,
  );
  check(
    "escaped-literal-and-inline-math",
    await evaluate(
      `(() => { const paragraph = Array.from(document.querySelectorAll(".inkstone-prosemirror p")).find((item) => item.textContent.includes("star-target")); return Boolean(paragraph) && paragraph.textContent.includes("*star-target*") && paragraph.textContent.includes("_underscore-target_") && paragraph.querySelectorAll(".math-inline-node").length === 2 && Array.from(paragraph.querySelectorAll(".math-inline-node")).every((node) => Boolean(node.querySelector("mjx-container")) && !node.querySelector(".math-inline-render")?.textContent.includes("\\(")); })()`
    ),
  );
  const parsingRegression = await evaluate(`(() => { const paragraph = Array.from(document.querySelectorAll(".inkstone-prosemirror p")).find((item) => item.textContent?.includes("指数平滑")); if (!paragraph) return null; const strong = paragraph.querySelector("strong"); const code = paragraph.querySelector("code"); return { text: paragraph.textContent, strong: strong?.textContent ?? null, code: code?.textContent ?? null, rawStrongMarker: paragraph.textContent?.includes("**") ?? false, rawHtmlMarker: paragraph.textContent?.includes("</em>") ?? false }; })()`);
  check(
    "cjk-strong-and-code-regression",
    Boolean(parsingRegression) && parsingRegression.strong === "指数平滑" && parsingRegression.code === "1 - Math.exp(-dt * k)" && parsingRegression.text.includes("通过指数平滑（1 - Math.exp(-dt * k)）") && !parsingRegression.rawStrongMarker && !parsingRegression.rawHtmlMarker,
    JSON.stringify(parsingRegression),
  );
  await evaluate(`(() => { const scroller = document.querySelector(".editor-scroll"); const paragraph = Array.from(document.querySelectorAll(".inkstone-prosemirror p")).find((item) => item.textContent?.includes("指数平滑")); if (!scroller || !paragraph) return false; scroller.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); const scrollerRect = scroller.getBoundingClientRect(); const paragraphRect = paragraph.getBoundingClientRect(); const centeredOffset = scrollerRect.top + (scroller.clientHeight - paragraphRect.height) / 2; scroller.scrollTop += paragraphRect.top - centeredOffset; return true; })()`);
  await sleep(300);
  const parsingRegressionShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-markdown-regression.png"), Buffer.from(parsingRegressionShot.data, "base64"));
  await centerEditorElement(".math-inline-node");
  const mathToolbarTargets = await evaluate(`(() => { const node = document.querySelector(".math-inline-node"); const toolbar = node?.querySelector(".node-toolbar"); const scroller = document.querySelector(".editor-scroll"); if (!node || !toolbar || !scroller) return null; const nodeRect = node.getBoundingClientRect(); const toolbarRect = toolbar.getBoundingClientRect(); const scrollerRect = scroller.getBoundingClientRect(); return { node: { x: nodeRect.left + nodeRect.width / 2, y: nodeRect.top + nodeRect.height / 2 }, toolbar: { x: toolbarRect.left + toolbarRect.width / 2, y: toolbarRect.top + toolbarRect.height / 2 }, away: { x: scrollerRect.left + 24, y: scrollerRect.top + 24 } }; })()`);
  if (mathToolbarTargets) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: mathToolbarTargets.node.x, y: mathToolbarTargets.node.y, button: "none", buttons: 0 });
    await waitFor('document.querySelector(".math-inline-node")?.classList.contains("is-toolbar-visible")', "math toolbar hover", 3000);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: mathToolbarTargets.away.x, y: mathToolbarTargets.away.y, button: "none", buttons: 0 });
    await sleep(100);
  }
  const mathToolbarGrace = await evaluate(`(() => { const node = document.querySelector(".math-inline-node"); const toolbar = node?.querySelector(".node-toolbar"); if (!node || !toolbar) return null; const style = getComputedStyle(toolbar); return { visibleClass: node.classList.contains("is-toolbar-visible"), opacity: Number(style.opacity), pointerEvents: style.pointerEvents }; })()`);
  check(
    "math-toolbar-hover-grace",
    Boolean(mathToolbarGrace) && mathToolbarGrace.visibleClass && mathToolbarGrace.opacity > 0.9 && mathToolbarGrace.pointerEvents === "auto",
    JSON.stringify(mathToolbarGrace),
  );
  if (mathToolbarTargets) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: mathToolbarTargets.toolbar.x, y: mathToolbarTargets.toolbar.y, button: "none", buttons: 0 });
    await sleep(650);
  }
  const mathToolbarStable = await evaluate(`(() => { const node = document.querySelector(".math-inline-node"); const toolbar = node?.querySelector(".node-toolbar"); if (!node || !toolbar) return null; const style = getComputedStyle(toolbar); return { visibleClass: node.classList.contains("is-toolbar-visible"), selected: node.classList.contains("is-selected"), opacity: Number(style.opacity), pointerEvents: style.pointerEvents }; })()`);
  const mathToolbarShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-math-toolbar-grace.png"), Buffer.from(mathToolbarShot.data, "base64"));
  check(
    "math-toolbar-stays-clickable",
    Boolean(mathToolbarStable) && mathToolbarStable.visibleClass && !mathToolbarStable.selected && mathToolbarStable.opacity > 0.9 && mathToolbarStable.pointerEvents === "auto",
    JSON.stringify(mathToolbarStable),
  );
  if (mathToolbarTargets) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: mathToolbarTargets.away.x, y: mathToolbarTargets.away.y, button: "none", buttons: 0 });
    await sleep(500);
  }
  const mathToolbarHidden = await evaluate(`(() => { const node = document.querySelector(".math-inline-node"); const toolbar = node?.querySelector(".node-toolbar"); if (!node || !toolbar) return null; const style = getComputedStyle(toolbar); return { visibleClass: node.classList.contains("is-toolbar-visible"), opacity: Number(style.opacity), pointerEvents: style.pointerEvents }; })()`);
  check(
    "math-toolbar-hides-after-grace",
    Boolean(mathToolbarHidden) && !mathToolbarHidden.visibleClass && mathToolbarHidden.opacity <= 0.05 && mathToolbarHidden.pointerEvents === "none",
    JSON.stringify(mathToolbarHidden),
  );
  const mathPoint = await evaluate('(() => { const node = document.querySelector(".math-inline-node"); if (!node) return null; const rect = node.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }; })()');
  if (mathPoint) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: mathPoint.x, y: mathPoint.y, button: "none", buttons: 0 });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: mathPoint.x, y: mathPoint.y, button: "left", buttons: 1, clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: mathPoint.x, y: mathPoint.y, button: "left", buttons: 0, clickCount: 1 });
  }
  await sleep(300);
  const mathFocus = await evaluate(`(() => { const node = document.querySelector(".math-inline-node"); const toolbar = node?.querySelector(".node-toolbar"); if (!node || !toolbar) return null; const nodeStyle = getComputedStyle(node); const toolbarStyle = getComputedStyle(toolbar); return { selected: node.classList.contains("is-selected") || node.classList.contains("ProseMirror-selectednode"), toolbarOpacity: Number(toolbarStyle.opacity), toolbarPointerEvents: toolbarStyle.pointerEvents, outlineStyle: nodeStyle.outlineStyle, outlineWidth: parseFloat(nodeStyle.outlineWidth), userSelect: nodeStyle.userSelect }; })()`);
  const mathFocusShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-math-focus.png"), Buffer.from(mathFocusShot.data, "base64"));
  check(
    "math-inline-focus-is-quiet",
    Boolean(mathFocus) && mathFocus.selected && mathFocus.toolbarOpacity <= 0.05 && mathFocus.toolbarPointerEvents === "none" && (mathFocus.outlineStyle === "none" || mathFocus.outlineWidth === 0) && mathFocus.userSelect === "none",
    JSON.stringify(mathFocus),
  );
  await waitFor('Boolean(document.querySelector(".workspace-tree"))', "workspace tree");
  check(
    "workspace-single-file-list",
    await evaluate('Boolean(document.querySelector(".workspace-tree")) && !document.querySelector(".open-documents")'),
  );
  const fileContextMenu = await openContextMenuOn('.workspace-tree .tree-row');
  const fileContextShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(join(workspace, 'design', 'screenshots', 'runtime-g5-file-context-menu.png'), Buffer.from(fileContextShot.data, 'base64'));
  check(
    'file-context-menu',
    Boolean(fileContextMenu) &&
      fileContextMenu.ariaLabel === '文件菜单' &&
      fileContextMenu.items.some((item) => item.includes('打开')) &&
      fileContextMenu.items.some((item) => item.includes('复制完整路径')) &&
      fileContextMenu.items.some((item) => item.includes('重命名')) &&
      !fileContextMenu.items.some((item) => item.includes('新建文件')),
    JSON.stringify(fileContextMenu),
  );
  await closeContextMenu();

  const workspaceContextMenu = await openContextMenuOn('.workspace-tree');
  check(
    'workspace-context-menu',
    Boolean(workspaceContextMenu) &&
      workspaceContextMenu.ariaLabel === '工作区菜单' &&
      workspaceContextMenu.items.some((item) => item.includes('新建文件')) &&
      workspaceContextMenu.items.some((item) => item.includes('新建文件夹')) &&
      workspaceContextMenu.items.some((item) => item.includes('刷新文件树')) &&
      !workspaceContextMenu.items.some((item) => item.includes('重命名')),
    JSON.stringify(workspaceContextMenu),
  );
  await closeContextMenu();
  const workspaceSidebarMenu = await openContextMenuOn('.sidebar-view.has-workspace');
  const workspaceSidebarShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(join(workspace, 'design', 'screenshots', 'runtime-g5-workspace-sidebar-menu.png'), Buffer.from(workspaceSidebarShot.data, 'base64'));
  check(
    'workspace-sidebar-menu',
    Boolean(workspaceSidebarMenu) &&
      workspaceSidebarMenu.ariaLabel === '工作区菜单' &&
      workspaceSidebarMenu.items.some((item) => item.includes('新建文档')) &&
      workspaceSidebarMenu.items.some((item) => item.includes('快速打开')) &&
      workspaceSidebarMenu.items.some((item) => item.includes('打开文件夹')) &&
      workspaceSidebarMenu.items.some((item) => item.includes('刷新文件树')) &&
      workspaceSidebarMenu.items.some((item) => item.includes('关闭工作区')) &&
      !workspaceSidebarMenu.items.some((item) => item.includes('偏好设置')) &&
      !workspaceSidebarMenu.items.some((item) => item.includes('显示或隐藏侧栏')) &&
      !workspaceSidebarMenu.items.some((item) => item.includes('关闭窗口')),
    JSON.stringify(workspaceSidebarMenu),
  );
  await closeContextMenu();

  await evaluate('document.querySelectorAll(".rail-button")[1]?.click()');
  await waitFor('Boolean(document.querySelector(".workspace-search-controls"))', 'search sidebar');
  check('search-sidebar-no-context-menu', !(await hasContextMenuOn('.sidebar-view.active')));
  await evaluate('document.querySelectorAll(".rail-button")[3]?.click()');
  await waitFor('Boolean(document.querySelector(".recovery-summary"))', 'recovery sidebar');
  check('recovery-sidebar-no-context-menu', !(await hasContextMenuOn('.sidebar-view.active')));
  await evaluate('document.querySelectorAll(".rail-button")[0]?.click()');
  await waitFor('Boolean(document.querySelector(".workspace-tree"))', 'documents sidebar restored');
  await evaluate(`(() => { const button = Array.from(document.querySelectorAll(".menu-button")).find((item) => item.textContent === "视图"); button?.click(); return Boolean(button); })()`);
  await waitFor('Boolean(document.querySelector(".menu-popover"))', "view menu");
  check(
    "view-menu-active-mode-marker",
    await evaluate(
      `(() => { const checked = Array.from(document.querySelectorAll(".menu-popover [role=menuitemradio][aria-checked=true]")).map((item) => item.textContent); return checked.some((item) => item.includes("实时预览")) && checked.some((item) => item.includes("编辑模式")) && checked.some((item) => item.includes("显示或隐藏侧栏")); })()`
    ),
  );
  await evaluate('document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))');
  await waitFor('!document.querySelector(".menu-popover")', "view menu closes");
  check("cursor-selected-in-live", await evaluate(`(() => { const editor = document.querySelector(".inkstone-prosemirror"); if (!editor) return false; const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT); let node = null; while (walker.nextNode()) { const current = walker.currentNode; if (current.textContent?.includes("star-target")) { node = current; break; } } if (!node) return false; const index = node.textContent.indexOf("star-target") + 3; const range = document.createRange(); range.setStart(node, index); range.collapse(true); editor.focus(); const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range); document.dispatchEvent(new Event("selectionchange")); return true; })()`));
  await sleep(350);
  await click(".view-mode-switch button:nth-child(2)");
  await waitFor('Boolean(document.querySelector(".cm-activeLine"))', "source cursor line");
  await sleep(300);
  check("cursor-shared-live-to-source", await evaluate('document.querySelector(".cm-activeLine")?.textContent.includes("star-target")'));
  await click(".view-mode-switch button:nth-child(1)");
  await waitFor('Boolean(document.querySelector(".inkstone-prosemirror"))', "live editor after cursor switch");
  await sleep(450);
  check("cursor-shared-source-to-live", await evaluate(`(() => { const selection = window.getSelection(); const node = selection?.anchorNode; const element = node instanceof Element ? node : node?.parentElement; return Boolean(element?.closest("p,h1,h2,h3,h4,h5,h6")?.textContent.includes("star-target")); })()`));
  await evaluate(`(() => { const host = document.querySelector('.live-preview-host'); const editor = document.querySelector('.inkstone-prosemirror'); if (!host || !editor) return false; const rect = editor.getBoundingClientRect(); host.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: rect.left + 24, clientY: rect.bottom + 24 })); return true; })()`);
  await sleep(180);
  const belowContentSelection = await evaluate(`(() => { const editor = document.querySelector('.inkstone-prosemirror'); const selection = window.getSelection(); const node = selection?.anchorNode; const element = node instanceof Element ? node : node?.parentElement; const block = element?.closest('p,h1,h2,h3,h4,h5,h6'); const last = editor?.lastElementChild; return { atLastBlock: Boolean(block && last && block === last), anchorText: block?.textContent?.slice(-80) ?? '', lastText: last?.textContent?.slice(-80) ?? '' }; })()`);
  check('live-editor-below-content-click-ends-document', Boolean(belowContentSelection?.atLastBlock) && belowContentSelection.lastText.includes('Runtime filler paragraph 36'), JSON.stringify(belowContentSelection));
  const selectedModalTailParagraph = await evaluate(`(() => { const editor = document.querySelector('.inkstone-prosemirror'); if (!editor) return false; const paragraph = Array.from(editor.querySelectorAll('p')).find((item) => item.textContent?.includes('Runtime filler paragraph 36')); if (!paragraph) return false; const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT); const node = walker.nextNode(); if (!node) return false; const range = document.createRange(); range.setStart(node, Math.max(0, node.textContent.length - 1)); range.collapse(true); editor.focus(); const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range); document.dispatchEvent(new Event('selectionchange')); document.querySelector('.editor-scroll').scrollTop = 0; return true; })()`);
  await sleep(220);
  await click('.view-mode-switch button:nth-child(2)');
  await waitFor('Boolean(document.querySelector(".source-mode-host .cm-activeLine"))', 'source cursor line after live switch');
  await sleep(220);
  const liveToSourceCursorVisible = await evaluate(`(() => { const line = document.querySelector('.source-mode-host .cm-activeLine'); const scroller = document.querySelector('.editor-scroll'); if (!line || !scroller) return null; const lineRect = line.getBoundingClientRect(); const scrollerRect = scroller.getBoundingClientRect(); return { text: line.textContent, visible: lineRect.bottom > scrollerRect.top && lineRect.top < scrollerRect.bottom, scrollTop: scroller.scrollTop, lineTop: lineRect.top, scrollerTop: scrollerRect.top, scrollerBottom: scrollerRect.bottom }; })()`);
  check('mode-switch-live-to-source-shows-cursor-line', selectedModalTailParagraph && Boolean(liveToSourceCursorVisible?.text.includes('Runtime filler paragraph 36')) && Boolean(liveToSourceCursorVisible.visible) && Number(liveToSourceCursorVisible.scrollTop) > 0, JSON.stringify(liveToSourceCursorVisible));
  await evaluate(`(() => { const scroller = document.querySelector('.source-mode-host .cm-scroller'); if (scroller) scroller.scrollTop = 0; return Boolean(scroller); })()`);
  await click('.view-mode-switch button:nth-child(1)');
  await waitFor('Boolean(document.querySelector(".inkstone-prosemirror"))', 'live editor after source switch');
  await sleep(550);
  const sourceToLiveCursorVisible = await evaluate(`(() => { const selection = window.getSelection(); const node = selection?.anchorNode; const element = node instanceof Element ? node : node?.parentElement; const block = element?.closest('p'); const scroller = document.querySelector('.editor-scroll'); if (!block || !scroller) return null; const rect = block.getBoundingClientRect(); const scrollerRect = scroller.getBoundingClientRect(); return { text: block.textContent, visible: rect.bottom > scrollerRect.top && rect.top < scrollerRect.bottom, scrollTop: scroller.scrollTop, blockTop: rect.top, blockBottom: rect.bottom, scrollerTop: scrollerRect.top, scrollerBottom: scrollerRect.bottom }; })()`);
  check('mode-switch-source-to-live-shows-cursor-line', Boolean(sourceToLiveCursorVisible?.text.includes('Runtime filler paragraph 36')) && Boolean(sourceToLiveCursorVisible.visible) && Number(sourceToLiveCursorVisible.scrollTop) > 0, JSON.stringify(sourceToLiveCursorVisible));
  await evaluate('document.querySelectorAll(".rail-button")[2]?.click()');
  await waitFor('Boolean(document.querySelector(".outline-list"))', "outline list");
  await evaluate('document.querySelector(".outline-controls .inkstone-select-trigger")?.click()');
  await waitFor('Boolean(document.querySelector(".inkstone-select-menu:not([hidden])"))', "custom select menu");
  check(
    "outline-dropdown-themed",
    await evaluate(`(() => { const menu = document.querySelector(".inkstone-select-menu:not([hidden])"); const option = menu?.querySelector(".inkstone-select-option"); if (!menu || !option) return false; const style = getComputedStyle(menu); const optionStyle = getComputedStyle(option); return style.backgroundColor !== "rgba(0, 0, 0, 0)" && parseFloat(style.borderRadius) >= 6 && optionStyle.color !== "rgba(0, 0, 0, 0)"; })()`),
  );
  await evaluate('document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))');
  await waitFor('!document.querySelector(".inkstone-select-menu:not([hidden])")', "custom select closes");
  const outlineContextMenu = await openContextMenuOn('.outline-list');
  const outlineContextShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(join(workspace, 'design', 'screenshots', 'runtime-g5-outline-context-menu.png'), Buffer.from(outlineContextShot.data, 'base64'));
  check(
    'outline-context-menu',
    Boolean(outlineContextMenu) &&
      outlineContextMenu.ariaLabel === '大纲菜单' &&
      outlineContextMenu.items.some((item) => item.includes('查找')) &&
      outlineContextMenu.items.some((item) => item.includes('全部展开')) &&
      outlineContextMenu.items.some((item) => item.includes('全部收起')) &&
      !outlineContextMenu.items.some((item) => item.includes('高亮当前标题')),
    JSON.stringify(outlineContextMenu),
  );
  const collapseSelected = await evaluate(`(() => { const item = Array.from(document.querySelectorAll('.context-menu [role=menuitem]')).find((entry) => entry.textContent?.includes('全部收起')); item?.click(); return Boolean(item); })()`);
  await waitFor('Array.from(document.querySelectorAll(".outline-fold")).some((item) => item.getAttribute("aria-label") === "展开大纲")', 'outline collapse all');
  check('outline-collapse-all', collapseSelected && await evaluate('Array.from(document.querySelectorAll(".outline-fold")).some((item) => item.getAttribute("aria-label") === "展开大纲")'));
  await openContextMenuOn('.outline-list');
  const expandSelected = await evaluate(`(() => { const item = Array.from(document.querySelectorAll('.context-menu [role=menuitem]')).find((entry) => entry.textContent?.includes('全部展开')); item?.click(); return Boolean(item); })()`);
  await waitFor('!Array.from(document.querySelectorAll(".outline-fold")).some((item) => item.getAttribute("aria-label") === "展开大纲")', 'outline expand all');
  check('outline-expand-all', expandSelected && await evaluate('!Array.from(document.querySelectorAll(".outline-fold")).some((item) => item.getAttribute("aria-label") === "展开大纲")'));  const outlineClicked = await evaluate(`(() => { const target = Array.from(document.querySelectorAll(".outline-row")).find((item) => item.textContent.includes("Runtime near-bottom heading")); target?.click(); return Boolean(target); })()`);
  check("outline-target-clicked", outlineClicked);
  await sleep(600);
  const outlinePosition = await evaluate(`(() => { const scroller = document.querySelector(".editor-scroll"); const heading = Array.from(document.querySelectorAll(".inkstone-prosemirror h3")).find((item) => item.textContent.includes("Runtime near-bottom heading")); if (!scroller || !heading) return null; const a = scroller.getBoundingClientRect(); const b = heading.getBoundingClientRect(); return { ratio: (b.top - a.top) / a.height, top: b.top, viewportTop: a.top, height: a.height }; })()`);
  check("outline-jump-upper-middle", Number(outlinePosition?.ratio) >= 0.16 && Number(outlinePosition?.ratio) <= 0.48, JSON.stringify(outlinePosition));
  const focusClicked = await evaluate(`(() => { const button = Array.from(document.querySelectorAll(".editor-tool-button")).find((item) => item.title === "专注模式"); button?.click(); return Boolean(button); })()`);
  check("focus-mode-clicked", focusClicked);
  await waitFor('Boolean(document.querySelector(".app-window.is-focus-mode .pm-focus-block"))', "focus mode decoration");
  check("focus-mode-layout-height", await evaluate(`(() => { const stage = document.querySelector(".editor-stage"); const scroller = document.querySelector(".editor-scroll"); return Boolean(stage && scroller) && stage.getBoundingClientRect().height > 400 && scroller.clientHeight > 400; })()`));
  check("focus-mode-text-visible", await evaluate(`(() => { const active = document.querySelector(".app-window.is-focus-mode .pm-focus-block"); if (!active) return false; const opacity = Number(getComputedStyle(active).opacity); const rect = active.getBoundingClientRect(); return opacity >= 0.95 && rect.height > 0 && (active.textContent?.trim().length ?? 0) > 0; })()`));
  await evaluate(`(() => { const button = Array.from(document.querySelectorAll(".editor-tool-button")).find((item) => item.title === "专注模式"); button?.click(); return Boolean(button); })()`);
  await waitFor('!document.querySelector(".app-window.is-focus-mode")', "focus mode exit");
  await evaluate('document.querySelectorAll(".rail-button")[0]?.click()');
  await waitFor('Boolean(document.querySelector(".workspace-tree"))', "workspace tree for rename");
  const renameOpened = await evaluate(`(() => { const button = document.querySelector(".tree-actions button[title='重命名']"); button?.click(); return Boolean(button); })()`);
  check("rename-dialog-opened", renameOpened);
  await waitFor('Boolean(document.querySelector(".workspace-name-dialog"))', "workspace rename dialog");
  check("rename-dialog-themed", await evaluate(`(() => { const dialog = document.querySelector(".workspace-name-dialog"); const input = dialog?.querySelector("input"); if (!dialog || !input) return false; const style = getComputedStyle(dialog); return parseFloat(style.borderRadius) >= 6 && style.backgroundColor !== "rgba(0, 0, 0, 0)"; })()`));
  await click(".workspace-name-dialog .secondary-button");
  check(
    "theme-toggle-vertically-centered",
    await evaluate(
      `(() => {    const bar = document.querySelector('.titlebar');    const button = document.querySelector('.theme-toggle-button');    if (!bar || !button) return false;    const a = bar.getBoundingClientRect();    const b = button.getBoundingClientRect();    return Math.abs((b.top + b.bottom) / 2 - (a.top + a.bottom) / 2) <= 2;  })()`,
    ),
  );
  check(
    "editor-has-no-focus-ring",
    await evaluate(
      `(() => {    const editor = document.querySelector('.inkstone-prosemirror');    if (!editor) return false;    editor.focus();    const style = getComputedStyle(editor);    return style.outlineStyle === 'none' && style.boxShadow === 'none';  })()`,
    ),
  );
  check(
    "scrollbar-is-themed",
    await evaluate(
      `(() => {    const editor = document.querySelector('.editor-scroll');    const style = editor ? getComputedStyle(editor) : null;    return Boolean(style && style.scrollbarColor && style.scrollbarColor !== 'auto');  })()`,
    ),
  );
  const dictionaryProbe = await evaluate(
    `Promise.all([    fetch('/dictionaries/en/index.aff'),    fetch('/dictionaries/en/index.dic')  ]).then(async ([aff, dic]) => ({    affStatus: aff.status,    dicStatus: dic.status,    affLength: (await aff.text()).length,    dicLength: (await dic.text()).length,    spellcheckAttribute: document.querySelector('.inkstone-prosemirror')?.getAttribute('spellcheck')  })).catch((error) => ({ error: String(error) }))`,
  );
  console.log("Dictionary probe:", JSON.stringify(dictionaryProbe));
  check(
    "dictionary-fetch",
    !dictionaryProbe.error &&
      dictionaryProbe.affStatus === 200 &&
      dictionaryProbe.dicStatus === 200,
    JSON.stringify(dictionaryProbe),
  );
  const editorShot = await send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  const editorShotPath = join(
    workspace,
    "design",
    "screenshots",
    process.env.INKSTONE_PERF_FIXTURE === "1"
      ? "runtime-g5-performance.png"
      : "runtime-g5-editor.png",
  );
  mkdirSync(dirname(editorShotPath), { recursive: true });
  writeFileSync(editorShotPath, Buffer.from(editorShot.data, "base64"));
  await waitFor(
    'Boolean(document.querySelector(".spell-error"))',
    "spellcheck decoration",
    12000,
  );
  check(
    "spellcheck-decoration",
    await evaluate('Boolean(document.querySelector(".spell-error"))'),
  );
  const spellContextMenu = await openContextMenuOn('.spell-error[data-spell-word="misspeled"]');
  const spellContextShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(join(workspace, 'design', 'screenshots', 'runtime-g5-spell-context-menu.png'), Buffer.from(spellContextShot.data, 'base64'));
  check(
    'spellcheck-suggestions',
    Boolean(spellContextMenu) &&
      spellContextMenu.ariaLabel === '编辑器菜单' &&
      spellContextMenu.text.includes('拼写建议') &&
      spellContextMenu.text.includes('添加到词典') &&
      spellContextMenu.items.length > 2,
    JSON.stringify(spellContextMenu),
  );
  await closeContextMenu();
  await click(".access-mode-switch button:nth-child(2)");
  check(
    "readonly-mode",
    await evaluate(
      'document.querySelector(".inkstone-prosemirror")?.getAttribute("contenteditable") === "false"',
    ),
  );
  await centerEditorElement(".math-inline-node");
  const readonlyBeforeShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-readonly-math-before.png"), Buffer.from(readonlyBeforeShot.data, "base64"));
  const readonlyMathCount = await evaluate('document.querySelectorAll(".math-inline-node").length');
  const readonlySingleClickResults = [];
  for (let index = 0; index < readonlyMathCount; index += 1) {
    await evaluate(`(() => { const scroller = document.querySelector(".editor-scroll"); const math = document.querySelectorAll(".math-inline-node")[${index}]; if (!scroller || !math) return false; scroller.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); const scrollerRect = scroller.getBoundingClientRect(); const mathRect = math.getBoundingClientRect(); scroller.scrollTop += mathRect.top + mathRect.height / 2 - (scrollerRect.top + scrollerRect.height * 0.42); return true; })()`);
    await sleep(150);
    const point = await evaluate(`(() => { const math = document.querySelectorAll(".math-inline-node")[${index}]; if (!math) return null; const rect = math.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }; })()`);
    if (!point) continue;
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, button: "none", buttons: 0 });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
    await sleep(280);
    const state = await evaluate(`(() => { const node = document.querySelectorAll(".math-inline-node")[${index}]; const paragraph = node?.closest("p"); const math = node?.querySelector("mjx-container"); if (!node || !paragraph || !math) return null; const nodeRect = node.getBoundingClientRect(); const paragraphRect = paragraph.getBoundingClientRect(); return { index: ${index}, paragraphText: paragraph.textContent?.slice(0, 90) ?? "", nodeHeight: nodeRect.height, mathHeight: math.getBoundingClientRect().height, mathClass: math.className, insideParagraph: nodeRect.top >= paragraphRect.top - 2 && nodeRect.bottom <= paragraphRect.bottom + 2, selectionText: window.getSelection()?.toString() ?? "" }; })()`);
    readonlySingleClickResults.push(state);
  }
  const readonlySingleShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-readonly-math-singleclick.png"), Buffer.from(readonlySingleShot.data, "base64"));
  check(
    "readonly-math-singleclick-is-stable",
    readonlyMathCount >= 3 && readonlySingleClickResults.length === readonlyMathCount && readonlySingleClickResults.every((state) => state && state.nodeHeight <= 60 && state.mathHeight <= 60 && !state.mathClass.includes("mjx-explorer-active") && state.insideParagraph && !state.selectionText.trim()),
    JSON.stringify(readonlySingleClickResults),
  );
  await centerEditorElement(".math-inline-node");
  const readonlyMathPoint = await evaluate('(() => { const node = document.querySelector(".math-inline-node"); if (!node) return null; const rect = node.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }; })()');
  if (readonlyMathPoint) {
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: readonlyMathPoint.x, y: readonlyMathPoint.y, button: "left", buttons: 1, clickCount: 2 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: readonlyMathPoint.x, y: readonlyMathPoint.y, button: "left", buttons: 0, clickCount: 2 });
  }
  await sleep(600);
  const readonlyMathState = await evaluate(`(() => { const node = document.querySelector(".math-inline-node"); const paragraph = node?.closest("p"); const editor = node?.querySelector(".node-editor-wrap"); const render = node?.querySelector(".math-inline-render"); const math = render?.querySelector("mjx-container"); if (!node || !paragraph) return null; const nodeRect = node.getBoundingClientRect(); const paragraphRect = paragraph.getBoundingClientRect(); const selection = window.getSelection(); const rectOf = (element) => { if (!element) return null; const rect = element.getBoundingClientRect(); const style = getComputedStyle(element); return { tag: element.tagName, className: element.className, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height, display: style.display, visibility: style.visibility, opacity: style.opacity, position: style.position }; }; return { nodeTop: nodeRect.top, nodeBottom: nodeRect.bottom, paragraphTop: paragraphRect.top, paragraphBottom: paragraphRect.bottom, insideParagraph: nodeRect.top >= paragraphRect.top - 2 && nodeRect.bottom <= paragraphRect.bottom + 2, editorHidden: editor?.hidden === true, editingClass: node.classList.contains("is-editing"), selectedClass: node.classList.contains("is-selected"), selectionText: selection?.toString() ?? "", node: rectOf(node), toolbar: rectOf(node.querySelector(".node-toolbar")), render: rectOf(render), math: rectOf(math), editor: rectOf(editor), mathClass: math?.className ?? null, children: Array.from(node.children).map(rectOf) }; })()`);
  const readonlyMathShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-readonly-math-doubleclick.png"), Buffer.from(readonlyMathShot.data, "base64"));
  check(
    "readonly-math-doubleclick-is-stable",
    Boolean(readonlyMathState) && readonlyMathState.insideParagraph && readonlyMathState.node.height <= 60 && readonlyMathState.math.height <= 60 && !readonlyMathState.mathClass.includes("mjx-explorer-active") && readonlyMathState.editorHidden && !readonlyMathState.editingClass && !readonlyMathState.selectionText.trim(),
    JSON.stringify(readonlyMathState),
  );
  await click(".access-mode-switch button:nth-child(1)");
  check(
    "edit-mode",
    await evaluate(
      'document.querySelector(".inkstone-prosemirror")?.getAttribute("contenteditable") === "true"',
    ),
  );
  await evaluate('document.querySelector(".inkstone-prosemirror")?.focus()');
  await insertText(" CROSSMODE-MARKER");
  check(
    "live-edit-before-mode-switch",
    await evaluate(
      'Boolean(document.querySelector(".inkstone-prosemirror")?.textContent.includes("CROSSMODE-MARKER"))',
    ),
  );
  await click(".view-mode-switch button:nth-child(2)");
  await sleep(900);
  await waitFor(
    'Boolean(document.querySelector(".cm-editor .cm-content"))',
    "source editor",
  );
  check(
    "source-mode",
    await evaluate('Boolean(document.querySelector(".cm-editor .cm-content"))'),
  );
  const sourceContextMenu = await openContextMenuOn('.source-mode-host .cm-content');
  const sourceContextShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(join(workspace, 'design', 'screenshots', 'runtime-g5-source-context-menu.png'), Buffer.from(sourceContextShot.data, 'base64'));
  check(
    'source-context-menu',
    Boolean(sourceContextMenu) &&
      sourceContextMenu.ariaLabel === '源码菜单' &&
      sourceContextMenu.items.some((item) => item.includes('撤销')) &&
      sourceContextMenu.items.some((item) => item.includes('粘贴')) &&
      sourceContextMenu.items.some((item) => item.includes('删除')) &&
      !sourceContextMenu.items.some((item) => item.includes('粗体')) &&
      !sourceContextMenu.items.some((item) => item.includes('切换到实时预览')),
    JSON.stringify(sourceContextMenu),
  );
  await closeContextMenu();
  await pressUndo();
  check(
    "cross-mode-undo",
    await evaluate(
      '!Boolean(document.querySelector(".cm-editor .cm-content")?.textContent.includes("CROSSMODE-MARKER"))',
    ),
  );
  await click(".view-mode-switch button:nth-child(1)");
  await sleep(900);

  await waitFor(
    'Boolean(document.querySelector(".inkstone-prosemirror"))',
    "preview editor before image insert",
  );
  const imageResult = await evaluate(
    `(() => {    window.dispatchEvent(new CustomEvent('inkstone:insert-image-paths', { detail: [${JSON.stringify(imagePath)}] }));    return true;  })()`,
  );
  check("image-drop-event", imageResult);
  await waitFor(
    'Boolean(document.querySelector(".image-node img"))',
    "inserted image",
    12000,
  );
  check(
    "image-node-rendered",
    await evaluate('Boolean(document.querySelector(".image-node img"))'),
  );
  await evaluate('window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))');
  await sleep(140);
  await evaluate(`(() => { const scroller = document.querySelector(".editor-scroll"); const node = document.querySelector(".image-node"); if (!scroller || !node) return false; const scrollerRect = scroller.getBoundingClientRect(); const nodeRect = node.getBoundingClientRect(); const centeredOffset = scrollerRect.top + (scroller.clientHeight - nodeRect.height) / 2; scroller.scrollTop += nodeRect.top - centeredOffset; return true; })()`);
  await sleep(350);
  const imageRect = await evaluate('(() => { const image = document.querySelector(".image-node img"); if (!image) return null; const rect = image.getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }; })()');
  if (imageRect) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: imageRect.x, y: imageRect.y, button: "none", buttons: 0 });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: imageRect.x, y: imageRect.y, button: "left", buttons: 1, clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: imageRect.x, y: imageRect.y, button: "left", buttons: 0, clickCount: 1 });
  }
  await sleep(350);
  const imageToolsMetrics = await evaluate(`(() => { const node = document.querySelector(".image-node"); const tools = node?.querySelector(".image-tools"); const buttons = Array.from(tools?.querySelectorAll("button") ?? []); if (!node || !tools || buttons.length < 6) return { node: Boolean(node), tools: Boolean(tools), buttonCount: buttons.length }; const rect = tools.getBoundingClientRect(); const nodeRect = node.getBoundingClientRect(); return { tools: { width: rect.width, height: rect.height, overflow: getComputedStyle(tools).overflow, display: getComputedStyle(tools).display, opacity: Number(getComputedStyle(tools).opacity) }, node: { width: nodeRect.width, height: nodeRect.height, top: nodeRect.top, bottom: nodeRect.bottom, selected: node.classList.contains("is-selected") }, buttons: buttons.map((button) => { const box = button.getBoundingClientRect(); const style = getComputedStyle(button); return { label: button.getAttribute("aria-label"), width: box.width, height: box.height, lineHeight: style.lineHeight, display: style.display, visibility: style.visibility, icon: Boolean(button.querySelector(".image-tool-icon")) }; }) }; })()`);
  const imageToolsShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-image-tools.png"), Buffer.from(imageToolsShot.data, "base64"));
  check(
    "image-tools-not-squashed",
    Boolean(imageToolsMetrics?.tools && imageToolsMetrics.tools.width >= 200 && imageToolsMetrics.tools.height >= 30 && imageToolsMetrics.tools.opacity > 0.9 && imageToolsMetrics.buttons?.every((button) => button.width >= 32 && button.height >= 24 && button.icon)),
    JSON.stringify(imageToolsMetrics),
  );
  const imageContextMenu = await openContextMenuOn('.image-node');
  const imageContextShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(join(workspace, 'design', 'screenshots', 'runtime-g5-image-context-menu.png'), Buffer.from(imageContextShot.data, 'base64'));
  check(
    'image-context-menu',
    Boolean(imageContextMenu) &&
      imageContextMenu.ariaLabel === '图片菜单' &&
      imageContextMenu.items.some((item) => item.includes('打开图片')) &&
      imageContextMenu.items.some((item) => item.includes('替换图片')) &&
      imageContextMenu.items.some((item) => item.includes('复制图片')) &&
      imageContextMenu.items.some((item) => item.includes('复制路径')) &&
      imageContextMenu.items.some((item) => item.includes('从文档中移除图片')),
    JSON.stringify(imageContextMenu),
  );
  await closeContextMenu();
  check(
    "encoding-control",
    await evaluate(
      'document.querySelectorAll(".statusbar .inkstone-select-trigger.status-select").length >= 2',
    ),
  );
  await click(".view-mode-switch button:nth-child(1)");
  await sleep(900);
  await waitFor(
    'Boolean(document.querySelector(".inkstone-prosemirror"))',
    "preview editor after source",
  );
  const originalTheme = await evaluate(
    "document.documentElement.dataset.theme",
  );
  await click(".theme-toggle-button");
  await waitFor(
    `document.documentElement.dataset.theme !== ${JSON.stringify(originalTheme)}`,
    "theme toggle",
  );
  check(
    "theme-toggle",
    await evaluate(
      `document.documentElement.dataset.theme !== ${JSON.stringify(originalTheme)}`,
    ),
  );
  const darkContextMenu = await openContextMenuOn('.inkstone-prosemirror');
  const darkContextShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(join(workspace, 'design', 'screenshots', 'runtime-g5-dark-context-menu.png'), Buffer.from(darkContextShot.data, 'base64'));
  check(
    'context-menu-dark',
    Boolean(darkContextMenu) &&
      darkContextMenu.ariaLabel === '编辑器菜单' &&
      await evaluate(`(() => { const menu = document.querySelector('.context-menu[role=menu]'); if (!menu || document.documentElement.dataset.theme !== 'dark') return false; const rgb = getComputedStyle(menu).backgroundColor.match(/\\d+/g)?.map(Number) ?? []; return rgb.length >= 3 && rgb[0] < 70 && rgb[1] < 70 && rgb[2] < 70; })()`),
    JSON.stringify(darkContextMenu),
  );
  await closeContextMenu();
  await evaluate('document.querySelector(".statusbar .inkstone-select-trigger")?.click()');
  await waitFor('Boolean(document.querySelector(".inkstone-select-menu:not([hidden])"))', "dark custom select menu");
  const darkMenuShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-dark-select.png"), Buffer.from(darkMenuShot.data, "base64"));
  check(
    "theme-select-menu-dark",
    await evaluate(`(() => { const menu = document.querySelector(".inkstone-select-menu:not([hidden])"); if (!menu || document.documentElement.dataset.theme !== "dark") return false; const rgb = getComputedStyle(menu).backgroundColor.match(/\\d+/g)?.map(Number) ?? []; return rgb.length >= 3 && rgb[0] < 70 && rgb[1] < 70 && rgb[2] < 70; })()`),
  );
  await evaluate('document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))');
  await waitFor('!document.querySelector(".inkstone-select-menu:not([hidden])")', "dark custom select closes");
  await centerEditorElement(".diagram-node");
  await click(".diagram-node .inkstone-select-trigger.diagram-kind");
  await waitFor('Boolean(document.querySelector(".node-select-menu:not([hidden])"))', "dark node select menu");
  const darkNodeMenuShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-dark-node-select.png"), Buffer.from(darkNodeMenuShot.data, "base64"));
  check(
    "node-select-menu-dark",
    await evaluate(`(() => { const menu = document.querySelector(".node-select-menu:not([hidden])"); if (!menu || document.documentElement.dataset.theme !== "dark") return false; const rgb = getComputedStyle(menu).backgroundColor.match(/\\d+/g)?.map(Number) ?? []; return rgb.length >= 3 && rgb[0] < 70 && rgb[1] < 70 && rgb[2] < 70 && Boolean(menu.querySelector(".inkstone-select-option.is-selected")); })()`),
  );
  await evaluate('(() => { const menu = document.querySelector(".node-select-menu:not([hidden])"); menu?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return Boolean(menu); })()');
  await waitFor('!document.querySelector(".node-select-menu:not([hidden])")', "dark node select closes");
  await click(".statusbar .status-right button");
  await waitFor(
    'Boolean(document.querySelector(".preferences-modal"))',
    "preferences dialog",
  );
  check(
    "preferences-dialog",
    await evaluate('Boolean(document.querySelector(".preferences-modal"))'),
  );
  check('preferences-no-context-menu', !(await hasContextMenuOn('.preferences-modal')));
  const screenshot = await send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  const screenshotPath = join(
    workspace,
    "design",
    "screenshots",
    process.env.INKSTONE_PERF_FIXTURE === "1"
      ? "runtime-g5-performance-preferences.png"
      : "runtime-g5-light.png",
  );
  mkdirSync(dirname(screenshotPath), { recursive: true });
  writeFileSync(screenshotPath, Buffer.from(screenshot.data, "base64"));
  await click(".pref-head .icon-button");
  check(
    "preferences-closes",
    await evaluate('!document.querySelector(".preferences-modal")'),
  );
  const customOutput = join(testRoot, "exports", "custom.runtime.md");
  const customArgs = [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    "Copy-Item -LiteralPath '${input}' -Destination '${output}' -Force",
  ];
  const customResult = await evaluate(
    `window.__TAURI_INTERNALS__.invoke('run_custom_export', { request: {    sourcePath: ${JSON.stringify(documentPath)},    markdown: ${JSON.stringify("# Custom export")},    title: 'Custom runtime export',    program: 'powershell.exe',    args: ${JSON.stringify(customArgs)},    outputPath: ${JSON.stringify(customOutput)}  } })`,
  );
  check(
    "custom-export-result",
    customResult?.format === "custom-command" &&
      existsSync(customOutput) &&
      readFileSync(customOutput, "utf8").includes("Runtime acceptance"),
  );
  const pdfOutput = join(testRoot, "exports", "runtime.pdf");
  const htmlOutput = join(testRoot, "exports", "runtime.html");
  const pdfHtml = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:serif;padding:24px}h1{color:#586f63}</style></head><body><h1>Inkstone PDF</h1><p>Runtime PDF verification.</p></body></html>`;
  const pdfResult = await evaluate(
    `window.__TAURI_INTERNALS__.invoke('export_pdf', { request: {    title: 'Inkstone Runtime PDF',    outputPath: ${JSON.stringify(pdfOutput)},    html: ${JSON.stringify(pdfHtml)},    layout: {      paperSize: 'a4', pageWidthMm: 210, pageHeightMm: 297,      marginTopMm: 20, marginBottomMm: 20, marginLeftMm: 18, marginRightMm: 18,      printBackground: true, headerFooter: false, headerTitle: '', footerText: ''    }  } })`,
  );
  const htmlResult = await evaluate(
    `window.__TAURI_INTERNALS__.invoke('export_html', { request: {    title: 'Inkstone Runtime HTML', outputPath: ${JSON.stringify(htmlOutput)}, standalone: true, includeStyles: true,    bodyHtml: '<h1>Inkstone HTML</h1><p>Runtime HTML verification.</p>'  } })`,
  );
  const exportDeadline = Date.now() + 90000;
  while (
    Date.now() < exportDeadline &&
    (!existsSync(pdfOutput) || !existsSync(htmlOutput))
  )
    await sleep(150);
  check(
    "pdf-export-result",
    pdfResult?.format === "pdf" && existsSync(pdfOutput),
  );
  check(
    "pdf-file-header",
    existsSync(pdfOutput) &&
      readFileSync(pdfOutput).subarray(0, 5).toString("ascii") === "%PDF-",
  );
  check(
    "pdf-title-bookmark",
    existsSync(pdfOutput) &&
      readFileSync(pdfOutput).includes(Buffer.from("/Outlines")) &&
      readFileSync(pdfOutput).includes(Buffer.from("/UseOutlines")),
  );
  check(
    "html-export-result",
    htmlResult?.format === "html" &&
      existsSync(htmlOutput) &&
      readFileSync(htmlOutput, "utf8").includes("Runtime HTML verification."),
  );
  const cjkDebug = await evaluate(`(() => { const paragraph = Array.from(document.querySelectorAll(".inkstone-prosemirror p")).find((item) => item.textContent.includes("像素风 3D 树叶飘落模拟")); return { found: Boolean(paragraph), text: paragraph?.textContent ?? null, html: paragraph?.innerHTML?.slice(0, 800) ?? null, strongs: Array.from(paragraph?.querySelectorAll("strong") ?? []).map((item) => item.textContent), paragraphs: Array.from(document.querySelectorAll(".inkstone-prosemirror p")).slice(0, 8).map((item) => item.textContent?.slice(0, 120)) }; })()`);
  check(
    "cjk-quoted-strong-rendered",
    cjkDebug.found && !cjkDebug.text.includes("**") && cjkDebug.strongs.some((text) => text.includes("像素风 3D 树叶飘落模拟")),
  );
  check(
    "workspace-footer-compact",
    await evaluate(`(() => { const foot = document.querySelector(".sidebar-foot"); return Boolean(foot) && foot.getBoundingClientRect().height <= 45; })()`),
  );
  await evaluate(`(() => { const button = Array.from(document.querySelectorAll(".rail-button")).find((item) => item.textContent.includes("工作")); button?.click(); return Boolean(button); })()`);
  await waitFor('!document.querySelector(".sidebar")', "sidebar collapse from active rail button");
  await evaluate(`(() => { const button = Array.from(document.querySelectorAll(".rail-button")).find((item) => item.textContent.includes("工作")); button?.click(); return Boolean(button); })()`);
  await waitFor('Boolean(document.querySelector(".sidebar"))', "sidebar expand from inactive rail button");
  check("sidebar-active-button-toggles", true);
  await evaluate('document.querySelector(".tab-add")?.click()');
  await waitFor('Boolean(document.querySelector(".pm-placeholder-block"))', "empty untitled editor");
  check(
    "empty-placeholder-does-not-push-caret",
    await evaluate(`(() => { const block = document.querySelector(".pm-placeholder-block"); if (!block || block.textContent !== "") return false; return getComputedStyle(block, "::before").position === "absolute"; })()`),
  );
  await evaluate(`(() => { const host = document.querySelector('.live-preview-host'); const editor = document.querySelector('.inkstone-prosemirror'); if (!host || !editor) return false; const rect = editor.getBoundingClientRect(); host.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: rect.left + 24, clientY: rect.bottom + 24 })); return true; })()`);
  await sleep(120);
  const emptyBelowSelection = await evaluate(`(() => { const editor = document.querySelector('.inkstone-prosemirror'); const selection = window.getSelection(); const node = selection?.anchorNode; const element = node instanceof Element ? node : node?.parentElement; const block = element?.closest('p'); return { empty: editor?.textContent === '', atFirstBlock: Boolean(block && block === editor?.firstElementChild), anchorOffset: selection?.anchorOffset ?? -1 }; })()`);
  check('empty-editor-below-content-click-starts-document', Boolean(emptyBelowSelection?.empty) && Boolean(emptyBelowSelection.atFirstBlock) && emptyBelowSelection.anchorOffset === 0, JSON.stringify(emptyBelowSelection));
  await evaluate('document.querySelector(".tab-add")?.click()');
  await sleep(300);
  check(
    "untitled-tabs-do-not-increment",
    await evaluate(`(() => { const titles = Array.from(document.querySelectorAll(".tab-title")).map((item) => item.textContent?.trim()).filter((title) => title === "未命名"); return titles.length >= 2 && !Array.from(document.querySelectorAll(".tab-title")).some((item) => /未命名\s+\d+/.test(item.textContent ?? "")); })()`),
  );
  await click(".tab.active .tab-close");
  await click(".tab.active .tab-close");
  await waitFor('document.querySelector(".tab-title")?.textContent.includes("runtime-note")', "original document after closing unnamed tabs");
  await evaluate(`(() => { const button = document.querySelector('.sidebar-actions .icon-button[title="关闭工作区"]'); button?.click(); return Boolean(button); })()`);
  await waitFor('Boolean(document.querySelector(".workspace-empty"))', "workspace closed");
  check(
    "workspace-can-be-closed",
    await evaluate('!document.querySelector(".workspace-tree") && Boolean(document.querySelector(".open-documents"))'),
  );
  const emptyWorkspaceLayout = await evaluate(`(() => { const view = document.querySelector(".sidebar-view.no-workspace"); const sidebar = document.querySelector(".sidebar"); const documents = document.querySelector(".open-documents"); const foot = document.querySelector(".sidebar-foot"); if (!view || !sidebar || !documents || !foot) return null; const viewRect = view.getBoundingClientRect(); const sidebarRect = sidebar.getBoundingClientRect(); const docRect = documents.getBoundingClientRect(); const footRect = foot.getBoundingClientRect(); return { viewClass: view.className, viewBottom: viewRect.bottom, sidebarBottom: sidebarRect.bottom, documentHeight: docRect.height, footerTop: footRect.top, footerBottom: footRect.bottom, footerHeight: footRect.height, footerText: foot.textContent?.replace(/\\s+/g, " ").trim() }; })()`);
  const documentHeadAlignment = await evaluate(`(() => { const head = document.querySelector(".open-documents-head"); if (!head) return null; const items = Array.from(head.children).map((item) => { const rect = item.getBoundingClientRect(); return { tag: item.tagName, text: item.textContent?.trim(), top: rect.top, bottom: rect.bottom, center: (rect.top + rect.bottom) / 2, height: rect.height }; }); const centers = items.map((item) => item.center); return { alignItems: getComputedStyle(head).alignItems, headHeight: head.getBoundingClientRect().height, items, centerSpread: Math.max(...centers) - Math.min(...centers) }; })()`);
  const documentHeadShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-document-head-alignment.png"), Buffer.from(documentHeadShot.data, "base64"));
  check(
    "open-documents-head-vertically-centered",
    Boolean(documentHeadAlignment) && documentHeadAlignment.alignItems === "center" && documentHeadAlignment.items.length >= 4 && documentHeadAlignment.centerSpread <= 1.5,
    JSON.stringify(documentHeadAlignment),
  );
  const emptyWorkspaceShot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(workspace, "design", "screenshots", "runtime-g5-empty-workspace.png"), Buffer.from(emptyWorkspaceShot.data, "base64"));
  check(
    "workspace-empty-footer-bottom-aligned",
    Boolean(emptyWorkspaceLayout) && Math.abs(emptyWorkspaceLayout.footerBottom - emptyWorkspaceLayout.viewBottom) <= 2 && Math.abs(emptyWorkspaceLayout.footerBottom - emptyWorkspaceLayout.sidebarBottom) <= 2 && emptyWorkspaceLayout.documentHeight > 200 && emptyWorkspaceLayout.footerHeight <= 45 && emptyWorkspaceLayout.footerText.includes("还没有打开的文档") && /标签/.test(emptyWorkspaceLayout.footerText),
    JSON.stringify(emptyWorkspaceLayout),
  );
  await click(".window-button.close");
  await waitFor(
    'Boolean(document.querySelector(".confirm-dialog"))',
    "unsaved close dialog",
  );
  check(
    "unsaved-close-dialog",
    await evaluate(
      'Boolean(document.querySelector(".confirm-dialog .danger-button"))',
    ),
  );
  await click(".confirm-dialog .danger-button");
  const exitDeadline = Date.now() + 10000;
  while (
    Date.now() < exitDeadline &&
    child.exitCode === null &&
    child.signalCode === null
  )
    await sleep(120);
  check(
    "graceful-close",
    child.exitCode !== null || child.signalCode !== null,
    `pid=${child.pid}`,
  );
  client?.close();
  client = null;
  stopWebViewProcesses(webviewRoot);
  await sleep(700);
  child = spawn(executable, [], {
    cwd: workspace,
    windowsHide: true,
    stdio: "ignore",
    env: {
      ...process.env,
      INKSTONE_DATA_ROOT: profileRoot,
      WEBVIEW2_USER_DATA_FOLDER: webviewRoot,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
    },
  });
  child.on("exit", (code, signal) => {
    lastChildExit = { code, signal };
  });
  child.stdout?.on("data", (chunk) => appLogs.push(`stdout: ${String(chunk)}`));
  child.stderr?.on("data", (chunk) => appLogs.push(`stderr: ${String(chunk)}`));
  const restoredTarget = await waitForTarget();
  await connectCdp(restoredTarget.webSocketDebuggerUrl);
  await send("Runtime.enable");
  await waitFor(
    'document.readyState === "complete" && document.querySelector(".tab-title")?.textContent.includes("runtime-note")',
    "session restore",
    15000,
  );
  const restoredSession = await evaluate(
    'window.__TAURI_INTERNALS__.invoke("get_session")',
  );
  console.log("Restored session:", JSON.stringify(restoredSession));
  await waitFor(
    'document.body.textContent.includes("Runtime filler paragraph 36")',
    "restored document body",
    15000,
  );
  await sleep(700);
  const restoredScroll = await evaluate(
    '(() => { const element = document.querySelector(".editor-scroll"); return element ? { scrollTop: element.scrollTop, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight } : null; })()',
  );
  console.log("Restored scroll info:", JSON.stringify(restoredScroll));
  check(
    "session-scroll-restored",
    Number(restoredScroll?.scrollTop ?? 0) > 0,
    JSON.stringify(restoredScroll),
  );
  await click(".window-button.close");
  const restoredExitDeadline = Date.now() + 10000;
  while (
    Date.now() < restoredExitDeadline &&
    child.exitCode === null &&
    child.signalCode === null
  )
    await sleep(120);
  check(
    "graceful-close-after-restore",
    child.exitCode !== null || child.signalCode !== null,
    `pid=${child.pid}`,
  );
  const executableBytes = readFileSync(executable);
  const result = {
    generatedAt: new Date().toISOString(),
    executable,
    executableBytes: statSync(executable).size,
    executableSha256: createHash("sha256").update(executableBytes).digest("hex").toUpperCase(),
    checksPassed: checks.filter((item) => item.value).length,
    checksTotal: checks.length,
    documentPath,
    screenshotPath,
    performance: { editorReadyMs, typingP95Ms, ...processMetrics },
    editorShotPath,
    checks,
  };
  writeFileSync(
    join(workspace, "docs", "runtime-ui-logs.txt"),
    appLogs.join(""),
    "utf8",
  );
  writeFileSync(
    join(workspace, "docs", "runtime-ui-latest.json"),
    JSON.stringify(result, null, 2),
    "utf8",
  );
  console.log(JSON.stringify(result, null, 2));
} finally {
  if (client?.readyState === WebSocket.OPEN) client.close();
  if (child && (child.exitCode === null || child.signalCode === null))
    stopTree(child.pid);
  await sleep(400);
  if (existsSync(testRoot)) {
    const resolved = resolve(testRoot);
    if (!resolved.startsWith(allowedRoot))
      throw new Error(`Refusing to remove unsafe test root: ${resolved}`);
    try {
      rmSync(resolved, {
        recursive: true,
        force: true,
        maxRetries: 12,
        retryDelay: 250,
      });
    } catch (error) {
      console.error("Test root cleanup failed:", error);
    }
  }
}
