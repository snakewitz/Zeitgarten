/* ZEITGARTEN – Spiellogik (ohne DOM, damit sie auch getestet werden kann) */
'use strict';

(function () {
  const ZG = (typeof window !== 'undefined') ? window.ZG : require('./data.js');
  const N = ZG.GRID;
  const SAVE_VERSION = 1;

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function weighted(entries) { // [[key, weight], ...]
    const total = entries.reduce((s, e) => s + e[1], 0);
    let r = Math.random() * total;
    for (const [k, w] of entries) { if ((r -= w) <= 0) return k; }
    return entries.length ? entries[entries.length - 1][0] : null;
  }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  const rc = i => [Math.floor(i / N), i % N];
  const NB4 = [], NB8 = [];
  for (let i = 0; i < N * N; i++) {
    const [r, c] = rc(i); NB4[i] = []; NB8[i] = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
      NB8[i].push(rr * N + cc);
      if (!dr || !dc) NB4[i].push(rr * N + cc);
    }
  }

  const Game = {
    s: null,        // Spielstand (wird gespeichert)
    mods: [],       // berechnete Modifikatoren pro Feld
    power: { supply: 0, demand: 0 },
    selected: null, // Index des gewählten Samen-Angebots
    shovel: false,
    listeners: [],
    NB4, NB8,

    on(fn) { this.listeners.push(fn); },
    emit(type, data) { for (const fn of this.listeners) fn(type, data || {}); },

    // ───────────── Neues Spiel / Zeitalter ─────────────
    newGame() {
      this.s = {
        v: SAVE_VERSION, era: 0, loop: 1, relics: [],
        almanac: { plants: {}, syn: {}, events: {} },
        stats: { harvests: 0, earned: 0, jumps: 0, evWon: 0, evLost: 0, playTime: 0, splinters: 0 },
        introSeen: false,
      };
      this.startEra(0);
    },

    startEra(era) {
      const s = this.s;
      s.era = era;
      const E = ZG.ERAS[era];
      s.tiles = [];
      for (let i = 0; i < N * N; i++) {
        const [r, c] = rc(i);
        const u = r >= ZG.START_AREA[0] && r <= ZG.START_AREA[1] && c >= ZG.START_AREA[0] && c <= ZG.START_AREA[1];
        s.tiles.push({ u, p: null, ev: null });
      }
      s.unlocks = 0;
      s.money = 20 + 25 * this.relicCount('purse');
      s.splinters = 0;
      s.goal = Math.round(E.goal * (1 + 0.7 * (s.loop - 1)));
      s.up = { can: 0, sickle: 0, fert: 0, offers: 0 };
      s.stock = {}; s.prices = {};
      s.smog = 0; s.eraTime = 0;
      s.globals = [];
      s.nextEvent = 22; s.nextType = null;
      s.combo = { n: 0, t: 0 };
      s.offerTimer = 40; s.priceTimer = 0;
      s.offers = [];
      this.selected = null; this.shovel = false;
      this.fillOffers(true);
      this.rollNextType();
      this.recompute();
    },

    // ───────────── Hilfsfunktionen ─────────────
    relicCount(id) { return this.s.relics.filter(r => r === id).length; },
    get E() { return ZG.ERAS[this.s.era]; },
    isNight() {
      if (this.s.era !== 0) return false;
      return (this.s.eraTime % 75) >= 50;
    },
    nightProgress() { // 0..1 innerhalb eines Tageszyklus
      return (this.s.eraTime % 75) / 75;
    },
    hasGlobal(type) { return this.s.globals.some(g => g.type === type); },
    isMarketEra() { return this.s.era === 1; },
    seedCost(id) {
      return Math.max(1, Math.round(ZG.PLANTS[id].cost * Math.pow(0.9, this.relicCount('seedbag'))));
    },
    unlockCost() { return Math.round(18 * Math.pow(1.32, this.s.unlocks)); },
    canUnlock(i) {
      const t = this.s.tiles[i];
      return !t.u && NB4[i].some(j => this.s.tiles[j].u);
    },
    upgradeCost(id) {
      const U = ZG.UPGRADES[id], l = this.s.up[id];
      return l >= U.max ? null : U.cost(l);
    },
    eventTimeMult() { return Math.pow(1.25, this.relicCount('amulet')) / (1 + 0.08 * (this.s.loop - 1)); },
    discover(key) {
      if (!this.s.almanac.syn[key]) { this.s.almanac.syn[key] = true; this.emit('discover', { key }); }
    },
    isBroken(i) { const ev = this.s.tiles[i].ev; return !!(ev && ev.type === 'breakdown'); },
    alive(p) { return p && !p.dead; },
    isPlant(p) { return p && ZG.PLANTS[p.id].kind !== 'building'; },
    burning(i) { const p = this.s.tiles[i].p; return p && p.id === 'fire' && p.fuel > 0; },
    genRunning(i) {
      const p = this.s.tiles[i].p;
      return p && p.id === 'generator' && p.fuel > 0 && !this.isBroken(i) && !this.hasGlobal('blackout');
    },

    // ───────────── Samen-Angebote ─────────────
    offerSlots() { return 3 + this.s.up.offers; },
    randomOffer() {
      const E = this.E;
      const entries = E.pool.map(id => {
        const P = ZG.PLANTS[id];
        let w = P.weight;
        if (P.era < this.s.era) w *= 0.45; // ältere Pflanzen seltener
        return [id, w];
      });
      const id = weighted(entries);
      return { id, stock: ZG.PLANTS[id].stock };
    },
    fillOffers(reset) {
      if (reset) this.s.offers = [];
      while (this.s.offers.length < this.offerSlots()) this.s.offers.push(this.randomOffer());
    },
    rerollCost() { return 3 + this.s.era * 2; },
    reroll(free) {
      if (!free) {
        const c = this.rerollCost();
        if (this.s.money < c) return false;
        this.s.money -= c;
      }
      this.s.offers = [];
      this.fillOffers();
      this.selected = null;
      this.s.offerTimer = 40;
      this.emit('offers');
      return true;
    },

    // ───────────── Modifikatoren ─────────────
    recompute() {
      const s = this.s, tiles = s.tiles;
      // Strom
      let supply = 0;
      for (let i = 0; i < tiles.length; i++) if (this.genRunning(i)) supply += 3;
      let left = supply, demand = 0;
      for (let i = 0; i < tiles.length; i++) {
        const p = tiles[i].p;
        if (!p) continue;
        const P = ZG.PLANTS[p.id];
        if (P.power) {
          demand += P.power;
          p.powered = !this.isBroken(i) && left >= P.power;
          if (p.powered) left -= P.power;
        }
      }
      this.power = { supply, demand };

      const night = this.isNight();
      const relGrow = Math.pow(1.12, this.relicCount('sunstone')) * Math.pow(1.12, s.up.fert);
      const smogGrow = 1 - s.smog * 0.005;
      const relWater = Math.pow(0.88, this.relicCount('tear'));
      const globWater = (this.hasGlobal('drought') ? 2 : 1) * (s.smog > 70 ? 1.3 : 1) * (1 + 0.1 * (s.loop - 1));

      for (let i = 0; i < tiles.length; i++) {
        const m = { grow: 1, value: 1, water: 1, guard: false, ravenGuard: false, ratGuard: false, warm: false };
        this.mods[i] = m;
        const p = tiles[i].p;
        if (!this.alive(p) || !this.isPlant(p)) continue;
        const id = p.id;
        let mushFire = false, mushFern = false;
        for (const j of NB8[i]) {
          const q = tiles[j].p;
          if (!this.alive(q)) continue;
          switch (q.id) {
            case 'fern': m.water *= 0.7; this.discover('fern_shade'); if (id === 'mush') mushFern = true; break;
            case 'flower': m.value *= 1.2; this.discover('flower_pollen'); break;
            case 'tuber': m.grow *= 1.15; this.discover('tuber_soil'); break;
            case 'fire': if (q.fuel > 0) { m.warm = true; m.guard = true; m.grow *= 1.5; this.discover('fire_warm'); if (id === 'mush') mushFire = true; } break;
            case 'lavender': m.value *= 1.2; m.ravenGuard = true; this.discover('lav_scent'); break;
            case 'apple': m.water *= 0.75; m.grow *= 0.9; this.discover('apple_crown'); break;
            case 'lamp': if (q.powered) { m.grow *= 1.6; this.discover('lamp_grow'); if (id === 'tomato') { m.grow *= 1.6; this.discover('tomato_warm'); } } break;
            case 'chili': m.ratGuard = true; break;
          }
        }
        const n4 = id2 => NB4[i].filter(j => this.alive(tiles[j].p) && tiles[j].p.id === id2).length;
        const n8 = id2 => NB8[i].filter(j => this.alive(tiles[j].p) && tiles[j].p.id === id2).length;
        let k;
        switch (id) {
          case 'berry': k = n4('berry'); if (k) { m.value *= 1 + 0.25 * k; this.discover('berry_social'); } break;
          case 'grain': k = n4('grain'); if (k) { m.value *= 1 + 0.4 * k; this.discover('grain_field'); } break;
          case 'mush':
            if (mushFern) { m.grow *= 2; this.discover('mush_shade'); }
            if (mushFire) { m.grow = 0; this.discover('mush_fire'); }
            break;
          case 'carrot': if (n8('cabbage')) { m.value *= 2; this.discover('carrot_mix'); } break;
          case 'pumpkin': if (n8('mush')) { m.value *= 1.5; this.discover('pumpkin_compost'); } break;
          case 'corn': k = n8('corn'); if (k) { m.value *= 1 + 0.2 * k; this.discover('corn_mono'); } break;
          case 'sunflower': if (s.smog < 30) { m.value *= 1.5; this.discover('sun_clean'); } break;
        }
        if (night && !m.warm) m.grow *= 0.5;
        m.grow *= relGrow * smogGrow;
        m.water *= relWater * globWater;
      }
    },

    // ───────────── Spielschleife ─────────────
    tick(dt) {
      const s = this.s;
      s.eraTime += dt;
      s.stats.playTime += dt;

      // globale Ereignisse
      for (const g of s.globals) g.t -= dt;
      const ended = s.globals.filter(g => g.t <= 0);
      if (ended.length) { s.globals = s.globals.filter(g => g.t > 0); ended.forEach(g => this.emit('globalEnd', g)); }

      this.recompute();
      const tiles = s.tiles;
      const raining = this.hasGlobal('rain');
      const wiltRate = 9 * Math.pow(0.7, this.relicCount('thumb'));
      let runningGens = 0, healthyTrees = 0;

      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i], p = t.p;
        if (t.ev && isFinite(t.ev.t)) {
          t.ev.t -= dt;
          if (t.ev.t <= 0) this.failEvent(i);
        }
        if (!p) continue;
        const P = ZG.PLANTS[p.id];
        if (P.kind === 'building') {
          if (p.id === 'fire') p.fuel = Math.max(0, p.fuel - 2.5 * dt);
          else if (p.id === 'generator') { if (this.genRunning(i)) { p.fuel = Math.max(0, p.fuel - 3.2 * dt); runningGens++; } }
          else if (p.id === 'well') p.cd = Math.max(0, p.cd - dt);
          else if (p.id === 'sprinkler' && p.powered) {
            this.discover('spr_water');
            for (const j of [i, ...NB8[i]]) { const q = tiles[j].p; if (this.alive(q) && this.isPlant(q)) q.w = Math.min(100, q.w + 30 * dt); }
          }
          continue;
        }
        if (p.dead) continue;
        const m = this.mods[i];
        if (raining) p.w = 100;
        else p.w = Math.max(0, p.w - 2.6 * P.water * m.water * dt);
        if (p.w <= 0) {
          p.h -= wiltRate * dt;
          if (p.h <= 0) { p.h = 0; p.dead = true; p.ripe = false; this.emit('died', { i, reason: 'dry' }); continue; }
        } else p.h = Math.min(100, p.h + 5 * dt);

        if (p.id === 'filtertree' && p.h > 50) healthyTrees++;

        if (!p.ripe) {
          if (p.w > 0) {
            const dur = (p.harvests > 0 && P.regrow) ? P.regrow : P.grow;
            p.g += dt / dur * m.grow;
            if (p.g >= 1) {
              p.g = 1; p.ripe = true;
              p.spoil = P.spoil * Math.pow(1.3, this.relicCount('jar'));
              this.emit('ripe', { i });
            }
          }
        } else {
          p.spoil -= dt;
          if (p.spoil <= 0) {
            if (P.regrow) { p.ripe = false; p.g = 0; p.h = Math.max(1, p.h - 25); p.harvests = Math.max(1, p.harvests); this.emit('spoiled', { i, perennial: true }); }
            else { p.ripe = false; p.dead = true; this.emit('spoiled', { i }); }
          }
        }
      }
      if (healthyTrees) this.discover('tree_filter');

      // Smog (Industrie)
      if (s.era === 2) {
        s.smog = clamp(s.smog + (0.45 * runningGens - 0.35 * healthyTrees - 0.08) * dt, 0, 100);
      }

      // Ernte-Kette
      if (s.combo.t > 0) { s.combo.t -= dt; if (s.combo.t <= 0) { s.combo.n = 0; this.emit('combo', { n: 0 }); } }

      // Samen-Angebote erneuern
      s.offerTimer -= dt;
      if (s.offerTimer <= 0) this.reroll(true);

      // Marktpreise
      if (this.isMarketEra()) {
        s.priceTimer -= dt;
        if (s.priceTimer <= 0) { s.priceTimer = 2; this.updatePrices(); }
      }

      // Ereignisse
      const gapMult = this.isNight() ? 0.55 : 1;
      s.nextEvent -= dt / gapMult;
      if (s.nextEvent <= 0) {
        this.spawnEvent(s.nextType);
        const [a, b] = this.E.eventGap;
        s.nextEvent = rand(a, b) / (1 + 0.25 * (s.loop - 1));
        this.rollNextType();
      }
    },

    // ───────────── Spieler-Aktionen ─────────────
    /** Klick auf ein Feld. drag=true, wenn mit gedrückter Maustaste darübergezogen wird. */
    clickTile(i, drag) {
      const s = this.s, t = s.tiles[i];
      if (!t.u) { if (!drag) return this.unlock(i) ? 'unlock' : 'fail'; return null; }
      if (t.ev) {
        if (t.ev.type === 'breakdown' && drag) return null;
        return this.hitEvent(i);
      }
      const p = t.p;
      if (!p) {
        if (drag || this.selected === null) return null;
        return this.place(i, this.selected) ? 'place' : 'fail';
      }
      if (this.shovel && !drag) { t.p = null; this.emit('removed', { i }); this.recompute(); return 'remove'; }
      if (p.dead) { t.p = null; this.emit('cleared', { i }); return 'clear'; }
      const P = ZG.PLANTS[p.id];
      if (P.kind === 'building') { if (drag) return null; return this.useBuilding(i); }
      if (p.ripe) return this.harvest(i);
      return this.water(i);
    },

    unlock(i) {
      if (!this.canUnlock(i)) return false;
      const c = this.unlockCost();
      if (this.s.money < c) { this.emit('poor', { i }); return false; }
      this.s.money -= c; this.s.unlocks++;
      this.s.tiles[i].u = true;
      this.emit('unlocked', { i });
      return true;
    },

    place(i, offerIdx) {
      const s = this.s, o = s.offers[offerIdx];
      if (!o) return false;
      const c = this.seedCost(o.id);
      if (s.money < c) { this.emit('poor', { i }); return false; }
      s.money -= c;
      const P = ZG.PLANTS[o.id];
      s.tiles[i].p = { id: o.id, g: 0, w: 70, h: 100, ripe: false, spoil: 0, harvests: 0, dead: false, fuel: P.kind === 'building' ? 60 : 0, cd: 0, powered: false };
      s.almanac.plants[o.id] = true;
      if (o.id === 'well') this.discover('well_splash');
      if (o.id === 'generator') this.discover('gen_power');
      o.stock--;
      if (o.stock <= 0) {
        s.offers[offerIdx] = this.randomOffer();
        this.selected = null;
      }
      this.emit('placed', { i, id: o.id });
      this.emit('offers');
      this.recompute();
      return true;
    },

    useBuilding(i) {
      const s = this.s, p = s.tiles[i].p;
      if (p.id === 'fire' || p.id === 'generator') {
        if (p.fuel >= 99) return 'full';
        if (s.money < 1) { this.emit('poor', { i }); return 'fail'; }
        s.money -= 1;
        p.fuel = Math.min(100, p.fuel + (p.id === 'fire' ? 40 : 30));
        this.emit('fuel', { i });
        return 'fuel';
      }
      if (p.id === 'well') {
        if (p.cd > 0) return 'cooldown';
        p.cd = 6;
        for (const j of NB8[i]) { const q = s.tiles[j].p; if (this.alive(q) && this.isPlant(q)) q.w = 100; }
        this.emit('splash', { i });
        return 'splash';
      }
      return null;
    },

    water(i) {
      const s = this.s;
      const targets = [i];
      if (s.up.can === 1) targets.push(...NB4[i]);
      if (s.up.can >= 2) targets.push(...NB8[i]);
      let any = false;
      for (const j of targets) {
        const q = s.tiles[j].p;
        if (this.alive(q) && this.isPlant(q)) { q.w = 100; any = true; }
      }
      if (any) this.emit('water', { i });
      return 'water';
    },

    harvest(i) {
      const s = this.s, p = s.tiles[i].p, P = ZG.PLANTS[p.id];
      const m = this.mods[i] || { value: 1 };
      const rhythm = this.relicCount('rhythm');
      if (s.combo.t > 0) s.combo.n++; else s.combo.n = 1;
      s.combo.t = 2 + 0.6 * rhythm;
      const comboMult = 1 + Math.min(s.combo.n - 1, 10) * (0.05 + 0.02 * rhythm);
      const val = P.value * m.value * Math.pow(1.15, s.up.sickle) * Math.pow(1.15, this.relicCount('sickle')) * comboMult;
      let spl = 0;
      if (P.spl > 0) spl = (P.spl + this.relicCount('rose')) * Math.pow(1.15, this.relicCount('hourglass'));
      if (this.isMarketEra()) s.stock[p.id] = (s.stock[p.id] || 0) + val;
      else { s.money += val; s.stats.earned += val; }
      this.addSplinters(spl);
      s.stats.harvests++;
      if (P.regrow) { p.ripe = false; p.g = 0; p.harvests++; }
      else s.tiles[i].p = null;
      this.emit('harvest', { i, val, spl, market: this.isMarketEra(), combo: s.combo.n });
      this.recompute();
      return 'harvest';
    },

    addSplinters(n) {
      if (!n) return;
      const s = this.s, before = s.splinters >= s.goal;
      s.splinters += n; s.stats.splinters += n;
      if (!before && s.splinters >= s.goal) this.emit('jumpReady');
    },

    buyUpgrade(id) {
      const c = this.upgradeCost(id);
      if (c === null || this.s.money < c) return false;
      this.s.money -= c; this.s.up[id]++;
      if (id === 'offers') this.fillOffers();
      this.emit('upgrade', { id });
      this.emit('offers');
      return true;
    },

    // ───────────── Markt (Mittelalter) ─────────────
    price(id) {
      if (!this.s.prices[id]) this.s.prices[id] = { m: rand(0.8, 1.2), tr: 0, hist: [] };
      return this.s.prices[id];
    },
    priceMult(id) { return this.price(id).m * (this.hasGlobal('marketday') ? 1.8 : 1); },
    updatePrices() {
      const ids = new Set([...this.E.pool.filter(id => ZG.PLANTS[id].kind !== 'building'), ...Object.keys(this.s.stock)]);
      for (const id of ids) {
        const pr = this.price(id);
        pr.tr = clamp(pr.tr * 0.85 + rand(-0.09, 0.09), -0.18, 0.18);
        pr.m = clamp(pr.m + pr.tr + (1 - pr.m) * 0.04, 0.35, 2.4);
        pr.hist.push(pr.m); if (pr.hist.length > 24) pr.hist.shift();
      }
      this.emit('prices');
    },
    sell(id) {
      const s = this.s, amt = s.stock[id] || 0;
      if (amt <= 0) return 0;
      const gain = amt * this.priceMult(id);
      s.money += gain; s.stats.earned += gain;
      delete s.stock[id];
      this.emit('sold', { id, gain });
      return gain;
    },
    sellAll() { let g = 0; for (const id of Object.keys(this.s.stock)) g += this.sell(id); return g; },

    // ───────────── Ereignisse ─────────────
    rollNextType() {
      const E = this.E, clover = this.relicCount('clover');
      const entries = Object.entries(E.events).map(([k, w]) => [k, ZG.EVENTS[k].good ? w * Math.pow(1.5, clover) : w]);
      this.s.nextType = weighted(entries);
    },
    forecast() { // Wettervorhersage im Mittelalter
      const s = this.s;
      if (s.era !== 1 || s.nextEvent > 12) return null;
      return ['hail', 'rain', 'drought', 'marketday'].includes(s.nextType) ? s.nextType : null;
    },

    plantTiles(filter) {
      const out = [];
      this.s.tiles.forEach((t, i) => { if (t.u && !t.ev && this.alive(t.p) && this.isPlant(t.p) && (!filter || filter(t.p, i))) out.push(i); });
      return out;
    },

    spawnEvent(type) {
      const s = this.s, EV = ZG.EVENTS[type];
      const tm = this.eventTimeMult();
      const loopExtra = s.loop >= 3 ? 1 : 0;
      const put = (i, t, c) => { s.tiles[i].ev = { type, t, max: t, c, cmax: c }; };
      let targets = [];
      switch (type) {
        case 'boar': {
          if (this.plantTiles(p => p.id === 'tuber').length) this.discover('tuber_hidden');
          targets = shuffle(this.plantTiles((p, i) => p.id !== 'tuber' && !this.mods[i].guard)).slice(0, 1 + loopExtra);
          if (this.plantTiles((p, i) => this.mods[i].guard).length) this.discover('fire_guard');
          targets.forEach(i => put(i, 8 * tm, 3));
          break;
        }
        case 'raven': {
          if (this.plantTiles(p => p.id === 'cabbage').length) this.discover('cabbage_tough');
          targets = shuffle(this.plantTiles((p, i) => p.id !== 'cabbage' && !this.mods[i].ravenGuard)).slice(0, 2 + Math.floor(Math.random() * 2) + loopExtra);
          targets.forEach(i => put(i, 5 * tm, 1));
          break;
        }
        case 'rats': {
          if (this.plantTiles(p => p.id === 'tuber').length) this.discover('tuber_hidden');
          if (this.plantTiles((p, i) => this.mods[i].ratGuard).length) this.discover('chili_hot');
          const cand = this.plantTiles((p, i) => p.id !== 'tuber' && !this.mods[i].ratGuard);
          const corn = cand.filter(i => s.tiles[i].p.id === 'corn');
          const count = 1 + Math.floor(Math.random() * 2) + loopExtra;
          targets = shuffle(corn).concat(shuffle(cand.filter(i => s.tiles[i].p.id !== 'corn'))).slice(0, count);
          if (corn.length && Math.random() < 0.4) targets = shuffle(cand).slice(0, count);
          targets.forEach(i => put(i, 6 * tm, 2));
          break;
        }
        case 'hail': case 'acidrain': {
          targets = shuffle(this.plantTiles()).slice(0, 3 + Math.floor(Math.random() * 3) + loopExtra);
          targets.forEach(i => put(i, 4.5 * tm, 1));
          break;
        }
        case 'curse': {
          targets = shuffle(this.plantTiles()).slice(0, 2 + Math.floor(Math.random() * 2) + loopExtra);
          targets.forEach(i => put(i, 7 * tm, 1));
          if (targets.length) this.emit('taunt', { kind: 'curse' });
          break;
        }
        case 'tax': {
          const free = s.tiles.map((t, i) => i).filter(i => s.tiles[i].u && !s.tiles[i].ev);
          targets = free.length ? [pick(free)] : [];
          targets.forEach(i => put(i, 7 * tm, 6));
          if (targets.length) this.emit('taunt', { kind: 'tax' });
          break;
        }
        case 'breakdown': {
          const mach = s.tiles.map((t, i) => i).filter(i => !s.tiles[i].ev && s.tiles[i].p && ['generator', 'sprinkler', 'lamp'].includes(s.tiles[i].p.id));
          targets = mach.length ? [pick(mach)] : [];
          targets.forEach(i => put(i, Infinity, 5));
          break;
        }
        case 'star': {
          const free = s.tiles.map((t, i) => i).filter(i => s.tiles[i].u && !s.tiles[i].ev);
          targets = free.length ? [pick(free)] : [];
          targets.forEach(i => { s.tiles[i].ev = { type, t: 4, max: 4, c: 1, cmax: 1 }; });
          break;
        }
        default: { // globale Ereignisse
          if (EV && EV.kind === 'global') {
            if (type === 'blackout' && !s.tiles.some(t => t.p && t.p.id === 'generator')) return this.spawnFallback();
            const ex = s.globals.find(g => g.type === type);
            if (ex) ex.t = Math.max(ex.t, EV.dur); else s.globals.push({ type, t: EV.dur, max: EV.dur });
            s.almanac.events[type] = true;
            this.emit('event', { type, targets: [] });
          }
          return;
        }
      }
      if (!targets.length) return this.spawnFallback(type);
      s.almanac.events[type] = true;
      this.emit('event', { type, targets });
    },
    spawnFallback(tried) {
      // Wenn ein Ereignis keine Ziele hat, passiert stattdessen eine Sternschnuppe – oder nichts.
      if (tried !== 'star' && Math.random() < 0.5) this.spawnEvent('star');
    },

    hitEvent(i) {
      const s = this.s, ev = s.tiles[i].ev;
      ev.c--;
      if (ev.c > 0) { this.emit('hit', { i, type: ev.type, left: ev.c }); return 'hit'; }
      s.tiles[i].ev = null;
      s.stats.evWon++;
      let reward = 0;
      if (ev.type === 'star') {
        reward = (4 + s.era * 3) * Math.pow(1.15, this.relicCount('hourglass')) * (1 + 0.3 * (s.loop - 1));
        this.addSplinters(reward);
      }
      this.emit('eventWon', { i, type: ev.type, reward });
      return 'eventWon';
    },

    failEvent(i) {
      const s = this.s, t = s.tiles[i], ev = t.ev, p = t.p;
      t.ev = null;
      if (ev.type === 'star') { this.emit('eventMissed', { i, type: 'star' }); return; }
      s.stats.evLost++;
      let what = '';
      switch (ev.type) {
        case 'boar': case 'rats':
          if (this.alive(p)) { t.p = null; what = 'gefressen'; }
          break;
        case 'raven':
          if (this.alive(p) && this.isPlant(p)) {
            if (p.ripe) { p.ripe = false; p.g = 0.3; } else p.g = Math.max(0, p.g - 0.5);
            what = 'angepickt';
          }
          break;
        case 'hail': case 'acidrain':
          if (this.alive(p) && this.isPlant(p)) {
            p.h -= (p.id === 'cabbage' ? 35 : 70);
            if (ev.type === 'acidrain') p.g = Math.max(0, p.g - 0.3);
            if (p.h <= 0) { p.h = 0; p.dead = true; p.ripe = false; what = 'zerstört'; } else what = 'beschädigt';
          }
          break;
        case 'curse':
          if (this.alive(p) && this.isPlant(p)) { p.dead = true; p.ripe = false; what = 'verwelkt'; }
          break;
        case 'tax': {
          let lost = 0;
          const ids = Object.keys(s.stock);
          if (ids.length) for (const id of ids) { const l = s.stock[id] * 0.35; s.stock[id] -= l; lost += l; }
          else { lost = s.money * 0.2; s.money -= lost; }
          what = 'kassiert: ' + Math.round(lost) + ' ◆';
          break;
        }
      }
      this.emit('eventLost', { i, type: ev.type, what });
      this.recompute();
    },

    // ───────────── Zeitsprung ─────────────
    canJump() { return this.s.splinters >= this.s.goal; },
    relicChoices() {
      return shuffle(Object.keys(ZG.RELICS)).slice(0, 3);
    },
    jump(relicId) {
      const s = this.s;
      if (!this.canJump()) return false;
      if (relicId && ZG.RELICS[relicId]) s.relics.push(relicId);
      s.stats.jumps++;
      let next = s.era + 1;
      if (next >= ZG.ERAS.length) { next = 0; s.loop++; }
      this.startEra(next);
      this.emit('jumped', { era: next, loop: s.loop });
      return true;
    },

    // ───────────── Speichern / Laden ─────────────
    serialize() { return JSON.stringify(this.s, (k, v) => v === Infinity ? '__INF__' : v); },
    deserialize(str) {
      const obj = JSON.parse(str, (k, v) => v === '__INF__' ? Infinity : v);
      if (!obj || obj.v !== SAVE_VERSION || !Array.isArray(obj.tiles)) throw new Error('Ungültiger Spielstand');
      this.s = obj;
      this.selected = null; this.shovel = false;
      this.fillOffers();
      this.recompute();
    },
    exportCode() {
      const json = this.serialize();
      const b = typeof btoa !== 'undefined' ? btoa(unescape(encodeURIComponent(json))) : Buffer.from(json).toString('base64');
      return 'ZG1-' + b;
    },
    importCode(code) {
      code = String(code).trim();
      if (!code.startsWith('ZG1-')) throw new Error('Kein Zeitgarten-Code');
      const b = code.slice(4);
      const json = typeof atob !== 'undefined' ? decodeURIComponent(escape(atob(b))) : Buffer.from(b, 'base64').toString();
      this.deserialize(json);
    },
  };

  if (typeof window !== 'undefined') window.ZG.Game = Game;
  if (typeof module !== 'undefined') module.exports = Game;
})();
