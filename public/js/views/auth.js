/* Soundwave — sign up / log in view */
SW.views = SW.views || {};
SW.views.auth = (function () {
  let mode = 'signup';
  let invite = null;

  function formHtml() {
    if (mode === 'signup') {
      const emailInput = invite && invite.lockedEmail
        ? `<input name="email" type="email" class="sw-input" value="${SW.attr(invite.lockedEmail)}" readonly>`
        : '<input name="email" type="email" autocomplete="email" class="sw-input" placeholder="you@artist.com" required>';
      return `
        ${invite ? `<input type="hidden" name="invite" value="${SW.attr(invite.code)}">` : ''}
        ${SW.ui.field('Email', emailInput, invite && invite.lockedEmail ? 'This invite is locked to this email address.' : '')}
        ${SW.ui.field('Password', '<input name="password" type="password" autocomplete="new-password" class="sw-input" placeholder="At least 8 characters" minlength="8" required>')}
        ${SW.ui.field('Artist Name', '<input name="artistName" class="sw-input" placeholder="Your artist or stage name" required>')}
        ${SW.ui.field('Spotify Artist Link', '<input name="spotifyArtistLink" type="url" class="sw-input" placeholder="https://open.spotify.com/artist/..." required>', 'Used by the admin to verify ownership. Never enter a password.')}
        ${invite ? '' : `
          <div class="pt-5 mt-5 border-t border-line">
            <p class="text-sm font-bold">Tell us about yourself</p>
            <p class="text-xs text-muted mt-1 mb-4">This is how we decide who to accept into Soundwave.</p>
            ${SW.ui.field('Why do you want to join Soundwave? *', '<textarea name="whyJoin" rows="3" class="sw-input" placeholder="Tell us what you want to achieve..." required></textarea>')}
            <div class="mt-4">${SW.ui.field('Why Soundwave over another distributor? *', '<textarea name="whyUs" rows="3" class="sw-input" placeholder="What makes us the right fit for you?" required></textarea>')}</div>
            <div class="mt-4">${SW.ui.field('Why should we accept you? *', '<textarea name="whyAccept" rows="3" class="sw-input" placeholder="Tell us about your music, your drive, your audience..." required></textarea>')}</div>
            <div class="mt-4">${SW.ui.field('How did you hear about us? *', '<select name="heardFrom" class="sw-input" required><option value="">Select an option</option><option>A friend</option><option>Social media</option><option>Search engine</option><option>FreshTiles</option><option>Other</option></select>')}</div>
            <div class="mt-4">${SW.ui.field('Other links / anything else', '<textarea name="otherLinks" rows="2" class="sw-input" placeholder="Instagram, TikTok, YouTube, or anything you want us to know..."></textarea>')}</div>
          </div>`}
        <button type="submit" class="sw-btn sw-btn-primary w-full mt-2">${invite ? 'Join Soundwave' : 'Submit application'}</button>`;
    }
    return `
      ${SW.ui.field('Email', '<input name="email" type="email" autocomplete="email" class="sw-input" placeholder="you@artist.com" required>')}
      ${SW.ui.field('Password', '<input name="password" type="password" autocomplete="current-password" class="sw-input" placeholder="Your password" required>')}
      <button type="submit" class="sw-btn sw-btn-primary w-full mt-2">Log in to Soundwave</button>`;
  }

  function render(nextMode) {
    mode = nextMode || 'signup';
    document.getElementById('tab-signup').className = 'flex-1 py-2.5 rounded-lg text-sm font-bold transition ' + (mode === 'signup' ? 'bg-brand text-white' : 'text-muted hover:text-white');
    document.getElementById('tab-login').className = 'flex-1 py-2.5 rounded-lg text-sm font-bold transition ' + (mode === 'login' ? 'bg-brand text-white' : 'text-muted hover:text-white');
    document.getElementById('auth-title').textContent = mode === 'signup'
      ? (invite ? "You're invited to Soundwave" : 'Apply for an account')
      : 'Welcome back';
    document.getElementById('auth-sub').textContent = mode === 'signup'
      ? (invite ? 'Your account will be approved automatically.' : 'New accounts await admin verification.')
      : 'Sign in to your Soundwave portal.';
    document.getElementById('auth-form').innerHTML = formHtml();
    document.getElementById('auth-error').classList.add('hidden');
  }

  function mount() {
    document.getElementById('tab-signup').onclick = () => render('signup');
    document.getElementById('tab-login').onclick = () => render('login');
    const home = document.getElementById('auth-home');
    if (home) home.onclick = (e) => { e.preventDefault(); SW.app.showLanding(); };

    document.getElementById('auth-form').onsubmit = async function (e) {
      e.preventDefault();
      const error = document.getElementById('auth-error');
      error.classList.add('hidden');
      const fd = new FormData(this);
      const payload = Object.fromEntries(fd.entries());
      if (mode === 'signup') {
        const fields = ['whyJoin', 'whyUs', 'whyAccept', 'heardFrom', 'otherLinks'];
        const application = {};
        fields.forEach((f) => {
          if (payload[f] !== undefined) { application[f] = String(payload[f]).trim(); delete payload[f]; }
        });
        payload.application = application;
      }
      const btn = this.querySelector('[type="submit"]');
      btn.disabled = true; btn.textContent = 'Please wait…';
      try {
        const result = mode === 'signup'
          ? await SW.api.post('/api/auth/signup', payload)
          : await SW.api.post('/api/auth/login', payload);
        SW.set({ user: result.user });
        if (result.firstAdmin) SW.ui.toast('You are the first member — admin access granted.', 'ok');
        else if (result.invited) {
          SW.ui.toast('Welcome to Soundwave — your account is ready.', 'ok');
          if (location.pathname.startsWith('/invite/')) history.replaceState({}, '', '/');
        }
        else if (result.user.status === 'pending') SW.ui.toast('Application received. Awaiting admin verification.', 'ok');
        SW.app.route();
      } catch (err) {
        error.textContent = err.message;
        error.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = mode === 'signup' ? 'Submit application' : 'Log in to Soundwave';
      }
    };
  }

  function renderInvite(info) {
    invite = info;
    render('signup');
  }
  function clearInvite() { invite = null; }

  return { mount, render, renderInvite, clearInvite };
})();
