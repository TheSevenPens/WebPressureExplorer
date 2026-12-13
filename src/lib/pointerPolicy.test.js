import { describe, it, expect } from 'vitest';
import { createPointerTracker, isContact, positionsIn } from './pointerPolicy';

const pen = (buttons, pressure, pointerId = 7) => ({ pointerId, pointerType: 'pen', buttons, pressure });
const mouse = (buttons, pointerId = 1) => ({ pointerId, pointerType: 'mouse', buttons, pressure: buttons ? 0.5 : 0 });

describe('isContact', () => {
  it('counts the tip and the eraser', () => {
    expect(isContact(pen(1, 0.3))).toBe(true);
    expect(isContact(pen(32, 0.3))).toBe(true);
  });

  it('counts a pen with pressure and only the barrel bit (Wacom in Chromium)', () => {
    expect(isContact(pen(2, 0.6))).toBe(true);
  });

  it('does not count a barrel press in the air', () => {
    expect(isContact(pen(2, 0))).toBe(false);
  });

  it('does not count a mouse right button, whatever its pressure', () => {
    expect(isContact(mouse(2))).toBe(false);
  });
});

describe('positionsIn', () => {
  it('returns the coalesced samples of a move, in order', () => {
    const a = { n: 1 }, b = { n: 2 };
    expect(positionsIn({ type: 'pointermove', getCoalescedEvents: () => [a, b] })).toEqual([a, b]);
  });

  it('falls back to the event when the list is empty, or for other event types', () => {
    const move = { type: 'pointermove', getCoalescedEvents: () => [] };
    expect(positionsIn(move)).toEqual([move]);
    const down = { type: 'pointerdown', getCoalescedEvents: () => [{}] };
    expect(positionsIn(down)).toEqual([down]);
  });
});

describe('createPointerTracker', () => {
  it('starts on a pointerdown in contact and ends when contact is lost', () => {
    const t = createPointerTracker();
    expect(t.sample(pen(1, 0.5), true)).toBe('start');
    expect(t.sample(pen(1, 0.6))).toBe('draw');
    expect(t.sample(pen(0, 0))).toBe('end');
    expect(t.owner).toBe(null);
  });

  it('barrel pressed in the air, then touching: starts on the move', () => {
    const t = createPointerTracker();
    expect(t.sample(pen(0, 0))).toBe('hover');
    expect(t.sample(pen(2, 0), true)).toBe('hover');
    expect(t.sample(pen(2, 0.6))).toBe('start');
  });

  it('lifting with the barrel held and touching again starts a second stroke', () => {
    const t = createPointerTracker();
    t.sample(pen(0, 0));
    expect(t.sample(pen(2, 0.6), true)).toBe('start');
    expect(t.sample(pen(2, 0))).toBe('end');
    expect(t.sample(pen(2, 0))).toBe('hover');
    expect(t.sample(pen(2, 0.6))).toBe('start');
  });

  it('does not start on a move for a pointer that arrives already in contact', () => {
    const t = createPointerTracker();
    expect(t.sample(mouse(1))).toBe('hover');
    expect(t.sample(pen(1, 0.5, 9))).toBe('hover');
  });

  it('ignores a second pointer while the first is in contact, including its up and leave', () => {
    const t = createPointerTracker();
    t.sample(pen(1, 0.5), true);
    expect(t.sample({ pointerId: 3, pointerType: 'touch', buttons: 1, pressure: 1 }, true)).toBe('ignore');
    expect(t.finish({ pointerId: 3 }, 'up')).toEqual({ ended: false, clearReadout: false });
    expect(t.finish({ pointerId: 3 }, 'leave')).toEqual({ ended: false, clearReadout: false });
    expect(t.sample(pen(1, 0.7))).toBe('draw');
  });

  it('up, cancel and lost capture end the owner\'s stroke; only up and cancel clear its readings', () => {
    for (const kind of ['up', 'cancel']) {
      const t = createPointerTracker();
      t.sample(pen(1, 0.5), true);
      expect(t.finish({ pointerId: 7 }, kind)).toEqual({ ended: true, clearReadout: true });
    }
    const t = createPointerTracker();
    t.sample(pen(1, 0.5), true);
    expect(t.finish({ pointerId: 7 }, 'capture')).toEqual({ ended: true, clearReadout: false });
  });

  it('after reset, the rest of the same contact does not draw', () => {
    const t = createPointerTracker();
    t.sample(pen(0, 0));
    t.sample(pen(1, 0.5), true);
    t.reset();
    expect(t.sample(pen(1, 0.6))).toBe('hover');
  });
});
