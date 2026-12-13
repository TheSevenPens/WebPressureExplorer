// One pointer policy for every input surface in the app, so the drawing view and the
// pressure response view run the same experiment on the same samples.

// PointerEvent.buttons: the tip is bit 0, the eraser end is bit 5.
export const TIP_BUTTON_BIT = 1;
export const ERASER_BUTTON_BIT = 32;

/**
 * Whether the pen, mouse or finger is touching, decided for one sample.
 *
 * The tip or eraser bit, or, for a pen only, pressure above zero. A Wacom pen in Chromium
 * touching with the barrel switch held reports buttons 2 (barrel) and real pressure but no
 * tip bit. A mouse is left out of the pressure rule: it reports 0.5 whenever any button is
 * down, including the right one.
 */
export function isContact(sample) {
  if ((sample.buttons & (TIP_BUTTON_BIT | ERASER_BUTTON_BIT)) !== 0) return true;
  return sample.pointerType === 'pen' && sample.pressure > 0;
}

/**
 * Every position reported since the last event, in order, rather than the single one the
 * event carries. A pointermove arrives about once per screen refresh however fast the
 * tablet reports, and the other readings are inside it. Script-made events have an empty
 * list, so they fall back to the event itself.
 */
export function positionsIn(event) {
  if (event.type !== 'pointermove' || typeof event.getCoalescedEvents !== 'function') return [event];
  const merged = event.getCoalescedEvents();
  return merged.length > 0 ? merged : [event];
}

/**
 * Pointer state for one input surface: which pointer owns it, whether it is in contact,
 * and whose readings are on show.
 *
 * - One pointer owns the surface while it is in contact. Every other pointer is ignored
 *   until it lifts: a palm or a second finger can neither draw into the stroke nor reset
 *   its readings.
 * - Contact is decided per sample. A stroke starts on a pointerdown in contact, or on a
 *   move in contact by a pen last seen hovering here: holding the barrel switch and then
 *   touching, or lifting the tip with it held and touching again, sends no pointerdown.
 *   A pointer that arrives already in contact (a mouse dragged in) does not start one.
 * - A stroke ends at its last contact sample. Nothing is drawn to the position of a
 *   release, cancel, lost capture or leave: a pen release reports pressure 0, and a
 *   cancel can report anywhere.
 */
export function createPointerTracker() {
  let owner = null;
  let readout = null;
  let hoveringPen = null;

  return {
    get owner() {
      return owner;
    },

    /** Whether an event's pointer may be listened to now. */
    accepts(event) {
      return owner === null || event.pointerId === owner;
    },

    /**
     * Classify one sample from a pointerdown or pointermove.
     * @returns {'ignore' | 'hover' | 'start' | 'draw' | 'end'}
     */
    sample(sample, isDown = false) {
      if (owner !== null && sample.pointerId !== owner) return 'ignore';
      readout = sample.pointerId;
      const contact = isContact(sample);
      const pen = sample.pointerType === 'pen';

      if (owner !== null) {
        if (contact) return 'draw';
        owner = null;
        if (pen) hoveringPen = sample.pointerId;
        return 'end';
      }
      if (contact) {
        if (isDown || (pen && hoveringPen === sample.pointerId)) {
          owner = sample.pointerId;
          return 'start';
        }
        return 'hover';
      }
      if (pen) hoveringPen = sample.pointerId;
      return 'hover';
    },

    /**
     * A pointerup, pointercancel, lostpointercapture or pointerleave.
     * @param {'up' | 'cancel' | 'capture' | 'leave'} kind
     * @returns {{ ended: boolean, clearReadout: boolean }}
     */
    finish(event, kind) {
      if (owner !== null && event.pointerId !== owner) return { ended: false, clearReadout: false };
      const ended = owner !== null;
      owner = null;
      if (kind === 'leave' && event.pointerId === hoveringPen) hoveringPen = null;
      const clearReadout = kind !== 'capture' && readout === event.pointerId;
      if (clearReadout) readout = null;
      return { ended, clearReadout };
    },

    /** Abandon everything, as Clear does: later moves of the same contact do not draw. */
    reset() {
      owner = null;
      hoveringPen = null;
    },
  };
}
