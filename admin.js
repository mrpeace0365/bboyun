/* =====================================================================
   OYUN SALONU — YÖNETİCİ PANELİ (ana menüde 🛡️ düğmesi)
   Tüm oyunların masalarını ve giriş kayıtlarını (IP, konum, cihaz) gösterir.
   Oyun kimliğini bozmamak için ayrı bir Firebase oturumu kullanır.
   ===================================================================== */
(function () {
  const GAMES = { pisti: 'Pişti', okey: 'Okey', king: 'King', pisyedili: 'Pis Yedili' };
  const PATHS = { pisti: 'pisti', okey: 'okey', king: 'king/rooms', pisyedili: 'pisyedili/rooms' };
  const PHASE = { lobby: 'Lobide', playing: 'Oyunda', handover: 'El arası', gameover: 'Bitti' };
  let app = null, adb = null, refs = [], tab = 'rooms', gameFilter = 'all', activeOnly = false, timer = null;
  const AD = { rooms: { pisti: null, okey: null, king: null, pisyedili: null }, ips: {}, log: {}, err: '', email: null };

  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = m => (window.toast ? window.toast(m) : alert(m));
  let ck = null, ckT = 0;
  const twice = (k, msg) => { if (ck === k && Date.now() - ckT < 3000) { ck = null; return true; } ck = k; ckT = Date.now(); toast(msg); return false; };

  function getApp() {
    if (!app) {
      app = firebase.initializeApp(firebaseConfig, 'yonetici');
      adb = app.database();
      if (window.EMU) { adb.useEmulator('127.0.0.1', 9000); app.auth().useEmulator('http://127.0.0.1:9099'); }
    }
    return app;
  }
  function open() {
    if (!Platform.configOk()) return toast('Firebase ayarları eksik (config.js).');
    const a = getApp();
    let wrap = $('#adminWrap'); if (!wrap) { wrap = document.createElement('div'); wrap.id = 'adminWrap'; document.body.appendChild(wrap); }
    wrap.innerHTML = `<div class="overlay" id="adminOv"><div class="modal admin" id="adminBox"><div class="muted">Yükleniyor…</div></div></div>`;
    $('#adminOv').onclick = e => { if (e.target.id === 'adminOv') close(); };
    const off = a.auth().onAuthStateChanged(u => { if (typeof off === 'function') off(); (u && u.email) ? start(u) : login(); });
  }
  function login(msg) {
    $('#adminBox').innerHTML = `<div class="adminhead"><h2>🛡️ Yönetici girişi</h2><button class="ghost small" data-a="close">✕</button></div>
      <div class="login">
        <input id="adEmail" type="email" placeholder="E-posta" value="${esc(ADMIN_EMAIL)}" autocomplete="username">
        <input id="adPass" type="password" placeholder="Şifre" autocomplete="current-password">
        <button id="adGo">Giriş yap</button>
        ${msg ? `<div class="warnbar">${esc(msg)}</div>` : ''}
      </div>`;
    bind();
    const go = async () => {
      $('#adGo').disabled = true;
      try { const c = await app.auth().signInWithEmailAndPassword($('#adEmail').value.trim(), $('#adPass').value); start(c.user); }
      catch (e) {
        const c = e.code || '';
        login(/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c) ? 'E-posta veya şifre hatalı.' :
          /operation-not-allowed/.test(c) ? 'Firebase konsolunda Email/Password girişi kapalı.' :
          /too-many-requests/.test(c) ? 'Çok fazla deneme yapıldı, biraz sonra tekrar dene.' : 'Giriş yapılamadı: ' + e.message);
      }
    };
    $('#adGo').onclick = go; $('#adPass').onkeydown = e => { if (e.key === 'Enter') go(); }; $('#adPass').focus();
  }
  function start(u) {
    if (u.email !== ADMIN_EMAIL) { app.auth().signOut(); login('Bu hesabın yönetici yetkisi yok.'); return; }
    AD.email = u.email; AD.err = '';
    const on = (ref, fn) => { ref.on('value', fn, e => { AD.err = 'Veri okunamadı: ' + e.message + ' (veritabanı kurallarını güncelledin mi?)'; render(); }); refs.push(ref); };
    for (const g in PATHS) on(adb.ref(PATHS[g]), s => { AD.rooms[g] = s.val() || {}; render(); });
    on(adb.ref('ips'), s => { AD.ips = s.val() || {}; render(); });
    on(adb.ref('giris').orderByChild('t').limitToLast(300), s => { AD.log = s.val() || {}; render(); });
    timer = setInterval(render, 30000);
    render();
  }
  function close() { refs.forEach(r => r.off()); refs = []; clearInterval(timer); AD.rooms = { pisti: null, okey: null, king: null, pisyedili: null }; AD.email = null; const w = $('#adminWrap'); if (w) w.innerHTML = ''; }
  function logout() { app.auth().signOut(); close(); toast('Yönetici oturumu kapatıldı.'); }
  const ago = t => { if (!t) return '-'; const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'az önce' : m < 60 ? m + ' dk önce' : m < 1440 ? Math.floor(m / 60) + ' sa önce' : Math.floor(m / 1440) + ' gün önce'; };
  const fmtT = t => { if (!t) return '-'; const d = new Date(t), z = n => String(n).padStart(2, '0'); return `${z(d.getDate())}.${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}`; };

  /* Her oyunun veri yapısını ortak biçime çevir */
  function info(game, code, r) {
    const ips = (AD.ips[game] || {})[code] || {};
    const byPid = {}; Object.values(ips).forEach(x => { if (x && x.pid) byPid[x.pid] = x; });
    let o = { game, code, players: [], phase: 'lobby', extra: '', created: 0, active: false, known: true };
    if (game === 'pisti' || game === 'okey') {
      const pub = r.public || {}, lob = r.lobby || {}, meta = r.meta || {};
      o.created = meta.createdAt || 0; o.phase = pub.phase || 'lobby';
      o.players = pub.players ? pub.players.map(p => ({ ...p })) :
        Object.entries(lob).filter(([, v]) => v && v.name).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0)).map(([uid, v]) => ({ uid, name: v.name }));
      o.players.forEach(p => { p.id = p.uid; p.online = !p.bot && !!(lob[p.uid] && lob[p.uid].online); p.host = p.uid === meta.hostUid; });
      o.extra = o.phase === 'lobby' ? `${o.players.length}/${pub.seats || 4} kişi` : game === 'okey' ? `${pub.handNo || 1}. el · başlangıç ${pub.startPts || '?'}` : `${pub.handNo || 1}. el · hedef ${pub.target || '?'}`;
      o.active = o.players.some(p => p.online);
    } else if (game === 'king') {
      o.created = r.created || 0;
      let st = null; try { st = r.state ? JSON.parse(r.state) : null; } catch (e) { }
      if (st) {
        o.phase = st.phase === 'over' ? 'gameover' : st.phase === 'handEnd' ? 'handover' : 'playing';
        o.players = st.players.map((p, i) => ({ id: p.id, name: p.name, bot: p.bot, total: st.scores[i] }));
        o.extra = `${st.no + 1}/20. el`;
      } else {
        o.players = [0, 1, 2, 3].map(i => r.players && r.players['s' + i]).filter(Boolean).map(p => ({ id: p.id, name: p.name }));
        o.extra = `${o.players.length}/4 kişi`;
      }
      o.players.forEach(p => { p.host = p.id === r.host; p.online = null; });
      o.known = false;   // King'de çevrimiçi bilgisi tutulmuyor
      o.active = Date.now() - o.created < 3 * 3600 * 1000;
    } else {
      o.created = r.created || 0;
      const ph = { lobby: 'lobby', playing: 'playing', roundEnd: 'handover', gameOver: 'gameover' };
      o.phase = ph[r.status] || 'lobby';
      const P = r.players || {};
      o.players = (r.seats || []).map(id => ({ id, name: (P[id] || {}).name || '?', bot: !!(P[id] || {}).bot, total: (P[id] || {}).score || 0,
        online: !(P[id] || {}).bot && (P[id] || {}).online !== false, host: id === r.host }));
      o.extra = o.phase === 'lobby' ? `${o.players.length}/6 kişi` : `${r.round || 1}/${(r.settings || {}).rounds || 4}. el`;
      o.active = o.players.some(p => p.online);
    }
    o.players.forEach(p => { p.ip = byPid[p.id] || ips[p.id] || null; });
    return o;
  }
  function allRooms() {
    const out = [];
    for (const g in PATHS) for (const [c, r] of Object.entries(AD.rooms[g] || {})) if (r && typeof r === 'object') out.push(info(g, c, r));
    return out.sort((a, b) => (b.active - a.active) || (b.created - a.created));
  }
  function render() {
    const box = $('#adminBox'); if (!box || !AD.email) return;
    const rooms = allRooms();
    const loading = Object.values(AD.rooms).some(v => v === null) && !AD.err;
    const activeN = rooms.filter(r => r.active).length, playingN = rooms.filter(r => r.active && r.phase !== 'lobby').length;
    const logs = Object.values(AD.log || {}).sort((a, b) => (b.t || 0) - (a.t || 0));
    let body;
    if (loading) body = '<div class="muted">Yükleniyor…</div>';
    else if (tab === 'rooms') {
      let list = gameFilter === 'all' ? rooms : rooms.filter(r => r.game === gameFilter);
      if (activeOnly) list = list.filter(r => r.active);
      const chips = ['all', ...Object.keys(GAMES)].map(g => {
        const n = g === 'all' ? rooms.length : rooms.filter(r => r.game === g).length;
        return `<button class="${gameFilter === g ? 'on' : ''}" data-g="${g}">${g === 'all' ? 'Tümü' : GAMES[g]} (${n})</button>`;
      }).join('');
      body = `<div class="tabs">${chips}</div>
        <div class="row" style="justify-content:space-between;margin-bottom:10px">
          <label class="muted"><input type="checkbox" style="width:auto" id="adActive" ${activeOnly ? 'checked' : ''}> Sadece aktif masalar</label>
          <button class="ghost small" data-a="cleanup">🧹 Eski odaları temizle</button></div>` +
        (list.length ? list.map(r => {
          const rows = r.players.map(p => `<tr><td>${r.known ? `<span class="dot ${p.online || p.bot ? '' : 'off'}" style="display:inline-block"></span> ` : ''}${esc(p.name)}
              ${p.host ? ' <span class="badge">Kurucu</span>' : ''}${p.bot ? ' <span class="badge">Bot</span>' : ''}</td>
            <td>${r.phase === 'lobby' ? '-' : (p.total ?? 0)}</td>
            <td class="ipc">${p.bot ? '-' : esc(p.ip?.ip || '—')}</td>
            <td>${p.ip ? esc([p.ip.city, p.ip.country].filter(Boolean).join(', ') || '-') : '-'}</td>
            <td>${p.ip ? esc(p.ip.device || '-') : '-'}</td>
            <td class="muted">${p.ip ? esc(p.ip.org || '') : ''}</td></tr>`).join('');
          const st = r.known ? (r.active ? '🟢 aktif' : '⚪ kimse bağlı değil') : '⚪ bağlantı bilgisi yok';
          return `<div class="aroom"><div class="top2"><span class="gname">${GAMES[r.game]}</span><span class="code">${esc(r.code)}</span>
            <span class="ph ${r.phase}">${PHASE[r.phase] || r.phase}</span><span class="muted" style="font-size:13px">${esc(r.extra)}</span>
            <span class="muted" style="font-size:12px;flex:1;text-align:right">${st} · kuruldu ${ago(r.created)}</span>
            <button class="small danger" data-del="${r.game}|${esc(r.code)}">Sil</button></div>
            <div class="tblwrap"><table><tr><th>Oyuncu</th><th>Puan</th><th>IP</th><th>Konum</th><th>Cihaz</th><th>İnternet sağlayıcı</th></tr>${rows}</table></div></div>`;
        }).join('') : '<div class="muted">Hiç masa yok.</div>');
    } else {
      body = `<div class="row" style="justify-content:space-between;margin-bottom:10px"><span class="muted">Son ${logs.length} giriş</span>
        <button class="ghost small" data-a="clearlog">Kayıtları temizle</button></div>` +
        (logs.length ? `<div class="tblwrap"><table><tr><th>Zaman</th><th>Oyun</th><th>Oyuncu</th><th>Rol</th><th>Oda</th><th>IP</th><th>Konum</th><th>Cihaz</th></tr>
          ${logs.map(l => `<tr><td>${fmtT(l.t)}</td><td>${esc(GAMES[l.game] || l.game || '')}</td><td>${esc(l.name || '')}</td><td>${l.role === 'kurucu' ? 'Kurucu' : 'Oyuncu'}</td>
            <td class="ipc">${esc(l.room || '')}</td><td class="ipc">${esc(l.ip || '')}</td>
            <td>${esc([l.city, l.country].filter(Boolean).join(', ') || '-')}</td><td>${esc(l.device || '')}</td></tr>`).join('')}</table></div>`
          : '<div class="muted">Henüz giriş kaydı yok.</div>');
    }
    box.innerHTML = `<div class="adminhead"><h2>🛡️ Yönetici</h2><button class="ghost small" data-a="close">✕</button></div>
      ${AD.err ? `<div class="warnbar">${esc(AD.err)}</div>` : ''}
      <div class="muted" style="margin-bottom:10px">${activeN} aktif masa · ${playingN} masada oyun sürüyor</div>
      <div class="tabs"><button class="${tab === 'rooms' ? 'on' : ''}" data-t="rooms">Masalar (${rooms.length})</button>
        <button class="${tab === 'log' ? 'on' : ''}" data-t="log">Girişler (${logs.length})</button></div>
      ${body}
      <div class="row" style="justify-content:space-between;margin-top:12px"><span class="muted" style="font-size:12px">${esc(AD.email)}</span>
        <button class="ghost small" data-a="logout">Çıkış yap</button></div>`;
    bind();
  }
  function bind() {
    const box = $('#adminBox'); if (!box) return;
    box.querySelectorAll('[data-a]').forEach(b => b.onclick = () => ({ close, logout, cleanup, clearlog })[b.dataset.a]());
    box.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });
    box.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { gameFilter = b.dataset.g; render(); });
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const [g, c] = b.dataset.del.split('|'); del(g, c); });
    const ac = $('#adActive'); if (ac) ac.onchange = () => { activeOnly = ac.checked; render(); };
  }
  function del(g, code) {
    if (!twice('del' + g + code, `${GAMES[g]} ${code} masasını silmek için tekrar bas.`)) return;
    adb.ref().update({ [PATHS[g] + '/' + code]: null, ['ips/' + g + '/' + code]: null })
      .then(() => toast(`${GAMES[g]} ${code} silindi.`)).catch(e => toast('Silinemedi: ' + e.message));
  }
  function cleanup() {
    const old = allRooms().filter(r => !(r.known && r.active) && Date.now() - (r.created || 0) > 6 * 3600 * 1000);
    if (!old.length) return toast('Temizlenecek eski oda yok (6 saatten eski ve kimsenin bağlı olmadığı odalar silinir).');
    if (!twice('cleanup', `${old.length} eski oda silinecek. Onaylamak için tekrar bas.`)) return;
    const u = {}; old.forEach(r => { u[PATHS[r.game] + '/' + r.code] = null; u['ips/' + r.game + '/' + r.code] = null; });
    adb.ref().update(u).then(() => toast(old.length + ' oda silindi.')).catch(e => toast('Silinemedi: ' + e.message));
  }
  function clearlog() {
    if (!twice('clearlog', 'Tüm giriş kayıtlarını silmek için tekrar bas.')) return;
    adb.ref('giris').remove().then(() => toast('Kayıtlar silindi.')).catch(e => toast(e.message));
  }
  window.AdminPanel = { open, close };
})();
