/* Soundwave — member distribution portal */
SW.views = SW.views || {};
SW.views.dashboard = (function () {
  const TABS = [
    { key: 'drafts', label: 'Drafts', status: 'draft' },
    { key: 'processing', label: 'Processing', status: 'processing' },
    { key: 'accepted', label: 'Accepted', status: 'accepted' },
    { key: 'deleted', label: 'Deleted', status: 'deleted' },
  ];

  function nav() {
    const u = SW.state.user;
    return `
      <header class="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur">
        <div class="max-w-7xl mx-auto px-5 h-16 flex items-center gap-4">
          <div class="flex items-center gap-2.5 flex-none"><img src="/logo.png" alt="Soundwave" class="sw-logo"><span class="text-lg font-extrabold tracking-tight">Soundwave</span></div>
          <span class="hidden sm:block w-px h-6 bg-line"></span>
          <span class="hidden sm:block text-sm text-muted truncate">Distribution Portal</span>
          <div class="ml-auto flex items-center gap-2 sm:gap-3">
            <span class="hidden md:inline-flex items-center gap-2 text-sm text-zinc-300"><span class="w-7 h-7 rounded-full bg-brand/20 border border-brand/40 grid place-items-center text-brand-400 text-xs font-extrabold">${SW.esc((u.artistName || '?')[0].toUpperCase())}</span>${SW.esc(u.artistName)}</span>
            ${u.isAdmin ? '<button id="dash-admin" class="hidden sm:inline-flex sw-btn sw-btn-ghost !py-2 !px-3">⚙ Admin Console</button>' : ''}
            <button id="dash-new" class="sw-btn sw-btn-primary !py-2 !px-3 sm:!px-4"><span class="text-lg leading-none">+</span> <span class="hidden sm:inline">Create New Release</span><span class="sm:hidden">New</span></button>
            <button id="dash-logout" title="Sign out" class="sw-btn sw-btn-ghost !py-2 !px-3">⏻</button>
          </div>
        </div>
      </header>`;
  }

  function tabs() {
    return `<div class="flex gap-2 overflow-x-auto pb-1" id="dash-tabs">
      ${TABS.map((t) => `<button class="sw-tab ${SW.state.activeTab === t.key ? 'active' : ''}" data-tab="${t.key}">${t.label}</button>`).join('')}
    </div>`;
  }

  function render() {
    const el = document.getElementById('view-dashboard');
    el.innerHTML = `
      ${nav()}
      <div class="max-w-7xl mx-auto px-5 py-8">
        <div class="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div><h1 class="text-2xl font-extrabold tracking-tight">My Music</h1><p class="text-sm text-muted mt-1">Manage your releases across every stage of the workflow.</p></div>
          <div class="text-xs text-zinc-600">${SW.state.releases.length} total release${SW.state.releases.length === 1 ? '' : 's'}</div>
        </div>
        ${tabs()}
        <div id="release-list" class="mt-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-4"></div>
      </div>`;
    bind();
    renderList();
  }

  function filtered() {
    const tab = TABS.find((t) => t.key === SW.state.activeTab) || TABS[0];
    return SW.state.releases.filter((r) => r.status === tab.status);
  }

  function card(r) {
    const editable = r.status === 'draft' || r.status === 'processing';
    return `
      <div class="sw-card p-5 flex flex-col gap-4 hover:border-brand/40 transition">
        <div class="flex items-start justify-between gap-3">
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 mb-1.5">${SW.statusBadge(r.status)}</div>
            <h3 class="font-bold text-base truncate">${SW.esc(r.title)}</h3>
            <p class="text-xs text-zinc-600 mt-1">${r.trackCount} track${r.trackCount === 1 ? '' : 's'} · updated ${SW.fmtDate(r.updatedAt)}</p>
          </div>
          <div class="w-11 h-11 rounded-lg bg-gradient-to-br from-brand/30 to-brand/5 border border-brand/20 grid place-items-center text-lg flex-none">♫</div>
        </div>
        <div class="flex flex-wrap gap-2 mt-auto pt-1">
          ${editable ? `<button class="sw-btn sw-btn-primary !py-2 !px-3 text-xs" data-edit="${r.id}">Edit release</button>` : ''}
          <button class="sw-btn sw-btn-ghost !py-2 !px-3 text-xs" data-view="${r.id}">View summary</button>
          ${r.status !== 'deleted' ? `<button class="sw-btn sw-btn-danger !py-2 !px-3 text-xs ml-auto" data-delete="${r.id}">Delete</button>` : ''}
        </div>
      </div>`;
  }

  function renderList() {
    const host = document.getElementById('release-list');
    if (!host) return;
    const rows = filtered();
    if (!rows.length) {
      host.innerHTML = `<div class="sm:col-span-2 lg:col-span-3 rounded-xl border border-dashed border-line bg-card/40 p-12 text-center">
        <div class="text-3xl mb-3 text-zinc-700">♫</div>
        <p class="font-semibold text-zinc-300">Nothing here yet</p>
        <p class="text-sm text-muted mt-1">Releases in this status will appear here.</p>
        <div class="mt-5"><button class="sw-btn sw-btn-primary !py-2 !px-4 text-xs" id="empty-new">Create New Release</button></div>
      </div>`;
      document.getElementById('empty-new').onclick = () => SW.views.wizard.open(null);
      return;
    }
    host.innerHTML = rows.map(card).join('');
  }

  function bind() {
    document.querySelectorAll('#dash-tabs .sw-tab').forEach((b) => b.onclick = () => {
      SW.set({ activeTab: b.dataset.tab });
      document.querySelectorAll('#dash-tabs .sw-tab').forEach((x) => x.classList.toggle('active', x === b));
      renderList();
    });
    document.getElementById('dash-new').onclick = () => SW.views.wizard.open(null);
    document.getElementById('dash-logout').onclick = async () => { await SW.api.post('/api/auth/logout'); location.reload(); };
    const admin = document.getElementById('dash-admin');
    if (admin) admin.onclick = () => SW.app.showAdmin();
    document.getElementById('release-list').onclick = async (e) => {
      const edit = e.target.closest('[data-edit]');
      const view = e.target.closest('[data-view]');
      const del = e.target.closest('[data-delete]');
      if (edit) return SW.views.wizard.open(Number(edit.dataset.edit));
      if (view) return summaryModal(Number(view.dataset.view));
      if (del) {
        const r = SW.state.releases.find((x) => x.id === Number(del.dataset.delete));
        const ok = await SW.ui.confirm(`Move "${r.title}" to Deleted? The record and metadata are kept.`, { danger: true, confirmText: 'Delete release', title: 'Delete release' });
        if (!ok) return;
        try { await SW.api.del('/api/releases/' + r.id); SW.ui.toast('Release moved to Deleted.', 'ok'); await load(); }
        catch (err) { SW.ui.toast(err.message, 'err'); }
      }
    };
  }

  async function summaryModal(id) {
    try {
      const { release } = await SW.api.get('/api/releases/' + id);
      const d = release.data || {};
      const det = d.details || {}; const set = d.settings || {}; const chk = d.check || {};
      const tracks = d.tracks || [];
      const m = SW.ui.showModal(`
        <div class="p-6">
          <div class="flex items-start justify-between gap-4 mb-5">
            <div><div class="flex gap-2 mb-2">${SW.statusBadge(release.status)}</div><h3 class="text-xl font-extrabold">${SW.esc(det.releaseTitle || 'Untitled')}</h3></div>
            <button class="sw-btn sw-btn-ghost !py-1.5 !px-3" data-close-modal>Close</button>
          </div>
          <div class="grid sm:grid-cols-2 gap-3 text-sm">
            <div class="sw-card p-4"><p class="text-xs text-muted mb-1">Language / Genre</p><p class="font-semibold">${SW.esc(det.titleLanguage)} · ${SW.esc(det.primaryGenre || '—')} ${det.subGenre ? '/ ' + SW.esc(det.subGenre) : ''}</p></div>
            <div class="sw-card p-4"><p class="text-xs text-muted mb-1">Label</p><p class="font-semibold">${SW.esc(det.label || '—')}</p></div>
            <div class="sw-card p-4 sm:col-span-2"><p class="text-xs text-muted mb-1">Tracks (${tracks.length})</p><div class="space-y-1">${tracks.map((t, i) => `<div class="flex justify-between gap-3"><span>${i + 1}. ${SW.esc(t.title || 'Untitled')}</span><span class="text-zinc-600 text-xs">${[t.audioName && 'WAV/FLAC', t.videoName && 'VIDEO'].filter(Boolean).join(' · ') || 'no media'} · ${(t.artists || []).length} artists · ${(t.contributors || []).length} credits</span></div>`).join('') || '<span class="text-zinc-600">None</span>'}</div></div>
            <div class="sw-card p-4"><p class="text-xs text-muted mb-1">Platforms</p><p class="font-semibold">${SW.esc((set.platforms || []).join(', ') || '—')}</p></div>
            <div class="sw-card p-4"><p class="text-xs text-muted mb-1">Release date</p><p class="font-semibold">${set.releaseDateMode === 'exact' ? SW.esc(set.releaseDate || '—') : 'As soon as possible'}</p></div>
            <div class="sw-card p-4 sm:col-span-2"><p class="text-xs text-muted mb-1">Release check</p><p class="font-semibold">AI used: ${SW.esc(chk.aiUsed || '—')} · Rights confirmed: ${chk.rightsConfirmed ? 'Yes' : 'No'}</p></div>
          </div>
        </div>`);
    } catch (err) { SW.ui.toast(err.message, 'err'); }
  }

  async function load() {
    try { const r = await SW.api.get('/api/releases'); SW.set({ releases: r.releases }); if (!document.getElementById('view-dashboard').hidden) renderList(); }
    catch (err) { SW.ui.toast(err.message, 'err'); }
  }

  return { render, load, mount() {}, TABS };
})();
