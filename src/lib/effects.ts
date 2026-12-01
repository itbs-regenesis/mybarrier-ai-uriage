'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';

/** UI effects (D074). Every effect is skipped when the user prefers reduced motion. */

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Subtle 3D tilt that follows the pointer (cards, product tiles, profile visual). */
export function useTilt<T extends HTMLElement>(maxDeg = 6): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      // Touch has no hover: a tap would leave the card tilted (D105). Mouse and pen only.
      if (e.pointerType === 'touch') return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.setProperty('--rx', `${(-y * maxDeg).toFixed(2)}deg`);
        el.style.setProperty('--ry', `${(x * maxDeg).toFixed(2)}deg`);
        el.style.setProperty('--mx', `${((x + 0.5) * 100).toFixed(1)}%`);
        el.style.setProperty('--my', `${((y + 0.5) * 100).toFixed(1)}%`);
      });
    };
    const leave = () => {
      cancelAnimationFrame(frame);
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    };
  }, [maxDeg]);
  return ref;
}

/** Parallax for layered hero art: sets --px and --py (-1 to 1) on the element from the pointer. */
export function useParallax<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      // Touch has no hover: a tap left the hero art shifted off centre on phones (D105). Mouse and pen only.
      if (e.pointerType === 'touch') return;
      const r = el.getBoundingClientRect();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.setProperty('--px', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
        el.style.setProperty('--py', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
      });
    };
    const leave = () => {
      cancelAnimationFrame(frame);
      el.style.setProperty('--px', '0');
      el.style.setProperty('--py', '0');
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    };
  }, []);
  return ref;
}

/**
 * Adds `.in` to every `.reveal` element inside the container when it scrolls into view.
 *
 * A section must never stay hidden (iPad report, D111): besides the IntersectionObserver, a plain
 * geometry check reveals every section that is in or above the viewport, at once on mount, on any
 * scroll (capture phase, so a scrolling container counts too) or resize, and once more after a short
 * delay. If the observer never fires on a device, scrolling still reveals everything.
 */
export function useReveal<T extends HTMLElement>(deps: unknown[] = []): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const items = [...root.querySelectorAll<HTMLElement>('.reveal')];
    // In reduced-motion mode the reveal is a fade only (CSS), so it still runs.
    if (!('IntersectionObserver' in window)) {
      items.forEach((i) => i.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );
    items.forEach((i) => io.observe(i));

    let frame = 0;
    const check = () => {
      frame = 0;
      const limit = window.innerHeight * 0.92;
      for (const i of items) {
        if (i.classList.contains('in')) continue;
        if (i.getBoundingClientRect().top < limit) {
          i.classList.add('in');
          io.unobserve(i);
        }
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    const late = window.setTimeout(check, 900);
    document.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      io.disconnect();
      window.clearTimeout(late);
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/** Counts from 0 to `target` once (score display). */
export function useCountUp(target: number, ms = 1100): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return v;
}

/** Elements that get the pointer spotlight on hover: the choices only, since D108 (lighter scrolling). */
export const FX_SELECTOR = '.answer, .check, .choice-pair button';
/** Elements that show a ripple where they are pressed (mouse and touch). */
export const RIPPLE_SELECTOR =
  '.btn:not([disabled]), .answer, .check, .choice-pair button, .quick-chips button:not([disabled]), .reward-chips button, .stepper button:not([disabled])';

/**
 * Page-wide premium effects (owner feedback 2026-11-26, D079): a spotlight that follows the pointer
 * inside interactive cards, a ripple on press (visible on touch tablets too), and a header shadow once
 * the page scrolls. One listener each on the document; nothing moves a clickable hit area (D075).
 */
export function usePremiumEffects(): void {
  useEffect(() => {
    // Light and press feedback stay on in reduced-motion mode: nothing here moves content (D082).
    let frame = 0;
    let scrollTimer: ReturnType<typeof setTimeout> | undefined;
    const root = document.documentElement;
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || root.classList.contains('is-scrolling')) return;
      const el = (e.target as Element | null)?.closest<HTMLElement>(FX_SELECTOR);
      if (!el) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(0)}px`);
        el.style.setProperty('--my', `${(e.clientY - r.top).toFixed(0)}px`);
      });
    };
    const press = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>(RIPPLE_SELECTOR);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 2.2;
      const dot = document.createElement('span');
      dot.className = 'ripple';
      dot.setAttribute('aria-hidden', 'true');
      dot.style.width = dot.style.height = `${size}px`;
      dot.style.left = `${e.clientX - r.left - size / 2}px`;
      dot.style.top = `${e.clientY - r.top - size / 2}px`;
      el.appendChild(dot);
      dot.addEventListener('animationend', () => dot.remove(), { once: true });
      setTimeout(() => dot.remove(), 1200);
    };
    const scroll = () => {
      root.classList.toggle('is-scrolled', window.scrollY > 8);
      // While the page scrolls, hover effects pause (CSS `.is-scrolling`), so cards passing under a
      // resting mouse are not repainted on every frame (D108).
      if (!root.classList.contains('is-scrolling')) root.classList.add('is-scrolling');
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => root.classList.remove('is-scrolling'), 160);
    };
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerdown', press, { passive: true });
    window.addEventListener('scroll', scroll, { passive: true });
    scroll();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(scrollTimer);
      root.classList.remove('is-scrolling');
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerdown', press);
      window.removeEventListener('scroll', scroll);
    };
  }, []);
}

type ViewTransitionDocument = Document & { startViewTransition?: (cb: () => void) => unknown };
type BrandedNavigator = Navigator & { userAgentData?: { brands?: { brand: string }[] } };

/**
 * View Transitions only on Chromium engines (Chrome on Android and desktop, Samsung Internet, Edge),
 * detected by User-Agent Client Hints, which only Chromium has. WebKit (Safari and every iPhone
 * browser) crashed the page on the consent to age transition in testing (D103), so it gets the plain
 * update with the CSS entrance of the new screen.
 */
function viewTransitionsSafe(d: ViewTransitionDocument): boolean {
  if (typeof d.startViewTransition !== 'function' || d.hidden) return false;
  const brands = (navigator as BrandedNavigator).userAgentData?.brands ?? [];
  return brands.some((b) => /Chromium/i.test(b.brand));
}

/**
 * Runs a DOM update inside a short cross-fade (View Transition) where it is safe, otherwise as a plain
 * update; either way the new screen's parts rise in with the CSS entrance (D103).
 */
export function withViewTransition(update: () => void): void {
  const d = document as ViewTransitionDocument;
  if (!viewTransitionsSafe(d)) {
    update();
    return;
  }
  d.startViewTransition(update);
}
