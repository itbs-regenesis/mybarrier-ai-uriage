'use client';

import { useEffect, useState } from 'react';

/**
 * Inlines one of our own SVG files from public/illustrations, so the skin tone CSS variable applies
 * and the PNG export can capture it. The files are authored in this repository (trusted content) and
 * cached by the service worker for offline use.
 */
const cache = new Map<string, string>();

export function Illustration({
  name,
  label,
  className,
}: {
  name: string;
  label: string;
  className?: string;
}) {
  const [svg, setSvg] = useState<string | null>(cache.get(name) ?? null);
  useEffect(() => {
    if (cache.has(name)) return;
    let alive = true;
    fetch(`/illustrations/${name}.svg`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => {
        if (!/^<svg[\s>]/.test(t.trim())) return;
        cache.set(name, t);
        if (alive) setSvg(t);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [name]);
  return (
    <div
      role="img"
      aria-label={label}
      className={className}
      // Our own static SVG files only (see above); never user or model content.
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}
