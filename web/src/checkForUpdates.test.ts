import { describe, expect, it, vi } from 'vitest';
import { checkForUpdates } from './checkForUpdates';

function fakePage() {
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const show = (state: string) => {
    page.visibilityState = state;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  return { page: page as unknown as Document, show };
}

describe('checkForUpdates', () => {
  it('looks for a new version only when the page comes back to the screen', () => {
    const { page, show } = fakePage();
    const update = vi.fn().mockResolvedValue(undefined);
    checkForUpdates({ update }, page);

    show('hidden');
    expect(update).not.toHaveBeenCalled();
    show('visible');
    expect(update).toHaveBeenCalledTimes(1);
  });
});
