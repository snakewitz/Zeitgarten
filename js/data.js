/* ZEITGARTEN – Spieldaten: Zeitalter, Pflanzen, Ereignisse, Relikte, Story */
'use strict';

const ZG = (typeof window !== 'undefined' ? (window.ZG = window.ZG || {}) : (global.ZG = global.ZG || {}));

ZG.GRID = 6;            // Raster 6x6
ZG.START_AREA = [1, 4]; // Zeilen/Spalten 1..4 sind am Anfang frei (4x4)

ZG.ERAS = [
  {
    id: 'stone', name: 'Steinzeit', icon: '🦴', goal: 700,
    mechanic: 'Feuer & Nacht',
    mechanicText: 'Es wird regelmäßig Nacht. Nachts wachsen Pflanzen nur halb so schnell, außer neben einer brennenden Feuerstelle. Wildschweine kommen bevorzugt im Dunkeln.',
    pool: ['berry', 'fern', 'grain', 'flower', 'mush', 'tuber', 'fire'],
    events: { boar: 5, curse: 1.5, drought: 1.5, rain: 1.5, star: 1.5 },
    eventGap: [9, 18],
  },
  {
    id: 'medieval', name: 'Mittelalter', icon: '🏰', goal: 2000,
    mechanic: 'Markt & Wetter',
    mechanicText: 'Deine Ernte landet im Lager. Verkaufe sie auf dem Markt, wenn der Preis gut ist – die Preise schwanken ständig. Achte auf die Wettervorhersage!',
    pool: ['carrot', 'cabbage', 'lavender', 'apple', 'pumpkin', 'well', 'grain', 'berry', 'mush'],
    events: { raven: 4, hail: 3, tax: 2, curse: 1.5, marketday: 1.5, rain: 1, drought: 1, star: 1.5 },
    eventGap: [8, 16],
  },
  {
    id: 'industry', name: 'Industrie', icon: '🏭', goal: 4500,
    mechanic: 'Strom & Smog',
    mechanicText: 'Generatoren liefern Strom für Sprinkler und Lampen – aber nur, solange du Kohle schaufelst. Jeder laufende Generator erzeugt Smog, der deine Pflanzen bremst. Filterbäume helfen.',
    pool: ['corn', 'tomato', 'chili', 'sunflower', 'filtertree', 'generator', 'sprinkler', 'lamp', 'cabbage', 'pumpkin', 'tuber'],
    events: { rats: 4, breakdown: 3, acidrain: 2.5, blackout: 1.5, curse: 1.5, rain: 1, star: 1.5 },
    eventGap: [8, 15],
  },
];

/*
 * Pflanzen & Gebäude
 * grow: Sekunden bis reif · value: Ernte-Wert · spl: Zeitsplitter pro Ernte
 * water: Wasserverbrauch-Faktor · regrow: >0 = mehrjährig (Sekunden bis nächste Frucht)
 * spoil: Sekunden, bis reife Frucht verdirbt · stock: wie viele Samen pro Angebot
 */
