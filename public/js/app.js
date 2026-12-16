/* Soundwave — app bootstrap & client-side router */
SW.app = (function () {
  const VIEWS = ['loading', 'landing', 'auth', 'pending', 'dashboard', 'admin'];
  const BADGE_KEY = 'sw_opencode_badge_hidden_until';
  let currentView = '';

  function badgeHiddenUntil() {
    try { return Number(localStorage.getItem(BADGE_KEY)) || 0; } catch { return 0; }
  }
  function syncBadge() {
    const badge = document.getElementById('opencode-badge');
    if (!badge) return;
    badge.hidden = currentView === 'admin' || Date.now() < badgeHiddenUntil();
  }

  function show(name) {
    currentView = name;
    VIEWS.forEach((v) => {
      const el = document.getElementById('view-' + v);
      if (el) el.hidden = v !== name;
    });
    syncBadge();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function showLanding() { SW.views.landing.mount(); show('landing'); }
  function showAuth(mode) { SW.views.auth.clearInvite(); SW.views.auth.render(mode || 'signup'); show('auth'); }

  async function handleInviteRoute() {
    const match = location.pathname.match(/^\/invite\/([^/]+)\/?$/);
    if (!match) return false;
    const code = match[1];
    SW.views.auth.clearInvite();
    SW.views.auth.render('signup');
    show('auth');
    try {
      const info = await SW.api.get('/api/invites/lookup/' + encodeURIComponent(code));
      if (info.valid) { SW.views.auth.renderInvite(info); return true; }
      const messages = {
        used: 'This invite has already been used.',
        expired: 'This invite has expired.',
        invalid: 'This invite link is invalid.',
      };
      const err = document.getElementById('auth-error');
      err.textContent = messages[info.reason] || 'This invite cannot be used.';
      err.classList.remove('hidden');
    } catch (e) { SW.ui.toast(e.message, 'err'); }
    return true;
  }

  function renderPending() {
    const u = SW.state.user;
    const rejected = u.status === 'rejected';
    const badge = document.getElementById('pending-badge');
    badge.className = 'inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-bold uppercase tracking-widest ' + (rejected ? 'bg-red-500/10 border-red-500/30 text-red-400' : 'bg-amber-500/10 border-amber-500/30 text-amber-400');
    badge.textContent = rejected ? 'Not approved' : 'Awaiting verification';
    document.getElementById('pending-title').textContent = rejected ? 'Application not approved.' : "You're on the list.";
    document.getElementById('pending-copy').textContent = rejected
      ? 'Your Soundwave application was not approved. Contact the club admin if you believe this was a mistake.'
      : 'Your Soundwave account is awaiting admin verification. You will unlock the Distribution Portal once approved.';
    document.getElementById('pending-email').textContent = u.email;
    const btn = document.getElementById('pending-logout');
    btn.onclick = async () => { await SW.api.post('/api/auth/logout'); location.reload(); };
    show('pending');
  }

  async function showDashboard() {
    show('dashboard');
    try {
      const r = await SW.api.get('/api/releases');
      SW.set({ releases: r.releases });
      SW.views.dashboard.render();
    } catch (e) { SW.ui.toast(e.message, 'err'); }
  }

  function route() {
    const u = SW.state.user;
    if (!u) return showLanding();
    if (u.status !== 'approved' && !u.isAdmin) return renderPending();
    showDashboard();
  }

  async function init() {
    const close = document.getElementById('opencode-badge-close');
    if (close) close.onclick = () => {
      try { localStorage.setItem(BADGE_KEY, String(Date.now() + 5 * 60 * 1000)); } catch { /* ignore */ }
      syncBadge();
    };
    setInterval(syncBadge, 30000);
    SW.views.landing.mount();
    SW.views.auth.mount();
    try { SW.set({ config: await SW.api.get('/api/config') }); } catch { SW.set({ config: { uploadMode: 'server', drive: false } }); }
    try { const s = await SW.api.get('/api/session'); SW.set({ user: s.user }); }
    catch { SW.set({ user: null }); }
    if (await handleInviteRoute()) return;
    route();
  }

  return { init, show, showLanding, showAuth, showDashboard, showAdmin: () => SW.views.admin.show(), route };
})();

document.addEventListener('DOMContentLoaded', SW.app.init);
