import { Game, opposite, type Side } from './game';
import { isPresencePacket, Presence, type PresencePacket } from './presence';
export type Mode = 'computer' | 'duel' | 'tournament';

export interface Player { id: string; name: string }
type Action =
  | { type: 'create'; room: string; kind: 'duel' | 'tournament'; title: string }
  | { type: 'join'; room: string }
  | { type: 'start'; room: string }
  | { type: 'availability'; room: 'availability'; available: boolean }
  | { type: 'invite'; room: string; target: string; targetName?: string }
  | { type: 'respond'; room: string; invite: string; accept: boolean }
  | { type: 'move'; room: string; match: string; parent: string; move: string }
  | { type: 'resign'; room: string; match: string; parent: string };
export type Event = Action & { id: string; clock: number; player: Player };
export interface Match { id: string; red: Player; black: Player; game: Game; head: string }
export interface Room {
  id: string; title: string; kind: 'duel' | 'tournament'; host: string;
  players: Player[]; started: boolean; matches: Match[];
}
export function isRoomComplete(room?: Room): boolean {
  return !!room?.matches.length && room.matches.every(match => !!match.game.result);
}
export interface Invitation {
  id: string; room: string; from: Player; to: Player; status: 'pending' | 'accepted' | 'declined';
}
export interface Webxdc {
  selfAddr: string;
  selfName: string;
  isBroadcast?: boolean;
  sendUpdateInterval?: number;
  joinRealtimeChannel?(): RealtimeChannel;
  sendUpdate(update: { payload: Event | PresencePacket; summary?: string; notify?: Record<string, string> }, description: string): void | Promise<void>;
  setUpdateListener(listener: (update: { payload: unknown; serial?: number; max_serial?: number }) => void, serial: number): Promise<void>;
}
interface RealtimeChannel {
  setListener(listener: (data: Uint8Array) => void): void;
  send(data: Uint8Array): void;
  leave(): void;
}
declare global { interface Window { webxdc?: Webxdc } }

const text = (value: unknown, max = 200): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;
const diagnosticId = (id: string | null): string =>
  id === null ? 'none' : /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : 'redacted';
const diagnosticSerial = (serial: unknown): string => Number.isSafeInteger(serial) ? String(serial) : 'unknown';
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
    case 'availability': return e.room === 'availability' && typeof e.available === 'boolean';
    case 'invite': return text(e.target) && (e.targetName === undefined || text(e.targetName, 80));
    case 'respond': return text(e.invite) && typeof e.accept === 'boolean';
    case 'move': return text(e.match) && text(e.parent) && typeof e.move === 'string' && /^[a-i][0-9][a-i][0-9]$/.test(e.move);
    case 'resign': return text(e.match) && text(e.parent);
    default: return false;
  }
}

