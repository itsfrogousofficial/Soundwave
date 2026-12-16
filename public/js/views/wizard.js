/* Soundwave — 5-tab release wizard */
SW.views = SW.views || {};
SW.views.wizard = (function () {
  const LANGUAGES = ['English', 'Spanish', 'French', 'German', 'Italian', 'Portuguese', 'Japanese', 'Korean', 'Mandarin', 'Hindi', 'Arabic', 'Russian', 'Other'];
  const GENRES = ['Pop', 'Hip-Hop', 'R&B / Soul', 'Rock', 'Indie', 'Electronic', 'Dance', 'Jazz', 'Metal', 'Country', 'Folk', 'Classical', 'Latin', 'Reggae', 'Gospel', 'Ambient', 'Other'];
  const SUBGENRES = ['—', 'Alternative', 'Mainstream', 'Underground', 'Experimental', 'Acoustic', 'Instrumental', 'Lo-fi', 'Trap', 'Drill', 'House', 'Techno', 'Indie Pop', 'Singer-Songwriter', 'Other'];
  const PLATFORMS = ['All', 'Spotify', 'Apple Music', 'Amazon Music'];
  const STEPS = ['Details', 'Tracklist', 'Settings', 'Release Check', 'Overview'];
  const STEPS_TITLE = ['Global album / single metadata', 'Tracks, credits, video & splits', 'Distribution platforms & release date', 'AI disclosure & rights', 'Review before submission'];

  function w() { return SW.state.wizard; }
  function d() { return w().data; }
  function direct() { return !!(SW.state.config && SW.state.config.uploadMode === 'direct'); }
  function fileName(field) {
    if (w().driveFiles && w().driveFiles[field]) return w().driveFiles[field].name;
    if (w().pendingFiles && w().pendingFiles[field]) return w().pendingFiles[field].name;
    return '';
  }
  function hasFile(field) { return !!(w().driveFiles && w().driveFiles[field]) || !!(w().pendingFiles && w().pendingFiles[field]); }

  async function open(id) {
    try {
      let data;
      if (id) {
        const r = await SW.api.get('/api/releases/' + id);
        data = r.release.data || {};
      } else {
        data = SW.emptyData();
      }
      data.details = data.details || {};
      data.tracks = Array.isArray(data.tracks) ? data.tracks : [];
      data.tracks.forEach((t) => { if (!t.tempId) t.tempId = SW.uid('t'); });
      data.settings = Object.assign(SW.emptyData().settings, data.settings || {});
      data.check = Object.assign({ aiUsed: '', rightsConfirmed: false }, data.check || {});
      delete data.source;
      delete data.import;
      SW.set({ wizard: { id: id || null, data, activeStep: 1, openTrack: data.tracks[0] ? data.tracks[0].tempId : null, pendingFiles: {}, driveFiles: {}, dirty: false } });
      render();
    } catch (err) { SW.ui.toast(err.message, 'err'); }
  }

  function selectEl(id, options, current) {
    return `<select id="${id}" class="sw-input">${options.map((o) => `<option ${o === current ? 'selected' : ''}>${SW.esc(o)}</option>`).join('')}</select>`;
  }

  function shell() {
    const wiz = w();
    document.getElementById('view-dashboard').innerHTML = `
      <header class="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur">
        <div class="max-w-6xl mx-auto px-5 h-16 flex items-center gap-3">
          <button id="wiz-back-portal" class="sw-btn sw-btn-ghost !py-2 !px-3">← Portal</button>
          <div class="w-px h-6 bg-line"></div>
          <div class="min-w-0"><h1 class="font-extrabold truncate">${wiz.id ? 'Edit Release' : 'Create New Release'}</h1><p class="text-xs text-muted truncate">${SW.esc((w().data.details && w().data.details.releaseTitle) || 'Untitled release')}</p></div>
          <div class="ml-auto flex gap-2">
            <button id="wiz-save-top" class="sw-btn sw-btn-ghost !py-2 !px-3">Save Draft</button>
            ${wiz.id ? `<button id="wiz-exit" class="sw-btn sw-btn-ghost !py-2 !px-3">Done</button>` : ''}
          </div>
        </div>
      </header>
      <div class="max-w-6xl mx-auto px-5 py-7">
        <div class="grid grid-cols-5 gap-2 mb-6" id="wiz-steps">
          ${STEPS.map((s, i) => `<button class="sw-step ${wiz.activeStep === i + 1 ? 'active' : ''}" data-step="${i + 1}"><span class="sw-step-num">${i + 1}</span><span class="hidden sm:inline">${s}</span></button>`).join('')}
        </div>
        <div id="wiz-content"></div>
        <div class="flex flex-wrap items-center justify-between gap-3 mt-6 pt-5 border-t border-line">
          <button id="wiz-prev" class="sw-btn sw-btn-ghost" ${wiz.activeStep === 1 ? 'disabled' : ''}>← Back</button>
          <div class="flex gap-2">
            <button id="wiz-save" class="sw-btn sw-btn-ghost">Save Draft</button>
            ${wiz.activeStep < 5
              ? '<button id="wiz-next" class="sw-btn sw-btn-primary">Continue →</button>'
              : `<button id="wiz-submit" class="sw-btn sw-btn-primary">Submit Release to Soundwave</button>`}
          </div>
        </div>
      </div>`;
    SW.app.show('dashboard');
  }

  function render() {
    shell();
    renderStep();
    document.querySelectorAll('#wiz-steps .sw-step').forEach((b) => b.onclick = () => goStep(Number(b.dataset.step)));
    const prev = document.getElementById('wiz-prev');
    if (prev) prev.onclick = () => goStep(w().activeStep - 1);
    const next = document.getElementById('wiz-next');
    if (next) next.onclick = () => goStep(w().activeStep + 1);
    document.getElementById('wiz-save').onclick = () => save(false);
    document.getElementById('wiz-save-top').onclick = () => save(false);
    const exit = document.getElementById('wiz-exit');
    if (exit) exit.onclick = close;
    document.getElementById('wiz-back-portal').onclick = close;
    const submit = document.getElementById('wiz-submit');
    if (submit) submit.onclick = () => save(true);
  }

  function goStep(n) {
    if (n < 1 || n > 5) return;
    collect();
    w().activeStep = n;
    render();
  }

  function renderStep() {
    const host = document.getElementById('wiz-content');
    const step = w().activeStep;
    host.innerHTML = `<div class="mb-5"><h2 class="text-xl font-extrabold">${STEPS[step - 1]}</h2><p class="text-sm text-muted mt-1">${STEPS_TITLE[step - 1]}</p></div>`;
    if (step === 1) host.insertAdjacentHTML('beforeend', step1());
    else if (step === 2) host.insertAdjacentHTML('beforeend', step2());
    else if (step === 3) host.insertAdjacentHTML('beforeend', step3());
    else if (step === 4) host.insertAdjacentHTML('beforeend', step4());
    else host.insertAdjacentHTML('beforeend', step5());
    if (step === 1) bindStep1();
    if (step === 2) bindStep2();
    if (step === 3) bindStep3();
    if (step === 4) bindStep4();
    if (step === 5) bindDropZones(host);
  }

  /* ---------------- Step 1: Details ---------------- */
  function step1() {
    const det = d().details;
    const prevYes = !!det.previouslyReleased;
    const artName = fileName('artwork') || (det.artworkName || '');
    return `
      ${SW.ui.section('Release Information', `
        <div class="grid md:grid-cols-2 gap-5">
          ${SW.ui.field('Release Title *', '<input id="d-title" class="sw-input" placeholder="Album or single title" value="' + SW.attr(det.releaseTitle) + '">')}
          ${SW.ui.field('Title Language', selectEl('d-lang', LANGUAGES, det.titleLanguage || 'English'))}
          ${SW.ui.field('Primary Genre', selectEl('d-genre', ['—'].concat(GENRES), det.primaryGenre || '—'))}
          ${SW.ui.field('Sub-Genre', selectEl('d-subgenre', SUBGENRES, det.subGenre || '—'))}
        </div>
        <div class="mt-5"><span class="sw-label">Previously Released?</span>
          <div class="grid sm:grid-cols-2 gap-3">
            ${SW.ui.radioRow('prev', 'yes', 'Yes — this music has been released before', prevYes, 'id="prev-yes"')}
            ${SW.ui.radioRow('prev', 'no', 'No — this is a new release', !prevYes, 'id="prev-no"')}
          </div>
          <div id="prev-extra" class="grid sm:grid-cols-2 gap-5 mt-4 ${prevYes ? '' : 'hidden'}">
            ${SW.ui.field('Original Release Date', '<input id="d-origdate" type="date" class="sw-input" value="' + SW.attr(det.originalReleaseDate) + '">')}
            ${SW.ui.field('Existing UPC', '<input id="d-upc" class="sw-input" placeholder="e.g. 0123456789012" value="' + SW.attr(det.existingUpc) + '">')}
          </div>
        </div>
        <div class="mt-5">${SW.ui.field('Label / Copyright', '<input id="d-label" class="sw-input" value="' + SW.attr(det.label || 'Soundwave') + '">', 'Defaults to Soundwave.')}</div>
      `)}
      ${SW.ui.section('Cover Art *', `
        <p class="text-xs text-zinc-600 mb-4">Strictly <b>.jpg</b>, <b>.jpeg</b> or <b>.png</b>. Must be square (1:1). Recommended: high-res 3000 × 3000 px for store delivery.</p>
        <div class="grid sm:grid-cols-[220px_1fr] gap-5 items-start">
          <div id="art-preview-wrap" class="rounded-xl border border-line bg-black/40 grid place-items-center min-h-[180px] overflow-hidden">${artPreviewHtml()}</div>
          <div>
            ${dropZone('artwork', ['.jpg', '.jpeg', '.png'], 'Drop cover art here', 'or click to browse · JPG / PNG · square 1:1', artName, true)}
          </div>
        </div>
      `, 'This image represents your release in every store.')}`;
  }

  function artPreviewHtml() {
    const file = w().pendingFiles.artwork;
    const path = d().details.artworkPath;
    if (w().driveFiles && w().driveFiles.artwork) return `<img src="/api/media/${encodeURIComponent(w().driveFiles.artwork.id)}" class="sw-preview-img" alt="Artwork preview">`;
    if (file && file.type.startsWith('image/')) return `<img src="${URL.createObjectURL(file)}" class="sw-preview-img" alt="Artwork preview">`;
    if (path) return `<img src="${SW.attr(SW.mediaSrc(path))}" class="sw-preview-img" alt="Artwork preview">`;
    return `<div class="text-center p-5"><div class="text-3xl text-zinc-700 mb-2">▧</div><p class="text-xs text-zinc-600">No artwork yet</p></div>`;
  }

  function bindStep1() {
    const yes = document.getElementById('prev-yes'); const no = document.getElementById('prev-no');
    const toggle = () => document.getElementById('prev-extra').classList.toggle('hidden', !yes.checked);
    yes.onchange = toggle; no.onchange = toggle;
    bindDropZones(document.getElementById('wiz-content'));
  }

  /* ---------------- Step 2: Tracklist ---------------- */
  function trackHtml(t, i) {
    const temp = t.tempId;
    const open = w().openTrack === temp;
    const audioName = fileName('audio_' + temp) || (t.audioName || '');
    const videoName = fileName('video_' + temp) || (t.videoName || '');
    const artists = (t.artists || []).map((a, n) => artistRow(n, a)).join('');
    const writers = (t.songwriters || []).map((a, n) => writerRow(n, a)).join('');
    const contributors = (t.contributors || []).map((a, n) => contributorRow(n, a)).join('');
    const splits = (t.splits || []).map((a, n) => splitRow(n, a)).join('');
    return `
      <div class="sw-track sw-card ${open ? 'open' : ''}" data-temp="${SW.attr(temp)}">
        <button type="button" class="w-full flex items-center gap-3 p-4 text-left" data-toggle="${SW.attr(temp)}">
          <span class="w-8 h-8 rounded-lg bg-brand/15 border border-brand/30 text-brand-400 grid place-items-center text-xs font-extrabold flex-none">${i + 1}</span>
          <span class="font-bold flex-1 truncate">${SW.esc(t.title || 'Untitled track')}</span>
          <span class="hidden sm:flex gap-1.5">${t.audioName || hasFile('audio_' + temp) ? '<span class="sw-chip">♪ Audio</span>' : ''}${t.videoName || hasFile('video_' + temp) ? '<span class="sw-chip">▶ Video</span>' : ''}<span class="sw-chip">${(t.artists || []).length} artists</span></span>
          <span class="text-zinc-500 text-sm">${open ? '▴' : '▾'}</span>
        </button>
        <div class="sw-accordion-body border-t border-line p-4 sm:p-5 space-y-5">
          <div class="grid sm:grid-cols-2 gap-4">
            ${SW.ui.field('Track Title *', '<input class="sw-input tk-title" placeholder="Track title" value="' + SW.attr(t.title) + '">')}
            ${SW.ui.field('ISRC Code', '<input class="sw-input tk-isrc" placeholder="Auto-generated if blank" value="' + SW.attr(t.isrc) + '">', 'Optional — leave blank and Soundwave will generate one.')}
          </div>
          <div class="grid md:grid-cols-2 gap-4">
            <div>${dropZone('audio_' + temp, ['.wav', '.flac'], 'Drop master audio', 'WAV / FLAC only · required', audioName, false)}</div>
            <div>${dropZone('video_' + temp, ['.mp4', '.mov'], 'Drop music video (optional)', 'MP4 / MOV · for Spotify Music Videos', videoName, false)}</div>
          </div>
          <div class="grid sm:grid-cols-2 gap-5">
            <div><span class="sw-label">Explicit Content</span><div class="space-y-2">
              ${SW.ui.radioRow('exp_' + temp, 'not_explicit', 'Not Explicit', (t.explicit || 'not_explicit') === 'not_explicit')}
              ${SW.ui.radioRow('exp_' + temp, 'clean', 'Clean', t.explicit === 'clean')}
              ${SW.ui.radioRow('exp_' + temp, 'explicit', 'Explicit', t.explicit === 'explicit')}
            </div></div>
            <div><span class="sw-label">Does the track include vocals?</span><div class="space-y-2">
              ${SW.ui.radioRow('voc_' + temp, 'yes', 'Yes', t.hasVocals === true)}
              ${SW.ui.radioRow('voc_' + temp, 'no', 'No', t.hasVocals !== true)}
            </div></div>
          </div>
          ${rowSection('Artists', 'artist-rows', artists, '+ Add Artist', 'artist-row', temp)}
          ${rowSection('Songwriters', 'writer-rows', writers, '+ Add Songwriter', 'songwriter-row', temp)}
          ${rowSection('Contributors & Custom Instruments', 'contributor-rows', contributors, '+ Add Contributor', 'contributor-row', temp, 'Producer, Mix Engineer, Mastering Engineer, Vocalist, Session Musician, Arranger, Custom')}
          ${rowSection('Royalty Splits', 'split-rows', splits, '+ Add Split', 'split-row', temp, null, 'Splits must total 100%.')}
          <div class="pt-2"><button class="sw-btn sw-btn-danger !py-2 !px-3 text-xs" data-remove-track="${SW.attr(temp)}">Remove track</button></div>
        </div>
      </div>`;
  }

  function rowSection(title, cls, rows, addText, rowCls, temp, optionsHint, hint) {
    return `<div><div class="flex items-center justify-between gap-3 mb-2"><span class="sw-label !mb-0">${title}</span><button type="button" class="text-brand-400 hover:text-brand-300 text-xs font-bold" data-add-row="${cls}" data-temp="${SW.attr(temp)}" data-rowcls="${rowCls}">${addText}</button></div>
      ${hint ? `<p class="text-xs text-zinc-600 mb-2">${hint}</p>` : ''}
      <div class="${cls} space-y-2">${rows || `<div class="text-xs text-zinc-600 italic py-1">None added.</div>`}</div>
      ${optionsHint ? `<p class="text-[11px] text-zinc-700 mt-2">Roles: ${optionsHint}</p>` : ''}</div>`;
  }

  function selectOptions(list, current) {
    return list.map((o) => `<option ${o === current ? 'selected' : ''}>${SW.esc(o)}</option>`).join('');
  }

  function artistRow(i, a) {
    a = a || {};
    return `<div class="artist-row grid grid-cols-[1fr_140px_32px] gap-2 items-center"><input data-f="name" class="sw-input !py-2" placeholder="Artist name" value="${SW.attr(a.name)}"><select data-f="role" class="sw-input !py-2">${selectOptions(['Primary', 'Featured'], a.role || 'Primary')}</select><button type="button" class="text-zinc-600 hover:text-red-400 text-lg" data-remove-row>−</button></div>`;
  }
  function writerRow(i, a) {
    a = a || {};
    return `<div class="songwriter-row grid grid-cols-[1fr_140px_32px] gap-2 items-center"><input data-f="name" class="sw-input !py-2" placeholder="Legal full name" value="${SW.attr(a.name)}"><select data-f="role" class="sw-input !py-2">${selectOptions(['Lyrics', 'Music', 'Both'], a.role || 'Both')}</select><button type="button" class="text-zinc-600 hover:text-red-400 text-lg" data-remove-row>−</button></div>`;
  }
  function contributorRow(i, a) {
    a = a || {};
    const instruments = Array.isArray(a.instruments) ? a.instruments.join(', ') : (a.instruments || '');
    return `<div class="contributor-row grid grid-cols-1 sm:grid-cols-[1fr_160px_1fr_32px] gap-2 items-center">
      <input data-f="name" class="sw-input !py-2" placeholder="Full name" value="${SW.attr(a.name)}">
      <select data-f="role" class="sw-input !py-2">${selectOptions(['Producer', 'Mix Engineer', 'Mastering Engineer', 'Vocalist', 'Session Musician', 'Arranger', 'Custom'], a.role || 'Producer')}</select>
      <input data-f="instruments" class="sw-input !py-2" placeholder="e.g. 808 Bass, Violin, Synth Pad" value="${SW.attr(instruments)}">
      <button type="button" class="text-zinc-600 hover:text-red-400 text-lg" data-remove-row>−</button></div>`;
  }
  function splitRow(i, a) {
    a = a || {};
    return `<div class="split-row grid grid-cols-[1fr_110px_32px] gap-2 items-center"><input data-f="email" type="email" class="sw-input !py-2" placeholder="Collaborator email" value="${SW.attr(a.email)}"><input data-f="percentage" type="number" min="0" max="100" class="sw-input !py-2" placeholder="%" value="${SW.attr(a.percentage)}"><button type="button" class="text-zinc-600 hover:text-red-400 text-lg" data-remove-row>−</button></div>`;
  }

  function step2() {
    const tracks = d().tracks;
    return `
      ${SW.ui.section('Tracklist', `
        <div class="space-y-3" id="track-list">${tracks.length ? tracks.map(trackHtml).join('') : `<div class="text-center py-8 text-sm text-zinc-600">No tracks yet. Add at least one track before submitting.</div>`}</div>
        <button id="add-track" class="sw-btn sw-btn-primary mt-4">+ Add Track</button>
      `, 'Only one track card can be open at a time. Add unlimited tracks.')}`;
  }

  function bindStep2() {
    const host = document.getElementById('wiz-content');
    bindDropZones(host);
    host.querySelectorAll('[data-toggle]').forEach((b) => b.onclick = () => {
      collect(); w().openTrack = b.dataset.toggle; renderStep();
    });
    document.getElementById('add-track').onclick = () => {
      collect();
      d().tracks.push({ tempId: SW.uid('t'), title: '', isrc: '', explicit: 'not_explicit', hasVocals: false, artists: [], songwriters: [], contributors: [], splits: [] });
      w().openTrack = d().tracks[d().tracks.length - 1].tempId;
      renderStep();
    };
    host.querySelectorAll('[data-remove-track]').forEach((b) => b.onclick = async () => {
      const ok = await SW.ui.confirm('Remove this track from the release?', { danger: true, title: 'Remove track', confirmText: 'Remove' });
      if (!ok) return;
      collect();
      d().tracks = d().tracks.filter((t) => t.tempId !== b.dataset.removeTrack);
      w().openTrack = d().tracks[0] ? d().tracks[0].tempId : null;
      renderStep();
    });
    host.querySelectorAll('[data-add-row]').forEach((b) => b.onclick = () => {
      const container = b.closest('.sw-card').querySelector('.' + b.dataset.addRow);
      if (container.querySelector('.text-zinc-600.italic')) container.innerHTML = '';
      const html = { 'artist-row': artistRow, 'songwriter-row': writerRow, 'contributor-row': contributorRow, 'split-row': splitRow }[b.dataset.rowcls](0, {});
      container.insertAdjacentHTML('beforeend', html);
      bindRemoveRows(host);
    });
    bindRemoveRows(host);
  }

  function bindRemoveRows(host) {
    host.querySelectorAll('[data-remove-row]').forEach((b) => b.onclick = () => { b.closest('[class*="-row"]').remove(); });
  }

  /* ---------------- Step 3: Settings ---------------- */
  function step3() {
    const s = d().settings;
    let platforms = (s.platforms || []).slice();
    if (platforms.includes('All') || platforms.includes('All Platforms')) platforms = ['All'];
    if (!platforms.length) platforms = ['All'];
    const exact = s.releaseDateMode === 'exact';
    return `
      <div class="sw-card p-5 mb-5">
        <div class="grid sm:grid-cols-2 gap-5">
          <div>
            <span class="sw-label">Distribution Platforms</span>
            <div class="rounded-xl border border-line bg-black/30 p-3 flex flex-wrap gap-2" id="platform-box">
              ${PLATFORMS.map((p) => `<label class="sw-chip sw-chip-label"><input type="checkbox" class="set-platform" value="${SW.esc(p)}" ${platforms.includes(p) ? 'checked' : ''}> ${SW.esc(p)}</label>`).join('')}
            </div>
            <p class="text-xs text-zinc-600 mt-2">Soundwave distributes to Spotify, Apple Music and Amazon Music only.</p>
          </div>
          <div>
            <span class="sw-label">Countries</span>
            <div class="sw-input flex items-center justify-between cursor-default">All <span class="text-zinc-600">≡</span></div>
            <p class="text-xs text-zinc-600 mt-2">Releases are distributed worldwide.</p>
          </div>
        </div>
      </div>
      ${SW.ui.section('Release Date', `
        <div class="space-y-3">
          <label class="sw-radio-row !items-start"><input type="radio" name="reldate" value="asap" ${!exact ? 'checked' : ''} id="r-asap" class="mt-1">
            <span><span class="block text-sm font-semibold">As soon as possible</span><span class="block text-xs text-muted mt-1">Default setting: the release will be published on the selected platforms as it passes review.</span></span>
          </label>
          <label class="sw-radio-row !items-start"><input type="radio" name="reldate" value="exact" ${exact ? 'checked' : ''} id="r-exact" class="mt-1">
            <span><span class="block text-sm font-semibold">Exact Date</span><span class="block text-xs text-muted mt-1">Specify the exact release date and time.</span></span>
          </label>
        </div>
        <div id="reldate-box" class="grid sm:grid-cols-2 gap-4 mt-4 ${exact ? '' : 'hidden'}">
          ${SW.ui.field('Date', '<input id="s-date" type="date" class="sw-input" value="' + SW.attr(s.releaseDate) + '">')}
          ${SW.ui.field('Time', '<input id="s-time" type="time" class="sw-input" value="' + SW.attr(s.releaseTime) + '">')}
        </div>
      `, 'Choose when your release goes live.')}`;
  }

  function bindStep3() {
    document.getElementById('r-exact').onchange = () => document.getElementById('reldate-box').classList.remove('hidden');
    document.getElementById('r-asap').onchange = () => document.getElementById('reldate-box').classList.add('hidden');
    // "All" is exclusive with individual stores.
    document.querySelectorAll('.set-platform').forEach((box) => box.onchange = () => {
      const boxes = Array.from(document.querySelectorAll('.set-platform'));
      if (box.value === 'All' && box.checked) boxes.filter((b) => b.value !== 'All').forEach((b) => { b.checked = false; });
      else if (box.checked) { const all = boxes.find((b) => b.value === 'All'); if (all) all.checked = false; }
      if (!boxes.some((b) => b.checked)) { const all = boxes.find((b) => b.value === 'All'); if (all) all.checked = true; }
    });
  }

  /* ---------------- Step 4: Release Check ---------------- */
  function step4() {
    const c = d().check;
    const file = w().pendingFiles.artwork;
    const path = d().details.artworkPath;
    return `
      ${SW.ui.section('Cover Art Preview', `
        <div class="grid sm:grid-cols-[200px_1fr] gap-5 items-center">
          <div class="rounded-xl border border-line bg-black/40 grid place-items-center min-h-[160px] p-3">${artPreviewHtml()}</div>
          <div><p class="font-semibold">${SW.esc(d().details.artworkName || (path ? 'Uploaded cover art' : 'No cover art'))}</p><p class="text-sm text-muted mt-1">Confirm this is the final 3000 × 3000 px square artwork for your release.</p></div>
        </div>`)}
      ${SW.ui.section('AI Disclosure', `
        <span class="sw-label">Was AI used to generate the cover art or audio for this release?</span>
        <div class="grid sm:grid-cols-2 gap-3">
          ${SW.ui.radioRow('ai', 'no', 'No', c.aiUsed !== 'yes', 'id="ai-no"')}
          ${SW.ui.radioRow('ai', 'yes', 'Yes', c.aiUsed === 'yes', 'id="ai-yes"')}
        </div>`)}
      ${SW.ui.section('Rights Confirmation', `
        <label class="flex items-start gap-3 p-4 rounded-xl border border-line bg-black/30 cursor-pointer">
          <input type="checkbox" id="c-rights" class="mt-1 w-4 h-4" ${c.rightsConfirmed ? 'checked' : ''}>
          <span class="text-sm text-zinc-300 leading-relaxed">I confirm that I own 100% of the rights to this release and have cleared all samples, including third-party sounds and compositions.</span>
        </label>`, 'Required before submission.')}`;
  }
  function bindStep4() {}

  /* ---------------- Step 5: Overview ---------------- */
  function step5() {
    const d0 = d(); const det = d0.details || {}; const s = d0.settings || {}; const c = d0.check || {}; const tracks = d0.tracks || [];
    const info = (label, value) => `<div class="sw-card p-3"><p class="text-xs text-muted mb-0.5">${label}</p><p class="text-sm font-semibold break-words">${value || '—'}</p></div>`;
    const totalCredits = tracks.reduce((n, t) => n + (t.artists || []).length + (t.songwriters || []).length + (t.contributors || []).length, 0);
    return `
      <div class="grid md:grid-cols-[200px_1fr] gap-5">
        <div class="sw-card p-3 h-fit"><div class="rounded-lg overflow-hidden border border-line bg-black/40 min-h-[160px] grid place-items-center">${artPreviewHtml()}</div></div>
        <div class="grid sm:grid-cols-2 gap-3">
          ${info('Release Title', SW.esc(det.releaseTitle))}
          ${info('Language', SW.esc(det.titleLanguage))}
          ${info('Genre', SW.esc([det.primaryGenre, det.subGenre].filter((x) => x && x !== '—').join(' / ')))}
          ${info('Previously Released', det.previouslyReleased ? `Yes · ${SW.esc(det.originalReleaseDate || 'date TBD')} · UPC ${SW.esc(det.existingUpc || '—')}` : 'No')}
          ${info('Label', SW.esc(det.label))}
        </div>
      </div>
      <div class="mt-5">${SW.ui.section('Tracklist & Credits', `
        <div class="space-y-3">${tracks.length ? tracks.map((t, i) => `
          <div class="rounded-xl border border-line bg-black/25 p-4">
            <div class="flex flex-wrap items-center gap-2 mb-2"><span class="w-7 h-7 rounded bg-brand/15 text-brand-400 grid place-items-center text-xs font-extrabold">${i + 1}</span><span class="font-bold">${SW.esc(t.title || 'Untitled')}</span><span class="sw-chip">${SW.esc(t.explicit || 'not_explicit')}</span><span class="sw-chip">${t.hasVocals ? 'Vocals' : 'Instrumental'}</span>${t.audioPath || hasFile('audio_' + t.tempId) ? '<span class="sw-chip">♪ Audio</span>' : ''}${t.videoPath || hasFile('video_' + t.tempId) ? '<span class="sw-chip">▶ Video</span>' : ''}</div>
            <div class="grid sm:grid-cols-4 gap-2 text-xs text-muted">
              <div>Artists: <b class="text-zinc-200">${(t.artists || []).map((a) => SW.esc(a.name + ' (' + a.role + ')')).join(', ') || '—'}</b></div>
              <div>Songwriters: <b class="text-zinc-200">${(t.songwriters || []).map((a) => SW.esc(a.name)).join(', ') || '—'}</b></div>
              <div>Contributors: <b class="text-zinc-200">${(t.contributors || []).map((a) => SW.esc(a.name + ' · ' + a.role + ((a.instruments || []).length ? ' [' + a.instruments.join(', ') + ']' : ''))).join('; ') || '—'}</b></div>
              <div>Splits: <b class="text-zinc-200">${(t.splits || []).map((a) => SW.esc(a.email + ' ' + a.percentage + '%')).join(', ') || '—'}</b></div>
            </div>
          </div>`).join('') : '<p class="text-sm text-zinc-600">No tracks.</p>'}</div>
        <p class="text-xs text-zinc-600 mt-3">Total credit entries: ${totalCredits}</p>
      `)}</div>
      <div class="mt-5">${SW.ui.section('Settings & Release Check', `
        <div class="grid sm:grid-cols-2 gap-3">
          ${info('Platforms', SW.esc((s.platforms || []).join(', ')))}
          ${info('Countries', 'All (Worldwide)')}
          ${info('Release Date', s.releaseDateMode === 'exact' ? SW.esc((s.releaseDate || '') + ' ' + (s.releaseTime || '')) : 'As soon as possible')}
          ${info('AI Used', SW.esc(c.aiUsed || '—'))}
          ${info('Rights Confirmed', c.rightsConfirmed ? '✅ Yes' : '⚠ No')}
          ${info('ISRC / UPC', SW.esc(tracks.map((t) => t.isrc || 'auto').join(', ')) + (det.existingUpc ? ' / ' + SW.esc(det.existingUpc) : ''))}
        </div>`)}</div>`;
  }
  function bindStep5() {}

  /* ---------------- Drop zones ---------------- */
  function dropZone(field, exts, label, hint, currentName, isImage) {
    return `
      <div class="sw-drop ${currentName ? 'has-file' : ''}" data-field="${SW.attr(field)}" data-exts="${exts.join(',')}" data-image="${isImage ? '1' : '0'}">
        <input type="file" accept="${exts.join(',')}" class="hidden" data-input="${SW.attr(field)}">
        <div class="text-2xl text-zinc-600 mb-1">${isImage ? '▧' : '♪'}</div>
        <p class="text-sm font-semibold text-zinc-300">${label}</p>
        <p class="text-xs text-zinc-600 mt-1">${hint}</p>
        <div class="sw-fileinfo mt-3"></div>
      </div>`;
  }

  function bindDropZones(host) {
    host.querySelectorAll('.sw-drop').forEach((zone) => {
      const field = zone.dataset.field;
      const input = zone.querySelector('input[type="file"]');
      const exts = zone.dataset.exts.split(',');
      const info = zone.querySelector('.sw-fileinfo');
      const name = fileName(field);
      if (name) info.innerHTML = `<span class="sw-chip">✓ ${SW.esc(name)} <button type="button" class="text-red-400 ml-1" data-clear-file="${SW.attr(field)}">×</button></span>`;

      const showChip = (label) => {
        zone.classList.add('has-file');
        info.innerHTML = `<span class="sw-chip">✓ ${SW.esc(label)} <button type="button" class="text-red-400 ml-1" data-clear-file="${SW.attr(field)}">×</button></span>`;
        bindClearButtons(host);
      };

      const uploadDirect = async (file) => {
        const kind = field === 'artwork' ? 'artwork' : (field.startsWith('audio') ? 'audio' : 'video');
        showChip('Uploading ' + file.name + '…');
        const session = await SW.api.post('/api/uploads/session', {
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          album: d().details.releaseTitle || 'Untitled release',
          kind,
        });
        const res = await fetch(session.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        });
        if (!res.ok) throw new Error('Google Drive upload failed (' + res.status + ')');
        const saved = await res.json();
        w().driveFiles[field] = { id: saved.id, name: saved.name || file.name };
        showChip(saved.name || file.name);
        if (field === 'artwork') {
          const wrap = document.getElementById('art-preview-wrap');
          if (wrap) wrap.innerHTML = artPreviewHtml();
        }
      };

      const accept = async (file) => {
        const ext = '.' + (file.name.split('.').pop() || '').toLowerCase();
        if (!exts.includes(ext)) { SW.ui.toast(`Only ${exts.join(', ')} files are allowed.`, 'err'); return; }
        const set = async () => {
          try {
            if (direct()) await uploadDirect(file);
            else {
              w().pendingFiles[field] = file;
              showChip(file.name);
              if (field === 'artwork') {
                const wrap = document.getElementById('art-preview-wrap');
                if (wrap) wrap.innerHTML = `<img src="${URL.createObjectURL(file)}" class="sw-preview-img" alt="Preview">`;
              }
            }
          } catch (err) {
            zone.classList.remove('has-file');
            info.innerHTML = '';
            SW.ui.toast(err.message || 'Upload failed.', 'err');
          }
        };
        if (zone.dataset.image === '1') {
          const url = URL.createObjectURL(file);
          const img = new Image();
          img.onload = () => {
            if (img.width !== img.height) { SW.ui.toast(`Artwork must be square (1:1). This image is ${img.width}×${img.height}.`, 'err'); return; }
            set();
          };
          img.onerror = () => SW.ui.toast('Could not read that image.', 'err');
          img.src = url;
        } else set();
      };

      zone.onclick = (e) => { if (e.target.closest('[data-clear-file]')) return; input.click(); };
      input.onchange = () => { if (input.files[0]) accept(input.files[0]); input.value = ''; };
      zone.ondragover = (e) => { e.preventDefault(); zone.classList.add('dragover'); };
      zone.ondragleave = () => zone.classList.remove('dragover');
      zone.ondrop = (e) => { e.preventDefault(); zone.classList.remove('dragover'); if (e.dataTransfer.files[0]) accept(e.dataTransfer.files[0]); };
    });
    bindClearButtons(host);
  }

  function bindClearButtons(host) {
    host.querySelectorAll('[data-clear-file]').forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      delete w().pendingFiles[b.dataset.clearFile];
      delete w().driveFiles[b.dataset.clearFile];
      const zone = b.closest('.sw-drop');
      if (zone) {
        zone.classList.remove('has-file');
        const info = zone.querySelector('.sw-fileinfo'); if (info) info.innerHTML = '';
      }
      if (b.dataset.clearFile === 'artwork') {
        const wrap = document.getElementById('art-preview-wrap');
        if (wrap) wrap.innerHTML = artPreviewHtml();
      }
    });
  }

  /* ---------------- Collection ---------------- */
  function rowsFrom(container, cls, mapper) {
    if (!container) return [];
    return Array.from(container.querySelectorAll('.' + cls)).map((row) => {
      const get = (f) => { const el = row.querySelector(`[data-f="${f}"]`); return el ? el.value.trim() : ''; };
      return mapper(get);
    });
  }

  function collect() {
    if (!w()) return;
    const step = w().activeStep;
    try {
      if (step === 1) {
        const det = d().details;
        det.releaseTitle = val('#d-title');
        det.titleLanguage = val('#d-lang');
        det.primaryGenre = val('#d-genre');
        det.subGenre = val('#d-subgenre');
        det.previouslyReleased = !!document.querySelector('input[name="prev"]:checked') && document.querySelector('input[name="prev"]:checked').value === 'yes';
        det.originalReleaseDate = val('#d-origdate');
        det.existingUpc = val('#d-upc');
        det.label = val('#d-label') || 'Soundwave';
      } else if (step === 2) {
        const tracks = d().tracks;
        document.querySelectorAll('.sw-track').forEach((card, index) => {
          const temp = card.dataset.temp;
          const t = tracks.find((x) => x.tempId === temp) || { tempId: temp };
          t.title = card.querySelector('.tk-title') ? card.querySelector('.tk-title').value.trim() : '';
          t.isrc = card.querySelector('.tk-isrc') ? card.querySelector('.tk-isrc').value.trim() : '';
          const exp = card.querySelector(`input[name="exp_${CSS.escape(temp)}"]:checked`);
          t.explicit = exp ? exp.value : 'not_explicit';
          const voc = card.querySelector(`input[name="voc_${CSS.escape(temp)}"]:checked`);
          t.hasVocals = voc ? voc.value === 'yes' : false;
          t.artists = rowsFrom(card, 'artist-row', (g) => ({ name: g('name'), role: g('role') })).filter((x) => x.name);
          t.songwriters = rowsFrom(card, 'songwriter-row', (g) => ({ name: g('name'), role: g('role') })).filter((x) => x.name);
          t.contributors = rowsFrom(card, 'contributor-row', (g) => ({ name: g('name'), role: g('role'), instruments: g('instruments').split(',').map((s) => s.trim()).filter(Boolean) })).filter((x) => x.name);
          t.splits = rowsFrom(card, 'split-row', (g) => ({ email: g('email'), percentage: Number(g('percentage')) || 0 })).filter((x) => x.email || x.percentage);
          tracks[index] = t;
        });
      } else if (step === 3) {
        const s = d().settings;
        const chosen = Array.from(document.querySelectorAll('.set-platform:checked')).map((x) => x.value);
        s.platforms = chosen.includes('All') ? ['All'] : chosen;
        if (!s.platforms.length) s.platforms = ['All'];
        s.countries = 'All';
        s.releaseDateMode = document.querySelector('input[name="reldate"]:checked') ? document.querySelector('input[name="reldate"]:checked').value : 'asap';
        s.releaseDate = val('#s-date'); s.releaseTime = val('#s-time');
      } else if (step === 4) {
        const c = d().check;
        const ai = document.querySelector('input[name="ai"]:checked');
        c.aiUsed = ai ? ai.value : '';
        c.rightsConfirmed = !!(document.getElementById('c-rights') && document.getElementById('c-rights').checked);
      }
    } catch (err) { console.warn('collect', err); }
  }

  function val(sel) { const e = document.querySelector(sel); return e ? e.value.trim() : ''; }

  function validate(submit) {
    if (!submit) return null;
    if (!d().details.releaseTitle) return 'Release Title is required.';
    if (!d().tracks.length) return 'Add at least one track before submitting.';
    for (let i = 0; i < d().tracks.length; i++) {
      const t = d().tracks[i];
      if (!t.title) return `Track ${i + 1} needs a title.`;
      const hasAudio = hasFile('audio_' + t.tempId) || t.audioPath;
      if (!hasAudio) return `Track ${i + 1} needs a WAV or FLAC master audio file.`;
      if ((t.splits || []).length) {
        const sum = t.splits.reduce((n, s) => n + (Number(s.percentage) || 0), 0);
        if (Math.abs(sum - 100) > 0.01) return `Royalty splits for track ${i + 1} total ${sum}% — they must equal 100%.`;
      }
    }
    const art = hasFile('artwork') || d().details.artworkPath;
    if (!art) return 'Upload square cover art before submitting.';
    if (!d().check.rightsConfirmed) return 'Confirm that you own 100% of the rights.';
    if (!d().check.aiUsed) return 'Answer the AI disclosure question.';
    return null;
  }

  async function save(submit) {
    collect();
    const err = validate(submit);
    if (err) { SW.ui.toast(err, 'err'); if (submit) return; }
    const fd = new FormData();
    fd.append('data', JSON.stringify(d()));
    fd.append('submit', submit ? 'true' : 'false');
    fd.append('driveFiles', JSON.stringify(w().driveFiles || {}));
    Object.keys(w().pendingFiles).forEach((k) => { const f = w().pendingFiles[k]; if (f) fd.append(k, f, f.name); });
    const btn = document.getElementById(submit ? 'wiz-submit' : 'wiz-save');
    if (btn) { btn.disabled = true; }
    try {
      const res = w().id
        ? await SW.api.form(`/api/releases/${w().id}/save`, fd)
        : await SW.api.form('/api/releases', fd);
      w().id = res.release.id;
      w().data = res.release.data || d();
      w().pendingFiles = {};
      w().driveFiles = {};
      SW.ui.toast(submit ? 'Release submitted to the Soundwave admin queue.' : 'Draft saved.', 'ok');
      if (submit) { await close(); return; }
      render();
    } catch (e) { SW.ui.toast(e.message, 'err'); }
    finally { if (btn) btn.disabled = false; }
  }

  async function close() {
    SW.set({ wizard: null });
    SW.app.show('dashboard');
    await SW.views.dashboard.load();
    SW.views.dashboard.render();
  }

  return { open, close };
})();
