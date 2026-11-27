const root = document.documentElement;
const body = document.body;
const params = new URLSearchParams(location.search);
const allowedConcepts = new Set(['folio', 'studio', 'focus']);
const allowedThemes = new Set(['light', 'dark']);
const allowedStates = new Set(['editor', 'find', 'table', 'image', 'source', 'preferences', 'export']);
const stateSelect = document.querySelector('#review-state');
const reviewPanel = document.querySelector('.review-panel');
const reviewReopen = document.querySelector('#review-reopen');
const menuPopover = document.querySelector('#menu-popover');
const menuLabel = document.querySelector('#menu-label');
const toast = document.querySelector('#toast');
let toastTimer;

function oneOf(value, allowed, fallback) {
  return allowed.has(value) ? value : fallback;
}

function setParam(key, value) {
  const next = new URLSearchParams(location.search);
  next.set(key, value);
  history.replaceState(null, '', `${location.pathname}?${next.toString()}`);
}

function setConcept(value) {
  root.dataset.concept = oneOf(value, allowedConcepts, 'folio');
  document.querySelectorAll('[data-review-group="concept"] button').forEach((button) => {
    button.classList.toggle('active', button.dataset.value === root.dataset.concept);
  });
  setParam('concept', root.dataset.concept);
}

function setTheme(value) {
  root.dataset.theme = oneOf(value, allowedThemes, 'light');
  document.querySelectorAll('[data-review-group="theme"] button').forEach((button) => {
    button.classList.toggle('active', button.dataset.value === root.dataset.theme);
  });
  const use = document.querySelector('#theme-toggle use');
  if (use) use.setAttribute('href', root.dataset.theme === 'dark' ? '#i-sun' : '#i-moon');
  setParam('theme', root.dataset.theme);
}

function positionContextToolbar(targetSelector, toolbarSelector) {
  const shell = document.querySelector('.editor-shell');
  const target = document.querySelector(targetSelector);
  const toolbar = document.querySelector(toolbarSelector);
  if (!shell || !target || !toolbar) return;
  const shellRect = shell.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  toolbar.style.left = `${targetRect.left - shellRect.left + targetRect.width / 2}px`;
  toolbar.style.top = `${Math.max(52, targetRect.top - shellRect.top - 39)}px`;
  toolbar.style.bottom = 'auto';
}

function setState(value) {
  root.dataset.state = oneOf(value, allowedStates, 'editor');
  if (stateSelect) stateSelect.value = root.dataset.state;
  document.querySelectorAll('.modal-backdrop').forEach((modal) => modal.classList.toggle('open', root.dataset.state === modal.dataset.modal));
  setParam('state', root.dataset.state);
  const targetSelector = root.dataset.state === 'table' ? '.table-wrap' : root.dataset.state === 'image' ? '.figure-block' : null;
  if (targetSelector) {
    const target = document.querySelector(targetSelector);
    target?.scrollIntoView({ block: 'center', inline: 'nearest' });
    requestAnimationFrame(() => positionContextToolbar(targetSelector, root.dataset.state === 'table' ? '.table-toolbar' : '.image-toolbar'));
  }
}

function refreshContextToolbarPosition() {
  if (root.dataset.state === 'table') positionContextToolbar('.table-wrap', '.table-toolbar');
  if (root.dataset.state === 'image') positionContextToolbar('.figure-block', '.image-toolbar');
}

function setSidebar(view) {
  root.dataset.sidebarView = view;
  document.querySelectorAll('[data-rail]').forEach((button) => button.classList.toggle('active', button.dataset.rail === view));
  document.querySelectorAll('[data-sidebar-panel]').forEach((panel) => panel.classList.toggle('active', panel.dataset.sidebarPanel === view));
}

function setReviewVisible(visible) {
  body.dataset.review = String(visible);
  reviewPanel?.classList.toggle('collapsed', !visible);
  reviewReopen?.classList.toggle('show', !visible);
  setParam('review', visible ? '1' : '0');
}

function showToast(message) {
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('show');
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1500);
}

function closeMenus() {
  menuPopover?.classList.remove('open');
  menuPopover?.setAttribute('aria-hidden', 'true');
  document.querySelectorAll('.menu-button.open').forEach((button) => button.classList.remove('open'));
}

function handleAction(action) {
  if (action === 'source') setState(root.dataset.state === 'source' ? 'editor' : 'source');
  if (action === 'close-find') setState('editor');
  if (action === 'preferences') setState('preferences');
  if (action === 'focus') showToast('专注模式将在生产版中隐藏非当前段落');
  if (action === 'typewriter') showToast('打字机模式将保持光标位于视口中线');
  if (action === 'close-modal') setState('editor');
}

