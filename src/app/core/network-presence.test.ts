import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Network, type Event, type Webxdc } from './network';
import { type PresencePacket } from './presence';

const packet = (type: PresencePacket['type'], ts = Date.now()): PresencePacket =>
  ({ app: 'cchess-xdc/1', id: crypto.randomUUID(), type, from: 'bob', name: 'Bob', session: 'b', ts });
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

describe('network peer discovery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    const storage = () => {
      const values = new Map<string, string>();
      return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
    };
    vi.stubGlobal('localStorage', storage());
    vi.stubGlobal('sessionStorage', storage());
  });
  afterEach(() => {
    delete window.webxdc;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('announces over realtime without saving presence and leaves on destroy', async () => {
    let realtimeListener: ((data: Uint8Array) => void) | undefined;
    const send = vi.fn(), leave = vi.fn(), report = vi.fn(), sendUpdate = vi.fn();
    window.webxdc = {
      selfAddr: 'alice', selfName: 'Alice', sendUpdateInterval: 0,
      setUpdateListener: async () => {},
      sendUpdate,
      joinRealtimeChannel: () => ({ setListener: listener => { realtimeListener = listener; }, send, leave }),
    };
    const network = new Network(vi.fn(), report);
    await network.init();
    expect(network.realtime).toBe(true);
    expect(sendUpdate).not.toHaveBeenCalled();
    expect(JSON.parse(new TextDecoder().decode(send.mock.calls[0][0])).type).toBe('hello');
    realtimeListener!(bytes(packet('hello')));
    expect(network.peers).toEqual([{ id: 'bob', name: 'Bob' }]);
    network.destroy();
    expect(leave).toHaveBeenCalledOnce();
    expect(report).not.toHaveBeenCalled();
  });

  it('uses status updates as a fallback and ignores stale replayed announcements', async () => {
    let listener: ((update: { payload: unknown }) => void) | undefined;
    const sendUpdate = vi.fn((update: { payload: Event | PresencePacket }) => listener?.(update));
    const host: Webxdc = {
      selfAddr: 'alice', selfName: 'Alice', sendUpdateInterval: 0, sendUpdate,
      setUpdateListener: async callback => {
        listener = callback;
        callback({ payload: packet('presence', Date.now() - 76_000) });
      },
    };
    window.webxdc = host;
    const network = new Network(vi.fn(), vi.fn());
    await network.init();
    expect(network.realtime).toBe(false);
    expect(network.peers).toEqual([]);
    expect(sendUpdate.mock.calls[0][0].payload.type).toBe('hello');
    listener!({ payload: packet('hello') });
    expect(network.peers).toEqual([{ id: 'bob', name: 'Bob' }]);
    expect(sendUpdate.mock.calls.at(-1)?.[0].payload.type).toBe('presence');
    network.destroy();
  });

  it('discovers late joiners over the rate-limited fallback transport', async () => {
    const listeners: ((update: { payload: unknown }) => void)[] = [];
    const host = (id: string, name: string): Webxdc => ({
      selfAddr: id, selfName: name, sendUpdateInterval: 10_000,
      setUpdateListener: async listener => { listeners.push(listener); },
      sendUpdate: update => { for (const listener of listeners) listener(update); },
    });
    window.webxdc = host('alice', 'Alice');
    const alice = new Network(vi.fn(), vi.fn());
    await alice.init();
    window.webxdc = host('bob', 'Bob');
    const bob = new Network(vi.fn(), vi.fn());
    await bob.init();
    expect(alice.peers).toEqual([{ id: 'bob', name: 'Bob' }]);
    expect(bob.peers).toEqual([]);
    vi.advanceTimersByTime(10_000);
    expect(bob.peers).toEqual([{ id: 'alice', name: 'Alice' }]);
    alice.destroy();
    bob.destroy();
  });

  it.each([true, false])('discovers and joins host rooms with realtime=%s even without replayed history', async realtime => {
    const updates = new Map<string, (update: { payload: unknown }) => void>();
    const channels = new Map<string, (data: Uint8Array) => void>();
    const host = (id: string, name: string): Webxdc => ({
      selfAddr: id, selfName: name, sendUpdateInterval: 1000,
      setUpdateListener: async listener => { updates.set(id, listener); },
      sendUpdate: update => { for (const [peer, listener] of updates) if (peer !== id) listener(update); },
      ...(realtime ? { joinRealtimeChannel: () => ({
        setListener: listener => { channels.set(id, listener); },
        send: data => { for (const [peer, listener] of channels) if (peer !== id) listener(data); },
        leave: () => { channels.delete(id); },
      }) } : {}),
    });
    window.webxdc = host('alice', 'Alice');
    const alice = new Network(vi.fn(), vi.fn());
    await alice.init();
    alice.send({ type: 'create', room: 'waiting', kind: 'tournament', title: 'Waiting Cup' });
    alice.send({ type: 'create', room: 'another', kind: 'tournament', title: 'Another Cup' });
    alice.send({ type: 'create', room: 'started', kind: 'tournament', title: 'Started Cup' });
    const join: Event = { type: 'join', id: 'join', clock: 10, room: 'started', player: { id: 'carol', name: 'Carol' } };
    updates.get('alice')!({ payload: join });
    alice.send({ type: 'start', room: 'started' });

    window.webxdc = host('bob', 'Bob');
    const bob = new Network(vi.fn(), vi.fn());
    await bob.init();
    expect(bob.rooms).toHaveLength(0);
    bob.discoverTournaments();
    if (!realtime) vi.advanceTimersByTime(15_000);
    expect(bob.rooms.map(room => room.title).sort()).toEqual(['Another Cup', 'Waiting Cup']);
    expect(bob.rooms.every(room => !room.started)).toBe(true);
    bob.send({ type: 'join', room: 'waiting' });
    expect(alice.rooms.find(room => room.id === 'waiting')?.players.map(player => player.id)).toEqual(['alice', 'bob']);
    expect(bob.rooms.find(room => room.id === 'waiting')?.players.map(player => player.id)).toEqual(['alice', 'bob']);
    alice.destroy();
    bob.destroy();
  });

  it('ignores malformed and unsolicited room announcements', async () => {
    let listener: ((data: Uint8Array) => void) | undefined;
    const send = vi.fn(), report = vi.fn();
    window.webxdc = {
      selfAddr: 'alice', selfName: 'Alice', setUpdateListener: async () => {}, sendUpdate: vi.fn(),
      joinRealtimeChannel: () => ({ setListener: callback => { listener = callback; }, send, leave: vi.fn() }),
    };
    const network = new Network(vi.fn(), report);
    await network.init();
    network.discoverTournaments();
    const request = JSON.parse(new TextDecoder().decode(send.mock.calls.at(-1)![0])).tournamentDiscovery.id;
    const create: Event = { type: 'create', id: 'create', clock: 1, room: 'r',
      kind: 'tournament', title: 'Cup', player: { id: 'bob', name: 'Bob' } };
    const response = { ...packet('presence'), tournamentDiscovery: { type: 'room', id: request, to: 'alice', events: [create] } };
    listener!(bytes({ ...response, tournamentDiscovery: { ...response.tournamentDiscovery, id: 'unexpected' } }));
    listener!(bytes({ ...response, tournamentDiscovery: { ...response.tournamentDiscovery, to: 'other' } }));
    listener!(bytes({ ...response, tournamentDiscovery: { ...response.tournamentDiscovery, events: [{ ...create, player: { id: 'other', name: 'Other' } }] } }));
    listener!(bytes({ ...response, tournamentDiscovery: { ...response.tournamentDiscovery, events: [create, { type: 'start' }] } }));
    expect(network.rooms).toEqual([]);
    listener!(bytes(response));
    expect(network.rooms.map(room => room.title)).toEqual(['Cup']);
    listener!(bytes(response));
    expect(network.rooms).toHaveLength(1);
    expect(report).not.toHaveBeenCalled();
    network.destroy();
  });

  it('does not announce a room that starts while its fallback response is queued', async () => {
    const listeners = new Map<string, (update: { payload: unknown }) => void>();
    const host = (id: string, name: string): Webxdc => ({
      selfAddr: id, selfName: name, sendUpdateInterval: 10_000,
      setUpdateListener: async listener => { listeners.set(id, listener); },
      sendUpdate: update => { for (const [peer, listener] of listeners) if (peer !== id) listener(update); },
    });
    const log = vi.fn<(message: string) => void>();
    window.webxdc = host('alice', 'Alice');
    const alice = new Network(vi.fn(), vi.fn(), log);
    await alice.init();
    alice.send({ type: 'create', room: 'r', kind: 'tournament', title: 'Cup' });
    window.webxdc = host('bob', 'Bob');
    const bob = new Network(vi.fn(), vi.fn());
    await bob.init();
    bob.discoverTournaments();
    vi.advanceTimersByTime(10_000);
    listeners.get('alice')!({ payload: { type: 'join', id: 'carol-join', clock: 10, room: 'r',
      player: { id: 'carol', name: 'Carol' } } satisfies Event });
    alice.send({ type: 'start', room: 'r' });
    vi.advanceTimersByTime(30_000);
    expect(bob.rooms).toEqual([]);
    expect(log).toHaveBeenCalledWith('Tournament discovery response skipped: room is no longer open.');
    alice.destroy();
    bob.destroy();
  });

  it.each([true, false])('allows consecutive player actions with realtime=%s', async realtime => {
    const sendUpdate = vi.fn((_update: { payload: Event | PresencePacket }) => {}), report = vi.fn();
    window.webxdc = {
      selfAddr: 'alice', selfName: 'Alice', sendUpdateInterval: 10_000,
      setUpdateListener: async () => {},
      sendUpdate,
      ...(realtime ? { joinRealtimeChannel: () => ({ setListener: vi.fn(), send: vi.fn(), leave: vi.fn() }) } : {}),
    };
    const network = new Network(vi.fn(), report);
    await network.init();
    network.send({ type: 'invite', room: 'first', target: 'bob', targetName: 'Bob' });
    network.send({ type: 'invite', room: 'second', target: 'bob', targetName: 'Bob' });
    expect(network.invitations.map(invite => invite.room)).toEqual(['first', 'second']);
    expect(sendUpdate.mock.calls.filter(([update]) => update.payload.type === 'invite')).toHaveLength(2);
    expect(report).not.toHaveBeenCalled();
    network.destroy();
  });

  it('deduplicates host echoes arriving before and after the send promise resolves', async () => {
    let updateListener: ((update: { payload: unknown; serial?: number; max_serial?: number }) => void) | undefined;
    let realtimeListener: ((data: Uint8Array) => void) | undefined;
    let resolveSend!: () => void;
    const send = vi.fn(), sendUpdate = vi.fn((_update: { payload: Event | PresencePacket }) =>
      new Promise<void>(resolve => { resolveSend = resolve; }));
    window.webxdc = {
      selfAddr: 'alice', selfName: 'Alice', sendUpdateInterval: 0, sendUpdate,
      setUpdateListener: async listener => { updateListener = listener; },
      joinRealtimeChannel: () => ({ setListener: listener => { realtimeListener = listener; }, send, leave: vi.fn() }),
    };
    const changed = vi.fn(), log = vi.fn<(message: string) => void>();
    const network = new Network(changed, vi.fn(), log);
    await network.init();
    const id = network.send({ type: 'invite', room: 'r', target: 'bob', targetName: 'Bob' });
    const event = sendUpdate.mock.calls[0][0].payload as Event;
    realtimeListener!(bytes(event));
    expect(network.pending).toBe(id);
    expect(network.invitations).toHaveLength(0);
    updateListener!({ payload: event, serial: 12, max_serial: 12 });
    expect(network.pending).toBeNull();
    expect(network.invitations).toHaveLength(1);
    const callCount = changed.mock.calls.length;
    resolveSend();
    await Promise.resolve();
    expect(JSON.parse(new TextDecoder().decode(send.mock.calls.at(-1)![0]))).toEqual(event);
    expect(changed).toHaveBeenCalledTimes(callCount);
    updateListener!({ payload: event });
    expect(changed).toHaveBeenCalledTimes(callCount);
    const remote: Event = { id: 'remote', clock: 2, player: { id: 'bob', name: 'Bob' },
      type: 'respond', room: 'r', invite: id, accept: true };
    realtimeListener!(bytes(remote));
    expect(network.rooms[0].matches).toHaveLength(1);
    const remoteCalls = changed.mock.calls.length;
    updateListener!({ payload: remote });
    expect(changed).toHaveBeenCalledTimes(remoteCalls);
    const messages = log.mock.calls.map(([message]) => message).join('\n');
    expect(messages).toContain(`Sending: type=invite, id=${id}`);
    expect(messages).toContain(`Realtime self-event ignored: id=${id}, pending=${id}`);
    expect(messages).toContain('Host update: serial=12, maxSerial=12');
    expect(messages).toContain(`Host confirmation: id=${id}, ignored=false`);
    expect(messages).toContain('Event received: source=realtime, type=respond, id=redacted');
    expect(messages).not.toContain('Alice');
    expect(messages).not.toContain('Bob');
    network.destroy();
  });

  it('starts and restores a match when neither host echoes its own updates', async () => {
    const listeners = new Map<string, (data: Uint8Array) => void>();
    const updates = new Map<string, (update: { payload: unknown }) => void>();
    const history: Event[] = [];
    const host = (id: string, name: string, asynchronous: boolean): Webxdc => ({
      selfAddr: id, selfName: name, sendUpdateInterval: 0,
      setUpdateListener: async listener => { updates.set(id, listener); },
      sendUpdate: ({ payload }) => {
        if ('clock' in payload) history.push(payload);
        if (asynchronous) return Promise.resolve();
      },
      joinRealtimeChannel: () => ({
        setListener: listener => { listeners.set(id, listener); },
        send: data => { for (const [peer, listener] of listeners) if (peer !== id) listener(data); },
        leave: () => { listeners.delete(id); },
      }),
    });
    const aliceChanged = vi.fn(), bobChanged = vi.fn();
    window.webxdc = host('alice', 'Alice', false);
    const alice = new Network(aliceChanged, vi.fn());
    await alice.init();
    window.webxdc = host('bob', 'Bob', true);
    const bob = new Network(bobChanged, vi.fn());
    await bob.init();

    const invitation = alice.send({ type: 'invite', room: 'duel', target: 'bob', targetName: 'Bob' });
    expect(alice.pending).toBeNull();
    expect(bob.invitations).toHaveLength(1);
    const response = bob.send({ type: 'respond', room: 'duel', invite: invitation, accept: true });
    expect(bob.pending).toBe(response);
    await Promise.resolve();
    expect(bob.pending).toBeNull();
    expect(alice.rooms[0].matches[0].head).toBe(response);
    expect(bob.rooms[0].matches[0].head).toBe(response);

    alice.send({ type: 'move', room: 'duel', match: 'duel:0:1', parent: response, move: 'a3a4' });
    expect(bob.rooms[0].matches[0].game.moves).toEqual(['a3a4']);
    const aliceCalls = aliceChanged.mock.calls.length, bobCalls = bobChanged.mock.calls.length;
    for (const payload of history) for (const listener of updates.values()) listener({ payload });
    expect(aliceChanged).toHaveBeenCalledTimes(aliceCalls);
    expect(bobChanged).toHaveBeenCalledTimes(bobCalls);
    alice.destroy();
    bob.destroy();

    window.webxdc = {
      selfAddr: 'alice', selfName: 'Alice', sendUpdateInterval: 0,
      setUpdateListener: async listener => { for (const payload of history) listener({ payload }); },
      sendUpdate: vi.fn(),
    };
    const restored = new Network(vi.fn(), vi.fn());
    await restored.init();
    expect(restored.rooms[0].matches[0].game.moves).toEqual(['a3a4']);
    restored.destroy();
  });

  it('starts a match using chat updates when realtime and self-echo are unavailable', async () => {
    const listeners = new Map<string, (update: { payload: unknown }) => void>();
    const host = (id: string, name: string): Webxdc => ({
      selfAddr: id, selfName: name, sendUpdateInterval: 0,
      setUpdateListener: async listener => { listeners.set(id, listener); },
      sendUpdate: update => { for (const [peer, listener] of listeners) if (peer !== id) listener(update); },
    });
    window.webxdc = host('alice', 'Alice');
    const alice = new Network(vi.fn(), vi.fn());
    await alice.init();
    window.webxdc = host('bob', 'Bob');
    const bob = new Network(vi.fn(), vi.fn());
    await bob.init();
    const invite = alice.send({ type: 'invite', room: 'duel', target: 'bob', targetName: 'Bob' });
    const response = bob.send({ type: 'respond', room: 'duel', invite, accept: true });
    expect(alice.pending).toBeNull();
    expect(bob.pending).toBeNull();
    expect(alice.rooms[0].matches[0].head).toBe(response);
    expect(bob.rooms[0].matches[0].head).toBe(response);
    alice.destroy();
    bob.destroy();
  });

  it('reports asynchronous send failures without applying or broadcasting the event', async () => {
    const send = vi.fn(), report = vi.fn();
    let attempts = 0;
    window.webxdc = {
      selfAddr: 'alice', selfName: 'Alice', sendUpdateInterval: 10_000,
      setUpdateListener: async () => {},
      sendUpdate: () => attempts++ === 0 ? Promise.reject(new Error('send failed')) : Promise.resolve(),
      joinRealtimeChannel: () => ({ setListener: vi.fn(), send, leave: vi.fn() }),
    };
    const network = new Network(vi.fn(), report);
    await network.init();
    send.mockClear();
    network.send({ type: 'invite', room: 'r', target: 'bob', targetName: 'Bob' });
    await Promise.resolve();
    expect(network.pending).toBeNull();
    expect(network.invitations).toEqual([]);
    expect(send).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith('Chat update failed: send failed');
    network.send({ type: 'invite', room: 'r', target: 'bob', targetName: 'Bob' });
    await Promise.resolve();
    expect(network.invitations).toHaveLength(1);
    network.destroy();
  });

  it('applies and broadcasts a send that resolves after its timeout', async () => {
    let resolveSend!: () => void;
    const send = vi.fn(), report = vi.fn();
    window.webxdc = {
      selfAddr: 'alice', selfName: 'Alice', sendUpdateInterval: 0,
      setUpdateListener: async () => {},
      sendUpdate: () => new Promise<void>(resolve => { resolveSend = resolve; }),
      joinRealtimeChannel: () => ({ setListener: vi.fn(), send, leave: vi.fn() }),
    };
    const network = new Network(vi.fn(), report);
    await network.init();
    send.mockClear();
    const id = network.send({ type: 'invite', room: 'r', target: 'bob', targetName: 'Bob' });
    vi.advanceTimersByTime(30_000);
    expect(network.pending).toBeNull();
    expect(network.invitations).toEqual([]);
    expect(report).toHaveBeenCalledWith(expect.stringContaining('not confirmed'));
    resolveSend();
    await Promise.resolve();
    expect(network.invitations[0].id).toBe(id);
    expect(JSON.parse(new TextDecoder().decode(send.mock.calls.at(-1)![0])).id).toBe(id);
    network.destroy();
  });

  it('logs a pending send and timeout without exposing peer information', async () => {
    let listener: ((update: { payload: unknown }) => void) | undefined;
    window.webxdc = {
      selfAddr: 'alice@example.invalid', selfName: 'Private Alice', sendUpdateInterval: 0,
      setUpdateListener: async callback => { listener = callback; },
      sendUpdate: () => new Promise<void>(() => {}),
      joinRealtimeChannel: () => ({ setListener: vi.fn(), send: vi.fn(), leave: vi.fn() }),
    };
    const log = vi.fn<(message: string) => void>(), report = vi.fn();
    const network = new Network(vi.fn(), report, log);
    await network.init();
    const id = network.send({ type: 'invite', room: 'private room', target: 'bob@example.invalid', targetName: 'Private Bob' });
    await Promise.resolve();
    expect(() => network.send({ type: 'respond', room: 'private room', invite: id, accept: true })).toThrow(/previous chat update/);
    vi.advanceTimersByTime(30_000);
    const messages = log.mock.calls.map(([message]) => message).join('\n');
    expect(messages).toContain(`Send blocked: type=respond, reason=pending, pending=${id}`);
    expect(messages).toContain(`Host send timed out: type=invite, id=${id}, pending=${id}, seen=false`);
    expect(messages).not.toContain('alice@example.invalid');
    expect(messages).not.toContain('bob@example.invalid');
    expect(messages).not.toContain('Private Alice');
    expect(messages).not.toContain('Private Bob');
    expect(messages).not.toContain('private room');
    expect(report).toHaveBeenCalledWith(expect.stringContaining('not confirmed'));
    listener!({ payload: { id, clock: 1, player: { id: 'alice@example.invalid', name: 'Private Alice' },
      type: 'invite', room: 'private room', target: 'bob@example.invalid', targetName: 'Private Bob' } });
    expect(log.mock.calls.map(([message]) => message).join('\n')).toContain(`pending=none, replay=false`);
    network.destroy();
  });
});