ZG.PLANTS = {
  // ── Steinzeit ──
  berry:  { name: 'Beerenstrauch', emoji: '🍓', era: 0, cost: 6, grow: 9, value: 3, spl: 1, water: 1, regrow: 7, spoil: 10, stock: 3, weight: 3,
            desc: 'Mehrjährig. Trägt immer wieder Früchte.',
            syn: { berry_social: 'Gesellig: +25 % Wert je benachbartem Beerenstrauch.' } },
  fern:   { name: 'Farn', emoji: '🌿', era: 0, cost: 3, grow: 5, value: 1, spl: 0, water: 0.6, regrow: 0, spoil: 14, stock: 3, weight: 2.5,
            desc: 'Billig und genügsam.',
            syn: { fern_shade: 'Schatten: Nachbarn verbrauchen 30 % weniger Wasser.' } },
  grain:  { name: 'Wildgetreide', emoji: '🌾', era: 0, cost: 7, grow: 12, value: 6, spl: 2, water: 1, regrow: 0, spoil: 10, stock: 3, weight: 3,
            desc: 'Solide Ernte.',
            syn: { grain_field: 'Feld: +40 % Wert je direkt angrenzendem Getreide.' } },
  flower: { name: 'Wildblume', emoji: '🌼', era: 0, cost: 4, grow: 6, value: 2, spl: 0, water: 0.8, regrow: 0, spoil: 12, stock: 2, weight: 2,
            desc: 'Hübsch – und nützlich?',
            syn: { flower_pollen: 'Bestäubung: Nachbarn erhalten +20 % Wert.' } },
  mush:   { name: 'Pilz', emoji: '🍄', era: 0, cost: 9, grow: 14, value: 6, spl: 2, water: 0.4, regrow: 10, spoil: 9, stock: 2, weight: 2,
            desc: 'Mehrjährig. Braucht kaum Wasser.',
            syn: { mush_shade: 'Feucht & dunkel: wächst doppelt so schnell neben Farn.',
                   mush_fire: 'Hitzescheu: wächst nicht neben einer brennenden Feuerstelle.' } },
  tuber:  { name: 'Knolle', emoji: '🥔', era: 0, cost: 12, grow: 22, value: 16, spl: 5, water: 1.1, regrow: 0, spoil: 16, stock: 1, weight: 1.5,
            desc: 'Langsam, aber wertvoll.',
            syn: { tuber_hidden: 'Unterirdisch: Wildtiere und Ratten ignorieren sie.',
                   tuber_soil: 'Lockerer Boden: Nachbarn wachsen 15 % schneller.' } },
  fire:   { name: 'Feuerstelle', emoji: '🔥', era: 0, kind: 'building', cost: 18, stock: 1, weight: 1.6,
            desc: 'Gebäude. Klicken = Holz nachlegen (1 ◆). Brennt nur mit Holz.',
            syn: { fire_warm: 'Wärme: Nachbarn wachsen 50 % schneller – auch nachts.',
                   fire_guard: 'Schutz: Wildtiere meiden Felder neben dem Feuer.' } },

  // ── Mittelalter ──
  carrot:   { name: 'Karotte', emoji: '🥕', era: 1, cost: 4, grow: 6, value: 3, spl: 1, water: 0.9, regrow: 0, spoil: 10, stock: 3, weight: 3,
              desc: 'Schnell und günstig.',
              syn: { carrot_mix: 'Mischkultur: doppelter Wert neben Kohl.' } },
  cabbage:  { name: 'Kohl', emoji: '🥬', era: 1, cost: 7, grow: 10, value: 6, spl: 2, water: 1.2, regrow: 0, spoil: 12, stock: 3, weight: 3,
              desc: 'Robust. Sehr robust.',
              syn: { cabbage_tough: 'Zäh: Raben ignorieren Kohl, Hagel macht nur halben Schaden.' } },
  lavender: { name: 'Lavendel', emoji: '🌸', era: 1, cost: 7, grow: 8, value: 3, spl: 1, water: 0.7, regrow: 0, spoil: 12, stock: 2, weight: 2,
              desc: 'Duftet nach Ruhe.',
              syn: { lav_scent: 'Duft: Nachbarn +20 % Wert, Raben meiden Nachbarn.' } },
  apple:    { name: 'Apfelbaum', emoji: '🍎', era: 1, cost: 28, grow: 24, value: 11, spl: 3, water: 1.3, regrow: 13, spoil: 12, stock: 1, weight: 1.5,
              desc: 'Mehrjährig. Teuer, aber zuverlässig.',
              syn: { apple_crown: 'Baumkrone: Nachbarn verbrauchen 25 % weniger Wasser, wachsen aber 10 % langsamer.' } },
  pumpkin:  { name: 'Kürbis', emoji: '🎃', era: 1, cost: 16, grow: 28, value: 30, spl: 6, water: 1.8, regrow: 0, spoil: 14, stock: 1, weight: 1.5,
              desc: 'Riesig und sehr durstig.',
              syn: { pumpkin_compost: 'Kompost: +50 % Wert neben einem Pilz.' } },
  well:     { name: 'Brunnen', emoji: '⛲', era: 1, kind: 'building', cost: 25, stock: 1, weight: 1.4,
              desc: 'Gebäude. Klicken = gießt alle 8 Nachbarn (6 s Abklingzeit).',
              syn: { well_splash: 'Platsch: Ein Klick gießt alle 8 Nachbarn.' } },

  // ── Industrie ──
  corn:       { name: 'Mais', emoji: '🌽', era: 2, cost: 10, grow: 10, value: 8, spl: 2, water: 1, regrow: 0, spoil: 10, stock: 3, weight: 3,
                desc: 'Massenware.',
                syn: { corn_mono: 'Monokultur: +20 % Wert je benachbartem Mais – Ratten lieben ihn aber.' } },
  tomato:     { name: 'Tomate', emoji: '🍅', era: 2, cost: 22, grow: 16, value: 13, spl: 3, water: 1.3, regrow: 9, spoil: 9, stock: 2, weight: 2,
                desc: 'Mehrjährig. Mag es warm.',
                syn: { tomato_warm: 'Wärmeliebend: +60 % Wachstum neben einer Lampe.' } },
  chili:      { name: 'Chili', emoji: '🌶️', era: 2, cost: 14, grow: 12, value: 11, spl: 3, water: 0.8, regrow: 0, spoil: 12, stock: 2, weight: 2,
                desc: 'Scharf!',
                syn: { chili_hot: 'Scharf: Ratten meiden alle Nachbarn.' } },
  sunflower:  { name: 'Sonnenblume', emoji: '🌻', era: 2, cost: 12, grow: 14, value: 10, spl: 2, water: 1, regrow: 0, spoil: 12, stock: 2, weight: 2,
                desc: 'Braucht klare Luft.',
                syn: { sun_clean: 'Lichthungrig: +50 % Wert, solange der Smog unter 30 % liegt.' } },
  filtertree: { name: 'Filterbaum', emoji: '🌲', era: 2, cost: 30, grow: 20, value: 4, spl: 1, water: 1, regrow: 18, spoil: 14, stock: 1, weight: 1.5,
                desc: 'Mehrjährig. Reinigt die Luft.',
                syn: { tree_filter: 'Luftfilter: senkt den Smog, solange er gesund ist.' } },
  generator:  { name: 'Generator', emoji: '🏭', era: 2, kind: 'building', cost: 40, stock: 1, weight: 1.6,
                desc: 'Gebäude. Klicken = Kohle schaufeln (1 ◆). Liefert 3 ⚡, macht Smog.',
                syn: { gen_power: 'Strom: liefert 3 ⚡ solange Kohle brennt.' } },
  sprinkler:  { name: 'Sprinkler', emoji: '🚿', era: 2, kind: 'building', cost: 30, stock: 1, weight: 1.4, power: 1,
                desc: 'Gebäude. Braucht 1 ⚡. Hält sich und alle Nachbarn feucht.',
                syn: { spr_water: 'Bewässerung: Nachbarn werden automatisch gegossen.' } },
  lamp:       { name: 'Lampe', emoji: '💡', era: 2, kind: 'building', cost: 26, stock: 1, weight: 1.4, power: 1,
                desc: 'Gebäude. Braucht 1 ⚡. Nachbarn wachsen schneller.',
                syn: { lamp_grow: 'Kunstlicht: Nachbarn wachsen 60 % schneller.' } },
};

