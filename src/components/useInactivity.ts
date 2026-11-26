'use client';

import { useEffect, useRef, useState } from 'react';

const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

/**
 * Calls `onTimeout` after `seconds` without interaction while `active`. Returns the seconds left once
 * the warning window (last 15 seconds) starts, otherwise null.
 */
export function useInactivity(
  active: boolean,
  seconds: number,
  onTimeout: () => void,
): { left: number | null; reset: () => void } {
  const last = useRef(0);
  const cb = useRef(onTimeout);
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    cb.current = onTimeout;
  }, [onTimeout]);

  useEffect(() => {
    if (!active) return;
    last.current = Date.now();
    const bump = () => {
      last.current = Date.now();
      setLeft(null);
    };
    for (const e of EVENTS) window.addEventListener(e, bump, { passive: true });
    const t = setInterval(() => {
      const remaining = Math.ceil(seconds - (Date.now() - last.current) / 1000);
      if (remaining <= 0) {
        setLeft(null);
        cb.current();
      } else setLeft(remaining <= 15 ? remaining : null);
    }, 1000);
    return () => {
      clearInterval(t);
      for (const e of EVENTS) window.removeEventListener(e, bump);
    };
  }, [active, seconds]);

  return {
    left: active ? left : null,
    reset: () => {
      last.current = Date.now();
      setLeft(null);
    },
  };
}
