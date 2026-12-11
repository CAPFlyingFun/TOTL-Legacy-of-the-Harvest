/* =====================================================================
   v0.3.57 Settings → Profile → 📦 On this device (pwa/deviceFiles.ts).
   Download ahead: Everything (the default: every big file is fetched once
   the game is up, one at a time, so every match plays offline) or Only what
   I use (kept the first time a match needs it). Shows what is kept, with
   Download now and Clear kept files.
   At start: the copies an update made old are let go of, then (Everything)
   whatever is missing — the changed files after an update — downloads again.
   ===================================================================== */
import { clearKept, deviceList, keepAhead, keepFiles, keptStatus, missingOf, setKeepAhead, tidyKept, type KeepAhead } from '../pwa/deviceFiles';

const mb = (b: number): string => `${(b / 1048576).toFixed(1)} MB`;
let filling = false;
let shown: (() => void) | null = null;
let progress: { done: number; total: number } | null = null;

/** Everything not kept yet, one file a turn (so a match's loading screen never waits behind a long list). */
async function fillAhead(): Promise<void> {
  if (filling) return;
  filling = true;
  try {
    const all: ('mary' | 'john' | 'live')[] = ['mary', 'john', 'live'];
    const missing = await missingOf(all);
    const total = missing.reduce((n, f) => n + f.bytes, 0);
    let done = 0, failed = 0;
    for (const f of missing) {
      if (keepAhead() !== 'all' && !manual) break;
      progress = { done, total }; shown?.();
      const r = await keepFiles([f], (d) => { progress = { done: done + d, total }; shown?.(); });
      failed += r.failed;
      if (r.full) break;
      done += f.bytes;
      await new Promise((ok) => setTimeout(ok, 150));
    }
    if (failed) lastNote = `${failed} file${failed > 1 ? 's' : ''} didn’t download (no signal?): tried again next start`;
  } finally { filling = false; manual = false; progress = null; shown?.(); }
}
let manual = false;
let lastNote = '';

/** At start (after the splash): tidy, then download ahead when Everything is chosen. */
export function startKeeping(): void {
  void tidyKept().then(() => { if (keepAhead() === 'all') void fillAhead(); else shown?.(); });
}

export function bindDevicePanel(root: ParentNode = document): void {
  const sel = root.querySelector<HTMLSelectElement>('#keep-ahead'), status = root.querySelector<HTMLElement>('#keep-status');
  const bar = root.querySelector<HTMLElement>('#keep-bar'), now = root.querySelector<HTMLButtonElement>('#keep-now');
  const clear = root.querySelector<HTMLButtonElement>('#keep-clear');
  if (!sel || !status || !bar || !now || !clear) return;
  const fill = bar.firstElementChild as HTMLElement;
  let drawing = false;
  shown = () => {
    if (progress) {
      bar.hidden = false;
      fill.style.width = `${Math.round(progress.done / Math.max(1, progress.total) * 100)}%`;
      status.textContent = `Downloading… ${mb(progress.done)} of ${mb(progress.total)}`;
      now.disabled = clear.disabled = true;
      return;
    }
    bar.hidden = true;
    if (drawing) return;
    drawing = true;
    void keptStatus().then(async (s) => {
      drawing = false;
      if (progress) return;
      if (!s.supported || !(await deviceList()).length) { status.textContent = 'Not available here (needs the installed game or its website)'; now.disabled = clear.disabled = true; return; }
      const all = s.have === s.total;
      status.textContent = (all ? `All kept ✓ ${mb(s.totalBytes)} (plays offline)` : `Kept: ${mb(s.haveBytes)} of ${mb(s.totalBytes)}`) + (lastNote && !all ? ` — ${lastNote}` : '');
      now.disabled = all; clear.disabled = s.have === 0;
      now.textContent = all ? 'All downloaded' : 'Download now';
    });
  };
  sel.value = keepAhead();
  sel.addEventListener('change', () => { setKeepAhead(sel.value as KeepAhead); if (sel.value === 'all') void fillAhead(); shown?.(); });
  now.addEventListener('click', () => { manual = true; lastNote = ''; void fillAhead(); });
  clear.addEventListener('click', async () => { clear.disabled = true; await clearKept(); lastNote = ''; shown?.(); });
  window.addEventListener('tovl:action', (e) => { if ((e as CustomEvent<{ type: string }>).detail?.type === 'navigate') shown?.(); });
  shown();
}
