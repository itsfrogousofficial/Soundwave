/* Soundwave — shared UI helpers */
SW.ui = (function () {
  function toast(message, kind) {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = 'sw-toast ' + (kind === 'ok' ? 'ok' : kind === 'err' ? 'err' : '');
    el.innerHTML = `<div class="flex items-start gap-3"><span class="mt-0.5">${kind === 'ok' ? '✅' : kind === 'err' ? '⚠️' : '✦'}</span><div class="flex-1">${SW.esc(message)}</div><button class="text-zinc-500 hover:text-white" aria-label="Dismiss">×</button></div>`;
    el.querySelector('button').onclick = () => el.remove();
    root.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; setTimeout(() => el.remove(), 250); }, 4200);
  }

  function showModal(html, opts) {
    const root = document.getElementById('modal-root');
    opts = opts || {};
    root.innerHTML = `<div class="sw-modal-backdrop" id="sw-backdrop"><div class="sw-modal" id="sw-modal">${html}</div></div>`;
    const backdrop = document.getElementById('sw-backdrop');
    const close = () => { root.innerHTML = ''; if (opts.onClose) opts.onClose(); };
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });
    root.querySelectorAll('[data-close-modal]').forEach((b) => b.onclick = close);
    return { close, root: document.getElementById('sw-modal') };
  }

  function confirm(message, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const m = showModal(`
        <div class="p-7">
          <h3 class="text-lg font-extrabold mb-2">${SW.esc(opts.title || 'Please confirm')}</h3>
          <p class="text-sm text-muted leading-relaxed">${SW.esc(message)}</p>
          <div class="mt-7 flex justify-end gap-3">
            <button class="sw-btn sw-btn-ghost" data-act="cancel">Cancel</button>
            <button class="sw-btn ${opts.danger ? 'sw-btn-danger' : 'sw-btn-primary'}" data-act="ok">${SW.esc(opts.confirmText || 'Confirm')}</button>
          </div>
        </div>`, { onClose: () => resolve(false) });
      m.root.querySelector('[data-act="cancel"]').onclick = () => { m.close(); };
      m.root.querySelector('[data-act="ok"]').onclick = () => { m.close(); resolve(true); };
    });
  }

  function field(label, control, hint) {
    return `<label class="block"><span class="sw-label">${label}</span>${control}${hint ? `<p class="mt-1.5 text-xs text-zinc-600">${hint}</p>` : ''}</label>`;
  }

  function radioRow(name, value, label, checked, extra) {
    return `<label class="sw-radio-row"><input type="radio" name="${name}" value="${value}" ${checked ? 'checked' : ''} ${extra || ''}><span class="text-sm">${label}</span></label>`;
  }

  function section(title, body, subtitle) {
    return `<div class="sw-card p-5 mb-5"><div class="mb-4"><h3 class="font-bold text-sm uppercase tracking-wider text-zinc-300">${title}</h3>${subtitle ? `<p class="text-xs text-zinc-600 mt-1">${subtitle}</p>` : ''}</div>${body}</div>`;
  }

  return { toast, showModal, confirm, field, radioRow, section };
})();
