import { Game, opposite, type Side } from './game';
export type Mode = 'computer' | 'duel' | 'tournament';

export interface Player { id: string; name: string }
type Action =
  | { type: 'create'; room: string; kind: 'duel' | 'tournament'; title: string }
  | { type: 'join'; room: string }
  | { type: 'start'; room: string }
  | { type: 'move'; room: string; match: string; parent: string; move: string }
  | { type: 'resign'; room: string; match: string; parent: string };
export type Event = Action & { id: string; clock: number; player: Player };
export interface Match { id: string; red: Player; black: Player; game: Game; head: string }
export interface Room {
  id: string; title: string; kind: 'duel' | 'tournament'; host: string;
  players: Player[]; started: boolean; matches: Match[];
}
export interface Webxdc {
  selfAddr: string;
  selfName: string;
  isBroadcast?: boolean;
  sendUpdateInterval?: number;
  sendUpdate(update: { payload: Event; summary?: string }, description: string): void;
  setUpdateListener(listener: (update: { payload: unknown }) => void, serial: number): Promise<void>;
}
declare global { interface Window { webxdc?: Webxdc } }

const text = (value: unknown, max = 200): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;
export function isEvent(value: unknown): value is Event {
  if (!value || typeof value !== 'object') return false;
  const e = value as Record<string, unknown>;
  if (!text(e.id) || !text(e.room) || !Number.isSafeInteger(e.clock) || Number(e.clock) < 1 ||
      !e.player || typeof e.player !== 'object') return false;
  const p = e.player as Record<string, unknown>;
  if (!text(p.id) || !text(p.name, 80)) return false;
  switch (e.type) {
    case 'create': return (e.kind === 'duel' || e.kind === 'tournament') && text(e.title, 80);
    case 'join': case 'start': return true;
    case 'move': return text(e.match) && text(e.parent) && typeof e.move === 'string' && /^[a-i][0-9][a-i][0-9]$/.test(e.move);
    case 'resign': return text(e.match) && text(e.parent);
    default: return false;
  }
}

// Lamport ordering gives every peer the same result even after offline delivery.
// A move names its parent, so competing branches cannot silently overwrite a turn.
export function replay(events: Event[]): { rooms: Room[]; ignored: Set<string> } {
  const rooms = new Map<string, Room>();
  const ignored = new Set<string>();
  const seen = new Set<string>();
  const ordered = [...events].sort((a, b) => a.clock - b.clock || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const e of ordered) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    const room = rooms.get(e.room);
    if (e.type === 'create' && !room) {
      rooms.set(e.room, { id: e.room, title: e.title, kind: e.kind, host: e.player.id,
        players: [e.player], started: false, matches: [] });
      continue;
    }
    if (!room) { ignored.add(e.id); continue; }
    if (e.type === 'join' && !room.started && !room.players.some(p => p.id === e.player.id) &&
        room.players.length < (room.kind === 'duel' ? 2 : 8)) {
      room.players.push(e.player);
      continue;
    }
    if (e.type === 'start' && !room.started && e.player.id === room.host && room.players.length >= 2) {
      room.started = true;
      for (let i = 0; i < room.players.length; i++) {
        for (let j = i + 1; j < room.players.length; j++) {
          const flip = (i + j) % 2 === 0;
          room.matches.push({ id: `${room.id}:${i}:${j}`, red: room.players[flip ? j : i],
            black: room.players[flip ? i : j], game: new Game(), head: e.id });
        }
      }
      continue;
    }
    if (e.type === 'move' || e.type === 'resign') {
      const match = room.matches.find(m => m.id === e.match);
      if (match && !match.game.result && match.head === e.parent) {
        const side: Side | undefined = match.red.id === e.player.id ? 'red' : match.black.id === e.player.id ? 'black' : undefined;
        if (side && (e.type === 'resign' || side === match.game.turn)) {
          if (e.type === 'resign') match.game.result = opposite(side);
          else if (!match.game.play(e.move)) { ignored.add(e.id); continue; }
          match.head = e.id;
          continue;
        }
      }
    }
    ignored.add(e.id);
  }
  return { rooms: [...rooms.values()], ignored };
}

