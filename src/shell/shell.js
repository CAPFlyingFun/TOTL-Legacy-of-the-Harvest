  /* ChatGPT's approved UI shell (menus, HUD, settings, research, dialogs).
     Kept as plain JavaScript on purpose so its look and behaviour stay exactly as approved.
     ENGINE SLOT (Claude, v0.3.0): the TypeScript engine (src/game.ts) plugs in through
     TeamOrangeShell.registerEngine(). source = 'demo' runs ChatGPT's DemoEngine on the 2D
     #arena canvas (the mid-match preview); source = 'real' shows the Three.js #arena3d
     canvas and hands the HUD and controls to the engine.
     ENGINE HANDOFF: all simulation data below is mock-only. Keep views/CSS and replace DemoEngine.
   Shell emits `tovl:action` with {type,payload}; integration can listen and call Shell.renderBattle(snapshot).
   State fields: time,orange,points,cap,mode,units,player,aim,selected,zoom,paused. Coordinates normalized 0..1.
   No networking or libraries. Assets are small WebP crops from the user-approved UI concept (not final sprites). */
  (() => {
   'use strict';
   const $ = s => document.querySelector(s),
    $$ = s => [...document.querySelectorAll(s)];
   const defaults = {
    sfx: 80,
    music: 60,
    quality: 'High',
    fps: true,
    vfx: true,
    scheme: 'Virtual Stick + Aim',
    assist: true,
    haptics: true,
    leftHand: false,
    orbitCam: true, // v0.3.15/16: one-finger 3D camera orbit on the right half (Manual)
    stickMode: 'Floating', // v0.3.16: movement stick on the left half: Floating or Fixed
    contrast: false,
    large: false,
    reduced: false,
    colorblind: false,
    shake: false
   };
   const initial = {
    gems: 1280,
    coins: 2750,
    xp: 240,
    levels: {
     auto: 1,
     hp: 2,
     atk: 2,
     income: 1,
     cannon: 1,
     minion: 2
    },
    settings: defaults
   };
   let save;
   try {
    let s = JSON.parse(localStorage.getItem('tovl-shell-v1') || 'null');
    save = {
     ...initial,
     ...s,
     levels: {
      ...initial.levels,
      ...s?.levels
     },
     settings: {
      ...defaults,
      ...s?.settings
     }
    }
   } catch {
    save = structuredClone(initial)
   }
   const persist = () => {
    try {
     localStorage.setItem('tovl-shell-v1', JSON.stringify(save))
    } catch {}
   };
   const fmt = n => Math.floor(n).toLocaleString();
   const emit = (type, payload = {}) => window.dispatchEvent(new CustomEvent('tovl:action', {
    detail: {
     type,
     payload
    }
   }));
   let current = 'home',
    history = [],
    toastTimer;
   // Engine slot: which battle owns the canvas right now.
   let engine = null,
    source = 'demo';
   const real = () => source === 'real' && engine;

   // v0.3.45 notifications: centre top, just under the top bar (under the score bar in a battle);
   // slide down 0.4 s, stay ~2.5 s, slide back up. A new one stacks above the older ones (max 3).
   function toast(s) {
    const box = $('#toasts');
    if (!box) return;
    // the same text already showing: just keep it up longer
    const same = [...box.children].find(t => t.dataset.text === s && !t.classList.contains('out'));
    if (same) { clearTimeout(same._t); same._t = setTimeout(() => dropToast(same), 2500); return; }
    const t = document.createElement('div');
    t.className = 'note';
    t.dataset.text = s;
    t.setAttribute('role', 'status');
    t.textContent = s;
    box.prepend(t);
    placeToasts();
    requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('in')));
    t._t = setTimeout(() => dropToast(t), 2500);
    while (box.children.length > 3) box.lastElementChild.remove();
   }
   function dropToast(t) {
    t.classList.remove('in'); t.classList.add('out');
    setTimeout(() => t.remove(), 420);
   }
   /** Sit just under whatever bar is at the top of this screen. */
   function placeToasts() {
    const box = $('#toasts');
    const bar = current === 'battle' ? $('#battle .battle-meta') : $('#top');
    const r = bar && bar.offsetParent !== null ? bar.getBoundingClientRect() : null;
    box.style.top = (r ? Math.round(r.bottom + 8) : 12) + 'px';
   }

   function profile() {
    $('#gems').textContent = fmt(save.gems);
    $('#coins').textContent = fmt(save.coins);
    { const t = $('#tokens'); if (t) t.textContent = fmt(save.tokens ?? 0); }
    $('#profile-level').textContent = `Lv. ${Math.floor(save.xp/100)+1} · Commander`;
    $('#xp-fill').style.width = `${save.xp%100}%`;
   }

   function go(page, {
    back = false
   } = {}) {
    if (!$('#' + page)?.classList.contains('screen')) return;
    if (current === page) return;
    if (!back) history.push(current);
    if (current === 'battle' && page !== 'battle') real() ? engine.pause(true) : DemoEngine.pause(true);
    current = page;
    $$('.screen').forEach(e => e.classList.toggle('active', e.id === page));
    $('#app').classList.toggle('in-battle', page === 'battle');
    window.scrollTo(0, 0);
    if (page === 'battle') {
     real() ? engine.pause(false) : DemoEngine.pause(false);
     requestAnimationFrame(draw)
    }
    if (page === 'upgrades') renderResearch();
    if (page === 'settings') syncSettings();
    emit('navigate', {
     page
    });
   }

   function back() {
    go(history.pop() || 'home', {
     back: true
    })
   }
   $$('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));
   $$('[data-back]').forEach(b => b.addEventListener('click', back));

   // v0.3.45 popups: screen centre over a dimmed background, 0.4 s fade (CSS); opts.check = a checkbox
   function modal(title, text, actions, opts) {
    $('#modal-title').textContent = title;
    $('#modal-text').textContent = text;
    const chk = $('#modal-check');
    if (opts && opts.check) {
     chk.hidden = false;
     const box = chk.querySelector('input');
     box.checked = !!opts.check.checked;
     chk.querySelector('span').textContent = opts.check.label;
     box.onchange = () => opts.check.onChange(box.checked);
    } else chk.hidden = true;
    $('#modal-actions').replaceChildren(...actions.map(a => {
     let b = document.createElement('button');
     b.textContent = a[0];
     if (a[2]) b.className = 'primary cyan';
     b.onclick = () => {
      closeModal();
      a[1]()
     };
     return b
    }));
    $('#modal').classList.add('open');
    $('#modal-actions button')?.focus()
   }

   function closeModal() {
    $('#modal').classList.remove('open')
   }

   function applySettings() {
    let s = save.settings;
    document.body.classList.toggle('large-ui', s.large);
    document.body.classList.toggle('contrast', s.contrast);
    document.body.classList.toggle('reduced', s.reduced);
    $('#controls').style.flexDirection = s.leftHand ? 'row-reverse' : 'row';
    if (current === 'battle') draw()
   }

   function syncSettings() {
    $$('[data-setting]').forEach(e => {
     let v = save.settings[e.dataset.setting];
     if (e.type === 'checkbox') e.checked = v;
     else e.value = v;
     if (e.type === 'range') e.nextElementSibling.textContent = v + '%'
    });
    $$('[data-seg] button').forEach(b => b.classList.toggle('on', b.dataset.value === save.settings[b.parentElement.dataset.seg]));
    applySettings()
   }
   $$('[data-setting]').forEach(e => e.addEventListener('input', () => {
    let v = e.type === 'checkbox' ? e.checked : e.type === 'range' ? Number(e.value) : e.value;
    save.settings[e.dataset.setting] = v;
    if (e.type === 'range') e.nextElementSibling.textContent = v + '%';
    persist();
    applySettings();
    emit('setting', {
     key: e.dataset.setting,
     value: v
    })
   }));
   $$('[data-seg] button').forEach(b => b.onclick = () => {
    save.settings[b.parentElement.dataset.seg] = b.dataset.value;
    persist();
    syncSettings();
    emit('setting', {
     key: b.parentElement.dataset.seg,
     value: b.dataset.value
    })
   });
   $$('[data-setting-tab]').forEach(b => b.onclick = () => {
    $$('[data-setting-tab]').forEach(x => x.classList.toggle('on', x === b));
    $$('[data-setting-page]').forEach(x => x.classList.toggle('active', x.dataset.settingPage === b.dataset.settingTab))
   });
   // v0.3.125 START OVER (Joshua: "clear only battle, farm, or all data (like a factory reset)")
   const wipe = test => { try { const ks = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && test(k)) ks.push(k); } ks.forEach(k => localStorage.removeItem(k)); return ks.length; } catch { return 0; } };
   $('#reset').onclick = () => modal('Reset battle progress?', 'Your Commander level, research, gems, and Test Battle\'s ⬢ and upgrades go back to the start. Careers and settings are kept.', [
    ['Reset', () => {
     save = { ...structuredClone(initial), settings: save.settings };
     persist();
     profile();
     syncSettings();
     // (Test Battle's ⬢, upgrades, unit slots and loadout; a saved Test Battle to resume)
     try { window.TOVL?.game?.progress?.devReset(); } catch { /* (no game yet) */ }
     wipe(k => k === 'tovl-progress-v1' || k === 'tovl-saved-match');
     toast('Battle progress reset')
    }, true],
    ['Cancel', () => {}]
   ]);
   $('#reset-farm').onclick = () => modal('Reset the farm?', 'Every career slot is deleted: farms, money, planters, bots, story and their upgrades. This cannot be undone.', [
    ['Continue', () => setTimeout(() => modal('Delete every career?', 'Last check: all three career slots will be empty.', [
     ['Delete them', () => {
      const n = wipe(k => k.startsWith('totl-career') || k.startsWith('totl-homestead-'));
      toast(n ? 'Every career deleted' : 'No careers to delete')
     }, true],
     ['Cancel', () => {}]
    ]), 0), true],
    ['Cancel', () => {}]
   ]);
   $('#reset-all').onclick = () => modal('Factory reset?', 'Everything this game keeps on this device is deleted: battle progress, every career, settings and HUD layouts.', [
    ['Continue', () => setTimeout(() => modal('Delete all data?', 'Last check: the game starts again as on the first day.', [
     ['Delete everything', () => {
      try { localStorage.clear(); sessionStorage.clear(); } catch { /* (no storage) */ }
      location.reload()
     }, true],
     ['Cancel', () => {}]
    ]), 0), true],
    ['Cancel', () => {}]
   ]);
   const research = {
    auto: {
     name: 'Automation',
     icon: '⚙',
     desc: 'Unlock independent target acquisition and automatic weapon control.',
     cost: 300,
     max: 3
    },
    hp: {
     name: 'Tile HP',
     icon: '▤',
     desc: 'Research additional defensive options for your territory.',
     cost: 260,
     max: 3
    },
    atk: {
     name: 'ATK',
     icon: '⚔',
     desc: 'Research stronger paint-piercing options. Global Paint ATK itself is bought above, between competitions.',
     cost: 320,
     max: 3
    },
    income: {
     name: 'Base Income',
     icon: '⬢',
     desc: 'Unlock additional economy options for your team.',
     cost: 240,
     max: 3
    },
    cannon: {
     name: 'Cannon',
     icon: '◉',
     desc: 'Unlock artillery research and future merge options.',
     cost: 280,
     max: 3
    },
    minion: {
     name: 'Minions',
     icon: '♟',
     desc: 'Unlock improved squad behaviors and future merge options.',
     cost: 220,
     max: 3
    }
   };
   let selectedResearch = 'atk';

   function renderResearch() {
    let tree = $('#tree');
    tree.querySelectorAll('.node').forEach(n => n.remove());
    Object.entries(research).forEach(([id, r]) => {
     let b = document.createElement('button');
     b.className = 'node' + (selectedResearch === id ? ' selected' : '');
     b.dataset.id = id;
     b.setAttribute('aria-label', `${r.name} level ${save.levels[id]} of ${r.max}`);
     b.innerHTML = `<span>${r.icon}</span><strong>${r.name}</strong><small>Lv. ${save.levels[id]}/${r.max}</small>`;
     b.onclick = () => {
      selectedResearch = id;
      renderResearch()
     };
     tree.append(b)
    });
    let r = research[selectedResearch],
     lv = save.levels[selectedResearch];
    $('#research-detail').innerHTML = `<div class="desc"><strong>${r.icon} ${r.name} · Lv. ${lv}${lv<r.max?' → '+(lv+1):' · MAX'}</strong><p>${r.desc}</p></div><button class="primary" ${lv>=r.max||save.gems<r.cost?'disabled':''}>${lv>=r.max?'Max level':`Research ◆ ${r.cost}`}</button>`;
    $('#research-detail button').onclick = () => {
     if (lv >= r.max || save.gems < r.cost) return;
     save.gems -= r.cost;
     save.levels[selectedResearch]++;
     persist();
     profile();
     renderResearch();
     emit('research', {
      id: selectedResearch,
      level: save.levels[selectedResearch]
     });
     toast('Research complete (demo)')
    };
    renderTeam()
   }
   $$('[data-up-tab]').forEach(b => b.onclick = () => {
    $$('[data-up-tab]').forEach(x => x.classList.toggle('on', x === b));
    $('#tree-view').classList.toggle('hidden', b.dataset.upTab !== 'tree');
    $('#team-view').classList.toggle('hidden', b.dataset.upTab !== 'team')
   });
   const cards = [{
    id: 'soldier',
    name: 'Rapid Turret',
    cost: 3,
    type: 'turret',
    img: 'assets/ui/card-rapid-gun.webp'
   }, {
    id: 'drone',
    name: 'Scout',
    cost: 2,
    type: 'drone',
    img: 'assets/ui/card-scout.webp'
   }, {
    id: 'cannon',
    name: 'Cannon',
    cost: 5,
    type: 'cannon',
    img: 'assets/ui/card-cannon.webp'
   }, {
    id: 'tower',
    name: 'Shield Wall',
    cost: 3,
    type: 'tower',
    img: 'assets/ui/card-shield-wall.webp'
   }, {
    id: 'table',
    name: 'Reload Table',
    cost: 2,
    type: 'table',
    img: 'assets/ui/card-reload-table.webp'
   }];

   function renderTeam() {
    $('#team-list').innerHTML = cards.map(c => `<div class="panel team-item"><img src="${c.img}" alt=""><div class="grow"><strong>${c.name}</strong><p>${c.type==='drone'?'Mobile RTS unit':'Stationary defense'}</p><span class="pill">Research Lv. ${c.id==='cannon'?save.levels.cannon:1}</span></div></div>`).join('')
   }
   const makeUnits = () => [{
    x: .20,
    y: .19,
    team: 0,
    type: 'cannon',
    hp: 1
   }, {
    x: .31,
    y: .36,
    team: 0,
    type: 'soldier',
    hp: .76
   }, {
    x: .30,
    y: .42,
    team: 0,
    type: 'soldier',
    hp: .91
   }, {
    x: .80,
    y: .31,
    team: 1,
    type: 'cannon',
    hp: .93
   }, {
    x: .65,
    y: .27,
    team: 1,
    type: 'soldier',
    hp: .8
   }, {
    x: .72,
    y: .43,
    team: 1,
    type: 'soldier',
    hp: .84
   }, {
    x: .67,
    y: .10,
    team: 1,
    type: 'drone',
    hp: 1
   }, {
    x: .19,
    y: .85,
    team: 0,
    type: 'tower',
    hp: 1
   }, {
    x: .80,
    y: .85,
    team: 1,
    type: 'tower',
    hp: 1
   }];
   let battle = {
    time: 130,
    orange: 52,
    points: 5,
    cap: 20,
    mode: 'auto',
    units: makeUnits(),
    player: {
     x: .36,
     y: .68
    },
    aim: {
     x: .62,
     y: .58
    },
    selected: null,
    zoom: 1,
    paused: true,
    mid: true,
    mission: 0
   };
   let running = false,
    last = 0,
    acc = 0,
    shotUntil = 0;
   const DemoEngine = {
    start({
     mid = true,
     mission = 0
    } = {}) {
     source = 'demo';
     setBattleChrome();
     battle = {
      time: mid ? 130 : Number($('#duration').value),
      orange: mid ? 52 : 50,
      points: 5,
      cap: 20,
      mode: mission === 1 ? 'manual' : $('#startmode').value,
      units: mid ? makeUnits() : makeUnits().filter(u => u.type === 'tower'),
      player: {
       x: .36,
       y: .68
      },
      aim: {
       x: .62,
       y: .58
      },
      selected: null,
      zoom: 1,
      paused: false,
      mid,
      mission
     };
     running = true;
     acc = 0;
     last = performance.now();
     $('#arena-wrap').classList.remove('reference');
     $('#art-toggle').textContent = 'Art';
     $('#arena-label').textContent = 'MOCK BATTLE · NO AI';
     go('battle');
     renderBattle();
     emit('battle-start', {
      mid,
      mission,
      difficulty: $('#difficulty').value,
      duration: battle.time,
      mode: battle.mode
     });
    },
    pause(v) {
     battle.paused = v;
     last = performance.now()
    },
    select(id) {
     battle.selected = battle.selected === id ? null : id;
     renderBattle();
     emit('select-card', {
      id: battle.selected
     })
    },
    place(x, y) {
     let c = cards.find(c => c.id === battle.selected);
     if (!c) return false;
     if (battle.points < c.cost) {
      toast('Not enough battle points');
      return true
     }
     if (x > front(y)) {
      toast('Place on your own territory');
      return true
     }
     battle.points -= c.cost;
     battle.units.push({
      x,
      y,
      team: 0,
      type: c.type,
      hp: 1
     });
     battle.selected = null;
     renderBattle();
     emit('place', {
      id: c.id,
      x,
      y
     });
     toast(c.name + ' placed (visual only)');
     return true
    },
    move(dx, dy) {
     battle.player.x = Math.max(.035, Math.min(.965, battle.player.x + dx));
     battle.player.y = Math.max(.035, Math.min(.965, battle.player.y + dy));
     emit('move', {
      x: battle.player.x,
      y: battle.player.y
     });
     draw()
    },
    fire() {
     shotUntil = performance.now() + 220;
     draw();
     emit('fire', {
      ...battle.aim
     });
    },
    end() {
     if (!running) return;
     running = false;
     battle.paused = true;
     save.xp += 40;
     save.gems += 60;
     persist();
     profile();
     $('#result-title').textContent = battle.orange === 50 ? 'Draw preview' : battle.orange > 50 ? 'Victory preview' : 'Defeat preview';
     $('#result-score').textContent = `${battle.orange}% – ${100-battle.orange}%`;
     go('results');
     emit('battle-end', {
      orange: battle.orange
     })
    }
   };

   function front(y) {
    return battle.mid ? .52 + .055 * Math.sin(y * 19) + .026 * Math.cos(y * 39) : .5
   }

   let lastDeckKey = '';
   function renderBattle() {
    let s = battle;
    $('#orange-score').style.width = s.orange + '%';
    let lettuce = s.lettuce ?? 100 - s.orange;
    $('#green-score').style.width = lettuce + '%';
    // v0.3.20: one decimal (50.3% – 49.7%)
    $('#orange-percent').textContent = Number(s.orange).toFixed(1) + '%';
    $('#green-percent').textContent = Number(lettuce).toFixed(1) + '%';
    // v0.3.27: overtime shows "OT" and the overtime left
    $('#timer').textContent = `${s.overtime ? 'OT' : '◷'} ${Math.floor(s.time/60)}:${String(s.time%60).padStart(2,'0')}`;
    $('#timer').classList.toggle('overtime', !!s.overtime);
    $('#points').textContent = Math.floor(s.points);
    // v0.3.27: equipment slots in use beside the points cap (live engine only)
    // v0.3.31: SLOTS (capacity used, ▦ violet) and the pieces deployed are shown apart
    $('#energy-cap').innerHTML = 'MAX ' + s.cap + (s.slotCap ? ` <span class="slots" title="Equipment slots used / capacity">▦ SLOTS ${s.slots}/${s.slotCap}</span> <span class="deployed" title="Pieces of equipment deployed">⚙ ${s.deployed ?? 0}</span>` : '');
    if (!real()) $('#energy-track').innerHTML = Array.from({ // v0.3.29: the live engine draws its own SVG bar
     length: 10
    }, (_, i) => { // v0.3.13: partly filled segment, e.g. 5/20 = 2.5 segments
     let f = Math.max(0, Math.min(1, s.points / s.cap * 10 - i));
     return f >= 1 ? '<i class="filled"></i>' : f > 0 ? `<i class="partial" style="--fill:${f.toFixed(2)}"></i>` : '<i></i>';
    }).join('');
    $('#battle-mission').textContent = s.mission ? 'MISSION 0' + s.mission : (s.label || 'DEMO / 1v1');
    $('#battle-mode').textContent = s.mode.toUpperCase();
    $('#control-mode').textContent = ({
     manual: '🎮 Manual',
     semi: '🎯 Semi-Auto',
     assisted: '🎯 Semi-Auto',
     auto: '🤖 Auto'
    })[s.mode];
    $('#control-mode').classList.toggle('active-mode', s.mode === 'auto');
    // v0.3.27: rebuild the card row only when what it shows changes (selection /
    // affordability) — rebuilding it every HUD update could swallow a tap
    // v0.3.31: every card shows its ENERGY (ϟ) and SLOT (▦) cost. A card is
    // available only with enough of BOTH; which one is short is shown apart:
    //   no-energy → the ϟ badge goes red · no-slots → the ▦ badge goes red
    const costOf = c => (s.cards && s.cards[c.id]) || { cost: c.cost, slots: 1 };
    const free = s.slotCap ? s.slotCap - s.slots : 99;
    const short = c => { const k = costOf(c); return [s.points < k.cost ? 'no-energy' : '', free < k.slots ? 'no-slots' : ''].filter(Boolean).join(' '); };
    // v0.3.43: the game sends its loadout (s.deck) and unit slots — only those cards show, then a
    // 🔒 for each slot still to buy (with its price) up to 5; the demo shell shows every card as before
    const shown = s.deck ? s.deck.map(id => cards.find(c => c.id === id)).filter(Boolean) : cards;
    const lockBtns = s.unitSlots
      ? Array.from({ length: s.unitSlots.max - shown.length }, (_, i) => {
          const owned = shown.length + i < s.unitSlots.owned;
          const price = owned ? null : s.unitSlots.prices[shown.length + i - s.unitSlots.owned];
          return owned
            ? '<button class="card-unit lock empty" disabled><span>＋</span><strong>Empty slot</strong><small class="short">Loadout</small></button>'
            : `<button class="card-unit lock" disabled><span>🔒</span><strong>Locked</strong>${price ? `<small class="short">⬢ ${price.toLocaleString()}</small>` : ''}</button>`;
        }).join('')
      : '<button class="card-unit lock" disabled><span>🔒</span><strong>Locked</strong></button>';
    const deckKey = shown.map(c => (s.selected === c.id ? 'S' : '') + short(c) + JSON.stringify(costOf(c))).join('|') + '#' + lockBtns.length + JSON.stringify(s.unitSlots || 0);
    if (deckKey !== lastDeckKey || !$('#deck').children.length) {
     lastDeckKey = deckKey;
     $('#deck').innerHTML = shown.map(c => {
      const k = costOf(c), why = short(c);
      const tip = why ? (why.includes('no-energy') && why.includes('no-slots') ? 'Not enough energy or slots' : why.includes('no-energy') ? 'Not enough energy' : 'Not enough slots') : '';
      return `<button class="card-unit ${s.selected===c.id?'selected':''} ${why ? 'unaffordable ' + why : ''}" data-card="${c.id}" aria-pressed="${s.selected===c.id}" ${tip ? `title="${tip}"` : ''}><img src="${c.img}" alt=""><strong class="${c.name.length > 12 ? 'two-line' : ''}">${c.name}</strong><span class="costs"><em class="c-en" aria-label="Energy ${k.cost}">ϟ${k.cost}</em><em class="c-sl" aria-label="Slots ${k.slots}">▦${k.slots}</em></span>${tip ? `<small class="short">${tip.replace('Not enough ', 'Need ')}</small>` : ''}</button>`;
     }).join('') + lockBtns;
     $$('[data-card]').forEach(b => b.onclick = () => real() ? engine.onCardSelect(b.dataset.card) : DemoEngine.select(b.dataset.card));
    }
    if (!real()) $('#battle-status').textContent = s.selected ? `Tap owned territory to place ${cards.find(c=>c.id===s.selected).name}.` : 'Mock battle · move, aim, select and place.';
    draw()
   }
   $('#mid-start').onclick = () => DemoEngine.start({
    mid: true
   });
   $('#fresh-start').onclick = () => engine ? engine.startQuickBattle() : DemoEngine.start({
    mid: false
   });
   // (v0.3.101: the Campaign screen and its mission previews were removed; Career replaces it on the main menu)
   $('#pause').onclick = () => {
    if (real()) {
     engine.pause(true);
     modal('Battle paused', 'The match clock is stopped.', [
      ['Resume', () => engine.pause(false), true],
      ['Settings', () => go('settings')],
      ['Edit HUD', () => engine.openHudEditor()],
      ['Developer menu', () => {
       engine.pause(false);
       engine.openDev()
      }],
      ['End battle', () => confirmEnd()],
      ['Main menu', () => {
       engine.abandon();
       go('home')
      }]
     ]);
     return
    }
    DemoEngine.pause(true);
    modal('Battle paused', 'This is a UI preview. Resume the simulated match or return to the menu.', [
     ['Resume', () => DemoEngine.pause(false), true],
     ['Settings', () => go('settings')],
     ['End demo', () => DemoEngine.end()],
     ['Main menu', () => {
      running = false;
      go('home')
     }]
    ])
   };
   $('#battle-settings').onclick = () => go('settings');
   $('#battle-upgrades').onclick = () => go('upgrades');
   // v0.3.14: End Battle lives in the Pause menu (asks first, so it can't be hit by accident)
   function confirmEnd() {
    engine.pause(true);
    modal('End battle?', 'End the match now and see the battle report with the current territory score.', [
     ['End & view report', () => engine.end('surrender'), true],
     ['Resume', () => engine.pause(false)]
    ])
   }
   $('#edit-hud').onclick = () => engine ? engine.openHudEditor() : toast('Controls editor is loading…');
   $('#end-demo').onclick = () => {
    if (real()) {
     confirmEnd();
     return
    }
    DemoEngine.pause(true);
    modal('End demo?', 'Show the sample battle report and grant demo rewards.', [
     ['End & view report', () => DemoEngine.end(), true],
     ['Resume', () => DemoEngine.pause(false)]
    ])
   };
   $('#control-mode').onclick = () => {
    if (real()) return engine.cycleMode();
    let modes = ['manual', 'semi', 'auto'];
    battle.mode = modes[(modes.indexOf(battle.mode) + 1) % 3];
    renderBattle();
    emit('control-mode', {
     mode: battle.mode
    })
   };
   $('#art-toggle').onclick = () => {
    let a = $('#arena-wrap');
    a.classList.toggle('reference');
    $('#art-toggle').textContent = a.classList.contains('reference') ? 'Live UI' : 'Art';
    $('#arena-label').textContent = a.classList.contains('reference') ? 'ORIGINAL CONCEPT CROP' : real() ? 'LIVE ARENA' : 'MOCK BATTLE · NO AI';
    toast(a.classList.contains('reference') ? 'Static art reference' : 'Interactive mock arena')
   };
   $('#zoom').onclick = () => {
    if (real()) return engine.zoomIn();
    battle.zoom = Math.min(2.5, battle.zoom + .5);
    draw()
   };
   $('#zoom-out').onclick = () => {
    if (real()) return engine.zoomOut();
    battle.zoom = Math.max(1, battle.zoom - .5);
    draw()
   };
   $('#fit').onclick = () => {
    if (real()) return engine.fit();
    battle.zoom = 1;
    draw()
   };
   const openDev = () => engine?.openDev ? engine.openDev() : toast('Developer menu not loaded');
   $('#view-toggle').onclick = () => real() && engine.toggleView();
   $('#dev-open').onclick = openDev;
   $('#dev-open-settings').onclick = openDev;
   const canvas = $('#arena'),
    ctx = canvas.getContext('2d');
   let viewport = {
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    scale: 1
   };

   function seeded(i) {
    let n = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return n - Math.floor(n)
   }

   function draw() {
    if (current !== 'battle') return;
    if (real()) return engine.render();
    let r = canvas.getBoundingClientRect(),
     dpr = Math.min(devicePixelRatio || 1, 2);
    if (!r.width || !r.height) return;
    let w = Math.round(r.width * dpr),
     h = Math.round(r.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
     canvas.width = w;
     canvas.height = h
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    ctx.fillStyle = '#081523';
    ctx.fillRect(0, 0, r.width, r.height);
    let baseW = Math.min(r.width - 12, (r.height - 12) * .62),
     baseH = baseW / .62;
    let bw = baseW * battle.zoom,
     bh = baseH * battle.zoom,
     ox = (r.width - bw) / 2,
     oy = (r.height - bh) / 2;
    if (battle.zoom > 1) {
     ox = Math.min(6, Math.max(r.width - bw - 6, r.width / 2 - battle.player.x * bw));
     oy = Math.min(6, Math.max(r.height - bh - 6, r.height / 2 - battle.player.y * bh))
    }
    viewport = {
     x: ox,
     y: oy,
     w: bw,
     h: bh
    };
    ctx.save();
    ctx.translate(ox, oy);
    ctx.fillStyle = '#243a4b';
    ctx.fillRect(-6, -6, bw + 12, bh + 12);
    let cols = 60,
     rows = 128,
     tw = bw / cols,
     th = bh / rows;
    let cb = save.settings.colorblind;
    for (let y = 0; y < rows; y++)
     for (let x = 0; x < cols; x++) {
      let o = (x + .5) / cols < front((y + .5) / rows);
      let q = seeded(x + y * cols);
      ctx.fillStyle = o ? (cb ? `hsl(34 85% ${46+q*7}%)` : `hsl(25 91% ${46+q*8}%)`) : (cb ? `hsl(207 77% ${42+q*8}%)` : `hsl(98 61% ${35+q*8}%)`);
      ctx.fillRect(x * tw, y * th, tw + .25, th + .25)
     }
    ctx.strokeStyle = '#0a1b2b35';
    ctx.lineWidth = .55;
    ctx.beginPath();
    for (let x = 0; x <= cols; x += 2) {
     ctx.moveTo(x * tw, 0);
     ctx.lineTo(x * tw, bh)
    }
    for (let y = 0; y <= rows; y += 2) {
     ctx.moveTo(0, y * th);
     ctx.lineTo(bw, y * th)
    }
    ctx.stroke();
    if (battle.mid) {
     ctx.fillStyle = '#3a5166';
     for (let j = 0; j < 7; j++) {
      let x = .47 + .06 * Math.sin(j * 1.8),
       y = .06 + j * .133;
      ctx.fillRect(x * bw, y * bh, bw * .045, bh * .038)
     }
    }
    let size = Math.max(8, bw * .045);

    function unit(u, player = false) {
     let x = u.x * bw,
      y = u.y * bh,
      c = u.team ? (cb ? '#42aeff' : '#8ce548') : '#ff9d2b',
      dark = u.team ? (cb ? '#0e4f82' : '#335b24') : '#87421d',
      a = Math.atan2((battle.aim.y - u.y) * bh, (battle.aim.x - u.x) * bw);
     if (!player) a = u.team ? Math.PI : 0;
     ctx.save();
     ctx.translate(x, y);
     ctx.fillStyle = '#0006';
     ctx.beginPath();
     ctx.ellipse(2, 4, size * .7, size * .5, 0, 0, Math.PI * 2);
     ctx.fill();
     if (player) {
      ctx.strokeStyle = '#fff4bd';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, size * .83, 0, Math.PI * 2);
      ctx.stroke()
     }
     ctx.rotate(a);
     let g = ctx.createLinearGradient(-size * .5, -size * .5, size * .6, size * .6);
     g.addColorStop(0, '#d5e5ed');
     g.addColorStop(.28, c);
     g.addColorStop(1, dark);
     if (u.type === 'drone') {
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(size * .8, 0);
      ctx.lineTo(-size * .6, -size * .7);
      ctx.lineTo(-size * .23, 0);
      ctx.lineTo(-size * .6, size * .7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#152a37';
      ctx.stroke()
     } else if (u.type === 'tower' || u.type === 'cannon' || u.type === 'turret') {
      ctx.fillStyle = '#233342';
      ctx.fillRect(-size * .64, -size * .64, size * 1.28, size * 1.28);
      ctx.strokeStyle = '#7a9aaa';
      ctx.strokeRect(-size * .64, -size * .64, size * 1.28, size * 1.28);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, size * .52, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cbdbe4';
      ctx.fillRect(0, -size * .14, size * .83, size * .28);
      ctx.fillStyle = dark;
      ctx.fillRect(size * .65, -size * .19, size * .2, size * .38)
     } else {
      ctx.fillStyle = '#23313d';
      ctx.fillRect(-size * .33, -size * .5, size * .24, size);
      ctx.fillRect(-size * .02, -size * .5, size * .24, size);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, size * .5, size * .42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#213040';
      ctx.fillRect(size * .03, -size * .35, size * .19, size * .7);
      ctx.fillStyle = '#a4bbc9';
      ctx.fillRect(size * .18, -size * .1, size * .58, size * .2)
     }
     ctx.restore();
     ctx.fillStyle = '#101c23';
     ctx.fillRect(x - size * .6, y - size * .9, size * 1.2, 3);
     ctx.fillStyle = '#a1ef64';
     ctx.fillRect(x - size * .6, y - size * .9, size * 1.2 * (u.hp ?? 1), 2)
    }
    battle.units.forEach(u => unit(u));
    unit({
     ...battle.player,
     team: 0,
     type: 'soldier',
     hp: 1
    }, true);
    let px = battle.player.x * bw,
     py = battle.player.y * bh,
     ax = battle.aim.x * bw,
     ay = battle.aim.y * bh;
    ctx.strokeStyle = performance.now() < shotUntil ? '#fff3a1' : '#e7f8ffdc';
    ctx.lineWidth = performance.now() < shotUntil ? 3 : 1.5;
    ctx.setLineDash(performance.now() < shotUntil ? [] : [4, 5]);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(ax, ay);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(ax, ay, 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ax - 8, ay);
    ctx.lineTo(ax + 8, ay);
    ctx.moveTo(ax, ay - 8);
    ctx.lineTo(ax, ay + 8);
    ctx.stroke();
    ctx.restore();
   }

   function coords(e) {
    let r = canvas.getBoundingClientRect();
    return {
     x: (e.clientX - r.left - viewport.x) / viewport.w,
     y: (e.clientY - r.top - viewport.y) / viewport.h
    }
   }
   canvas.addEventListener('pointerdown', e => {
    if (real() || battle.paused) return;
    let p = coords(e);
    if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) return;
    if (!DemoEngine.place(p.x, p.y)) {
     battle.aim = p;
     emit('aim', p);
     draw()
    }
   });
   let joy = null;
   $('#joystick').addEventListener('pointerdown', e => {
    if (real()) engine.onJoystick();
    e.currentTarget.setPointerCapture(e.pointerId);
    joy = {
     id: e.pointerId,
     x: 0,
     y: 0
    };
    updateJoy(e)
   });

   function updateJoy(e) {
    if (!joy || joy.id !== e.pointerId) return;
    let r = $('#joystick').getBoundingClientRect(),
     dx = (e.clientX - r.left - r.width / 2) / (r.width / 2),
     dy = (e.clientY - r.top - r.height / 2) / (r.height / 2),
     m = Math.max(1, Math.hypot(dx, dy));
    joy.x = dx / m;
    joy.y = dy / m;
    $('#stick').style.transform = `translate(${joy.x*20}px,${joy.y*20}px)`
   }
   $('#joystick').addEventListener('pointermove', updateJoy);

   function releaseJoy() {
    joy = null;
    $('#stick').style.transform = ''
   } ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => $('#joystick').addEventListener(n, releaseJoy));
   $('#fire').onclick = () => real() ? engine.onFire() : DemoEngine.fire();
   let keys = new Set();
   window.addEventListener('keydown', e => {
    if (current !== 'battle' || e.target.matches('input,select')) return;
    let k = e.key.toLowerCase();
    if (real()) {
     if (/^[1-4]$/.test(k)) engine.onCardSelect(cards[Number(k) - 1].id);
     return
    }
    if (battle.paused) return;
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
     e.preventDefault();
     keys.add(k);
     if (k === ' ') DemoEngine.fire()
    }
    if (/^[1-4]$/.test(k)) DemoEngine.select(cards[Number(k) - 1].id)
   });
   window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
   window.addEventListener('blur', () => {
    keys.clear();
    releaseJoy()
   });
   window.addEventListener('resize', () => requestAnimationFrame(draw));

   function tick(now) {
    let dt = Math.min(.1, (now - last) / 1000 || 0);
    last = now;
    if (current === 'battle' && running && !battle.paused) {
     acc += dt;
     if (acc >= 1) {
      acc -= 1;
      battle.time = Math.max(0, battle.time - 1);
      battle.points = Math.min(battle.cap, battle.points + 1);
      renderBattle();
      if (!battle.time) DemoEngine.end()
     }
     let x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0) + (joy?.x || 0),
      y = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0) + (joy?.y || 0);
     if (x || y) {
      let n = Math.max(1, Math.hypot(x, y));
      DemoEngine.move(x / n * dt * .24, y / n * dt * .24)
     }
     if (shotUntil && now > shotUntil) {
      shotUntil = 0;
      draw()
     }
    }
    requestAnimationFrame(tick)
   }
   window.TeamOrangeShell = {
    /** Live joystick (x,y -1..1, screen axes) or null when not touched. v0.3.7 */
    getJoystick: () => joy ? { x: joy.x, y: joy.y } : null,
    navigate: go,
    back,
    renderBattle(snapshot) {
     battle = {
      ...battle,
      ...snapshot
     };
     renderBattle()
    },
    getSettings: () => ({
     ...save.settings
    }),
    getProgress: () => structuredClone(save),
    setStatus: s => $('#battle-status').textContent = s,
    disableDemo() {
     running = false;
     DemoEngine.pause(true)
    },
    emit,
    /* ---- Engine slot API (Claude) ---- */
    registerEngine(e) {
     engine = e
    },
    battleSource: () => source,
    currentScreen: () => current,
    toast,
    modal,
    getQuickSetup: () => ({
     difficulty: $('#difficulty').value,
     duration: Number($('#duration').value),
     mode: $('#startmode').value,
     format: $('#format2v2')?.checked ? '2v2' : '1v1',   // v0.3.87 the 2v2 test checkbox
     character: $('#qb-character')?.value || 'sterling-aurora',   // v0.3.89 who you play (2v2: who you control first)
     testLooks: !!$('#testLooks')?.checked,   // v0.3.89 Advanced: the four test looks instead of the characters' own
     role: $('#qb-role')?.value || 'ground'   // v0.3.93 1v1: ground / tower; 2v2: who is the Tower Operator
    }),
    // Hand the battle screen to the real engine
    beginRealBattle({
     label
    } = {}) {
     running = false; // stop the demo clock
     source = 'real';
     battle = {
      ...battle,
      selected: null,
      mission: 0,
      mid: false,
      label
     };
     $('#arena-wrap').classList.remove('reference');
     $('#art-toggle').textContent = 'Art';
     setBattleChrome();
     go('battle');
     $('#battle-status').textContent = 'Live arena · pinch or use － ＋ to zoom, two fingers to pan, Fit to reset.'
    },
    showResults({
     title,
     orange,
     lettuce,
     reason,
     reward,
     names
    }) {
     save.xp += 40;
     if (reward) { save.coins = reward.wallet; save.tokens = reward.walletTokens ?? 0; } // v0.3.26: real ⬢ (v0.3.126 Shards and 🎟 Tokens, paid by the engine)
     persist();
     profile();
     // v0.3.26: competition reward instead of the demo credits
     $('#result-reward').textContent = reward ? `+${fmt(reward.coins)} ⬢ · +${fmt(reward.tokens ?? 0)} 🎟` : '—';
     $('#result-reward-note').textContent = reward ? reward.note : '';
     $('#result-wallet').textContent = reward ? `${fmt(reward.wallet)} ⬢ · ${fmt(reward.walletTokens ?? 0)} 🎟` : '—';
     $('#result-title').textContent = reason === 'time' ? title : title + (reason === 'overtime' ? ' · overtime' : reason === 'surrender' ? ' · ended early' : ' · dev end');
     $('#result-score').textContent = `${Number(orange).toFixed(1)}% – ${Number(lettuce).toFixed(1)}%`;
     // v0.3.89 who played, from the character profiles
     const rn = $('#result-names'); if (rn) rn.textContent = names ? `${names.orange.join(' & ')} vs ${names.lettuce.join(' & ')}` : '';
     $('#results .head small').textContent = 'Live engine · v' + __APP_VERSION__;
     go('results')
    },
    updateProgress(fn) {
     fn(save);
     persist();
     profile();
     if (current === 'upgrades') renderResearch()
    }
   };

   // Labels that differ between the demo mock and the live engine
   function setBattleChrome() {
    let live = source === 'real';
    $('#arena-label').classList.remove('ammo-label', 'warn', 'crit', 'reloading');   // (v0.3.86: a match puts your ammo here)
    $('#arena-label').textContent = live ? 'LIVE ARENA' : 'MOCK BATTLE · NO AI';
    $('#arena-wrap').classList.toggle('live', live); // shows the Three.js canvas
    $('#view-toggle').classList.toggle('hidden', !live);
    $('#cam-toggle').classList.toggle('hidden', !live);
    $('.battle-controls .demo-tag').textContent = live ? `Live engine · v${__APP_VERSION__}` : 'Visual shell · simulated match';
    $('#end-demo').textContent = live ? '⚑ End battle' : '⚑ End demo';
    $('#end-demo').hidden = live; // v0.3.14: live battles end from the Pause menu
    if (!live) { $('#results .head small').textContent = 'Demo results'; document.getElementById('result-details')?.remove() }
   }
   profile();
   syncSettings();
   renderResearch();
   requestAnimationFrame(tick);
  })();