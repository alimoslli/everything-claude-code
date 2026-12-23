export interface State {
  touched: number;
  [k: string]: unknown;
}
export const CLOCK: string;
export function create(seed: number, now: number, hostKey: string, one?: boolean): State;
export function step(state: State, key: string, msg: Record<string, unknown>, now: number): { state: State; error?: string; ask?: string };
export function view(state: State, key: string): unknown;
export function nextWake(state: State): number | null;
export function isHost(state: State, key: string): boolean;
/** Keys of the phones the game thinks are connected. */
export function here(state: State): string[];
