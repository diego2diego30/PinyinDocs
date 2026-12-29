import { describe, expect, it } from 'vitest';
import { endsOpen, resist } from './cardMotion';

describe('endsOpen', () => {
  it('follows a quick flick, also a short one', () => {
    expect(endsOpen(false, -30, -0.9)).toBe(true);
    expect(endsOpen(true, 30, 0.9)).toBe(false);
  });

  it('follows a long slow drag', () => {
    expect(endsOpen(false, -200, 0)).toBe(true);
    expect(endsOpen(true, 200, 0)).toBe(false);
  });

  it('springs back after a short slow drag', () => {
    expect(endsOpen(false, -40, -0.1)).toBe(false);
    expect(endsOpen(true, 40, 0.1)).toBe(true);
  });
});

describe('resist', () => {
  it('slows the card only past its ends', () => {
    expect(resist(100, 500)).toBe(100);
    expect(resist(-50, 500)).toBe(-10);
    expect(resist(550, 500)).toBe(510);
  });
});
