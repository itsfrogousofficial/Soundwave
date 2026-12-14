/* Soundwave — public landing view */
SW.views = SW.views || {};
SW.views.landing = (function () {
  function mount() {
    ['landing-apply', 'hero-apply'].forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.onclick = () => SW.app.showAuth('signup');
    });
    ['landing-login', 'hero-login'].forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.onclick = () => SW.app.showAuth('login');
    });
  }
  return { mount };
})();
