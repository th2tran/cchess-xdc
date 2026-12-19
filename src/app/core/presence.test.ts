import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPresencePacket, Presence, type PresencePacket } from './presence';

const alice = { id: 'alice', name: 'Alice' }, bob = { id: 'bob', name: 'Bob' };
const message = (type: PresencePacket['type'], session = 'one', ts = Date.now()): PresencePacket =>
  ({ app: 'cchess-xdc/1', id: crypto.randomUUID(), type, session, from: bob.id, name: bob.name, ts });

describe('peer presence', () => {
  afterEach(() => vi.useRealTimers());

  it('announces on startup, replies to late joiners, expires sessions and leaves', () => {
    vi.useFakeTimers();
    const sent: PresencePacket[] = [], changed = vi.fn();
    const presence = new Presence(alice, true, packet => sent.push(packet), changed);
    presence.start();
    expect(sent[0].type).toBe('hello');
    presence.receive(message('hello'));
    expect(presence.peers).toEqual([bob]);
    expect(sent[1].type).toBe('presence');
    presence.receive(message('presence', 'two'));
    presence.receive(message('bye'));
    expect(presence.peers).toEqual([bob]);
    vi.advanceTimersByTime(12_000);
    expect(presence.peers).toEqual([]);
    expect(changed).toHaveBeenCalledTimes(2);
    presence.stop();
    expect(sent.at(-1)?.type).toBe('bye');
  });

  it('uses the longer fallback timeout and only restores recent replayed presence', () => {
    vi.useFakeTimers();
    const presence = new Presence(alice, false, vi.fn(), vi.fn());
    presence.start();
    presence.receive(message('presence', 'stale', Date.now() - 75_000), true);
    presence.receive(message('hello'), true);
    expect(presence.peers).toEqual([]);
    presence.receive(message('presence', 'recent', Date.now() - 20_000), true);
    expect(presence.peers).toEqual([bob]);
    vi.advanceTimersByTime(60_000);
    expect(presence.peers).toEqual([]);
    presence.stop();
  });

  it('validates incoming packets and ignores the local player', () => {
    vi.useFakeTimers();
    const presence = new Presence(alice, true, vi.fn(), vi.fn());
    expect(isPresencePacket({ ...message('hello'), ts: Infinity })).toBe(false);
    expect(isPresencePacket({ ...message('hello'), type: 'unknown' })).toBe(false);
    presence.receive({ ...message('hello'), from: alice.id });
    expect(presence.peers).toEqual([]);
  });
});
