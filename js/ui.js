/* ZEITGARTEN – Oberfläche */
'use strict';

(function () {
  const G = ZG.Game;
  const $ = id => document.getElementById(id);
  const N = ZG.GRID;
  const SAVE_KEY = 'zeitgarten_save_v1';
  const THEME_KEY = 'zeitgarten_theme';
  const TICK = 0.1;

  let paused = false, modalOpen = false;
  let hoverTile = -1, hoverSeed = -1;
  let activeTab = 'seeds';
  const tabSig = {};
  const tileEls = [];
  let idleTauntT = 120;

  const fmt = n => {
    n = Math.floor(n);
    if (n >= 1e6) return (n / 1e6).toFixed(2).replace('.', ',') + ' Mio';
    if (n >= 1e4) return (n / 1e3).toFixed(1).replace('.', ',') + 'k';
    return String(n);
  };
  const pct = v => Math.round(v * 100) + ' %';
  const roman = n => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] || String(n);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pickR = a => a[Math.floor(Math.random() * a.length)];

  // ───────────── Theme ─────────────
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    $('themeBtn').textContent = t === 'light' ? '☾' : '☀';
    try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* egal */ }
  }
  function initTheme() {
    let t = null;
    try { t = localStorage.getItem(THEME_KEY); } catch (e) { /* egal */ }
    if (!t) t = (window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    applyTheme(t);
  }

  // ───────────── Speichern ─────────────
  function save() {
    if (!G.s) return;
    try { localStorage.setItem(SAVE_KEY, G.serialize()); } catch (e) { /* egal */ }
  }
  function load() {
    try {
      const str = localStorage.getItem(SAVE_KEY);
      if (str) { G.deserialize(str); return true; }
    } catch (e) { console.warn('Spielstand konnte nicht geladen werden', e); }
    return false;
  }

  // ───────────── Raster aufbauen ─────────────
  function buildGrid() {
    const grid = $('grid');
    grid.innerHTML = '';
    for (let i = 0; i < N * N; i++) {
      const el = document.createElement('div');
      el.className = 'tile';
      el.dataset.i = i;
      el.innerHTML =
        '<span class="em"></span><span class="badge"></span><span class="lock"></span>' +
        '<div class="bar water"><i></i></div><div class="bar grow"><i></i></div>' +
        '<div class="ev hidden"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="100 100"/></svg><span class="ev-em"></span><span class="ev-c"></span></div>';
      grid.appendChild(el);
      tileEls[i] = {
        el, em: el.querySelector('.em'), badge: el.querySelector('.badge'), lock: el.querySelector('.lock'),
        water: el.querySelector('.bar.water'), wi: el.querySelector('.bar.water i'),
        grow: el.querySelector('.bar.grow'), gi: el.querySelector('.bar.grow i'),
        ev: el.querySelector('.ev'), evEm: el.querySelector('.ev-em'), evC: el.querySelector('.ev-c'), evCirc: el.querySelector('.ev circle'),
        cache: {},
      };
    }
  }

  function setText(el, key, cache, v) { if (cache[key] !== v) { cache[key] = v; el.textContent = v; } }
  function setCls(el, key, cache, v) { if (cache[key] !== v) { cache[key] = v; el.className = v; } }
  function setW(el, key, cache, v) { v = Math.round(v); if (cache[key] !== v) { cache[key] = v; el.style.width = v + '%'; } }
  function setHidden(el, key, cache, h) { if (cache[key] !== h) { cache[key] = h; el.classList.toggle('hidden', h); } }

  function renderTiles() {
    const s = G.s;
    const sel = G.selected !== null;
    for (let i = 0; i < N * N; i++) {
      const t = s.tiles[i], v = tileEls[i], c = v.cache, p = t.p;
      let cls = 'tile';
      let em = '', badge = '', lock = '';
      let showWater = false, showGrow = false, wv = 0, gv = 0, waterCls = 'bar water';
      if (!t.u) {
        cls += ' locked';
        if (G.canUnlock(i)) { cls += ' buyable'; lock = '＋\n' + fmt(G.unlockCost()) + ' ◆'; }
      } else if (!p) {
        if (sel) cls += ' target';
      } else {
        cls += ' has-plant';
        const P = ZG.PLANTS[p.id];
        em = P.emoji;
        if (P.kind === 'building') {
          if (p.id === 'fire' || p.id === 'generator') {
            showWater = true; wv = p.fuel; waterCls = 'bar water fuel';
            if (p.fuel <= 0) cls += ' off';
          } else if (p.id === 'well') {
            showWater = true; wv = (1 - p.cd / 6) * 100;
          } else if (P.power) {
            if (!p.powered) { cls += ' off'; badge = '⚡✖'; } else badge = '⚡';
          }
          if (G.isBroken(i)) cls += ' off';
        } else if (p.dead) {
          cls += ' dead';
        } else {
          showWater = true; showGrow = true; wv = p.w; gv = p.g * 100;
          if (p.ripe) { cls += ' ripe'; if (p.spoil < 4) cls += ' spoiling'; }
          else if (p.g < 0.34) cls += ' sprout';
          else cls += ' growing';
          if (p.w <= 0) cls += ' wilting';
          else if (p.w < 25) cls += ' dry';
          const m = G.mods[i];
          if (m && m.warm) cls += ' warm';
        }
      }
      setCls(v.el, 'cls', c, cls);
      setText(v.em, 'em', c, em);
      setText(v.badge, 'badge', c, badge);
      setText(v.lock, 'lock', c, lock);
      if (!showWater) waterCls += ' hidden';
      if (c.wcls !== waterCls) { c.wcls = waterCls; v.water.className = waterCls; }
      setHidden(v.grow, 'gh', c, !showGrow);
      if (showWater) setW(v.wi, 'wv', c, wv);
      if (showGrow) setW(v.gi, 'gv', c, gv);
      // Ereignis
      const ev = t.ev;
      setHidden(v.ev, 'evh', c, !ev);
      if (ev) {
        const E = ZG.EVENTS[ev.type];
        setText(v.evEm, 'evem', c, E.emoji);
        setText(v.evC, 'evc', c, ev.cmax > 1 ? '×' + ev.c : '');
        const good = !!E.good;
        if (c.evgood !== good) { c.evgood = good; v.ev.classList.toggle('good', good); }
        const frac = isFinite(ev.t) ? Math.max(0, ev.t / ev.max) : 1;
        const d = Math.round(frac * 100);
        if (c.evd !== d) { c.evd = d; v.evCirc.setAttribute('stroke-dasharray', d + ' 100'); }
      }
    }
  }

  // ───────────── Kopfzeile & Mechanik ─────────────
  function renderHeader() {
    const s = G.s, E = G.E;
    $('money').textContent = fmt(s.money);
    $('splFill').style.width = Math.min(100, s.splinters / s.goal * 100) + '%';
    const ready = G.canJump();
    $('splBtn').classList.toggle('ready', ready);
    const st = ready ? '⧗ ZEITSPRUNG!' : '⧗ ' + fmt(s.splinters) + ' / ' + fmt(s.goal);
    const sp = $('splText');
    if (sp.textContent !== st) sp.textContent = st;
    $('eraBadge').textContent = E.icon + ' ' + E.name + (s.loop > 1 ? ' · Schleife ' + roman(s.loop) : '');
    $('marketTabBtn').classList.toggle('hidden', !G.isMarketEra());
    if (!G.isMarketEra() && activeTab === 'market') switchTab('seeds');
  }

  function renderMechanic() {
    const s = G.s, el = $('mechanic');
    let html = '';
    if (s.era === 0) {
      const pr = G.nightProgress();
      const night = G.isNight();
      const left = night ? (75 - (s.eraTime % 75)) : (50 - (s.eraTime % 75));
      html += `<div class="mech-row"><span class="lbl">${night ? '🌙 Nacht' : '☀ Tag'}</span><div class="meter daynight"><b style="left:${(pr * 100).toFixed(1)}%"></b></div><span class="small">${night ? 'Tag' : 'Nacht'} in ${Math.ceil(left)} s</span></div>`;
    } else if (s.era === 1) {
      const fc = G.forecast();
      const total = Object.values(s.stock).reduce((a, b) => a + b, 0);
      html += `<div class="mech-row"><span class="lbl">🔮 Wetter</span><span>${fc ? '<b>' + ZG.EVENTS[fc].emoji + ' ' + ZG.EVENTS[fc].name + '</b> zieht auf!' : 'Ruhig. Vorerst.'}</span></div>`;
      html += `<div class="mech-row"><span class="lbl">📦 Lager</span><span>${fmt(total)} ◆ Grundwert</span></div>`;
    } else if (s.era === 2) {
      const pw = G.power;
      const ok = pw.supply >= pw.demand;
      html += `<div class="mech-row"><span class="lbl">⚡ Strom</span><div class="meter"><i style="width:${pw.supply ? Math.min(100, pw.demand / pw.supply * 100) : (pw.demand ? 100 : 0)}%;background:${ok ? 'var(--cyan)' : 'var(--pink)'}"></i></div><span class="small">${pw.demand} / ${pw.supply} genutzt</span></div>`;
      html += `<div class="mech-row"><span class="lbl">🌫 Smog</span><div class="meter"><i style="width:${s.smog}%;background:${s.smog > 70 ? 'var(--pink)' : s.smog > 30 ? 'var(--orange)' : 'var(--green)'}"></i></div><span class="small">${Math.round(s.smog)} %${s.smog > 70 ? ' · Pflanzen dursten!' : ''}</span></div>`;
    }
    if (el._h !== html) { el._h = html; el.innerHTML = html; }

    // Globale Ereignisse
    const gl = s.globals.map(g => {
      const E = ZG.EVENTS[g.type];
      return `<span class="chip ${E.good ? 'good' : 'bad'}">${E.emoji} ${E.name} · ${Math.ceil(g.t)} s</span>`;
    }).join('');
    const ge = $('globals');
    if (ge._h !== gl) { ge._h = gl; ge.innerHTML = gl; }

    const b = $('board');
    b.classList.toggle('night', G.isNight());
    b.classList.toggle('rain', G.hasGlobal('rain'));
    b.classList.toggle('drought', G.hasGlobal('drought'));
    b.classList.toggle('blackout', G.hasGlobal('blackout'));
    const smogEl = $('weather');
    if (s.era === 2 && !G.hasGlobal('rain')) smogEl.style.background = `rgba(110, 80, 40, ${(s.smog / 250).toFixed(3)})`;
    else smogEl.style.background = '';

    const cb = $('combo');
    const ctext = s.combo.n >= 2 ? `ERNTE-KETTE ×${s.combo.n}` : '';
    if (cb.textContent !== ctext) { cb.textContent = ctext; cb.classList.remove('pop'); void cb.offsetWidth; if (ctext) cb.classList.add('pop'); }

    $('handBtn').classList.toggle('active', !G.shovel);
    $('shovelBtn').classList.toggle('active', G.shovel);
  }

  // ───────────── Info-Box ─────────────
  function seedInfoHtml(id) {
    const P = ZG.PLANTS[id];
    let h = `<h4>${P.emoji} ${esc(P.name)}</h4><div>${esc(P.desc)}</div><div class="row">`;
    if (P.kind !== 'building') {
      h += `<span>⏱ ${P.grow} s${P.regrow ? ' (danach ' + P.regrow + ' s)' : ''}</span><span>◆ Wert ${P.value}</span><span>⧗ ${P.spl}</span><span>💧 ×${P.water}</span>`;
    }
    h += `<span>Preis ${G.seedCost(id)} ◆</span></div>`;
    h += synList(id);
    return h;
  }
  function synList(id) {
    const P = ZG.PLANTS[id];
    let h = '';
    for (const [k, txt] of Object.entries(P.syn || {})) {
      h += G.s.almanac.syn[k] ? `<div class="syn">✦ ${esc(txt)}</div>` : `<div class="unk">❓ Unbekannte Wechselwirkung – probier's aus!</div>`;
    }
    return h;
  }

  function renderInfo() {
    const s = G.s, el = $('info');
    let h = '';
    if (hoverSeed >= 0 && s.offers[hoverSeed]) h = seedInfoHtml(s.offers[hoverSeed].id);
    else if (hoverTile >= 0) {
      const i = hoverTile, t = s.tiles[i], p = t.p;
      if (t.ev) {
        const E = ZG.EVENTS[t.ev.type];
        h = `<h4>${E.emoji} ${E.name}</h4><div>${E.desc}</div>` + (isFinite(t.ev.t) ? `<div>Noch ${t.ev.t.toFixed(1)} s</div>` : '');
      } else if (!t.u) {
        h = G.canUnlock(i) ? `<h4>Land kaufen</h4><div>Klicken: Feld für <b>${fmt(G.unlockCost())} ◆</b> freischalten.</div>` : `<h4>Wildnis</h4><div>Kaufe zuerst angrenzendes Land.</div>`;
      } else if (!p) {
        h = `<h4>Freies Feld</h4><div>${G.selected !== null ? 'Klicken zum Pflanzen.' : 'Wähle rechts einen Samen (Taste 1–' + G.offerSlots() + ').'}</div>`;
      } else {
        const P = ZG.PLANTS[p.id], m = G.mods[i] || {};
        h = `<h4>${P.emoji} ${esc(P.name)}</h4>`;
        if (P.kind === 'building') {
          if (p.id === 'fire') h += `<div>Holz: ${Math.round(p.fuel)} % · Klicken = nachlegen (1 ◆)</div>`;
          if (p.id === 'generator') h += `<div>Kohle: ${Math.round(p.fuel)} % · Klicken = schaufeln (1 ◆)${G.isBroken(i) ? ' · <span class="neg">KAPUTT</span>' : ''}</div>`;
          if (p.id === 'well') h += `<div>${p.cd > 0 ? 'Lädt: ' + p.cd.toFixed(1) + ' s' : 'Bereit – klicken zum Gießen der Nachbarn'}</div>`;
          if (P.power) h += `<div>${p.powered ? '⚡ Hat Strom' : '<span class="neg">⚡ Kein Strom!</span> Baue/füttere Generatoren.'}</div>`;
          h += synList(p.id);
        } else if (p.dead) {
          h += `<div class="neg">Hinüber. Klicken zum Wegräumen.</div>`;
        } else {
          let st;
          if (p.ripe) st = `<b>Reif!</b> Klicken zum Ernten · verdirbt in ${Math.ceil(p.spoil)} s`;
          else if (p.w <= 0) st = `<span class="neg">Verdurstet gerade! Sofort gießen.</span>`;
          else st = `Wächst: ${pct(p.g)} · Tempo ×${(m.grow || 1).toFixed(2)}`;
          h += `<div>${st}</div><div class="row"><span>💧 ${Math.round(p.w)} %</span><span>❤ ${Math.round(p.h)} %</span><span>◆ Wert ×${(m.value || 1).toFixed(2)}</span><span>Wasserbedarf ×${(m.water || 1).toFixed(2)}</span></div>`;
          h += synList(p.id);
        }
      }
    } else if (G.selected !== null && s.offers[G.selected]) {
      h = seedInfoHtml(s.offers[G.selected].id);
    } else {
      h = `<h4>Tipp</h4><div>${pickTip()}</div>`;
    }
    if (el._h !== h) { el._h = h; el.innerHTML = h; }
  }
  const TIPS = [
    'Halte die Maustaste gedrückt und zieh über deine Pflanzen – so gießt und erntest du viele auf einmal.',
    'Schnell hintereinander ernten ergibt eine Ernte-Kette mit Bonus.',
    'Pflanzen beeinflussen ihre Nachbarn. Experimentiere mit Anordnungen!',
    'Gestrichelte Felder am Rand kannst du kaufen.',
    'Leertaste pausiert das Spiel.',
    'Tasten 1–6 wählen Samen, S die Schaufel, Esc die Hand.',
  ];
  let tipIdx = 0, tipT = 0;
  function pickTip() { return TIPS[tipIdx % TIPS.length]; }

  // ───────────── Seitenleiste ─────────────
  function switchTab(name) {
    activeTab = name;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.tab-body').forEach(b => b.classList.toggle('hidden', b.id !== 'tab-' + name));
    tabSig[name] = null;
    renderSide();
  }

  function renderSide() {
    const s = G.s;
    if (activeTab === 'seeds') {
      const sig = JSON.stringify([s.offers, G.selected, s.offers.map(o => s.money >= G.seedCost(o.id)), s.money >= G.rerollCost(), s.era, Object.keys(s.almanac.syn).length]);
      if (tabSig.seeds !== sig) {
        tabSig.seeds = sig;
        let h = `<p class="hint">Samen wählen (<kbd>1</kbd>–<kbd>${G.offerSlots()}</kbd>), dann auf ein freies Feld klicken.</p>`;
        s.offers.forEach((o, k) => {
          const P = ZG.PLANTS[o.id], c = G.seedCost(o.id);
          const tags = [];
          if (P.kind === 'building') tags.push('Gebäude');
          else { tags.push('⏱ ' + P.grow + ' s'); if (P.spl) tags.push('⧗ ' + P.spl); if (P.regrow) tags.push('mehrjährig'); }
          if (P.era < s.era) tags.push('Relikt-Saat');
          h += `<button class="seed ${G.selected === k ? 'sel' : ''} ${s.money < c ? 'poor' : ''}" data-k="${k}">
            <span class="s-em">${P.emoji}</span>
            <span><div class="s-name"><span class="key">${k + 1}</span>${esc(P.name)}</div><div class="s-tags">${tags.join(' · ')}</div></span>
            <span><div class="s-cost">${c} ◆</div><div class="s-stock">×${o.stock}</div></span></button>`;
        });
        h += `<div class="btn-row"><button class="btn alt" id="rerollBtn" ${s.money < G.rerollCost() ? 'disabled' : ''}>🎲 Neue Samen (${G.rerollCost()} ◆)</button><span class="small" id="offerTimer"></span></div>`;
        $('tab-seeds').innerHTML = h;
      }
      const ot = $('offerTimer'); if (ot) ot.textContent = 'neue Lieferung in ' + Math.ceil(s.offerTimer) + ' s';
    } else if (activeTab === 'shop') {
      const sig = JSON.stringify([s.up, Object.keys(ZG.UPGRADES).map(id => { const c = G.upgradeCost(id); return c !== null && s.money >= c; }), G.unlockCost(), s.money >= G.unlockCost()]);
      if (tabSig.shop !== sig) {
        tabSig.shop = sig;
        let h = `<p class="hint">Upgrades gelten nur für das aktuelle Zeitalter. Relikte bleiben für immer.</p>`;
        for (const [id, U] of Object.entries(ZG.UPGRADES)) {
          const l = s.up[id], c = G.upgradeCost(id);
          let lv = ''; for (let k = 0; k < U.max; k++) lv += `<i class="${k < l ? 'on' : ''}"></i>`;
          h += `<div class="upg"><span class="u-em">${U.emoji}</span><span><div class="u-name">${U.name}<span class="lvl">${lv}</span></div><div class="small">${c === null ? 'Maximal ausgebaut' : U.desc(l)}</div></span>
            <button class="btn" data-up="${id}" ${c === null || s.money < c ? 'disabled' : ''}>${c === null ? '✓' : c + ' ◆'}</button></div>`;
        }
        h += `<div class="sec-title">LAND</div><p class="hint">Klicke auf ein gestricheltes Feld am Rand, um es zu kaufen. Nächstes Feld: <b>${fmt(G.unlockCost())} ◆</b></p>`;
        $('tab-shop').innerHTML = h;
      }
    } else if (activeTab === 'market') {
      const ids = Object.keys(s.stock).filter(id => s.stock[id] > 0.01);
      const md = G.hasGlobal('marketday');
      const sig = JSON.stringify([ids.map(id => [id, Math.floor(s.stock[id]), G.price(id).m.toFixed(2)]), md]);
      if (tabSig.market !== sig) {
        tabSig.market = sig;
        let h = `<p class="hint">Geerntetes landet hier. Verkaufe, wenn der Preis hoch ist (über ×1,00 ist gut).${md ? ' <b>🎪 Markttag: alle Preise ×1,8!</b>' : ''}</p>`;
        if (!ids.length) h += `<p class="small">Das Lager ist leer. Ernte etwas!</p>`;
        let total = 0;
        for (const id of ids) {
          const P = ZG.PLANTS[id], pr = G.price(id), m = G.priceMult(id), gain = s.stock[id] * m;
          total += gain;
          const hist = pr.hist.length ? pr.hist : [pr.m];
          const pts = hist.map((v, k) => `${(k / Math.max(1, hist.length - 1) * 70).toFixed(1)},${(26 - (v - 0.35) / 2.05 * 24).toFixed(1)}`).join(' ');
          h += `<div class="mk"><span class="m-em">${P.emoji}</span><span><b>${esc(P.name)}</b><div class="small">${fmt(s.stock[id])} ◆ Grundwert</div><div class="m-price ${pr.tr >= 0 ? 'up' : 'down'}">×${m.toFixed(2).replace('.', ',')} ${pr.tr >= 0 ? '▲' : '▼'}</div></span>
            <svg viewBox="0 0 70 26"><polyline points="${pts}"/></svg><button class="btn" data-sell="${id}">${fmt(gain)} ◆</button></div>`;
        }
        if (ids.length) h += `<button class="btn alt" id="sellAll">Alles verkaufen (${fmt(total)} ◆)</button>`;
        $('tab-market').innerHTML = h;
      }
    } else if (activeTab === 'almanac') {
      const sig = JSON.stringify([s.almanac]);
      if (tabSig.almanac !== sig) {
        tabSig.almanac = sig;
        let h = '';
        ZG.ERAS.forEach((E, ei) => {
          h += `<div class="sec-title">${E.icon} ${E.name.toUpperCase()}</div><div class="alm">`;
          for (const [id, P] of Object.entries(ZG.PLANTS)) {
            if (P.era !== ei) continue;
            const known = s.almanac.plants[id];
            if (!known) { h += `<div class="alm-card unknown"><div class="a-head">❔ ???</div><div class="small">Noch nicht gepflanzt</div></div>`; continue; }
            h += `<div class="alm-card"><div class="a-head">${P.emoji} ${esc(P.name)}</div><ul>`;
            for (const [k, txt] of Object.entries(P.syn || {})) h += s.almanac.syn[k] ? `<li class="ok">${esc(txt)}</li>` : `<li class="unk">??? unentdeckt</li>`;
            h += `</ul></div>`;
          }
          h += `</div>`;
        });
        h += `<div class="sec-title">EREIGNISSE</div><div class="alm">`;
        for (const [id, E] of Object.entries(ZG.EVENTS)) {
          h += s.almanac.events[id] ? `<div class="alm-card"><div class="a-head">${E.emoji} ${E.name}</div><div class="small">${E.desc}</div></div>` : `<div class="alm-card unknown"><div class="a-head">❔ ???</div></div>`;
        }
        h += `</div>`;
        const total = Object.values(ZG.PLANTS).reduce((a, P) => a + Object.keys(P.syn || {}).length, 0);
        h = `<p class="hint">Entdeckte Wechselwirkungen: <b>${Object.keys(s.almanac.syn).length} / ${total}</b></p>` + h;
        $('tab-almanac').innerHTML = h;
      }
    } else if (activeTab === 'relics') {
      const sig = JSON.stringify([s.relics, Math.floor(s.stats.playTime / 10), s.stats.harvests]);
      if (tabSig.relics !== sig) {
        tabSig.relics = sig;
        let h = `<p class="hint">Relikte bekommst du bei jedem Zeitsprung. Sie wirken für immer und stapeln sich.</p>`;
        const counts = {};
        s.relics.forEach(r => counts[r] = (counts[r] || 0) + 1);
        if (!s.relics.length) h += `<p class="small">Noch keine Relikte.</p>`;
        for (const [id, n] of Object.entries(counts)) {
          const R = ZG.RELICS[id];
          h += `<div class="relic"><span class="r-em">${R.emoji}</span><span><b>${R.name}${n > 1 ? ' ×' + n : ''}</b><div class="small">${R.desc}</div></span></div>`;
        }
        const st = s.stats;
        const mins = Math.floor(st.playTime / 60);
        h += `<div class="sec-title">STATISTIK</div><div class="stats">
          <span>Spielzeit</span><span>${Math.floor(mins / 60)} h ${mins % 60} min</span>
          <span>Ernten</span><span>${fmt(st.harvests)}</span>
          <span>Ernte gesamt</span><span>${fmt(st.earned)} ◆</span>
          <span>Zeitsplitter gesamt</span><span>${fmt(st.splinters)} ⧗</span>
          <span>Zeitsprünge</span><span>${st.jumps}</span>
          <span>Ereignisse abgewehrt</span><span>${st.evWon}</span>
          <span>Ereignisse verloren</span><span>${st.evLost}</span></div>`;
        $('tab-relics').innerHTML = h;
      }
    }
  }

  // ───────────── Effekte ─────────────
  function tileCenter(i) {
    const el = tileEls[i].el;
    return [el.offsetLeft + el.offsetWidth / 2, el.offsetTop + el.offsetHeight / 2];
  }
  function floater(i, text, color, dy) {
    const [x, y] = tileCenter(i);
    const f = document.createElement('div');
    f.className = 'floater';
    f.textContent = text;
    f.style.left = x + 'px'; f.style.top = (y + (dy || 0)) + 'px';
    f.style.color = color || 'var(--text)';
    $('fx').appendChild(f);
    setTimeout(() => f.remove(), 1150);
  }
  function hitFx(i) {
    const el = tileEls[i].el;
    el.classList.remove('hitfx'); void el.offsetWidth; el.classList.add('hitfx');
  }
  function banner(html, kind, ms) {
    const area = $('bannerArea');
    const b = document.createElement('div');
    b.className = 'banner ' + (kind || '');
    b.innerHTML = html;
    area.prepend(b);
    while (area.children.length > 3) area.lastChild.remove();
    // neueste Meldung steht unten (column-reverse)
    setTimeout(() => { b.classList.add('out'); setTimeout(() => b.remove(), 400); }, ms || 4500);
  }
  function seforaSays(text) {
    banner(`<span class="b-em">🥀</span><span><span class="sefora-name">Sefora</span> ${esc(text)}</span>`, 'sefora', 5000);
  }

  G.on((type, d) => {
    switch (type) {
      case 'harvest':
        floater(d.i, '+' + fmt(d.val) + (d.market ? ' 📦' : ' ◆'), 'var(--yellow)');
        if (d.spl) floater(d.i, '+' + (Math.round(d.spl * 10) / 10) + ' ⧗', 'var(--purple)', 18);
        break;
      case 'water': floater(d.i, '💧', 'var(--cyan)'); break;
      case 'poor': floater(d.i, 'zu teuer!', 'var(--pink)'); break;
      case 'died': floater(d.i, 'verdurstet', 'var(--pink)'); break;
      case 'spoiled': floater(d.i, d.perennial ? 'Frucht verdorben' : 'verdorben', 'var(--orange)'); break;
      case 'fuel': floater(d.i, G.s.tiles[d.i].p.id === 'fire' ? '🪵 +' : '⛏ +', 'var(--orange)'); break;
      case 'splash': floater(d.i, '💦 Platsch!', 'var(--cyan)'); break;
      case 'unlocked': floater(d.i, 'Land!', 'var(--green)'); break;
      case 'event': {
        const E = ZG.EVENTS[d.type];
        banner(`<span class="b-em">${E.emoji}</span><span><b>${E.name}!</b> ${E.desc}</span>`, E.good ? 'good' : 'bad');
        break;
      }
      case 'hit': hitFx(d.i); floater(d.i, '💥', 'var(--pink)'); break;
      case 'eventWon':
        hitFx(d.i);
        if (d.type === 'star') floater(d.i, '+' + Math.round(d.reward) + ' ⧗', 'var(--yellow)');
        else floater(d.i, '✓', 'var(--green)');
        break;
      case 'eventLost': if (d.what) floater(d.i, d.what, 'var(--pink)'); break;
      case 'eventMissed': if (Math.random() < 0.4) seforaSays(pickR(ZG.STORY.taunts.starGone)); break;
      case 'taunt': seforaSays(pickR(ZG.STORY.taunts[d.kind])); break;
      case 'jumpReady':
        banner(`<span class="b-em">⧗</span><span><b>Zeitsprung bereit!</b> Klicke oben auf den Splitter-Balken, wenn du so weit bist.</span>`, 'good', 7000);
        setTimeout(() => seforaSays(pickR(ZG.STORY.taunts.jumpReady)), 1500);
        break;
      case 'discover': {
        let txt = '';
        for (const P of Object.values(ZG.PLANTS)) if (P.syn && P.syn[d.key]) txt = P.emoji + ' ' + P.syn[d.key];
        banner(`<span class="b-em">💡</span><span><b>Entdeckt:</b> ${esc(txt)}</span>`, 'good', 6000);
        const btn = document.querySelector('#tabs [data-tab="almanac"]');
        btn.classList.remove('flash'); void btn.offsetWidth; btn.classList.add('flash');
        break;
      }
      case 'sold': banner(`<span class="b-em">🏪</span><span>Verkauft für <b>${fmt(d.gain)} ◆</b></span>`, 'good', 2200); break;
    }
  });

  // ───────────── Eingabe ─────────────
  let dragging = false, lastDrag = -1;
  function act(i, drag) {
    if (paused || modalOpen) return;
    const r = G.clickTile(i, drag);
    if (r && !drag && r !== 'hit' && r !== 'eventWon') hitFx(i);
    if (r === 'place' || r === 'unlock' || r === 'remove') { tabSig.seeds = null; tabSig.shop = null; }
  }
  function tileFromPoint(x, y) {
    const el = document.elementFromPoint(x, y);
    const t = el && el.closest && el.closest('.tile');
    return t ? +t.dataset.i : -1;
  }
  function bindInput() {
    const grid = $('grid');
    grid.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const i = tileFromPoint(e.clientX, e.clientY);
      if (i < 0) return;
      e.preventDefault();
      dragging = true; lastDrag = i;
      act(i, false);
    });
    window.addEventListener('pointermove', e => {
      const i = tileFromPoint(e.clientX, e.clientY);
      if (!dragging) { hoverTile = i; return; }
      hoverTile = i;
      if (i >= 0 && i !== lastDrag) { lastDrag = i; act(i, true); }
    });
    const stop = () => { dragging = false; lastDrag = -1; };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    grid.addEventListener('pointerleave', () => { if (!dragging) hoverTile = -1; });
    grid.addEventListener('contextmenu', e => { e.preventDefault(); G.selected = null; G.shovel = false; });

    $('tab-seeds').addEventListener('click', e => {
      const b = e.target.closest('.seed');
      if (b) { const k = +b.dataset.k; G.selected = G.selected === k ? null : k; G.shovel = false; tabSig.seeds = null; renderSide(); return; }
      if (e.target.closest('#rerollBtn')) { G.reroll(); tabSig.seeds = null; }
    });
    $('tab-seeds').addEventListener('pointerover', e => { const b = e.target.closest('.seed'); hoverSeed = b ? +b.dataset.k : -1; });
    $('tab-seeds').addEventListener('pointerleave', () => { hoverSeed = -1; });
    $('tab-shop').addEventListener('click', e => { const b = e.target.closest('[data-up]'); if (b) { G.buyUpgrade(b.dataset.up); tabSig.shop = null; } });
    $('tab-market').addEventListener('click', e => {
      const b = e.target.closest('[data-sell]');
      if (b) { G.sell(b.dataset.sell); tabSig.market = null; }
      if (e.target.closest('#sellAll')) { G.sellAll(); tabSig.market = null; }
    });
    $('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) switchTab(b.dataset.tab); });

    $('handBtn').onclick = () => { G.shovel = false; };
    $('shovelBtn').onclick = () => { G.shovel = !G.shovel; if (G.shovel) G.selected = null; tabSig.seeds = null; };
    $('pauseBtn').onclick = () => setPaused(!paused);
    $('pauseOverlay').onclick = () => setPaused(false);
    $('themeBtn').onclick = () => applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
    $('menuBtn').onclick = openMenu;
    $('splBtn').onclick = () => {
      if (G.canJump()) startJump();
      else banner(`<span class="b-em">⧗</span><span>Noch <b>${fmt(G.s.goal - G.s.splinters)}</b> Zeitsplitter bis zum Zeitsprung. Ernte Pflanzen mit ⧗!</span>`, '', 3000);
    };

    window.addEventListener('keydown', e => {
      if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) return;
      if (modalOpen) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const b = document.querySelector('#modal [data-default]'); if (b && !e.repeat) b.click(); }
        return;
      }
      if (e.key === 'Enter') { e.preventDefault(); return; }
      if (e.key === ' ') { e.preventDefault(); setPaused(!paused); return; }
      if (e.key === 'Escape') { G.selected = null; G.shovel = false; tabSig.seeds = null; return; }
      if (e.key === 's' || e.key === 'S') { G.shovel = !G.shovel; if (G.shovel) G.selected = null; tabSig.seeds = null; return; }
      const k = parseInt(e.key, 10);
      if (k >= 1 && k <= G.offerSlots() && G.s.offers[k - 1]) { G.selected = k - 1; G.shovel = false; tabSig.seeds = null; if (activeTab !== 'seeds') switchTab('seeds'); }
    });

    document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); if (!modalOpen) setPaused(true); } });
    window.addEventListener('pagehide', save);
  }

  function setPaused(v) {
    paused = v;
    $('board').classList.toggle('paused', v);
    $('pauseBtn').textContent = v ? '▶' : '⏸';
  }

  // ───────────── Modals ─────────────
  function showModal(html, bind) {
    return new Promise(resolve => {
      modalOpen = true;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      $('modal').innerHTML = html;
      $('modalBack').classList.remove('hidden');
      const close = val => { $('modalBack').classList.add('hidden'); modalOpen = false; resolve(val); };
      bind && bind(close);
    });
  }

  function portrait(who) {
    if (who === 'sefora') return `<div class="portrait"><span class="crown">♛</span><span class="face">👸</span><span class="rose">🥀</span></div>`;
    return `<div class="portrait narrator"><span class="face">🌀</span></div>`;
  }
  async function story(lines) {
    for (let k = 0; k < lines.length; k++) {
      const L = lines[k];
      await showModal(`<div class="dialog">${portrait(L.who)}<div><div class="who ${L.who === 'sefora' ? '' : 'narr'}">${L.who === 'sefora' ? 'Königin Sefora' : 'ERZÄHLER'}</div><div class="txt">${esc(L.text)}</div></div></div>
        <div class="foot"><button class="btn" data-default id="mNext">${k < lines.length - 1 ? 'Weiter ▸' : 'Okay …'}</button></div>`,
        close => { $('mNext').onclick = () => close(); });
    }
  }

  function helpHtml() {
    return `<h2>So spielst du</h2><ul>
      <li><b>Pflanzen:</b> Samen rechts wählen (oder Taste <b>1–6</b>), dann auf ein freies Feld klicken.</li>
      <li><b>Gießen:</b> Pflanze anklicken. Der <span style="color:var(--cyan)">blaue Balken</span> ist das Wasser. Ist er leer, welkt sie.</li>
      <li><b>Ernten:</b> Leuchtet eine Pflanze grün, ist sie reif – klicken! Wartest du zu lange, verdirbt sie.</li>
      <li><b>Ziehen:</b> Maustaste gedrückt halten und über Felder ziehen gießt und erntet alles auf dem Weg.</li>
      <li><b>Ernte-Kette:</b> Schnell hintereinander ernten gibt bis zu +50 % Bonus.</li>
      <li><b>Ereignisse:</b> Tiere, Hagel, Flüche … sofort anklicken, bevor der Ring abläuft!</li>
      <li><b>Nachbarn:</b> Pflanzen beeinflussen sich gegenseitig. Entdeckungen landen im 📖 Almanach.</li>
      <li><b>Zeitsprung:</b> Sammle ⧗ Zeitsplitter, dann klick oben auf den Balken. Du bekommst ein Relikt, das für immer bleibt.</li>
      <li><b>Land:</b> Gestrichelte Felder am Rand kannst du kaufen.</li>
      <li><b>Pause:</b> Leertaste. Das Spiel speichert automatisch. Im Menü ☰ bekommst du einen Spielstand-Code für zu Hause.</li>
    </ul><div class="foot"><button class="btn" data-default id="mOk">Los geht's!</button></div>`;
  }
  function showHelp() { return showModal(helpHtml(), close => { $('mOk').onclick = () => close(); }); }

  function eraIntro() {
    const s = G.s, E = G.E;
    const news = E.pool.filter(id => ZG.PLANTS[id].era === s.era).map(id => ZG.PLANTS[id].emoji).join(' ');
    return showModal(`<div class="era-sub">${s.loop > 1 ? 'ZEITSCHLEIFE ' + roman(s.loop) + ' · ' : ''}ZEITALTER ${s.era + 1}</div>
      <div class="era-title">${E.icon} ${E.name}</div>
      <div class="era-sub">${E.mechanic.toUpperCase()}</div>
      <p>${E.mechanicText}</p>
      <p>Neue Saat: <span style="font-size:22px">${news}</span></p>
      <p class="small">Ziel: ${fmt(s.goal)} ⧗ Zeitsplitter${s.loop > 1 ? ' · In der Zeitschleife kommen Ereignisse häufiger.' : ''}</p>
      <div class="foot"><button class="btn" data-default id="mOk">Gärtnern!</button></div>`,
      close => { $('mOk').onclick = () => close(); });
  }

  let jumping = false;
  async function startJump() {
    if (jumping) return;
    jumping = true;
    try { await doJump(); } finally { jumping = false; }
  }
  async function doJump() {
    const s = G.s;
    await story(ZG.STORY.jump[s.era]);
    const choices = G.relicChoices();
    const id = await showModal(`<h2>Wähle ein Relikt</h2><p class="small">Es begleitet dich durch alle Zeiten.</p><div class="relic-choices">` +
      choices.map(id => { const R = ZG.RELICS[id]; return `<button class="relic-choice" data-r="${id}"><span class="r-em">${R.emoji}</span><b>${R.name}</b><span>${R.desc}</span></button>`; }).join('') +
      `</div>`, close => { $('modal').querySelectorAll('[data-r]').forEach(b => b.onclick = () => close(b.dataset.r)); });
    G.jump(id);
    Object.keys(tabSig).forEach(k => tabSig[k] = null);
    if (!G.isMarketEra() && activeTab === 'market') switchTab('seeds');
    save();
    await eraIntro();
  }

  function openMenu() {
    const wasPaused = paused;
    setPaused(true);
    showModal(`<h2>Menü</h2>
      <div class="sec-title">SPIELSTAND MITNEHMEN</div>
      <p class="small">Kopiere diesen Code und füge ihn auf einem anderen Gerät unter „Code laden“ ein.</p>
      <textarea id="mCode" readonly>${G.exportCode()}</textarea>
      <div class="btn-row"><button class="btn alt" id="mCopy">📋 Kopieren</button></div>
      <div class="sec-title">CODE LADEN</div>
      <textarea id="mImport" placeholder="ZG1-…"></textarea>
      <div class="btn-row"><button class="btn alt" id="mLoad">📥 Laden</button><span class="small" id="mMsg"></span></div>
      <div class="sec-title">SONSTIGES</div>
      <div class="btn-row"><button class="btn alt" id="mHelp">❓ Anleitung</button><button class="btn alt" id="mReset">🗑 Neues Spiel</button></div>
      <div class="foot"><button class="btn" data-default id="mClose">Zurück zum Garten</button></div>`,
      close => {
        $('mCopy').onclick = () => {
          const ta = $('mCode'); ta.select();
          const done = () => { $('mCopy').textContent = '✓ Kopiert'; };
          if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(done, () => { document.execCommand('copy'); done(); });
          else { document.execCommand('copy'); done(); }
        };
        $('mLoad').onclick = () => {
          try { G.importCode($('mImport').value); save(); Object.keys(tabSig).forEach(k => tabSig[k] = null); close('loaded'); }
          catch (e) { $('mMsg').textContent = '⚠ Code ungültig.'; }
        };
        $('mHelp').onclick = () => close('help');
        $('mReset').onclick = () => {
          if ($('mReset').dataset.sure) { G.newGame(); save(); Object.keys(tabSig).forEach(k => tabSig[k] = null); close('reset'); }
          else { $('mReset').dataset.sure = '1'; $('mReset').textContent = '⚠ Wirklich? Nochmal klicken'; }
        };
        $('mClose').onclick = () => close();
      }).then(async r => {
      if (r === 'help') await showHelp();
      if (r === 'reset') { await intro(); }
      setPaused(r === 'reset' || r === 'loaded' ? false : wasPaused);
    });
  }

  async function intro() {
    await story(ZG.STORY.intro);
    await showHelp();
    await eraIntro();
    G.s.introSeen = true;
    save();
  }

  // ───────────── Hauptschleife ─────────────
  let last = performance.now(), acc = 0, sideT = 0, saveT = 0;
  function frame(now) {
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.5) dt = 0.5;
    if (!paused && !modalOpen) {
      acc += dt;
      while (acc >= TICK) { G.tick(TICK); acc -= TICK; }
      idleTauntT -= dt;
      if (idleTauntT <= 0) { idleTauntT = 100 + Math.random() * 80; seforaSays(pickR(ZG.STORY.taunts.idle)); }
      tipT += dt; if (tipT > 12) { tipT = 0; tipIdx++; }
    }
    renderTiles();
    renderHeader();
    renderMechanic();
    renderInfo();
    sideT += dt;
    if (sideT > 0.2) { sideT = 0; renderSide(); }
    saveT += dt;
    if (saveT > 10) { saveT = 0; save(); }
    requestAnimationFrame(frame);
  }

  // ───────────── Start ─────────────
  function init() {
    initTheme();
    buildGrid();
    bindInput();
    const had = load();
    if (!had) G.newGame();
    renderSide();
    requestAnimationFrame(t => { last = t; frame(t); });
    if (!G.s.introSeen) intro();
    else banner(`<span class="b-em">🌱</span><span>Willkommen zurück im Garten. Sefora hat dich vermisst. Nicht.</span>`, 'good', 4000);
  }
  init();
})();
