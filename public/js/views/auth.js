/* Soundwave — sign up / log in view */
SW.views = SW.views || {};
SW.views.auth = (function () {
  let mode = 'signup';

  function formHtml() {
    if (mode === 'signup') {
      return `
        ${SW.ui.field('Email', '<input name="email" type="email" autocomplete="email" class="sw-input" placeholder="you@artist.com" required>')}
        ${SW.ui.field('Password', '<input name="password" type="password" autocomplete="new-password" class="sw-input" placeholder="At least 8 characters" minlength="8" required>')}
        ${SW.ui.field('Artist Name', '<input name="artistName" class="sw-input" placeholder="Your artist or stage name" required>')}
        ${SW.ui.field('Spotify Artist Link', '<input name="spotifyArtistLink" type="url" class="sw-input" placeholder="https://open.spotify.com/artist/..." required>', 'Used by the admin to verify ownership. Never enter a password.')}
        <button type="submit" class="sw-btn sw-btn-primary w-full mt-2">Submit application</button>`;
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
    document.getElementById('auth-title').textContent = mode === 'signup' ? 'Apply for an account' : 'Welcome back';
    document.getElementById('auth-sub').textContent = mode === 'signup' ? 'New accounts await admin verification.' : 'Sign in to your Soundwave portal.';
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
      const btn = this.querySelector('[type="submit"]');
      btn.disabled = true; btn.textContent = 'Please wait…';
      try {
        const result = mode === 'signup'
          ? await SW.api.post('/api/auth/signup', payload)
          : await SW.api.post('/api/auth/login', payload);
        SW.set({ user: result.user });
        if (result.firstAdmin) SW.ui.toast('You are the first member — admin access granted.', 'ok');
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

  return { mount, render };
})();
