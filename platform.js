/* =====================================================================
   OYUN SALONU — ORTAK YARDIMCILAR (tüm oyunlar kullanır)
   - Firebase'e anonim giriş
   - Oyuna girenlerin IP/konum kaydı (yalnızca yönetici görebilir)
   ===================================================================== */
const Platform = {
  configOk() {
    return typeof firebaseConfig !== 'undefined' && !!firebaseConfig.databaseURL &&
      !String(firebaseConfig.apiKey || '').startsWith('BURAYA') && typeof firebase !== 'undefined';
  },
  /* Varsayılan Firebase uygulamasında anonim oturum açar; uid döner */
  signIn() {
    if (this._auth) return this._auth;
    this._auth = new Promise((res, rej) => {
      const a = firebase.auth();
      const off = a.onAuthStateChanged(u => {
        if (u) { if (typeof off === 'function') off(); res(u.uid); }
        else a.signInAnonymously().catch(e => { this._auth = null; rej(e); });
      });
    });
    return this._auth;
  },
  async ipInfo() {
    try { const c = JSON.parse(sessionStorage.getItem('oyun_ip') || 'null'); if (c) return c; } catch (e) { }
    let info = { ip: 'bilinmiyor', city: '', country: '', org: '' };
    try {
      const r = await fetch('https://ipapi.co/json/');
      if (r.ok) { const j = await r.json(); if (j.ip) info = { ip: j.ip, city: j.city || '', country: j.country_name || '', org: j.org || '' }; }
    } catch (e) { }
    if (info.ip === 'bilinmiyor') {
      try { const j = await (await fetch('https://api.ipify.org?format=json')).json(); if (j.ip) info.ip = j.ip; } catch (e) { }
    }
    try { if (info.ip !== 'bilinmiyor') sessionStorage.setItem('oyun_ip', JSON.stringify(info)); } catch (e) { }
    return info;
  },
  device() {
    const u = navigator.userAgent;
    const os = /Android/i.test(u) ? 'Android' : /iPhone|iPad|iPod/i.test(u) ? 'iOS' : /Windows/i.test(u) ? 'Windows' : /Mac OS/i.test(u) ? 'Mac' : /Linux/i.test(u) ? 'Linux' : 'Diğer';
    const br = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /SamsungBrowser/.test(u) ? 'Samsung' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Tarayıcı';
    return os + ' · ' + br;
  },
  /* game: 'pisti' | 'king' | 'pisyedili'
     pid : oyunun kendi oyuncu kimliği (yönetici panelinde eşleştirmek için)
     role: 'kurucu' / 'oyuncu' verilirse giriş geçmişine de yazılır */
  /* ---------- Çevrimiçi durumu: kim hangi oyunda ----------
     Her sekme online/<uid>_<sekme> altına kendi durumunu yazar; sekme kapanınca silinir. */
  _tab: Math.random().toString(36).slice(2, 8),
  _pres: { game: 'menu', status: '', room: '' },
  name() {
    try { return localStorage.getItem('oyun_name') || localStorage.getItem('pisti_name') || localStorage.getItem('py_name') || localStorage.getItem('king_name') || 'Misafir'; }
    catch (e) { return 'Misafir'; }
  },
  setName(n) {
    n = String(n || '').trim().slice(0, 16); if (!n) return;
    try { localStorage.setItem('oyun_name', n); } catch (e) { }
    this._last = null; this._write();
  },
  /* game: 'menu' | 'pisti' | 'king' | 'pisyedili' | 'solitaire' */
  presence(game, status, room) {
    if (!this.configOk()) return;
    this._pres = { game, status: status || '', room: room ? String(room) : '' };
    const k = JSON.stringify(this._pres); if (k === this._last) return; this._last = k;
    this._startPresence();
  },
  async _startPresence() {
    try {
      if (!this._ref) {
        if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(firebaseConfig);
        this._uid = await this.signIn();
        if (this._ref) { this._write(); return; }
        const db = firebase.database();
        this._ref = db.ref('online/' + this._uid + '_' + this._tab);
        db.ref('.info/connected').on('value', s => { if (s.val() && this._ref) { this._ref.onDisconnect().remove(); this._write(); } });
        this._beat = setInterval(() => this._write(), 60000);    // canlılık sinyali
        addEventListener('pagehide', () => { try { this._ref.remove(); } catch (e) { } });
      }
      this._write();
    } catch (e) { console.warn('Çevrimiçi durumu yazılamadı:', e && e.message); }
  },
  _write() {
    if (!this._ref || this._denied) return;
    this._ref.set({ uid: this._uid, name: this.name().slice(0, 16), ...this._pres, t: firebase.database.ServerValue.TIMESTAMP })
      .catch(e => {
        // Veritabanı kuralları "online" bölümünü içermiyorsa tekrar tekrar denemeyi bırak
        if (String(e && (e.code || e.message)).toLowerCase().includes('permission')) {
          this._denied = true; clearInterval(this._beat);
          console.info('Oyun Salonu: çevrimiçi durumu yazılamadı. Firebase konsolunda Realtime Database > Rules bölümüne güncel database.rules.json içeriğini yapıştırıp Publish edin.');
        }
      });
  },

  async recordIp(game, room, name, pid, role) {
    this.setName(name);
    try {
      const uid = await this.signIn();
      const info = await this.ipInfo();
      const db = firebase.database();
      const rec = { uid, pid: pid || uid, game, room: String(room), name: name || '?', ...info,
        device: this.device(), t: firebase.database.ServerValue.TIMESTAMP };
      const jobs = [db.ref(`ips/${game}/${room}/${uid}`).set(rec)];
      if (role) jobs.push(db.ref('giris').push({ ...rec, role }));
      await Promise.all(jobs);
    } catch (e) { console.warn('IP kaydı yapılamadı:', e && e.message); }
  }
};