// Lamport ordering gives every peer the same result even after offline delivery.
// A move names its parent, so competing branches cannot silently overwrite a turn.
export function replay(events: Event[]): { rooms: Room[]; peers: Player[]; invitations: Invitation[]; ignored: Set<string> } {
  const rooms = new Map<string, Room>();
  const peers = new Map<string, Player>();
  const invitations = new Map<string, Invitation>();
  const ignored = new Set<string>();
  const seen = new Set<string>();
  const ordered = [...events].sort((a, b) => a.clock - b.clock || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const e of ordered) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    if (e.type === 'availability') {
      if (e.available) peers.set(e.player.id, e.player);
      else peers.delete(e.player.id);
      continue;
    }
    if (e.type === 'invite') {
      const target = e.targetName ? { id: e.target, name: e.targetName } : peers.get(e.target);
      if ((!e.targetName && !peers.has(e.player.id)) || !target || e.target === e.player.id || rooms.has(e.room) ||
          [...invitations.values()].some(invite => invite.room === e.room)) {
        ignored.add(e.id); continue;
      }
      invitations.set(e.id, { id: e.id, room: e.room, from: e.player, to: target, status: 'pending' });
      continue;
    }
    if (e.type === 'respond') {
      const invite = invitations.get(e.invite);
      if (!invite || invite.room !== e.room || invite.to.id !== e.player.id ||
          invite.status !== 'pending' || rooms.has(e.room)) {
        ignored.add(e.id); continue;
      }
      invite.status = e.accept ? 'accepted' : 'declined';
      if (e.accept) {
        const red = invite.from, black = e.player;
        const game = new Game();
        rooms.set(e.room, { id: e.room, title: `${red.name} vs ${black.name}`, kind: 'duel',
          host: red.id, players: [red, black], started: true,
          matches: [{ id: `${e.room}:0:1`, red, black, game, head: e.id }] });
      }
      continue;
    }
    const room = rooms.get(e.room);
    if (e.type === 'create' && !room) {
      if ([...invitations.values()].some(invite => invite.room === e.room)) { ignored.add(e.id); continue; }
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
  return { rooms: [...rooms.values()], peers: [...peers.values()], invitations: [...invitations.values()], ignored };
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
  peers: Player[] = [];
  realtime = false;
  invitations: Invitation[] = [];
  pending: string | null = null;
  private clock = 0;
  private nextPresenceSend = 0;
  private channel?: BroadcastChannel;
  private realtimeChannel?: RealtimeChannel;
  private presence?: Presence;
  private readonly replayedPresence: PresencePacket[] = [];
  private presenceFailure = false;
  private presenceTimer?: ReturnType<typeof setTimeout>;
  private queuedPresence?: PresencePacket;
  private readonly queuedDiscovery: PresencePacket[] = [];
  private sendingPresence = false;
  private discoveryRequest?: string;
  private pendingTimer?: ReturnType<typeof setTimeout>;
  private available = false;
  private host = window.webxdc;
  constructor(private changed: (event?: Event) => void, private report: (message: string) => void,
    private log: (message: string) => void = () => {}) {
    this.demo = !this.host;
    let id = sessionStorage.getItem('xiangqi-player');
    if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('xiangqi-player', id); }
    this.player = this.host ? { id: this.host.selfAddr, name: this.host.selfName.slice(0, 80) || 'Player' } :
      { id, name: `Player ${id.slice(0, 4)}` };
  }
  async init(): Promise<void> {
    this.log(`Starting: host=${this.demo ? 'browser' : 'webxdc'}, realtimeApi=${!!this.host?.joinRealtimeChannel}, presenceIntervalMs=${this.host?.sendUpdateInterval ?? 10000}.`);
    if (this.host) {
      if (this.host.isBroadcast) throw new Error('Network play requires a normal chat, not a broadcast app.');
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          this.host.setUpdateListener(update => {
            if (!isPresencePacket(update.payload)) {
              this.log(`Host update: serial=${diagnosticSerial(update.serial)}, maxSerial=${diagnosticSerial(update.max_serial)}, replay=${!this.available}.`);
            }
            this.receive(update.payload, 'update');
          }, 0).then(() => { this.log(`Host history listener ready: replay=${!this.available}.`); }),
          new Promise<void>(resolve => { timeout = setTimeout(() => {
            this.log('Host history listener did not resolve within 4000ms; continuing startup.');
            resolve();
          }, 4000); }),
        ]);
      } finally { clearTimeout(timeout); }
    } else {
      // Keep the original channel so existing browser tabs can still communicate.
      this.channel = new BroadcastChannel('river-palace');
      this.channel.onmessage = ({ data }: MessageEvent<unknown>) => {
        this.receive(data, 'realtime');
      };
      const saved: unknown = JSON.parse(localStorage.getItem('xiangqi-events') ?? '[]');
      if (!Array.isArray(saved)) throw new Error('Invalid saved demo history');
      for (const event of saved) this.receive(event, 'update');
    }
    this.available = true;
    if (this.host?.joinRealtimeChannel) {
      try {
        this.realtimeChannel = this.host.joinRealtimeChannel();
        this.realtimeChannel.setListener(data => {
          let payload: unknown;
          try { payload = JSON.parse(new TextDecoder().decode(data)); }
          catch { this.report('An invalid realtime message was rejected.'); return; }
          this.receive(payload, 'realtime');
        });
        this.realtime = true;
      } catch (error) {
        this.realtimeChannel?.leave();
        this.realtimeChannel = undefined;
        this.realtime = false;
        this.report(`Realtime peer discovery unavailable: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else if (this.demo) {
      this.realtime = true;
    }
    this.presence = new Presence(this.player, this.realtime, packet => this.sendPresence(packet), () => this.updatePeers());
    if (!this.realtime) for (const packet of this.replayedPresence) this.presence.receive(packet, true);
    this.replayedPresence.length = 0;
    this.presence.start();
    this.log(`Ready: realtime=${this.realtime}, replayedEvents=${this.events.size}, pending=${diagnosticId(this.pending)}.`);
  }
  private sendPresence(packet: PresencePacket): void {
    const discovery = packet.tournamentDiscovery;
    if (discovery?.type === 'room') {
      const create = discovery.events.find(event => event.type === 'create');
      const room = this.rooms.find(candidate => candidate.id === create?.room);
      if (!room || room.host !== this.player.id || room.started || room.players.length >= 8) {
        this.log('Tournament discovery response skipped: room is no longer open.');
        return;
      }
      const state = replay([...this.events.values()]);
      const events = [...this.events.values()].filter(event => event.room === room.id &&
        (event.type === 'create' || event.type === 'join') && !state.ignored.has(event.id));
      packet = { ...packet, tournamentDiscovery: { ...discovery, events } };
    }
    if (discovery) packet = { ...packet, ts: Date.now() };
    try {
      if (this.realtimeChannel) this.realtimeChannel.send(new TextEncoder().encode(JSON.stringify(packet)));
      else if (this.demo) this.channel?.postMessage(packet);
      else if (this.host && (this.pending || this.sendingPresence || Date.now() < this.nextPresenceSend)) {
        if (packet.tournamentDiscovery) this.queuedDiscovery.push(packet);
        else this.queuedPresence = packet;
        if (!this.presenceTimer && this.available) {
          this.log(`Presence queued: type=${packet.type}, pending=${diagnosticId(this.pending)}, waitMs=${Math.max(0, this.nextPresenceSend - Date.now())}.`);
          this.schedulePresence();
        }
        return;
      } else if (this.host) {
        this.log(`Presence sent via host: type=${packet.type}.`);
        this.nextPresenceSend = Date.now() + (this.host.sendUpdateInterval ?? 10000);
        this.sendingPresence = true;
        let result: void | Promise<void>;
        try { result = this.host.sendUpdate({ payload: packet }, ''); }
        finally { this.sendingPresence = false; }
        if (result) void result.catch(error => this.reportPresenceFailure(error));
      }
      this.presenceFailure = false;
    } catch (error) { this.reportPresenceFailure(error); }
  }
  private schedulePresence(): void {
    this.presenceTimer = setTimeout(() => {
      this.presenceTimer = undefined;
      const queued = this.queuedDiscovery.shift() ?? this.queuedPresence;
      if (queued === this.queuedPresence) this.queuedPresence = undefined;
      if (queued && this.available) this.sendPresence(queued);
      if (this.available && (this.queuedDiscovery.length || this.queuedPresence) && !this.presenceTimer) this.schedulePresence();
    }, Math.max(1000, this.nextPresenceSend - Date.now()));
  }
  discoverTournaments(): void {
    if (!this.available || !this.presence) throw new Error('Networking is unavailable. Reopen the app after checking your chat connection.');
    this.discoveryRequest = crypto.randomUUID();
    this.log('Tournament discovery requested.');
    this.presence.requestTournaments(this.discoveryRequest);
  }
  private receiveTournamentDiscovery(packet: PresencePacket, source: 'realtime' | 'update' | 'local' | 'discovery'): void {
    const discovery = packet.tournamentDiscovery;
    if (!discovery || packet.from === this.player.id || !text(discovery.id) ||
        (source === 'update' && Math.abs(Date.now() - packet.ts) > 300_000)) return;
    if (discovery.type === 'request' && packet.type === 'hello') {
      const state = replay([...this.events.values()]);
      const rooms = state.rooms.filter(room => room.kind === 'tournament' && room.host === this.player.id &&
        !room.started && room.players.length < 8);
      this.log(`Tournament discovery request received: openRooms=${rooms.length}.`);
      for (const room of rooms) {
        const events = [...this.events.values()].filter(event => event.room === room.id &&
          (event.type === 'create' || event.type === 'join') && !state.ignored.has(event.id));
        this.presence?.announceTournament(discovery.id, packet.from, events);
      }
    } else if (discovery.type === 'room' && packet.type === 'presence' &&
        discovery.id === this.discoveryRequest && discovery.to === this.player.id &&
        Array.isArray(discovery.events) && discovery.events.length > 0 && discovery.events.length <= 8 &&
        discovery.events.every(isEvent)) {
      const creates = discovery.events.filter(event => event.type === 'create');
      const create = creates[0];
      if (creates.length !== 1 || create.type !== 'create' || create.kind !== 'tournament' ||
          create.player.id !== packet.from || discovery.events.some(event =>
            event.room !== create.room || (event.type !== 'create' && event.type !== 'join'))) return;
      this.log(`Tournament discovery response received: events=${discovery.events.length}.`);
      for (const event of discovery.events) this.receive(event, 'discovery');
    }
  }
  private reportPresenceFailure(error: unknown): void {
    if (!this.presenceFailure) this.report(`Peer announcement failed: ${error instanceof Error ? error.message : String(error)}`);
    this.presenceFailure = true;
  }
  private updatePeers(): void {
    this.peers = this.presence?.peers ?? [];
    this.changed();
  }
  send(action: Action): string {
    if (!this.available) {
      this.log(`Send blocked: type=${action.type}, reason=unavailable.`);
      throw new Error('Networking is unavailable. Reopen the app after checking your chat connection.');
    }
    if (this.pending) {
      this.log(`Send blocked: type=${action.type}, reason=pending, pending=${diagnosticId(this.pending)}.`);
      throw new Error('Wait for the previous chat update to be confirmed.');
    }
    const e: Event = { ...action, id: crypto.randomUUID(), clock: this.clock + 1, player: this.player };
    this.log(`Sending: type=${e.type}, id=${diagnosticId(e.id)}, clock=${e.clock}, realtime=${this.realtime}, host=${!!this.host}${e.type === 'respond' ? `, invite=${diagnosticId(e.invite)}, accept=${e.accept}` : ''}.`);
    if (this.host) {
      this.pending = e.id;
      const recipient = e.type === 'invite' ? e.target :
        e.type === 'respond' ? this.invitations.find(invite => invite.id === e.invite)?.from.id : undefined;
      const message = e.type === 'invite' ? `${this.player.name} invited you to a 1-on-1 match.` :
        e.type === 'respond' ? `${this.player.name} ${e.accept ? 'accepted' : 'declined'} your invitation.` : '';
      let result: void | Promise<void>;
      try {
        result = this.host.sendUpdate({ payload: e, summary: 'Chinese Chess', ...(recipient ? { notify: { [recipient]: message } } : {}) }, '');
        this.log(`Host sendUpdate returned: id=${diagnosticId(e.id)}, asynchronous=${!!result}, pending=${diagnosticId(this.pending)}.`);
      }
      catch (error) { this.log(`Host sendUpdate threw: id=${diagnosticId(e.id)}.`); this.pending = null; throw error; }
      this.nextPresenceSend = Date.now() + (this.host.sendUpdateInterval ?? 10000);
      const accepted = () => {
        if (!this.available) return;
        this.receive(e, 'local');
        if (this.realtimeChannel) {
          try {
            this.realtimeChannel.send(new TextEncoder().encode(JSON.stringify(e)));
            this.log(`Realtime sent: type=${e.type}, id=${diagnosticId(e.id)}.`);
          }
          catch (error) { this.report(`Realtime delivery failed; chat update will still sync: ${error instanceof Error ? error.message : String(error)}`); }
        }
      };
      if (result) {
        if (this.pending) this.pendingTimer = setTimeout(() => {
          this.log(`Host send timed out: type=${e.type}, id=${diagnosticId(e.id)}, pending=${diagnosticId(this.pending)}, seen=${this.events.has(e.id)}.`);
          this.pending = null;
          this.report('Chat update is not confirmed yet. It may still arrive; check the chat connection before retrying.');
          this.changed();
        }, 30000);
        this.changed();
        void result.then(() => {
          this.log(`Host sendUpdate resolved: id=${diagnosticId(e.id)}, pending=${diagnosticId(this.pending)}.`);
          accepted();
        }, error => {
          this.log(`Host sendUpdate rejected: id=${diagnosticId(e.id)}, pending=${diagnosticId(this.pending)}.`);
          if (this.pending === e.id) { clearTimeout(this.pendingTimer); this.pending = null; }
          this.report(`Chat update failed: ${error instanceof Error ? error.message : String(error)}`);
          this.changed();
        });
      } else {
        accepted();
      }
    } else {
      this.channel?.postMessage(e);
      this.log(`Browser event sent: type=${e.type}, id=${diagnosticId(e.id)}.`);
      this.receive(e, 'local');
    }
    return e.id;
  }
  destroy(): void {
    this.available = false;
    this.presence?.stop();
    clearTimeout(this.presenceTimer);
    this.queuedPresence = undefined;
    this.queuedDiscovery.length = 0;
    this.discoveryRequest = undefined;
    this.realtimeChannel?.leave();
    this.channel?.close();
    clearTimeout(this.pendingTimer);
  }
  private receive(payload: unknown, source: 'realtime' | 'update' | 'local' | 'discovery'): void {
    if (isPresencePacket(payload)) {
      if (!this.available && payload.type === 'presence' && Date.now() - payload.ts < 75_000) this.replayedPresence.push(payload);
      else this.presence?.receive(payload);
      if (this.available) this.receiveTournamentDiscovery(payload, source);
      return;
    }
    if (!isEvent(payload)) {
      this.log(`Invalid event rejected: source=${source}, pending=${diagnosticId(this.pending)}.`);
      this.report('An invalid Xiangqi chat update was rejected.'); return;
    }
    this.log(`Event received: source=${source}, type=${payload.type}, id=${diagnosticId(payload.id)}, clock=${payload.clock}, self=${payload.player.id === this.player.id}, seen=${this.events.has(payload.id)}, pending=${diagnosticId(this.pending)}, replay=${!this.available}${payload.type === 'respond' ? `, invite=${diagnosticId(payload.invite)}, accept=${payload.accept}` : payload.type === 'invite' ? `, targetSelf=${payload.target === this.player.id}` : ''}.`);
    if (source === 'realtime' && payload.player.id === this.player.id && !this.demo) {
      this.log(`Realtime self-event ignored: id=${diagnosticId(payload.id)}, pending=${diagnosticId(this.pending)}.`);
      return;
    }
    if (this.events.has(payload.id)) {
      if ((source === 'update' || source === 'local') && payload.id === this.pending) {
        clearTimeout(this.pendingTimer);
        this.pending = null;
        const ignored = replay([...this.events.values()]).ignored.has(payload.id);
        this.log(`Duplicate ${source === 'local' ? 'local acceptance' : 'host confirmation'}: id=${diagnosticId(payload.id)}, ignored=${ignored}.`);
        if (ignored) this.report('Your action conflicted with a newer board or lobby state. Please try again.');
        this.changed();
      }
      return;
    }
    this.clock = Math.max(this.clock, payload.clock);
    this.events.set(payload.id, payload);
    const state = replay([...this.events.values()]);
    this.log(`Event replayed: type=${payload.type}, id=${diagnosticId(payload.id)}, ignored=${state.ignored.has(payload.id)}, rooms=${state.rooms.length}, invitations=${state.invitations.length}.`);
    this.rooms = state.rooms;
    this.invitations = state.invitations;
    if ((source === 'update' || source === 'local') && payload.id === this.pending) {
      clearTimeout(this.pendingTimer);
      this.pending = null;
      this.log(`${source === 'local' ? 'Local acceptance' : 'Host confirmation'}: id=${diagnosticId(payload.id)}, ignored=${state.ignored.has(payload.id)}.`);
      if (state.ignored.has(payload.id)) this.report('Your action conflicted with a newer board or lobby state. Please try again.');
    } else if (this.available && this.demo && payload.player.id === this.player.id && state.ignored.has(payload.id)) {
      this.report('Your action conflicted with a newer board or lobby state. Please try again.');
    }
    if (this.demo) {
      try { localStorage.setItem('xiangqi-events', JSON.stringify([...this.events.values()])); }
      catch (error) { this.report(`Could not save demo history: ${error instanceof Error ? error.message : String(error)}`); }
    }
    this.changed(payload);
  }
}