export function standings(room: Room): { player: Player; points: number; played: number }[] {
  return room.players.map(player => {
    let points = 0, played = 0;
    for (const m of room.matches) {
      if (!m.game.result || (m.red.id !== player.id && m.black.id !== player.id)) continue;
      played++;
      if (m.game.result === 'draw') points += 0.5;
      else if (m[m.game.result].id === player.id) points++;
    }
    return { player, points, played };
  }).sort((a, b) => b.points - a.points || a.player.name.localeCompare(b.player.name));
}

export class Network {
  readonly player: Player;
  readonly demo: boolean;
  events = new Map<string, Event>();
  rooms: Room[] = [];
  pending: string | null = null;
  private clock = 0;
  private nextSend = 0;
  private channel?: BroadcastChannel;
  private pendingTimer?: ReturnType<typeof setTimeout>;
  private available = false;
  private host = window.webxdc;
  constructor(private changed: (event?: Event) => void, private report: (message: string) => void) {
    this.demo = !this.host;
    let id = sessionStorage.getItem('xiangqi-player');
    if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('xiangqi-player', id); }
    this.player = this.host ? { id: this.host.selfAddr, name: this.host.selfName.slice(0, 80) || 'Player' } :
      { id, name: `Player ${id.slice(0, 4)}` };
  }
  async init(): Promise<void> {
    if (this.host) {
      if (this.host.isBroadcast) throw new Error('Network play requires a normal chat, not a broadcast app.');
      await this.host.setUpdateListener(({ payload }) => this.receive(payload), 0);
    } else {
      // Keep the original channel so existing browser tabs can still communicate.
      this.channel = new BroadcastChannel('river-palace');
      this.channel.onmessage = ({ data }: MessageEvent<unknown>) => this.receive(data);
      const saved: unknown = JSON.parse(localStorage.getItem('xiangqi-events') ?? '[]');
      if (!Array.isArray(saved)) throw new Error('Invalid saved demo history');
      for (const event of saved) this.receive(event);
    }
    this.available = true;
  }
  send(action: Action): string {
    if (!this.available) throw new Error('Networking is unavailable. Reopen the app after checking your chat connection.');
    if (this.pending) throw new Error('Wait for the previous chat update to be confirmed.');
    const wait = this.nextSend - Date.now();
    if (wait > 0) throw new Error(`Chat rate limit: try again in ${Math.ceil(wait / 1000)} seconds.`);
    const e: Event = { ...action, id: crypto.randomUUID(), clock: this.clock + 1, player: this.player };
    if (this.host) {
      this.pending = e.id;
      try { this.host.sendUpdate({ payload: e, summary: 'Chinese Chess' }, ''); }
      catch (error) { this.pending = null; throw error; }
      this.nextSend = Date.now() + (this.host.sendUpdateInterval ?? 10000);
      if (this.pending) this.pendingTimer = setTimeout(() => {
        this.pending = null;
        this.report('Chat update is not confirmed yet. It may still arrive; check the chat connection before retrying.');
        this.changed();
      }, 30000);
      this.changed();
    } else {
      this.channel?.postMessage(e);
      this.receive(e);
    }
    return e.id;
  }
  destroy(): void {
    this.available = false;
    this.channel?.close();
    clearTimeout(this.pendingTimer);
  }
  private receive(payload: unknown): void {
    if (!isEvent(payload)) { this.report('An invalid Xiangqi chat update was rejected.'); return; }
    if (this.events.has(payload.id)) return;
    this.clock = Math.max(this.clock, payload.clock);
    this.events.set(payload.id, payload);
    const state = replay([...this.events.values()]);
    this.rooms = state.rooms;
    if (payload.id === this.pending) {
      clearTimeout(this.pendingTimer);
      this.pending = null;
      if (state.ignored.has(payload.id)) this.report('Your action conflicted with a newer board or lobby state. Please try again.');
    }
    if (this.demo) {
      try { localStorage.setItem('xiangqi-events', JSON.stringify([...this.events.values()])); }
      catch (error) { this.report(`Could not save demo history: ${error instanceof Error ? error.message : String(error)}`); }
    }
    this.changed(payload);
  }
}
