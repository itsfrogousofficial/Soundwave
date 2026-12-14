/* Soundwave — global state & tiny helpers */
window.SW = window.SW || {};

SW.state = {
  user: null,
  releases: [],
  activeTab: 'drafts',
  adminTab: 'members',
  adminUsers: [],
  adminReleases: [],
  adminStats: null,
  wizard: null, // { id, data, activeStep, openTrack, pendingFiles, dirty, fromImport }
};

SW.set = function (patch) { Object.assign(SW.state, patch); };

SW.esc = function (value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
};

SW.attr = function (value) { return SW.esc(value); };

SW.uid = function (prefix) {
  return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
};

SW.fmtDate = function (value) {
  if (!value) return '—';
  const d = new Date(value.replace(' ', 'T') + (value.length === 16 ? ':00' : ''));
  if (isNaN(d.getTime())) return value;
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

SW.bytes = function (n) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB']; const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), 3);
  return (n / Math.pow(1024, i)).toFixed(i ? 1 : 0) + ' ' + u[i];
};

SW.mediaSrc = function (path) {
  if (!path) return '';
  if (/^drive:\/\//.test(path)) return '/api/media/' + encodeURIComponent(path.slice(8));
  return path;
};

SW.statusBadge = function (status) {
  return `<span class="sw-badge sw-badge-${SW.esc(status || 'draft')}">${SW.esc(status || 'draft')}</span>`;
};

SW.emptyData = function () {
  return {
    details: {
      releaseTitle: '', titleLanguage: 'English', primaryGenre: '', subGenre: '',
      previouslyReleased: false, originalReleaseDate: '', existingUpc: '',
      label: 'Soundwave', artworkPath: '', artworkName: '',
    },
    tracks: [],
    settings: {
      platforms: ['All'], countries: 'All',
      releaseDateMode: 'asap', releaseDate: '', releaseTime: '',
    },
    check: { aiUsed: '', rightsConfirmed: false },
  };
};
