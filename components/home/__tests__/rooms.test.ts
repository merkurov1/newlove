import { INTENTS, ROOMS, ROOM_BY_ID, routeQuestion } from '../rooms';

describe('homepage rooms', () => {
  it('has twelve rooms with unique ids and routes', () => {
    expect(ROOMS).toHaveLength(12);
    expect(new Set(ROOMS.map((room) => room.id)).size).toBe(12);
    expect(ROOMS.map((room) => room.href)).toEqual([
      '/heartandangel',
      '/temple',
      '/talks',
      'https://fanny-hit-the-mark.vercel.app/fr',
      '/kitchen',
      '/art-engine',
      '/selection',
      '/heritage',
      '/media',
      '/unframed',
      '/advising',
      '/flow',
    ]);
  });

  it('keeps the four large rooms from the mockup', () => {
    expect(ROOMS.filter((room) => room.large).map((room) => room.id)).toEqual([
      'ha',
      'temple',
      'bar',
      'fanny',
    ]);
  });

  it('every intent route points at real rooms', () => {
    for (const intent of INTENTS) {
      for (const id of intent.route ?? []) {
        expect(ROOM_BY_ID[id]).toBeDefined();
      }
    }
  });

  it('routes questions by keyword, in mockup order', () => {
    expect(routeQuestion('I want to hire an advisor')).toEqual({
      kind: 'intent',
      intent: 'work',
    });
    expect(routeQuestion('show me the temple')).toEqual({
      kind: 'room',
      room: 'temple',
    });
    expect(routeQuestion('something about food')).toEqual({
      kind: 'room',
      room: 'kitchen',
    });
    expect(routeQuestion('the book')).toEqual({
      kind: 'room',
      room: 'unframed',
    });
    // "art" alone falls through to look & feel, as in the mockup.
    expect(routeQuestion('art')).toEqual({ kind: 'intent', intent: 'look' });
    expect(routeQuestion('xyzzy')).toEqual({ kind: 'unknown' });
    expect(routeQuestion('   ')).toEqual({ kind: 'unknown' });
  });
});