/* Ereignisse */
ZG.EVENTS = {
  boar:      { name: 'Wildschwein', emoji: '🐗', kind: 'tile', good: false, desc: 'Will deine Pflanze fressen. 3× klicken zum Verjagen!' },
  raven:     { name: 'Raben', emoji: '🐦', kind: 'tile', good: false, desc: 'Picken an deinen Pflanzen. Schnell wegklicken!' },
  rats:      { name: 'Ratten', emoji: '🐀', kind: 'tile', good: false, desc: 'Nagen alles an. 2× klicken!' },
  hail:      { name: 'Hagel', emoji: '🧊', kind: 'tile', good: false, desc: 'Markierte Felder rechtzeitig abdecken (klicken)!' },
  acidrain:  { name: 'Säureregen', emoji: '☣️', kind: 'tile', good: false, desc: 'Markierte Felder rechtzeitig abdecken (klicken)!' },
  curse:     { name: 'Seforas Fluch', emoji: '🖤', kind: 'tile', good: false, desc: 'Verfluchte Pflanzen welken – klick den Fluch weg!' },
  tax:       { name: 'Steuereintreiber', emoji: '💰', kind: 'tile', good: false, desc: 'Seforas Steuereintreiber! 6× klicken, sonst ist ein Teil des Lagers weg.' },
  breakdown: { name: 'Maschinenschaden', emoji: '🔧', kind: 'tile', good: false, desc: 'Eine Maschine ist kaputt. 5× klicken zum Reparieren.' },
  star:      { name: 'Sternschnuppe', emoji: '✨', kind: 'tile', good: true, desc: 'Schnell klicken für Bonus-Zeitsplitter!' },
  drought:   { name: 'Dürre', emoji: '☀️', kind: 'global', good: false, dur: 20, desc: 'Doppelter Wasserverbrauch.' },
  rain:      { name: 'Regenschauer', emoji: '🌧️', kind: 'global', good: true, dur: 8, desc: 'Alles wird gegossen.' },
  marketday: { name: 'Markttag', emoji: '🎪', kind: 'global', good: true, dur: 18, desc: 'Alle Preise ×1,8!' },
  blackout:  { name: 'Stromausfall', emoji: '🌑', kind: 'global', good: false, dur: 10, desc: 'Generatoren liefern keinen Strom.' },
};

