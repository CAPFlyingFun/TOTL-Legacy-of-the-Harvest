/* Types for ChatGPT's UI shell (src/shell/shell.js), so the TypeScript
   engine can call it safely. The shell itself stays plain JavaScript. */
import type { Snapshot } from '../sim/match';

export interface ShellProgress {
  gems: number; coins: number; xp: number;
  levels: Record<string, number>;
  unlocks?: Record<string, boolean>;
  settings: Record<string, unknown>;
}

/** v0.3.26: the competition reward shown on the Battle Report. */
export interface ShellReward { coins: number; outcome: 'win' | 'loss' | 'draw'; prize: number; note: string; wallet: number }

export interface ShellApi {
  navigate(page: string): void;
  back(): void;
  renderBattle(snapshot: Partial<Snapshot>): void;
  getJoystick(): { x: number; y: number } | null;
  getSettings(): Record<string, unknown> & { colorblind?: boolean; quality?: string };
  getProgress(): ShellProgress;
  setStatus(text: string): void;
  emit(type: string, payload?: unknown): void;
  registerEngine(engine: unknown): void;
  battleSource(): 'demo' | 'real';
  currentScreen(): string;
  toast(text: string): void;
  /** v0.3.45: opts.check adds a checkbox under the text (e.g. "Don't ask me again"). */
  modal(title: string, text: string, actions: [string, () => void, boolean?][], opts?: { check?: { label: string; checked: boolean; onChange: (v: boolean) => void } }): void;
  getQuickSetup(): { difficulty: string; duration: number; mode: 'manual' | 'semi' | 'auto'; format?: '1v1' | '2v2'; character?: string; testLooks?: boolean; role?: string };
  beginRealBattle(opts: { label?: string }): void;
  showResults(r: { title: string; orange: number; lettuce: number; reason: string; reward?: ShellReward; names?: { orange: string[]; lettuce: string[] } }): void;
  updateProgress(fn: (save: ShellProgress) => void): void;
}

declare global {
  interface Window { TeamOrangeShell: ShellApi }
}

export const shell = (): ShellApi => window.TeamOrangeShell;
