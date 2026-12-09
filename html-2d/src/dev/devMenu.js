/* =====================================================================
   Developer menu — testing tools so we don't have to play whole matches.
   Open it with the 🛠 button on the arena, Settings → Developer, or the
   ` (backtick) key on PC.

   Tabs:
     Battle   – set up battlefield situations in a live match
     Progress – grant EXP / currencies
     Unlocks  – flip the automation feature unlocks (stored for later steps)
     Weapons  – edit weapon stats (used from Step 4)
     Info     – version, screen and camera readouts, display toggles
   ===================================================================== */
window.TOVL = window.TOVL || {};

TOVL.DevMenu = (() => {
  const shell = () => window.TeamOrangeShell;
  const game = () => TOVL.Game;
  let root, timer, tab = 'battle';

  /* Feature unlocks from the design doc's "Progression and automation". */
  const UNLOCKS = [
    ['manual', 'Manual combat', true],
    ['assisted', 'Assisted targeting'],
    ['autoStationary', 'Automatic stationary weapons'],
    ['autoMobile', 'Automatic mobile units'],
    ['aiCommander', 'AI control of the main character'],
    ['tactics', 'Advanced tactical commands']
  ];

  function build() {
    root = document.createElement('div');
    root.className = 'dialog-back';
    root.id = 'dev-panel';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Developer menu');
    root.innerHTML = `
      <div class="dialog dev-dialog">
        <div class="row between"><h2>🛠 Developer</h2><button class="iconbtn" data-dev-close aria-label="Close">✕</button></div>
        <div class="tabs dev-tabs">
          <button data-dev-tab="battle" class="on">Battle</button><button data-dev-tab="progress">Progress</button>
          <button data-dev-tab="unlocks">Unlocks</button><button data-dev-tab="weapons">Weapons</button><button data-dev-tab="info">Info</button>
        </div>

        <div class="dev-page" data-dev-page="battle">
          <div class="notice" data-needs-match>Start a Quick Battle to use the battlefield tools.</div>
          <div class="panel" data-match-only>
            <h2>Live readout</h2>
            <div class="dev-stats" id="dev-live"></div>
          </div>
          <div class="panel" data-match-only>
            <h2>Battlefield situations</h2>
            <div class="dev-grid">
              <button data-scn="split">Starting split</button><button data-scn="front">Random front</button>
              <button data-scn="scatter">Scatter 5%</button><button data-scn="quarters">2×2 quarters</button>
              <button data-scn="box">Box in a box</button><button data-scn="verify">Verify counts</button>
            </div>
            <label class="setting-row"><span>Orange share</span><input type="range" min="0" max="100" value="65" id="dev-share"><output id="dev-share-out">65%</output></label>
            <button class="full" id="dev-share-apply">Apply orange share</button>
          </div>
          <div class="panel" data-match-only>
            <h2>Paint brush</h2>
            <div class="setting-row"><span>Paint</span><div class="seg" id="dev-brush-team">
              <button data-v="off" class="on">Off</button><button data-v="1">🍊</button><button data-v="2">🥬</button><button data-v="0">Neutral</button></div></div>
            <div class="setting-row"><span>Brush size</span><div class="seg" id="dev-brush-size">
              <button data-v="1">1</button><button data-v="3" class="on">3</button><button data-v="7">7</button><button data-v="15">15</button></div></div>
            <p class="muted">With the brush on, tap or drag on the arena with one finger. Two fingers still zoom.</p>
          </div>
          <div class="panel" data-match-only>
            <h2>Clock</h2>
            <div class="setting-row"><span>Sim speed</span><div class="seg" id="dev-speed">
              <button data-v="0">Pause</button><button data-v="1" class="on">1×</button><button data-v="4">4×</button><button data-v="16">16×</button></div></div>
            <div class="dev-grid">
              <button data-time="10">Set 0:10</button><button data-time="60">Set 1:00</button><button data-time="420">Set 7:00</button>
            </div>
            <button class="primary full" id="dev-end">End match now</button>
          </div>
        </div>

        <div class="dev-page" data-dev-page="progress">
          <div class="panel">
            <h2>Player progress</h2>
            <div class="dev-stats" id="dev-progress"></div>
            <div class="dev-grid">
              <button data-grant="xp:100">+100 EXP</button><button data-grant="xp:1000">+1,000 EXP</button>
              <button data-grant="gems:1000">+1,000 ◆</button><button data-grant="coins:10000">+10,000 ⬢</button>
            </div>
            <p class="muted">EXP per level and unlock levels are undecided values. The shell shows 100 EXP per level for now.</p>
          </div>
        </div>

        <div class="dev-page" data-dev-page="unlocks">
          <div class="panel"><h2>Automation unlocks</h2><div id="dev-unlocks"></div></div>
          <div class="notice">Stored now. Each switch starts affecting gameplay in the build step that adds that feature.</div>
        </div>

        <div class="dev-page" data-dev-page="weapons">
          <div class="panel"><h2>Weapon stats</h2><div class="dev-table-wrap"><table class="dev-table" id="dev-weapons"></table></div>
          <button class="full" id="dev-weapons-reset">Reset to design doc values</button></div>
          <div class="notice">Saved in this browser. Weapons go live in Step 4. "Fire every" is seconds between shots (0 = no firing).</div>
        </div>

        <div class="dev-page" data-dev-page="info">
          <div class="panel"><h2>Build</h2><div class="dev-stats" id="dev-info"></div></div>
          <div class="panel">
            <h2>Display</h2>
            <label class="setting-row"><span>Tile grid lines</span><input class="switch" type="checkbox" id="dev-gridlines" checked></label>
          </div>
        </div>
      </div>`;
    document.body.appendChild(root);
    bind();
  }

  const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
  const segValue = (el, v) => [...el.children].forEach(b => b.classList.toggle('on', b.dataset.v === String(v)));

  function bind() {
    root.addEventListener('click', e => { if (e.target === root) close(); });
    $('[data-dev-close]').onclick = close;
    $$('[data-dev-tab]').forEach(b => b.onclick = () => { tab = b.dataset.devTab; refresh(); });

    // Battlefield situations
    $$('[data-scn]').forEach(b => b.onclick = () => {
      const m = game().match; if (!m) return;
      const S = TOVL.Scenarios, g = m.grid;
      ({ split: () => S.startSplit(g), front: () => S.frontLine(g, 0.5, 1, Date.now() & 0xffff),
         scatter: () => S.scatter(g, 0.05), quarters: () => S.quarters(g), box: () => S.boxInBox(g),
         verify: () => shell().toast(g.verifyCounts() ? '✅ Tile counts match a full recount' : '❌ Count mismatch!') })[b.dataset.scn]();
      refresh();
    });
    $('#dev-share').oninput = e => { $('#dev-share-out').textContent = e.target.value + '%'; };
    $('#dev-share-apply').onclick = () => {
      const m = game().match; if (!m) return;
      TOVL.Scenarios.frontLine(m.grid, Number($('#dev-share').value) / 100, 0.6, 11);
      refresh();
    };

    // Brush
    $('#dev-brush-team').onclick = e => {
      const v = e.target.dataset.v; if (v === undefined) return;
      const b = game().devBrush;
      b.on = v !== 'off';
      if (b.on) b.team = Number(v);
      segValue($('#dev-brush-team'), v);
      shell().setStatus(b.on ? 'Dev brush ON: tap or drag on the arena to paint.' : 'Dev brush off.');
    };
    $('#dev-brush-size').onclick = e => {
      const v = e.target.dataset.v; if (v === undefined) return;
      game().devBrush.size = Number(v);
      segValue($('#dev-brush-size'), v);
    };

    // Clock
    $('#dev-speed').onclick = e => {
      const v = e.target.dataset.v, m = game().match; if (v === undefined || !m) return;
      if (v === '0') { m.paused = true; } else { m.paused = false; m.speed = Number(v); }
      segValue($('#dev-speed'), v);
    };
    $$('[data-time]').forEach(b => b.onclick = () => { const m = game().match; if (m) { m.timeLeft = Number(b.dataset.time); refresh(); } });
    $('#dev-end').onclick = () => { if (game().match) { close(); game().match.end('dev'); } };

    // Progress
    $$('[data-grant]').forEach(b => b.onclick = () => {
      const [key, amount] = b.dataset.grant.split(':');
      shell().updateProgress(save => { save[key] = (save[key] || 0) + Number(amount); });
      shell().toast(b.textContent + ' granted');
      refresh();
    });

    // Weapons
    $('#dev-weapons-reset').onclick = () => {
      try { localStorage.removeItem('tovl-weapon-overrides'); } catch (e) {}
      TOVL.WEAPONS = TOVL.loadWeapons();
      renderWeapons();
      shell().toast('Weapon stats reset');
    };

    // Display
    $('#dev-gridlines').onchange = e => { game().renderer.showGrid = e.target.checked; game().renderer.needsRender = true; };
  }

  function renderUnlocks() {
    const unlocks = shell().getProgress().unlocks || {};
    $('#dev-unlocks').innerHTML = UNLOCKS.map(([id, name, always]) =>
      `<label class="setting-row"><span>${name}</span><input class="switch" type="checkbox" data-unlock="${id}" ${always || unlocks[id] ? 'checked' : ''} ${always ? 'disabled' : ''}></label>`).join('');
    $$('[data-unlock]').forEach(el => el.onchange = () => {
      shell().updateProgress(save => { save.unlocks = { ...(save.unlocks || {}), [el.dataset.unlock]: el.checked }; });
    });
  }

  function renderWeapons() {
    const cols = [['cost', 'Cost'], ['hp', 'HP'], ['damage', 'Dmg'], ['fireEvery', 'Fire every']];
    const W = TOVL.WEAPONS;
    $('#dev-weapons').innerHTML = `<tr><th>Weapon</th>${cols.map(c => `<th>${c[1]}</th>`).join('')}</tr>` +
      Object.keys(W).map(id => `<tr><td>${W[id].name}</td>${cols.map(([k]) =>
        `<td><input type="number" min="0" step="${k === 'fireEvery' ? 0.05 : 1}" value="${W[id][k]}" data-w="${id}" data-k="${k}"></td>`).join('')}</tr>`).join('');
    $$('[data-w]').forEach(inp => inp.onchange = () => {
      const v = Number(inp.value); if (!isFinite(v) || v < 0) { inp.value = TOVL.WEAPONS[inp.dataset.w][inp.dataset.k]; return; }
      TOVL.WEAPONS[inp.dataset.w][inp.dataset.k] = v;
      let o = {}; try { o = JSON.parse(localStorage.getItem('tovl-weapon-overrides') || '{}') || {}; } catch (e) {}
      o[inp.dataset.w] = { ...(o[inp.dataset.w] || {}), [inp.dataset.k]: v };
      try { localStorage.setItem('tovl-weapon-overrides', JSON.stringify(o)); } catch (e) {}
    });
  }

  /* Live numbers, refreshed 4x per second while the menu is open. */
  function refresh() {
    $$('[data-dev-tab]').forEach(b => b.classList.toggle('on', b.dataset.devTab === tab));
    $$('[data-dev-page]').forEach(p => p.classList.toggle('active', p.dataset.devPage === tab));
    const m = game().match, live = !!m && game().isActive();
    $$('[data-match-only]').forEach(el => el.classList.toggle('hidden', !live));
    $$('[data-needs-match]').forEach(el => el.classList.toggle('hidden', live));

    if (live) {
      const c = m.grid.counts, p = m.percents(), mm = Math.floor(m.timeLeft / 60), ss = Math.floor(m.timeLeft % 60);
      $('#dev-live').innerHTML = stat('Orange tiles', `${c[1].toLocaleString()} (${(c[1] / m.grid.size * 100).toFixed(2)}%)`) +
        stat('Lettuce tiles', `${c[2].toLocaleString()} (${(c[2] / m.grid.size * 100).toFixed(2)}%)`) +
        stat('Neutral tiles', c[0].toLocaleString()) + stat('HUD shows', `${p.orange}% – ${p.lettuce}%`) +
        stat('Time left', `${mm}:${String(ss).padStart(2, '0')}`) + stat('Sim ticks', m.ticks.toLocaleString()) +
        stat('FPS', game()._fps.value) + stat('Last draw', game().renderer.stats.renderMs.toFixed(2) + ' ms');
    }
    const pr = shell().getProgress();
    $('#dev-progress').innerHTML = stat('Level', Math.floor(pr.xp / 100) + 1) + stat('EXP', pr.xp.toLocaleString()) +
      stat('Research ◆', pr.gems.toLocaleString()) + stat('Coins ⬢', pr.coins.toLocaleString());
    const cam = game().camera;
    $('#dev-info').innerHTML = stat('Version', 'v' + TOVL.VERSION) +
      stat('Screen', `${innerWidth} × ${innerHeight} @${(devicePixelRatio || 1).toFixed(2)}x`) +
      stat('Arena box', `${Math.round(cam.viewW)} × ${Math.round(cam.viewH)}`) +
      stat('Zoom', `${cam.zoom.toFixed(2)}× (max ${cam.maxZoom.toFixed(2)}×)`) +
      stat('Tile on screen', (TOVL.CONFIG.grid.tile * cam.scale).toFixed(1) + ' px') +
      stat('Camera follow', cam.following ? 'on' : 'off (manual pan)');
  }
  const stat = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;

  function open() {
    if (!root) build();
    renderUnlocks();
    renderWeapons();
    const m = game().match;
    if (m) segValue($('#dev-speed'), m.paused ? '0' : m.speed);
    refresh();
    root.classList.add('open');
    clearInterval(timer);
    timer = setInterval(refresh, 250);
  }

  function close() {
    if (!root) return;
    root.classList.remove('open');
    clearInterval(timer);
  }

  return { open, close };
})();
