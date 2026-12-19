import { describe, expect, it } from 'vitest';
import { isEvent, replay, standings, type Event, type Player } from './network';

const a: Player = { id: 'a', name: 'Alice' }, b: Player = { id: 'b', name: 'Bob' }, c: Player = { id: 'c', name: 'Carol' };
const lobby: Event[] = [
  { id: 'create', clock: 1, player: a, type: 'create', room: 'room', title: 'Cup', kind: 'tournament' },
  { id: 'join-b', clock: 2, player: b, type: 'join', room: 'room' },
  { id: 'join-c', clock: 2, player: c, type: 'join', room: 'room' },
  { id: 'start', clock: 3, player: a, type: 'start', room: 'room' },
];
describe('chat event replay', () => {
  it('converges with offline delivery and duplicates, with one match per pair', () => {
    const first = replay(lobby).rooms[0], second = replay([...lobby].reverse().concat(lobby)).rooms[0];
    expect(second.players).toEqual(first.players);
    expect(second.matches.map(m => [m.id, m.red.id, m.black.id])).toEqual(first.matches.map(m => [m.id, m.red.id, m.black.id]));
    expect(first.matches).toHaveLength(3);
  });
  it('rejects unauthorized starts, late joins, spectator moves and wrong turns', () => {
    const early: Event = { id: 'early', clock: 2, player: b, type: 'start', room: 'room' };
    const late: Event = { id: 'late', clock: 4, player: { id: 'd', name: 'Dan' }, type: 'join', room: 'room' };
    const spectator: Event = { id: 'spectator', clock: 4, player: c, type: 'move', room: 'room', match: 'room:0:1', parent: 'start', move: 'a3a4' };
    const wrong: Event = { ...spectator, id: 'wrong', player: b };
    const state = replay([...lobby, early, late, spectator, wrong]);
    expect([...state.ignored].sort()).toEqual(['early', 'late', 'spectator', 'wrong']);
    expect(state.rooms[0].matches[0].game.moves).toEqual([]);
  });
  it('resolves competing moves deterministically and refuses stale parents', () => {
    const one: Event = { id: 'm1', clock: 4, player: a, type: 'move', room: 'room', match: 'room:0:1', parent: 'start', move: 'a3a4' };
    const two: Event = { ...one, id: 'm2', move: 'c3c4' };
    const stale: Event = { ...one, id: 'm3', clock: 5, player: b, move: 'a6a5' };
    for (const events of [[...lobby, one, two, stale], [...lobby, stale, two, one]]) {
      const state = replay(events);
      expect(state.rooms[0].matches[0].game.moves).toEqual(['a3a4']);
      expect(state.ignored.has('m2')).toBe(true);
      expect(state.ignored.has('m3')).toBe(true);
    }
  });
  it('scores resignation and disallows subsequent moves', () => {
    const resign: Event = { id: 'resign', clock: 4, player: b, type: 'resign', room: 'room', match: 'room:0:1', parent: 'start' };
    const move: Event = { id: 'move', clock: 5, player: a, type: 'move', room: 'room', match: 'room:0:1', parent: 'resign', move: 'a3a4' };
    const state = replay([...lobby, resign, move]);
    expect(state.rooms[0].matches[0].game.result).toBe('red');
    expect(state.ignored.has('move')).toBe(true);
    expect(standings(state.rooms[0])[0]).toMatchObject({ player: a, points: 1, played: 1 });
  });
  it('validates untrusted chat payloads', () => {
    expect(isEvent(lobby[0])).toBe(true);
    expect(isEvent({ ...lobby[0], player: null })).toBe(false);
    expect(isEvent({ ...lobby[0], clock: Infinity })).toBe(false);
    expect(isEvent({ ...lobby[0], type: 'move', move: 'a0x0', match: 'm', parent: 'p' })).toBe(false);
    expect(isEvent({ id: 'a', clock: 1, player: a, type: 'availability', room: 'availability', available: 'yes' })).toBe(false);
    expect(isEvent({ id: 'a', clock: 1, player: a, type: 'invite', room: 'r', target: '' })).toBe(false);
    expect(isEvent({ id: 'a', clock: 1, player: a, type: 'respond', room: 'r', invite: 'i', accept: 'yes' })).toBe(false);
  });
  it('replays availability and an accepted invitation deterministically', () => {
    const events: Event[] = [
      { id: 'a-on', clock: 1, player: a, type: 'availability', room: 'availability', available: true },
      { id: 'b-on', clock: 1, player: b, type: 'availability', room: 'availability', available: true },
      { id: 'invite', clock: 2, player: a, type: 'invite', room: 'duel', target: b.id },
      { id: 'accept', clock: 3, player: b, type: 'respond', room: 'duel', invite: 'invite', accept: true },
      { id: 'move', clock: 4, player: a, type: 'move', room: 'duel', match: 'duel:0:1', parent: 'accept', move: 'a3a4' },
      { id: 'b-off', clock: 5, player: b, type: 'availability', room: 'availability', available: false },
    ];
    for (const input of [events, [...events].reverse().concat(events)]) {
      const state = replay(input);
      expect(state.peers).toEqual([a]);
      expect(state.invitations[0].status).toBe('accepted');
      expect(state.rooms[0]).toMatchObject({ kind: 'duel', started: true, players: [a, b] });
      expect(state.rooms[0].matches[0].game.moves).toEqual(['a3a4']);
      expect(state.ignored.size).toBe(0);
    }
  });
  it('replays invitations to realtime peers without persisted availability', () => {
    const invite: Event = { id: 'invite', clock: 1, player: a, type: 'invite', room: 'duel', target: b.id, targetName: b.name };
    const accept: Event = { id: 'accept', clock: 2, player: b, type: 'respond', room: 'duel', invite: 'invite', accept: true };
    const state = replay([accept, invite]);
    expect(state.rooms[0].matches[0]).toMatchObject({ red: a, black: b, head: 'accept' });
    expect(state.ignored.size).toBe(0);
    expect(isEvent({ ...invite, targetName: '' })).toBe(false);
  });
  it('rejects invalid invitations and only lets the recipient respond once', () => {
    const events: Event[] = [
      { id: 'a-on', clock: 1, player: a, type: 'availability', room: 'availability', available: true },
      { id: 'b-on', clock: 1, player: b, type: 'availability', room: 'availability', available: true },
      { id: 'self', clock: 2, player: a, type: 'invite', room: 'self', target: a.id },
      { id: 'unknown', clock: 2, player: a, type: 'invite', room: 'unknown', target: c.id },
      { id: 'invite', clock: 2, player: a, type: 'invite', room: 'duel', target: b.id },
      { id: 'wrong', clock: 3, player: c, type: 'respond', room: 'duel', invite: 'invite', accept: true },
      { id: 'decline', clock: 4, player: b, type: 'respond', room: 'duel', invite: 'invite', accept: false },
      { id: 'late', clock: 5, player: b, type: 'respond', room: 'duel', invite: 'invite', accept: true },
    ];
    const state = replay(events);
    expect([...state.ignored].sort()).toEqual(['late', 'self', 'unknown', 'wrong']);
    expect(state.invitations[0].status).toBe('declined');
    expect(state.rooms).toHaveLength(0);
  });
  it('limits duels to two players and tournaments to eight players', () => {
    const create: Event = { id: 'create', clock: 1, player: a, type: 'create', room: 'room', title: 'Duel', kind: 'duel' };
    const duel = replay([create, ...lobby.slice(1)]).rooms[0];
    expect(duel.players).toHaveLength(2);
    expect(duel.matches).toHaveLength(1);
    const joins: Event[] = Array.from({ length: 9 }, (_, i) => ({
      id: `join-${i}`, clock: 2, player: { id: `p${i}`, name: `Player ${i}` }, type: 'join', room: 'room',
    }));
    const tournament = replay([lobby[0], ...joins, lobby[3]]).rooms[0];
    expect(tournament.players).toHaveLength(8);
    expect(tournament.matches).toHaveLength(28);
  });
});
