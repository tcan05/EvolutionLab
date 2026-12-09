import { useCallback, useEffect, useState } from 'react';

export interface ChartSizeResult {
  readonly ref: (node: HTMLDivElement | null) => void;
  readonly width: number;
  readonly height: number;
}

/**
 * Tracks a container element's pixel box with ResizeObserver so chart SVG viewBoxes stay 1:1.
 */
export function useChartSize(fallbackW: number, fallbackH: number): ChartSizeResult {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: fallbackW, height: fallbackH });

  const ref = useCallback((node: HTMLDivElement | null) => {
    setTarget((prev) => (prev === node ? prev : node));
  }, []);

  useEffect(() => {
    if (!target) return;

    const update = (rawW: number, rawH: number) => {
      const nextW = Math.max(200, Math.round(rawW));
      const nextH = Math.max(90, Math.round(rawH));
      setSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH },
      );
    };

    const rect = target.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      update(rect.width, rect.height);
    }

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      update(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [target]);

  return { ref, width: size.width, height: size.height };
}

/**
 * Converts a pointer clientX coordinate into the SVG's viewBox X coordinate using getScreenCTM.
 */
export function clientXToSvgX(svg: SVGSVGElement, clientX: number): number {
  const rect = svg.getBoundingClientRect();
  try {
    const ctm = svg.getScreenCTM();
    if (ctm && ctm.a !== 0) {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = rect.top + rect.height * 0.5;
      return pt.matrixTransform(ctm.inverse()).x;
    }
  } catch {
    // Non-invertible CTM during layout transition falls back to bounding-rect ratio.
  }

  const vbWidth = svg.viewBox.baseVal.width || rect.width || 1;
  return rect.width > 0 ? ((clientX - rect.left) / rect.width) * vbWidth : 0;
}
