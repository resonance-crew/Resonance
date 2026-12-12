// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { ReadAfterArea } from './ReadAfterArea';

/**
 * The reading page's end row fades in once it is reached. It once waited for an IntersectionObserver entry inside a
 * -8 % bottom margin, so a short (or translated, shorter) story whose end row stopped near the window's foot left a
 * blank stretch under the story: the row stayed at opacity 0 for good.
 */

const auth = { value: { user: { id: 'reader' } as { id: string } | null, loading: false } };
vi.mock('@/components/providers/AuthProvider', () => ({ useAuth: () => auth.value }));
vi.mock('./CardViewerActions', () => ({ CardViewerActions: () => <div data-testid="end-row">end row</div> }));

const AUTHOR = { id: 'author', handle: 'ann', initials: 'A', accentColor: 'red' };
const draw = () => render(<ReadAfterArea cardId="c1" cardTitle="Rain" author={AUTHOR} />);
const wrap = () => screen.getByTestId('end-row').parentElement as HTMLElement;

/** An observer that never reports anything (the trapped case), kept so a test can fire it. */
let observed: { cb: IntersectionObserverCallback } | null = null;
class SilentObserver {
  constructor(cb: IntersectionObserverCallback) {
    observed = { cb };
  }
  observe() {}
  disconnect() {}
  unobserve() {}
  takeRecords() {
    return [];
  }
}

function placeAt(top: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ top, bottom: top + 60, height: 60, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) }) as DOMRect,
  );
}

beforeEach(() => {
  observed = null;
  auth.value = { user: { id: 'reader' }, loading: false };
  vi.stubGlobal('IntersectionObserver', SilentObserver);
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ReadAfterArea reveal', () => {
  it('shows at once when the row already stands in the window, even in its bottom 8 % (no observer entry needed)', () => {
    placeAt(780);
    draw();
    expect(wrap().style.opacity).toBe('1');
  });

  it('below the window it waits, then shows on the scroll that brings it in even when the observer says nothing', () => {
    placeAt(1400);
    draw();
    expect(wrap().style.opacity).toBe('0');
    placeAt(700);
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(wrap().style.opacity).toBe('1');
  });

  it('shows when the observer reports the row above the window (scrolled past fast)', () => {
    placeAt(1400);
    draw();
    act(() => {
      observed!.cb([{ isIntersecting: false, boundingClientRect: { top: -200 } } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    expect(wrap().style.opacity).toBe('1');
  });

  it('under reduced motion it is simply there', () => {
    placeAt(1400);
    vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({ matches: q.includes('reduce'), media: q }) as MediaQueryList);
    draw();
    expect(wrap().style.opacity).toBe('1');
  });

  it('draws nothing for the author or while auth settles', () => {
    auth.value = { user: { id: 'author' }, loading: false };
    const a = draw();
    expect(screen.queryByTestId('end-row')).toBeNull();
    a.unmount();
    auth.value = { user: null, loading: true };
    draw();
    expect(screen.queryByTestId('end-row')).toBeNull();
  });
});
