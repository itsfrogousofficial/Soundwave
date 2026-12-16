/* Soundwave — Admin verification console */
SW.views = SW.views || {};
SW.views.admin = (function () {
  const STATUS_FILTERS = ['all', 'processing', 'draft', 'accepted', 'deleted'];

  function render() {
    const s = SW.state.adminStats || { counts: {} };
    const c = s.counts || {};
    document.getElementById('view-admin').innerHTML = `
      <header class="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur">
        <div class="max-w-7xl mx-auto px-5 h-16 flex items-center gap-3">
          <div class="flex items-center gap-2.5"><img src="/logo.png" alt="Soundwave" class="sw-logo"><span class="text-lg font-extrabold">Soundwave</span><span class="sw-badge sw-badge-draft hidden sm:inline-flex">Admin Console</span></div>
          <div class="ml-auto flex gap-2">
            <button id="admin-portal" class="sw-btn sw-btn-ghost !py-2 !px-3">← Member Portal</button>
            <button id="admin-logout" class="sw-btn sw-btn-ghost !py-2 !px-3">⏻ Sign out</button>
          </div>
        </div>
      </header>
      <div class="max-w-7xl mx-auto px-5 py-8">
        <h1 class="text-2xl font-extrabold tracking-tight">Verification Console</h1>
        <p class="text-sm text-muted mt-1">Phase 1 manual human bridge — identity checks, media download and metadata handoff.</p>
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-6">
          ${statCard('Users pending', c.pending || 0, 'amber')}
          ${statCard('Members approved', c.approved || 0)}
          ${statCard('Releases processing', c.processing || 0, 'amber')}
          ${statCard('Drafts', c.draft || 0)}
          ${statCard('Accepted', c.accepted || 0, 'green')}
          ${statCard('Deleted', c.deleted || 0, 'red')}
        </div>
        <div class="flex gap-2 mt-8 border-b border-line pb-3">
          <button class="sw-tab ${SW.state.adminTab === 'members' ? 'active' : ''}" data-atab="members">Member Verification Queue</button>
          <button class="sw-tab ${SW.state.adminTab === 'releases' ? 'active' : ''}" data-atab="releases">Release Queue</button>
          <button class="sw-tab ${SW.state.adminTab === 'invites' ? 'active' : ''}" data-atab="invites">Invitations</button>
        </div>
        <div id="admin-content" class="mt-6"></div>
      </div>`;
    document.querySelectorAll('[data-atab]').forEach((b) => b.onclick = () => { SW.set({ adminTab: b.dataset.atab }); render(); loadContent(); });
    document.getElementById('admin-portal').onclick = () => SW.app.showDashboard();
    document.getElementById('admin-logout').onclick = async () => { await SW.api.post('/api/auth/logout'); location.reload(); };
    loadContent();
  }

  function statCard(label, value, color) {
    const tone = color === 'amber' ? 'text-amber-400' : color === 'green' ? 'text-emerald-400' : color === 'red' ? 'text-rose-400' : 'text-brand-400';
    return `<div class="sw-card p-4"><p class="text-xs text-muted">${label}</p><p class="text-2xl font-extrabold mt-1 ${tone}">${Number(value || 0)}</p></div>`;
  }

  async function loadContent() {
    const host = document.getElementById('admin-content');
    if (!host) return;
    host.innerHTML = '<div class="sw-skel h-40"></div>';
    try {
      if (SW.state.adminTab === 'members') await members(host);
      else if (SW.state.adminTab === 'invites') await invites(host);
      else await releases(host);
    } catch (e) { host.innerHTML = `<p class="text-red-400 text-sm">${SW.esc(e.message)}</p>`; }
  }

  async function invites(host) {
    const r = await SW.api.get('/api/invites');
    const copy = async (text, label) => {
      try { await navigator.clipboard.writeText(text); SW.ui.toast(label + ' copied.', 'ok'); }
      catch {
        const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); ta.remove(); SW.ui.toast(label + ' copied.', 'ok');
      }
    };
    const status = (s) => `<span class="sw-badge sw-badge-${s === 'unused' ? 'accepted' : s === 'used' ? 'processing' : 'deleted'}">${s}</span>`;

    host.innerHTML = `
      <div class="sw-card p-5 mb-5">
        <div class="flex flex-wrap items-end gap-4 justify-between">
          <div><h2 class="font-bold">Create a one-time invite</h2><p class="text-xs text-muted mt-1">Each link works once and expires after 7 days.</p></div>
          <div class="flex flex-wrap items-end gap-3">
            <label class="block"><span class="sw-label mb-1">Lock to email (optional)</span><input id="inv-email" type="email" class="sw-input !w-64" placeholder="artist@email.com"></label>
            <button id="inv-create" class="sw-btn sw-btn-primary">Create &amp; copy invite</button>
          </div>
        </div>
        <div id="inv-new" class="hidden mt-4 rounded-xl border border-brand/40 bg-brand/5 p-4"></div>
      </div>
      <div class="sw-card overflow-x-auto"><table class="w-full text-sm min-w-[760px]"><thead class="bg-white/[.03] text-xs text-muted uppercase tracking-wider">
        <tr><th class="text-left p-3">#</th><th class="text-left p-3">Invite link</th><th class="text-left p-3">Locked email</th><th class="text-left p-3">Status</th><th class="text-left p-3">Expires</th><th class="text-left p-3">Used by</th><th class="text-left p-3"></th></tr>
      </thead><tbody>
        ${r.invites.length ? r.invites.map((i) => `<tr class="border-t border-line">
          <td class="p-3 font-extrabold text-brand-400">${i.id}</td>
          <td class="p-3"><span class="font-mono text-xs text-zinc-300">/invite/${SW.esc(i.code)}</span></td>
          <td class="p-3 text-muted">${SW.esc(i.lockedEmail || 'Anyone')}</td>
          <td class="p-3">${status(i.status)}</td>
          <td class="p-3 text-muted">${SW.fmtDate(i.expiresAt)}</td>
          <td class="p-3 text-muted">${SW.esc(i.usedBy || '—')}</td>
          <td class="p-3"><div class="flex gap-2"><button class="sw-btn sw-btn-ghost !py-1.5 !px-2 text-xs" data-copy-link="${SW.attr(i.code)}">Copy link</button><button class="sw-btn sw-btn-ghost !py-1.5 !px-2 text-xs" data-copy-msg="${SW.attr(i.code)}">Copy message</button></div></td>
        </tr>`).join('') : '<tr><td colspan="7" class="p-8 text-center text-muted">No invites yet.</td></tr>'}
      </tbody></table></div>`;

    host.querySelector('#inv-create').onclick = async () => {
      const btn = host.querySelector('#inv-create');
      const email = host.querySelector('#inv-email').value.trim();
      btn.disabled = true; btn.textContent = 'Creating…';
      try {
        const created = await SW.api.post('/api/invites', { email });
        await invites(host);
        const box = host.querySelector('#inv-new');
        box.classList.remove('hidden');
        box.innerHTML = `<p class="text-sm font-bold">Invite ${created.invite.id} is ready</p>
          <p class="font-mono text-xs text-brand-400 mt-1 break-all">${SW.esc(created.invite.url)}</p>
          <div class="flex flex-wrap gap-2 mt-3"><button class="sw-btn sw-btn-primary !py-2 !px-3 text-xs" id="inv-copy-link">Copy link</button><button class="sw-btn sw-btn-ghost !py-2 !px-3 text-xs" id="inv-copy-msg">Copy invite message</button></div>`;
        box.querySelector('#inv-copy-link').onclick = () => copy(created.invite.url, 'Invite link');
        box.querySelector('#inv-copy-msg').onclick = () => copy(created.invite.message, 'Invite message');
        SW.ui.toast('Invite created — valid for 7 days.', 'ok');
      } catch (e) { SW.ui.toast(e.message, 'err'); }
      finally { btn.disabled = false; btn.textContent = 'Create & copy invite'; }
    };

    host.querySelectorAll('[data-copy-link]').forEach((b) => b.onclick = () => {
      const i = r.invites.find((x) => x.code === b.dataset.copyLink);
      copy(location.origin + '/invite/' + i.code, 'Invite link');
    });
    host.querySelectorAll('[data-copy-msg]').forEach((b) => b.onclick = () => {
      const i = r.invites.find((x) => x.code === b.dataset.copyMsg);
      copy(i.message, 'Invite message');
    });
  }

  async function members(host) {
    const r = await SW.api.get('/api/admin/users');
    SW.set({ adminUsers: r.users });
    const pending = r.users.filter((u) => u.status === 'pending');
    host.innerHTML = `
      <div class="flex items-center justify-between mb-4"><h2 class="font-bold">Applications <span class="text-muted font-normal text-sm">(${pending.length} pending)</span></h2></div>
      ${pending.length ? `<div class="space-y-3">${pending.map((u) => `
        <div class="sw-card p-5 flex flex-col sm:flex-row gap-4 items-start sm:items-center">
          <div class="w-10 h-10 rounded-full bg-brand/15 border border-brand/30 text-brand-400 grid place-items-center font-extrabold flex-none">${SW.esc(u.artistName[0].toUpperCase())}</div>
          <div class="flex-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2"><span class="font-bold">${SW.esc(u.artistName)}</span>${SW.statusBadge(u.status)}</div>
            <p class="text-sm text-muted mt-1">${SW.esc(u.email)} · applied ${SW.fmtDate(u.createdAt)}</p>
            <a class="text-brand-400 underline text-xs mt-1 inline-block" target="_blank" rel="noopener" href="${SW.attr(u.spotifyArtistLink)}">♫ Spotify Artist Profile ↗</a>
            <p class="text-xs text-zinc-400 mt-2 line-clamp-2">${SW.esc((u.application && u.application.whyJoin) || 'No application answers.')}</p>
            <button class="text-brand-400 hover:text-brand-300 text-xs font-bold mt-1" data-app="${u.id}">View application →</button>
          </div>
          <div class="flex gap-2 flex-none">
            <button class="sw-btn sw-btn-primary !py-2 !px-3 text-xs" data-verify="${u.id}" data-status="approved">✓ Verify / Approve</button>
            <button class="sw-btn sw-btn-danger !py-2 !px-3 text-xs" data-verify="${u.id}" data-status="rejected">Reject</button>
          </div>
        </div>`).join('')}</div>` : '<div class="sw-card p-10 text-center text-sm text-muted">No pending applications.</div>'}
      <div class="mt-8"><h3 class="font-bold text-sm mb-3">All members</h3><div class="sw-card overflow-hidden">
        <table class="w-full text-sm"><thead class="bg-white/[.03] text-xs text-muted uppercase tracking-wider"><tr><th class="text-left p-3">Artist</th><th class="text-left p-3">Email</th><th class="text-left p-3">Status</th><th class="text-left p-3">Joined</th></tr></thead><tbody>
        ${r.users.map((u) => `<tr class="border-t border-line"><td class="p-3 font-semibold">${SW.esc(u.artistName)} ${u.isAdmin ? '<span class="text-brand-400 text-xs">★ admin</span>' : ''}</td><td class="p-3 text-muted">${SW.esc(u.email)}</td><td class="p-3">${SW.statusBadge(u.status)}</td><td class="p-3 text-muted">${SW.fmtDate(u.createdAt)}</td></tr>`).join('')}
        </tbody></table></div></div>`;
    host.querySelectorAll('[data-verify]').forEach((b) => b.onclick = async () => {
      const u = r.users.find((x) => x.id === Number(b.dataset.verify));
      const ok = await SW.ui.confirm(`${b.dataset.status === 'approved' ? 'Verify' : 'Reject'} ${u.artistName}?`, { title: 'Member verification', confirmText: b.dataset.status === 'approved' ? 'Approve' : 'Reject', danger: b.dataset.status === 'rejected' });
      if (!ok) return;
      try { await SW.api.post(`/api/admin/users/${u.id}/verify`, { status: b.dataset.status }); SW.ui.toast('Member status updated.', 'ok'); await loadStats(); await members(host); }
      catch (e) { SW.ui.toast(e.message, 'err'); }
    });
    host.querySelectorAll('[data-app]').forEach((b) => b.onclick = () => showApplication(r.users.find((x) => x.id === Number(b.dataset.app))));
  }

  function showApplication(u) {
    const a = u.application || {};
    const block = (label, value) => `<div class="sw-card p-4"><p class="text-xs text-muted mb-1">${label}</p><p class="text-sm text-zinc-200 whitespace-pre-wrap">${SW.esc(value || '—')}</p></div>`;
    const m = SW.ui.showModal(`
      <div class="p-6 sm:p-7">
        <div class="flex items-start justify-between gap-4 mb-5">
          <div><h3 class="text-xl font-extrabold">${SW.esc(u.artistName)}</h3><p class="text-sm text-muted mt-1">${SW.esc(u.email)}</p></div>
          <button class="sw-btn sw-btn-ghost !py-1.5 !px-3" data-close-modal>Close</button>
        </div>
        <div class="space-y-3">
          ${block('Why do you want to join Soundwave?', a.whyJoin)}
          ${block('Why Soundwave over another distributor?', a.whyUs)}
          ${block('Why should we accept you?', a.whyAccept)}
          ${block('How did you hear about us?', a.heardFrom)}
          ${block('Other links / anything else', a.otherLinks)}
        </div>
        <div class="mt-6 flex justify-end gap-3">
          <button class="sw-btn sw-btn-danger !py-2 !px-4 text-xs" id="app-reject">Reject</button>
          <button class="sw-btn sw-btn-primary !py-2 !px-4 text-xs" id="app-approve">✓ Verify / Approve</button>
        </div>
      </div>`);
    m.root.querySelectorAll('[data-close-modal]').forEach((b) => b.onclick = () => m.close());
    const decide = async (status) => {
      try { await SW.api.post(`/api/admin/users/${u.id}/verify`, { status }); SW.ui.toast('Member status updated.', 'ok'); m.close(); await loadStats(); await loadContent(); }
      catch (e) { SW.ui.toast(e.message, 'err'); }
    };
    m.root.querySelector('#app-approve').onclick = () => decide('approved');
    m.root.querySelector('#app-reject').onclick = () => decide('rejected');
  }

  async function releases(host) {
    const filter = host.dataset.filter || 'processing';
    const r = await SW.api.get('/api/admin/releases?status=' + encodeURIComponent(filter));
    SW.set({ adminReleases: r.releases });
    host.innerHTML = `
      <div class="flex flex-wrap gap-2 mb-4">${STATUS_FILTERS.map((s) => `<button class="sw-tab ${filter === s ? 'active' : ''}" data-filter="${s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div>
      ${r.releases.length ? `<div class="sw-card overflow-x-auto"><table class="w-full text-sm min-w-[640px]"><thead class="bg-white/[.03] text-xs text-muted uppercase tracking-wider"><tr><th class="text-left p-3">Release</th><th class="text-left p-3">Artist</th><th class="text-left p-3">Source</th><th class="text-left p-3">Status</th><th class="text-left p-3">Updated</th><th class="text-left p-3"></th></tr></thead><tbody>
        ${r.releases.map((x) => `<tr class="border-t border-line hover:bg-white/[.02]"><td class="p-3 font-semibold">${SW.esc(x.title)}<div class="text-xs text-zinc-600 font-normal">${x.trackCount} tracks</div></td><td class="p-3 text-muted">${SW.esc(x.artistName)}<div class="text-xs text-zinc-600">${SW.esc(x.email)}</div></td><td class="p-3"><span class="sw-badge sw-badge-draft">Release</span></td><td class="p-3">${SW.statusBadge(x.status)}</td><td class="p-3 text-muted">${SW.fmtDate(x.updatedAt)}</td><td class="p-3"><button class="sw-btn sw-btn-primary !py-1.5 !px-3 text-xs" data-review="${x.id}">Review →</button></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="sw-card p-10 text-center text-sm text-muted">No releases with this status.</div>'}`;
    host.querySelectorAll('[data-filter]').forEach((b) => b.onclick = () => { host.dataset.filter = b.dataset.filter; releases(host); });
    host.querySelectorAll('[data-review]').forEach((b) => b.onclick = () => detail(Number(b.dataset.review)));
  }

  async function detail(id) {
    try {
      const { release: rel, files } = await SW.api.get('/api/admin/releases/' + id);
      const d = rel.data || {};
      const meta = {
        release: { id: rel.id, status: rel.status, artist: rel.artistName, email: rel.email, spotifyArtistLink: rel.spotifyArtistLink },
        details: d.details, settings: d.settings, check: d.check,
        tracks: (d.tracks || []).map((t) => ({
          number: t.number, title: t.title, isrc: t.isrc, explicit: t.explicit, vocals: t.hasVocals,
          audio: t.audioName || null, video: t.videoName || null,
          artists: t.artists, songwriters: t.songwriters, contributors: t.contributors, royaltySplits: t.splits,
        })),
      };
      const json = JSON.stringify(meta, null, 2);
      const det = d.details || {}; const st = d.settings || {}; const ck = d.check || {};
      const text = [
        `SOUNDWAVE RELEASE — ${det.releaseTitle || rel.title}`,
        `Artist: ${rel.artistName} (${rel.email})`,
        `Spotify Artist Link: ${rel.spotifyArtistLink}`,
        `Status: ${rel.status} | ID: ${rel.id}`,
        `Label: ${det.label || '—'} | Language: ${det.titleLanguage || '—'} | Genre: ${[det.primaryGenre, det.subGenre].filter((x) => x && x !== '—').join(' / ') || '—'}`,
        `Previously released: ${det.previouslyReleased ? `Yes (${det.originalReleaseDate || 'date TBD'}, UPC ${det.existingUpc || '—'})` : 'No'}`,
        `Platforms: ${(st.platforms || []).join(', ') || '—'}`,
        `Countries: ${st.countries === 'All' || !st.countries ? 'All (Worldwide)' : st.countries}`,
        `Release date: ${st.releaseDateMode === 'exact' ? `${st.releaseDate || ''} ${st.releaseTime || ''}` : 'ASAP'}`,
        `AI used: ${ck.aiUsed || '—'} | Rights confirmed: ${ck.rightsConfirmed ? 'Yes' : 'No'}`,
        '',
        'TRACKLIST & CREDITS',
        ...(d.tracks || []).map((t, i) => [
          `${i + 1}. ${t.title || 'Untitled'} | ISRC: ${t.isrc || 'auto'} | Explicit: ${t.explicit || '—'} | Vocals: ${t.hasVocals ? 'Yes' : 'No'}`,
          `   Audio: ${t.audioName || '—'} | Video: ${t.videoName || '—'}`,
          `   Artists: ${(t.artists || []).map((a) => `${a.name} (${a.role})`).join(', ') || '—'}`,
          `   Songwriters: ${(t.songwriters || []).map((a) => `${a.name} (${a.role})`).join(', ') || '—'}`,
          `   Contributors: ${(t.contributors || []).map((a) => `${a.name} — ${a.role}${a.instruments && a.instruments.length ? ` [${a.instruments.join(', ')}]` : ''}`).join('; ') || '—'}`,
          `   Royalty splits: ${(t.splits || []).map((s) => `${s.email} ${s.percentage}%`).join(', ') || '—'}`,
        ].join('\n')),
      ].filter((x) => x !== '').join('\n');
      const identity = `<div class="sw-card p-4"><p class="text-xs text-muted mb-1">Artist Spotify profile</p><a class="text-brand-400 underline text-sm" target="_blank" rel="noopener" href="${SW.attr(rel.spotifyArtistLink)}">${SW.esc(rel.spotifyArtistLink)}</a><p class="text-sm mt-2">Ownership verified by admin review.</p></div>`;

      const m = SW.ui.showModal(`
        <div class="p-6 sm:p-7">
          <div class="flex items-start justify-between gap-4 mb-5">
            <div><div class="flex gap-2 mb-2">${SW.statusBadge(rel.status)}</div><h3 class="text-xl font-extrabold">${SW.esc(meta.details && meta.details.releaseTitle || rel.title)}</h3><p class="text-sm text-muted mt-1">${SW.esc(rel.artistName)} · ${rel.trackCount} tracks</p></div>
            <button class="sw-btn sw-btn-ghost !py-1.5 !px-3" data-close-modal>Close</button>
          </div>
          <div class="grid md:grid-cols-2 gap-4">${identity}
            <div class="sw-card p-4"><p class="text-xs text-muted mb-2">Update status</p><div class="flex gap-2"><select id="ad-status" class="sw-input">${['draft', 'processing', 'accepted', 'deleted'].map((s) => `<option ${s === rel.status ? 'selected' : ''}>${s}</option>`).join('')}</select><button id="ad-setstatus" class="sw-btn sw-btn-primary !py-2 !px-3 text-xs">Update</button></div></div>
          </div>
          <div class="mt-6">
            <div class="flex flex-wrap items-center justify-between gap-3 mb-2"><h4 class="font-bold">Media files (${files.length})</h4><div class="flex gap-2"><button id="ad-copy-text" class="sw-btn sw-btn-ghost !py-1.5 !px-3 text-xs">Copy as text</button><button id="ad-copy" class="sw-btn sw-btn-ghost !py-1.5 !px-3 text-xs">Copy metadata JSON</button></div></div>
            ${files.length ? `<div class="sw-card divide-y divide-line">${files.map((f) => `<div class="flex items-center gap-3 p-3"><span class="text-lg">${f.kind === 'artwork' ? '▧' : f.kind === 'video' ? '▶' : '♪'}</span><div class="flex-1 min-w-0"><p class="text-sm font-semibold truncate">${SW.esc(f.original_name)}</p><p class="text-xs text-zinc-600">${f.kind} · ${SW.bytes(f.size)}</p></div><a class="sw-btn sw-btn-ghost !py-1.5 !px-3 text-xs" href="/api/admin/files/${f.id}/download">Download ↓</a></div>`).join('')}</div>` : '<div class="sw-card p-6 text-center text-sm text-muted">No media files attached.</div>'}
            ${files.length ? `<button id="ad-clear" class="sw-btn sw-btn-danger !py-2 !px-3 text-xs mt-3">Clear Media Files (Keep Metadata)</button>` : ''}
          </div>
          <div class="mt-6"><div class="flex items-center justify-between mb-2"><h4 class="font-bold">Metadata &amp; credits (JSON)</h4></div><pre class="sw-card p-4 pre-wrap text-zinc-400 max-h-72 overflow-auto">${SW.esc(json)}</pre></div>
        </div>`);
      m.root.querySelectorAll('[data-close-modal]').forEach((b) => b.onclick = () => m.close());
      const copyText = async (str, label) => {
        try { await navigator.clipboard.writeText(str); SW.ui.toast(label + ' copied.', 'ok'); }
        catch {
          const ta = document.createElement('textarea'); ta.value = str; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); SW.ui.toast(label + ' copied.', 'ok');
        }
      };
      m.root.querySelector('#ad-copy').onclick = () => copyText(json, 'Metadata JSON');
      m.root.querySelector('#ad-copy-text').onclick = () => copyText(text, 'Formatted metadata');
      m.root.querySelector('#ad-setstatus').onclick = async () => {
        const status = m.root.querySelector('#ad-status').value;
        try { await SW.api.post(`/api/admin/releases/${id}/status`, { status }); SW.ui.toast(`Status set to ${status}.`, 'ok'); m.close(); await loadStats(); await loadContent(); }
        catch (e) { SW.ui.toast(e.message, 'err'); }
      };
      const clear = m.root.querySelector('#ad-clear');
      if (clear) clear.onclick = async () => {
        const ok = await SW.ui.confirm('Delete all .wav/.mp4/artwork files from disk but keep the release record and metadata?', { danger: true, title: 'Clear media files', confirmText: 'Clear media' });
        if (!ok) return;
        try { const res = await SW.api.post(`/api/admin/releases/${id}/clear-media`); SW.ui.toast(`${res.removed} media file(s) cleared. Metadata kept.`, 'ok'); m.close(); await loadStats(); await loadContent(); }
        catch (e) { SW.ui.toast(e.message, 'err'); }
      };
    } catch (e) { SW.ui.toast(e.message, 'err'); }
  }

  async function loadStats() {
    try { const s = await SW.api.get('/api/admin/stats'); SW.set({ adminStats: s }); } catch { /* ignore */ }
  }

  async function show() { await loadStats(); SW.app.show('admin'); render(); }

  return { show, render };
})();
