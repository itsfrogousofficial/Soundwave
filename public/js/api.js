/* Soundwave — API wrapper */
SW.api = (function () {
  async function request(url, options) {
    const opts = Object.assign({ credentials: 'same-origin' }, options || {});
    if (opts.body && !(opts.body instanceof FormData) && typeof opts.body !== 'string') {
      opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
      opts.body = JSON.stringify(opts.body);
    }
    let res;
    try { res = await fetch(url, opts); }
    catch (_) { throw new Error('Cannot reach the Soundwave server. Is it running?'); }
    let payload = null;
    try { payload = await res.json(); } catch { /* empty response */ }
    if (!res.ok) {
      const err = new Error((payload && payload.error) || `Request failed (${res.status})`);
      err.status = res.status; err.payload = payload;
      throw err;
    }
    return payload;
  }

  return {
    request,
    get: (url) => request(url, { method: 'GET' }),
    post: (url, body) => request(url, { method: 'POST', body }),
    del: (url) => request(url, { method: 'DELETE' }),
    form: (url, formData) => request(url, { method: 'POST', body: formData }),
  };
})();