/* Relikte – werden über alle Zeitalter mitgenommen (stapelbar) */
ZG.RELICS = {
  tear:      { name: 'Seforas Träne', emoji: '💧', desc: '−12 % Wasserverbrauch' },
  sunstone:  { name: 'Sonnenstein', emoji: '🌞', desc: '+12 % Wachstum' },
  sickle:    { name: 'Goldene Sichel', emoji: '🌙', desc: '+15 % Ernte-Wert' },
  hourglass: { name: 'Zeitsanduhr', emoji: '⏳', desc: '+15 % Zeitsplitter' },
  purse:     { name: 'Alter Geldbeutel', emoji: '👛', desc: '+25 ◆ Startgeld in jedem Zeitalter' },
  amulet:    { name: 'Schutzamulett', emoji: '🧿', desc: 'Du hast 25 % mehr Zeit bei Ereignissen' },
  thumb:     { name: 'Grüner Daumen', emoji: '👍', desc: 'Pflanzen welken 30 % langsamer' },
  seedbag:   { name: 'Samenbeutel', emoji: '🎒', desc: '−10 % Samenpreise' },
  clover:    { name: 'Kleeblatt', emoji: '🍀', desc: 'Gute Ereignisse kommen häufiger' },
  jar:       { name: 'Einmachglas', emoji: '🫙', desc: 'Reife Früchte verderben 30 % langsamer' },
  rose:      { name: 'Schwarze Rose', emoji: '🥀', desc: '+1 Zeitsplitter pro Ernte mit mindestens 1 Splitter' },
  rhythm:    { name: 'Taktstock', emoji: '🎼', desc: 'Ernte-Kette hält länger und wird stärker' },
};

/* Upgrades in der Werkstatt (gelten pro Zeitalter) */
ZG.UPGRADES = {
  can:    { name: 'Große Gießkanne', emoji: '🪣', max: 2, cost: l => [45, 160][l],
            desc: l => l === 0 ? 'Gießen trifft auch die 4 direkten Nachbarn.' : 'Gießen trifft alle 8 Nachbarn.' },
  sickle: { name: 'Scharfe Sichel', emoji: '🔪', max: 5, cost: l => Math.round(30 * Math.pow(1.85, l)),
            desc: () => '+15 % Ernte-Wert' },
  fert:   { name: 'Dünger', emoji: '🧪', max: 5, cost: l => Math.round(35 * Math.pow(1.85, l)),
            desc: () => '+12 % Wachstum' },
  offers: { name: 'Samenhändler', emoji: '🛒', max: 3, cost: l => Math.round(40 * Math.pow(2.1, l)),
            desc: () => '+1 Samen-Angebot' },
};

/* Story */
ZG.STORY = {
  intro: [
    { who: 'sefora', text: 'Du. Ja, genau du. Du bist mitten durch meinen Garten getrampelt. Über meine schwarzen Rosen.' },
    { who: 'sefora', text: 'Weißt du, wie lange es dauert, schwarze Rosen zu züchten? Sie wachsen nur in absoluter Traurigkeit.' },
    { who: 'sefora', text: 'Also verfluche ich dich. Du wirst gärtnern. Durch alle Zeiten. Für immer. 🖤' },
    { who: 'sefora', text: 'Und glaub ja nicht, dass ich dich in Ruhe lasse.' },
    { who: 'narrator', text: 'Ein kalter Wind. Alles dreht sich. Als du die Augen öffnest, liegt vor dir ein Stück Erde … in der Steinzeit.' },
  ],
  jump: [
    [ // nach Steinzeit
      { who: 'sefora', text: 'Hm. Du hast tatsächlich Beeren gezüchtet. Mit einem Stock. Wie … rührend.' },
      { who: 'sefora', text: 'Mal sehen, wie du mit Steuern klarkommst.' },
    ],
    [ // nach Mittelalter
      { who: 'sefora', text: 'Kohl. Immer nur Kohl. Ich HASSE Kohl.' },
      { who: 'sefora', text: 'Weiter. Ich will Rauch sehen. Und Rost.' },
    ],
    [ // nach Industrie → Zeitschleife
      { who: 'sefora', text: 'Du denkst, du bist fertig? Süß.' },
      { who: 'sefora', text: 'Der Fluch ist ein Kreis, Gärtner. Endlos. Wie meine Traurigkeit.' },
      { who: 'narrator', text: 'Die Zeit faltet sich zusammen. Du bist wieder in der Steinzeit – aber alles ist ein bisschen schneller, ein bisschen wilder.' },
    ],
  ],
  taunts: {
    curse: ['Ups. War das deine Pflanze?', 'Ich langweile mich. Also verfluche ich Gemüse.', 'Welke, kleine Pflanze, welke. 🖤', 'Das ist nichts Persönliches. Doch, ist es.'],
    tax: ['Mein Steuereintreiber ist sehr … gründlich.', 'Ein Fluch kostet. Du zahlst.'],
    jumpReady: ['Das Zeitportal flackert. Na los, spring schon.', 'Du hast genug Splitter. Ich bin gespannt.'],
    idle: ['Gieß gefälligst deine Pflanzen.', 'Ich sehe alles, Gärtner.', 'Meine Rosen würden nie so aussehen.'],
    starGone: ['Zu langsam. Die Sternschnuppe gehört jetzt mir.'],
  },
};

if (typeof module !== 'undefined') module.exports = ZG;
