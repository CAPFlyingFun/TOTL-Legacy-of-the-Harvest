/* =====================================================================
   v0.3.57 THE LOADING SCREEN BEFORE A MATCH (pwa/deviceFiles.ts).
   The first time a match needs a file that isn't on the device yet (a
   character, or a pregnant Mary's live body: about 37 MB on a slow
   connection), this screen covers everything with the splash's art and
   shows what is downloading, the MB and a bar. The files are kept, and the
   match starts once they're in; the next time it starts straight away.
   No signal, or a file that wouldn't download: Try again, or Play anyway
   (what isn't on the device is then left out: the robots, or the light body).
   ===================================================================== */
import { keepFiles, missingOf, type FileGroup } from '../pwa/deviceFiles';

const mb = (b: number): string => (b / 1048576).toFixed(1);

function screen(): HTMLElement {
  let el = document.getElementById('match-load');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'match-load';
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = '<div class="sp-art"></div>'
    + '<div class="sp-load"><div class="sp-bar"><i></i></div><b class="sp-t1"></b><span class="sp-t2"></span></div>'
    + '<div class="ml-ask" hidden><button type="button" data-a="again" class="primary">Try again</button><button type="button" data-a="anyway">Play anyway</button></div>';
  document.body.appendChild(el);
  return el;
}

function title(groups: readonly FileGroup[]): string {
  if (groups.includes('live')) return 'Loading Mary’s live body';
  return 'Loading the characters';
}

let busy = false;

/**
 * v0.3.58 HER LIVE BODY OPENED BEHIND THE LOADING SCREEN (Joshua: "there is a slight lag starting a game for about
 * 2-3s … delay the live until the game starts … stagger the loading order and live last"). Opening the Character
 * Builder's body stops the page for a few seconds (its body file read and set up in one go, the builder's own code).
 * So the order is: the files (above), then the match and its characters drawn, then her live body LAST, all behind
 * this screen with the match clock held (game.ts); the match starts once she's ready, so play is smooth from the
 * first second. `state()` says how far she is; resolves when ready (or after `limitS`, whatever happened).
 */
export function holdForLive(state: () => { ready: boolean; stage: string }, limitS = 45): Promise<void> {
  const el = screen(), t1 = el.querySelector<HTMLElement>('.sp-t1')!, t2 = el.querySelector<HTMLElement>('.sp-t2')!;
  const fill = el.querySelector<HTMLElement>('.sp-bar i')!, ask = el.querySelector<HTMLElement>('.ml-ask')!;
  ask.hidden = true;
  el.classList.remove('gone'); el.style.display = '';
  t1.textContent = 'Getting Mary’s live body ready';
  const began = performance.now();
  return new Promise((done) => {
    const tick = () => {
      const s = state(), t = (performance.now() - began) / 1000;
      if (s.ready || t > limitS) {
        fill.style.width = '100%';
        el.classList.add('gone');
        setTimeout(() => { if (el.classList.contains('gone')) el.style.display = 'none'; }, 350);
        done();
        return;
      }
      // (no byte count to show: the bar eases toward the end as the seconds go by)
      const p = 1 - Math.exp(-t / 5);
      fill.style.width = `${Math.round(p * 95)}%`;
      t2.textContent = `${s.stage ? 'Opening: ' + s.stage : 'Opening the Character Builder'} · ${Math.round(t)} s`;
      requestAnimationFrame(tick);
    };
    tick();
  });
}

/**
 * Before a match: download what these groups need and isn't kept yet, behind the loading screen. Resolves when the
 * match can start (at once when everything is on the device).
 */
export async function prepareMatch(groups: readonly FileGroup[]): Promise<void> {
  if (busy) return;
  const missing = await missingOf(groups);
  if (!missing.length) return;
  busy = true;
  const el = screen(), t1 = el.querySelector<HTMLElement>('.sp-t1')!, t2 = el.querySelector<HTMLElement>('.sp-t2')!;
  const fill = el.querySelector<HTMLElement>('.sp-bar i')!, ask = el.querySelector<HTMLElement>('.ml-ask')!;
  el.classList.remove('gone'); el.style.display = '';
  try {
    for (let files = missing; files.length;) {
      ask.hidden = true;
      t1.textContent = title(groups);
      const r = await keepFiles(files, (done, total) => {
        const p = total ? done / total : 1;
        fill.style.width = `${Math.round(p * 100)}%`;
        t2.textContent = `${mb(done)} of ${mb(total)} MB · ${Math.round(p * 100)}% · kept on this device`;
      });
      if (!r.failed) break;
      // something didn't come: no signal, or the phone is full
      t1.textContent = r.full ? 'This device is out of room' : 'Couldn’t download everything';
      t2.textContent = r.full ? 'Free some space, or play without these files' : 'No signal? Try again, or play without these files';
      ask.hidden = false;
      const choice = await new Promise<string>((done) => {
        ask.onclick = (e) => { const a = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.a; if (a) done(a); };
      });
      if (choice === 'anyway') break;
      files = await missingOf(groups);
    }
  } finally {
    busy = false;
    el.classList.add('gone');
    setTimeout(() => { if (el.classList.contains('gone')) el.style.display = 'none'; }, 350);
  }
}
