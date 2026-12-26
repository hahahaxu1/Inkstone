import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, mkdirSync, readdirSync, rmdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const releaseExecutable = join(workspace, "src-tauri", "target", "release", "inkstone.exe");
const debugExecutable = join(workspace, "src-tauri", "target", "debug", "inkstone.exe");
const executable = process.argv[2]
  ? resolve(process.argv[2])
  : existsSync(releaseExecutable)
    ? releaseExecutable
    : debugExecutable;
if (!existsSync(executable)) throw new Error(`Inkstone executable not found: ${executable}`);
const runtimeRoot = resolve(workspace, ".test-runtime");
const testRoot = resolve(runtimeRoot, "syntax-smoke");
if (!testRoot.startsWith(runtimeRoot + sep)) throw new Error(`Unsafe test root: ${testRoot}`);
mkdirSync(runtimeRoot, { recursive: true });
const stopScript = join(runtimeRoot, "stop-syntax-webviews.ps1");
function stopWebViews(root) {
  writeFileSync(
    stopScript,
    `param([string]$Root)\nGet-CimInstance Win32_Process | Where-Object { $_.Name -eq 'msedgewebview2.exe' -and $_.CommandLine -like \"*$Root*\" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
    "utf8",
  );
  spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", stopScript, root], {
    windowsHide: true,
    stdio: "ignore",
  });
}
function stopTree(pid) {
  if (!pid) return;
  spawnSync("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
}
stopWebViews(join(testRoot, "webview"));
if (existsSync(testRoot)) rmSync(testRoot, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 });
mkdirSync(join(testRoot, "workspace"), { recursive: true });
mkdirSync(join(testRoot, "profile", "config"), { recursive: true });

const documentPath = join(testRoot, "workspace", "syntax.md");
writeFileSync(documentPath, "", "utf8");
writeFileSync(
  join(testRoot, "profile", "config", "settings.json"),
  JSON.stringify({ schemaVersion: 1, theme: "light", language: "zh-CN", smartPunctuation: true, autoPairBrackets: true, restoreLastSession: true }),
  "utf8",
);
writeFileSync(
  join(testRoot, "profile", "config", "session.json"),
  JSON.stringify({
    openPaths: [documentPath],
    activePath: documentPath,
    workspaceRoot: join(testRoot, "workspace"),
    editorMode: "live",
    editorAccessMode: "edit",
    sidebarVisible: true,
    documents: [{ path: documentPath, liveCursor: 0, sourceCursor: 0, scrollTop: 0 }],
  }),
  "utf8",
);

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
function freePort() {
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
let socket = null;
let nextId = 1;
const pending = new Map();
function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolvePromise, reject) => {
    pending.set(id, { resolve: resolvePromise, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}
async function waitForTarget() {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const targets = await getJson(`http://127.0.0.1:${port}/json/list`);
      const page = targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
      if (page) return page;
    } catch {
      // The debug endpoint starts after the app process.
    }
    await sleep(120);
  }
  throw new Error("WebView DevTools endpoint did not become ready");
}
function connectCdp(url) {
  return new Promise((resolvePromise, reject) => {
    const nextSocket = new WebSocket(url);
    const timer = setTimeout(() => reject(new Error("CDP connection timed out")), 10000);
    nextSocket.addEventListener("open", () => {
      clearTimeout(timer);
      socket = nextSocket;
      resolvePromise();
    }, { once: true });
    nextSocket.addEventListener("error", () => reject(new Error("CDP connection failed")), { once: true });
    nextSocket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (!message.id) return;
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      if (message.error) entry.reject(new Error(message.error.message));
      else entry.resolve(message.result);
    });
  });
}
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? "Evaluation failed");
  return result.result?.value;
}
async function waitFor(expression, label, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return;
    await sleep(120);
  }
  throw new Error(`Timed out waiting for ${label}`);
}
async function pressCharacter(character) {
  await send("Input.dispatchKeyEvent", {
    type: "char",
    text: character,
    unmodifiedText: character,
    key: character,
    code: `Key${character.toUpperCase()}`,
    windowsVirtualKeyCode: character.toUpperCase().charCodeAt(0),
    nativeVirtualKeyCode: character.toUpperCase().charCodeAt(0),
  });
}
async function typeCharacters(text) {
  for (const character of text) await pressCharacter(character);
  await sleep(140);
}
async function insertText(text) {
  await send("Input.insertText", { text });
  await sleep(180);
}
async function pressEnter() {
  const base = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(180);
}
async function pressUndo() {
  const base = { key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, nativeVirtualKeyCode: 90, modifiers: 2 };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(220);
}
const checks = [];
function check(name, value, detail = "") {
  checks.push({ name, value: Boolean(value), detail });
  if (!value) throw new Error(`Syntax runtime check failed: ${name}${detail ? ` (${detail})` : ""}`);
}
async function resetEditor() {
  await evaluate('document.querySelector(".inkstone-prosemirror")?.focus()');
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const empty = await evaluate(`(() => { const editor = document.querySelector('.inkstone-prosemirror'); return Boolean(editor) && editor.textContent === '' && !editor.querySelector('ul, ol, blockquote, hr, .code-node, .math-block-node, .math-inline-node, strong, em, s, mark, sub, sup, code'); })()`);
    if (empty) return;
    await pressUndo();
  }
  throw new Error("Unable to restore the syntax fixture to an empty paragraph");
}

