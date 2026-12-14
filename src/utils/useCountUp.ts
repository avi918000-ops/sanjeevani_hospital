import { useEffect, useRef, useState } from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function useCountUp(
  target: number | null,
  durationMs: number = 420,
  decimals: number = 0,
): number | null {
  const [displayValue, setDisplayValue] = useState<number | null>(target);
  const currentRef = useRef<number>(target ?? 0);

  useEffect(() => {
    if (target === null) {
      setDisplayValue(null);
      return;
    }

    if (prefersReducedMotion() || durationMs <= 0) {
      currentRef.current = target;
      setDisplayValue(target);
      return;
    }

    const startValue = currentRef.current;
    if (startValue === target) {
      setDisplayValue(target);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    const factor = 10 ** decimals;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - (1 - progress) ** 3;
      const next =
        Math.round((startValue + (target - startValue) * eased) * factor) /
        factor;
      currentRef.current = next;
      setDisplayValue(next);

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setDisplayValue(target);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs, decimals]);

  return displayValue;
}