setConcept(params.get('concept') || 'folio');
setTheme(params.get('theme') || 'light');
setState(params.get('state') || 'editor');
setReviewVisible(params.get('review') !== '0');
setSidebar(params.get('panel') || 'files');

document.querySelectorAll('[data-review-group="concept"] button').forEach((button) => {
  button.addEventListener('click', () => setConcept(button.dataset.value));
});
document.querySelectorAll('[data-review-group="theme"] button').forEach((button) => {
  button.addEventListener('click', () => setTheme(button.dataset.value));
});
stateSelect?.addEventListener('change', (event) => setState(event.target.value));

document.querySelectorAll('[data-rail]').forEach((button) => {
  button.addEventListener('click', () => setSidebar(button.dataset.rail));
});

document.querySelectorAll('[data-action]').forEach((button) => {
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    handleAction(button.dataset.action);
  });
});

document.querySelector('#theme-toggle')?.addEventListener('click', () => {
  setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
});

document.querySelector('#review-collapse')?.addEventListener('click', () => setReviewVisible(false));
reviewReopen?.addEventListener('click', () => setReviewVisible(true));

document.querySelectorAll('[data-menu-button]').forEach((button) => {
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    const isOpen = button.classList.contains('open');
    closeMenus();
    if (isOpen) return;
    const labels = { file: '文件', edit: '编辑', paragraph: '段落', format: '格式', view: '视图', themes: '主题', export: '导出' };
    menuLabel.textContent = labels[button.dataset.menuButton] || '文件';
    button.classList.add('open');
    const rect = button.getBoundingClientRect();
    menuPopover.style.left = `${Math.max(8, rect.left)}px`;
    menuPopover.style.top = `${rect.bottom + 5}px`;
    menuPopover.classList.add('open');
    menuPopover.setAttribute('aria-hidden', 'false');
  });
});

menuPopover?.addEventListener('click', (event) => {
  const target = event.target.closest('button');
  if (!target) return;
  closeMenus();
  if (target.dataset.action === 'preferences') return handleAction('preferences');
  if (target.dataset.command === 'export') return handleAction('preferences');
  showToast('该命令将在生产版中连接真实文档操作');
});

document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) setState('editor');
  });
});

document.querySelectorAll('.switch').forEach((button) => {
  button.addEventListener('click', () => {
    const on = button.classList.toggle('on');
    button.setAttribute('aria-pressed', String(on));
  });
});

document.querySelectorAll('.pref-nav-item:not(.muted)').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('.pref-nav-item').forEach((item) => item.classList.toggle('active', item === button));
    const title = document.querySelector('#preferences-title');
    if (title) title.textContent = button.textContent.trim();
  });
});

document.querySelectorAll('.format-item').forEach((button) => {
  button.addEventListener('click', () => document.querySelectorAll('.format-item').forEach((item) => item.classList.toggle('active', item === button)));
});

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((item) => {
      item.classList.toggle('active', item === tab);
      item.setAttribute('aria-selected', String(item === tab));
    });
    document.querySelectorAll('.tree-row[role="treeitem"]').forEach((item) => item.classList.remove('active'));
  });
});

document.querySelectorAll('.tree-row[role="treeitem"]').forEach((row) => {
  row.addEventListener('click', () => {
    document.querySelectorAll('.tree-row[role="treeitem"]').forEach((item) => {
      item.classList.toggle('active', item === row);
      item.setAttribute('aria-selected', String(item === row));
    });
  });
});

document.querySelector('.editor-scroll')?.addEventListener('scroll', refreshContextToolbarPosition, { passive: true });

document.addEventListener('click', (event) => {
  if (!event.target.closest('#menu-popover') && !event.target.closest('[data-menu-button]')) closeMenus();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeMenus();
    if (root.dataset.state !== 'editor') setState('editor');
  }
  if ((event.ctrlKey || event.metaKey) && event.key === ',') {
    event.preventDefault();
    setState('preferences');
  }
  if ((event.ctrlKey || event.metaKey) && event.key === '/') {
    event.preventDefault();
    setState(root.dataset.state === 'source' ? 'editor' : 'source');
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault();
    setState('find');
    setTimeout(() => document.querySelector('.findbar input')?.focus(), 60);
  }
  if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'd') {
    if (!['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
  }
});


