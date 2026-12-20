import { type Event, type Player } from './network';

export type TournamentDiscovery =
  | { type: 'request'; id: string }
  | { type: 'room'; id: string; to: string; events: Event[] };

export interface PresencePacket {
  app: 'cchess-xdc/1';
  type: 'hello' | 'presence' | 'bye';
  id: string;
  from: string;
  name: string;
  session: string;
  ts: number;
  tournamentDiscovery?: TournamentDiscovery;
}

export function isPresencePacket(value: unknown): value is PresencePacket {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return p['app'] === 'cchess-xdc/1' &&
    (p['type'] === 'hello' || p['type'] === 'presence' || p['type'] === 'bye') &&
    typeof p['id'] === 'string' && p['id'].length > 0 && p['id'].length <= 200 &&
    typeof p['from'] === 'string' && p['from'].length > 0 && p['from'].length <= 200 &&
    typeof p['name'] === 'string' && p['name'].length > 0 && p['name'].length <= 80 &&
    typeof p['session'] === 'string' && p['session'].length > 0 && p['session'].length <= 200 &&
    typeof p['ts'] === 'number' && Number.isFinite(p['ts']);
}

export class Presence {
  private readonly session = crypto.randomUUID();
  private readonly sessions = new Map<string, { player: Player; seen: number }>();
  private timer?: ReturnType<typeof setInterval>;
  peers: Player[] = [];

  constructor(
    private readonly player: Player,
    private readonly realtime: boolean,
    private readonly send: (packet: PresencePacket) => void,
    private readonly changed: () => void,
  ) {}

  start(): void {
    this.announce('hello');
    this.timer = setInterval(() => {
      this.announce('presence');
      const cutoff = Date.now() - this.timeout;
      for (const [key, session] of this.sessions) if (session.seen <= cutoff) this.sessions.delete(key);
      this.refresh();
    }, this.realtime ? 4_000 : 30_000);
  }

  receive(packet: PresencePacket, replay = false): void {
    if (packet.from === this.player.id || (replay && (packet.type !== 'presence' || Date.now() - packet.ts >= this.timeout))) return;
    const key = JSON.stringify([packet.from, packet.session]);
    if (packet.type === 'bye') this.sessions.delete(key);
    else this.sessions.set(key, {
      player: { id: packet.from, name: packet.name },
      seen: replay ? Math.min(packet.ts, Date.now()) : Date.now(),
    });
    this.refresh();
    if (!replay && packet.type === 'hello') this.announce('presence');
  }

  stop(): void {
    if (this.timer === undefined) return;
    clearInterval(this.timer);
    this.timer = undefined;
    this.announce('bye');
    this.sessions.clear();
    this.peers = [];
  }

  requestTournaments(id: string): void {
    this.announce('hello', { type: 'request', id });
  }

  announceTournament(id: string, to: string, events: Event[]): void {
    this.announce('presence', { type: 'room', id, to, events });
  }

  private get timeout(): number { return this.realtime ? 12_000 : 75_000; }

  private announce(type: PresencePacket['type'], tournamentDiscovery?: TournamentDiscovery): void {
    this.send({ app: 'cchess-xdc/1', type, id: crypto.randomUUID(), from: this.player.id,
      name: this.player.name, session: this.session, ts: Date.now(),
      ...(tournamentDiscovery ? { tournamentDiscovery } : {}) });
  }

  private refresh(): void {
    const players = new Map<string, Player>();
    for (const { player } of this.sessions.values()) players.set(player.id, player);
    const peers = [...players.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    if (JSON.stringify(peers) !== JSON.stringify(this.peers)) {
      this.peers = peers;
      this.changed();
    }
  }
}