let appLogs = "";
try {
  child = spawn(executable, [documentPath], {
    cwd: workspace,
    windowsHide: true,
    stdio: "ignore",
    env: {
      ...process.env,
      INKSTONE_DATA_ROOT: join(testRoot, "profile"),
      WEBVIEW2_USER_DATA_FOLDER: join(testRoot, "webview"),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
    },
  });
  child.stderr?.on("data", (chunk) => (appLogs += String(chunk)));
  const target = await waitForTarget();
  await connectCdp(target.webSocketDebuggerUrl);
  await send("Runtime.enable");
  await waitFor('Boolean(document.querySelector(".inkstone-prosemirror"))', "live editor");
  await evaluate('document.querySelector(".inkstone-prosemirror")?.focus()');

  await typeCharacters("## Heading");
  check("heading-input-rule", Boolean(await evaluate('document.querySelector(".inkstone-prosemirror h2")?.textContent === "Heading"')));
  await resetEditor();

  await typeCharacters("> quote");
  check("blockquote-input-rule", Boolean(await evaluate('document.querySelector(".inkstone-prosemirror blockquote")?.textContent.includes("quote")')));
  await resetEditor();

  await typeCharacters("- first");
  await pressEnter();
  const bullet = await evaluate(`(() => { const items = Array.from(document.querySelectorAll('.inkstone-prosemirror ul > li')); return { count: items.length, first: items[0]?.textContent?.trim() ?? '', second: items[1]?.textContent?.trim() ?? '' }; })()`);
  check("bullet-enter-continues", bullet.count >= 2 && bullet.first === "first" && bullet.second === "", JSON.stringify(bullet));
  await pressEnter();
  const bulletExit = await evaluate(`(() => { const editor = document.querySelector('.inkstone-prosemirror'); const items = Array.from(editor?.querySelectorAll('ul > li') ?? []); return { count: items.length, first: items[0]?.textContent?.trim() ?? '', lastTag: editor?.lastElementChild?.tagName ?? '', lastText: editor?.lastElementChild?.textContent?.trim() ?? '' }; })()`);
  check("bullet-empty-enter-preserves-list", bulletExit.count === 1 && bulletExit.first === "first" && bulletExit.lastTag === "P" && bulletExit.lastText === "", JSON.stringify(bulletExit));
  await resetEditor();

  await typeCharacters("1. first");
  await pressEnter();
  const ordered = await evaluate(`(() => { const items = Array.from(document.querySelectorAll('.inkstone-prosemirror ol > li')); return { count: items.length, first: items[0]?.textContent?.trim() ?? '', second: items[1]?.textContent?.trim() ?? '' }; })()`);
  check("ordered-enter-continues", ordered.count >= 2 && ordered.first === "first" && ordered.second === "", JSON.stringify(ordered));
  await resetEditor();

  await typeCharacters("- [ ] task");
  await pressEnter();
  const task = await evaluate(`(() => { const items = Array.from(document.querySelectorAll('.inkstone-prosemirror ul > li')); return { count: items.length, checked: document.querySelectorAll('.inkstone-prosemirror .task-checkbox').length, secondChecked: Boolean(items[1]?.querySelector('.task-checkbox')?.checked), secondText: items[1]?.textContent?.trim() ?? '' }; })()`);
  check("task-enter-continues", task.count >= 2 && task.checked >= 2 && task.secondChecked === false && task.secondText === "", JSON.stringify(task));
  await resetEditor();

  await typeCharacters("---");
  await waitFor('Boolean(document.querySelector(".inkstone-prosemirror hr"))', "horizontal rule");
  const horizontalRule = await evaluate(`(() => { const editor = document.querySelector('.inkstone-prosemirror'); return { present: Boolean(editor?.querySelector('hr')), text: editor?.textContent ?? "", emDash: (editor?.textContent ?? "").includes("—") }; })()`);
  check("horizontal-rule-syntax", horizontalRule.present && horizontalRule.text === "" && !horizontalRule.emDash, JSON.stringify(horizontalRule));
  await resetEditor();

  await typeCharacters("*italic* **bold** ~~strike~~ ==mark== H~2~ X^2^ `code`");
  const inline = await evaluate(`(() => { const editor = document.querySelector('.inkstone-prosemirror'); return { strong: editor?.querySelectorAll('strong').length ?? 0, em: editor?.querySelectorAll('em').length ?? 0, strike: editor?.querySelectorAll('s').length ?? 0, mark: editor?.querySelectorAll('mark').length ?? 0, sub: editor?.querySelectorAll('sub').length ?? 0, sup: editor?.querySelectorAll('sup').length ?? 0, code: editor?.querySelectorAll('code').length ?? 0 }; })()`);
  check("inline-syntax-input-rules", Object.values(inline).every((value) => value > 0), JSON.stringify(inline));
  await resetEditor();

  await typeCharacters("$x^2$");
  check("inline-math-input-rule", Boolean(await evaluate('Boolean(document.querySelector(".inkstone-prosemirror .math-inline-node"))')));
  await resetEditor();

  await typeCharacters("$$");
  await waitFor('Boolean(document.querySelector(".inkstone-prosemirror .math-block-node"))', "block math");
  check("block-math-input-rule", Boolean(await evaluate('Boolean(document.querySelector(".inkstone-prosemirror .math-block-node"))')));
  await resetEditor();

  await insertText("```typescript");
  await pressEnter();
  await waitFor('Boolean(document.querySelector(".code-node"))', "fenced code");
  const fenced = await evaluate(`(() => { const code = document.querySelector('.code-node'); return { present: Boolean(code), language: code?.querySelector('.code-language')?.textContent?.trim() ?? "" }; })()`);
  check("fenced-code-enter", fenced.present && fenced.language.includes("typescript"), JSON.stringify(fenced));
  await resetEditor();

  await insertText("```js");
  await pressEnter();
  await waitFor('Boolean(document.querySelector(".code-node"))', "js code block for exit");
  await evaluate('document.querySelector(".code-node .cm-content")?.focus()');
  await insertText("const a = 1;");
  const codeArrow = { key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40 };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...codeArrow });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...codeArrow });
  await sleep(220);
  const codeExit = await evaluate(`(() => { const editor = document.querySelector('.inkstone-prosemirror'); const last = editor?.lastElementChild; return { code: Boolean(editor?.querySelector('.code-node')), lastTag: last?.tagName ?? '', lastText: last?.textContent?.trim() ?? '' }; })()`);
  check("code-block-arrow-down-creates-paragraph-below", codeExit.code && codeExit.lastTag === "P" && codeExit.lastText === "", JSON.stringify(codeExit));
  await resetEditor();

  const pasteResult = await evaluate(`(() => {
    const editor = document.querySelector('.inkstone-prosemirror');
    editor.focus();
    const data = new DataTransfer();
    data.setData('text/plain', '# Pasted Title\\n\\n**bold** and *italic*\\n\\n- item one\\n- item two');
    const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    editor.dispatchEvent(event);
    return true;
  })()`);
  await sleep(260);
  const pasted = await evaluate(`(() => { const editor = document.querySelector('.inkstone-prosemirror'); return { heading: editor?.querySelector('h1')?.textContent ?? '', strong: editor?.querySelector('strong')?.textContent ?? '', em: editor?.querySelector('em')?.textContent ?? '', listItems: editor?.querySelectorAll('ul > li').length ?? 0 }; })()`);
  check("markdown-paste-renders-formatting", pasteResult && pasted.heading === "Pasted Title" && pasted.strong === "bold" && pasted.em === "italic" && pasted.listItems === 2, JSON.stringify(pasted));
  await resetEditor();

  const result = {
    generatedAt: new Date().toISOString(),
    executable,
    checksPassed: checks.filter((item) => item.value).length,
    checksTotal: checks.length,
    checks,
  };
  writeFileSync(join(workspace, "docs", "runtime-syntax-latest.json"), JSON.stringify(result, null, 2), "utf8");
  console.log(JSON.stringify(result, null, 2));
} finally {
  if (socket?.readyState === WebSocket.OPEN) socket.close();
  if (child && (child.exitCode === null || child.signalCode === null)) stopTree(child.pid);
  stopWebViews(join(testRoot, "webview"));
  await sleep(500);
  if (existsSync(testRoot)) {
    const resolved = resolve(testRoot);
    if (!resolved.startsWith(runtimeRoot + sep)) throw new Error(`Refusing to remove unsafe test root: ${resolved}`);
    rmSync(resolved, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 });
  }
  if (existsSync(stopScript)) unlinkSync(stopScript);
  if (existsSync(runtimeRoot) && readdirSync(runtimeRoot).length === 0) rmdirSync(runtimeRoot);
  if (appLogs.trim()) writeFileSync(join(workspace, "docs", "runtime-syntax-logs.txt"), appLogs, "utf8");
}
