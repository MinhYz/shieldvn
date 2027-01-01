// Safe Shadow DOM UI helpers — always uses textContent, never untrusted innerHTML.

let rootEl: ShadowRoot | null = null;

function ensureRoot(): ShadowRoot {
  if (rootEl && document.documentElement.contains(rootEl.host)) return rootEl;
  const host = document.createElement('div');
  host.id = 'shieldvn-shadow-host';
  host.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;top:0;left:0;width:0;height:0;';
  rootEl = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    .svn-toast {
      position: fixed; bottom: 20px; right: 20px; max-width: 360px; pointer-events: auto;
      background: #0f172a; color: #f8fafc; border: 1px solid #334155; border-left: 4px solid #10b981;
      border-radius: 10px; padding: 12px 14px; font-size: 13px; box-shadow: 0 12px 30px rgba(0,0,0,.45);
      line-height: 1.4;
    }
    .svn-toast.warn { border-left-color: #f59e0b; }
    .svn-toast.danger { border-left-color: #ef4444; }
    .svn-banner {
      position: fixed; top: 0; left: 0; right: 0; pointer-events: auto;
      background: #991b1b; color: #fff; padding: 10px 16px; display: flex;
      align-items: center; justify-content: space-between; gap: 12px; font-size: 13px;
      box-shadow: 0 4px 16px rgba(0,0,0,.35);
    }
    .svn-btn {
      background: #10b981; color: #052e16; border: none; border-radius: 6px;
      padding: 6px 12px; font-weight: 600; font-size: 12px; cursor: pointer;
    }
    .svn-btn.secondary { background: #334155; color: #f8fafc; }
    .svn-btn.danger { background: #ef4444; color: #fff; }
    .svn-backdrop {
      position: fixed; inset: 0; background: rgba(2,6,23,.82); pointer-events: auto;
      display: flex; align-items: center; justify-content: center; backdrop-filter: blur(8px);
    }
    .svn-modal {
      width: min(440px, 92vw); background: #0f172a; color: #f8fafc; border: 1px solid #334155;
      border-radius: 14px; padding: 20px; box-shadow: 0 20px 50px rgba(0,0,0,.6);
    }
    .svn-modal h3 { margin: 0 0 8px; font-size: 16px; }
    .svn-modal p { margin: 6px 0; font-size: 13px; color: #cbd5e1; word-break: break-word; }
    .svn-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 16px; flex-wrap: wrap; }
    .svn-input {
      width: 100%; background: #1e293b; border: 1px solid #475569; color: #fff;
      border-radius: 8px; padding: 10px 12px; font-size: 14px; margin-top: 10px;
    }
    .svn-menu {
      position: fixed; pointer-events: auto; background: #0f172a; border: 1px solid #334155;
      border-radius: 10px; padding: 6px; min-width: 220px; box-shadow: 0 12px 28px rgba(0,0,0,.5);
    }
    .svn-menu-item {
      display: block; width: 100%; text-align: left; background: transparent; color: #f8fafc;
      border: none; border-radius: 6px; padding: 8px 10px; font-size: 12px; cursor: pointer;
    }
    .svn-menu-item:hover { background: #1e293b; }
  `;
  rootEl.appendChild(style);
  (document.body || document.documentElement).appendChild(host);
  return rootEl;
}

export function showToast(message: string, variant: 'safe' | 'warn' | 'danger' = 'safe', ms = 4200): void {
  const root = ensureRoot();
  const el = document.createElement('div');
  el.className = `svn-toast ${variant === 'warn' ? 'warn' : variant === 'danger' ? 'danger' : ''}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export function showTopBanner(message: string, actionLabel?: string, onAction?: () => void): void {
  const root = ensureRoot();
  root.querySelector('.svn-banner')?.remove();
  const bar = document.createElement('div');
  bar.className = 'svn-banner';
  const span = document.createElement('span');
  span.textContent = message;
  bar.appendChild(span);

  const right = document.createElement('div');
  right.style.cssText = 'display:flex;gap:8px;flex-shrink:0;';
  if (actionLabel && onAction) {
    const act = document.createElement('button');
    act.className = 'svn-btn';
    act.textContent = actionLabel;
    act.addEventListener('click', onAction);
    right.appendChild(act);
  }
  const close = document.createElement('button');
  close.className = 'svn-btn secondary';
  close.textContent = 'Đóng';
  close.addEventListener('click', () => bar.remove());
  right.appendChild(close);
  bar.appendChild(right);
  root.appendChild(bar);
}

export function showConfirmModal(opts: {
  title: string;
  lines: string[];
  confirmLabel?: string;
  reportLabel?: string;
  onConfirm: () => void;
  onReport?: () => void;
}): void {
  const root = ensureRoot();
  root.querySelector('.svn-modal-backdrop')?.remove();
  const backdrop = document.createElement('div');
  backdrop.className = 'svn-backdrop svn-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'svn-modal';

  const h3 = document.createElement('h3');
  h3.textContent = opts.title;
  modal.appendChild(h3);
  for (const line of opts.lines) {
    const p = document.createElement('p');
    p.textContent = line;
    modal.appendChild(p);
  }

  const actions = document.createElement('div');
  actions.className = 'svn-actions';
  if (opts.onReport) {
    const rep = document.createElement('button');
    rep.className = 'svn-btn secondary';
    rep.textContent = opts.reportLabel ?? 'Báo cáo lừa đảo';
    rep.addEventListener('click', () => {
      opts.onReport?.();
      backdrop.remove();
    });
    actions.appendChild(rep);
  }
  const proceed = document.createElement('button');
  proceed.className = 'svn-btn danger';
  proceed.textContent = opts.confirmLabel ?? 'Vẫn mở link';
  proceed.addEventListener('click', () => {
    backdrop.remove();
    opts.onConfirm();
  });
  const cancel = document.createElement('button');
  cancel.className = 'svn-btn';
  cancel.textContent = 'Hủy (An toàn)';
  cancel.addEventListener('click', () => backdrop.remove());
  actions.append(proceed, cancel);
  modal.appendChild(actions);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);
}

export function showPinLockOverlay(onVerify: (pin: string) => Promise<boolean>): void {
  const root = ensureRoot();
  if (root.querySelector('.svn-lock-overlay')) return;
  const backdrop = document.createElement('div');
  backdrop.className = 'svn-backdrop svn-lock-overlay';
  backdrop.style.backdropFilter = 'blur(22px)';
  backdrop.style.background = 'rgba(2,6,23,.96)';

  const modal = document.createElement('div');
  modal.className = 'svn-modal';
  const h3 = document.createElement('h3');
  h3.textContent = '🔒 ShieldVN đã khóa tab này';
  const desc = document.createElement('p');
  desc.textContent = 'Nhập mã PIN để tiếp tục truy cập mạng xã hội.';
  const input = document.createElement('input');
  input.type = 'password';
  input.className = 'svn-input';
  input.placeholder = 'Nhập mã PIN...';
  const err = document.createElement('p');
  err.style.color = '#f87171';
  err.textContent = '';

  const btn = document.createElement('button');
  btn.className = 'svn-btn';
  btn.style.marginTop = '12px';
  btn.textContent = 'Mở khóa';

  const attempt = async () => {
    const ok = await onVerify(input.value);
    if (ok) backdrop.remove();
    else {
      err.textContent = 'Mã PIN không đúng.';
      input.value = '';
      input.focus();
    }
  };
  btn.addEventListener('click', () => void attempt());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') void attempt();
  });

  modal.append(h3, desc, input, err, btn);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);
  input.focus();
}

export function showFloatingMenu(
  x: number,
  y: number,
  items: Array<{ label: string; onSelect: () => void }>,
): () => void {
  const root = ensureRoot();
  root.querySelector('.svn-menu')?.remove();
  const menu = document.createElement('div');
  menu.className = 'svn-menu';
  menu.style.left = `${Math.min(x, window.innerWidth - 240)}px`;
  menu.style.top = `${Math.min(y, window.innerHeight - 220)}px`;
  for (const item of items) {
    const btn = document.createElement('button');
    btn.className = 'svn-menu-item';
    btn.textContent = item.label;
    btn.addEventListener('click', () => {
      menu.remove();
      item.onSelect();
    });
    menu.appendChild(btn);
  }
  root.appendChild(menu);
  return () => menu.remove();
}
