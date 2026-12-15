import { cancelPolicy } from './cancelPolicy';

const now = new Date('2030-01-07T08:00:00Z');
const startIn = (h: number, extraMin = 0) => new Date(now.getTime() + h * 3_600_000 + extraMin * 60_000).toISOString();

describe('cancelPolicy', () => {
  it('blocks clients below 2h, allows exactly 2h', () => {
    expect(cancelPolicy(startIn(2, -1), 'client', now).blocked).toBe(true);
    expect(cancelPolicy(startIn(2), 'client', now).blocked).toBe(false);
  });
  it('never blocks staff', () => {
    expect(cancelPolicy(startIn(-3), 'staff', now)).toEqual({ blocked: false, fee: true, reasonRequired: false });
  });
  it('fee below 24h without reason; reason from exactly 24h', () => {
    expect(cancelPolicy(startIn(24, -1), 'staff', now)).toMatchObject({ fee: true, reasonRequired: false });
    expect(cancelPolicy(startIn(24), 'staff', now)).toMatchObject({ fee: false, reasonRequired: true });
  });
});
