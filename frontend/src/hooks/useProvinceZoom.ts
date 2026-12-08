import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ProvinceId } from '../data/ttaData';
import { PROVINCE_100M_POPULATION, ProvinceZoomDetail } from '../data/population100mData';

export const REGION_VIEWBOX: [number, number, number, number] = [70, 20, 670, 500];

interface UseProvinceZoomOptions {
  enabled?: boolean;
  initialProvince?: ProvinceId | null;
}

export function useProvinceZoom(options: UseProvinceZoomOptions = {}) {
  const { enabled = true, initialProvince = null } = options;

  const [zoomedProvince, setZoomedProvince] = useState<ProvinceId | null>(initialProvince);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);
  const [animatedViewBox, setAnimatedViewBox] = useState<[number, number, number, number]>(() =>
    initialProvince ? PROVINCE_100M_POPULATION[initialProvince].viewBox : REGION_VIEWBOX
  );

  const viewBoxRef = useRef<[number, number, number, number]>(animatedViewBox);
  const loadTimerRef = useRef<number | null>(null);

  const zoomOutToRegion = useCallback(() => {
    if (loadTimerRef.current !== null) window.clearTimeout(loadTimerRef.current);
    setZoomedProvince(null);
    setIsLoadingDetail(false);
  }, []);

  const zoomIntoProvince = useCallback((provId: ProvinceId) => {
    if (loadTimerRef.current !== null) window.clearTimeout(loadTimerRef.current);
    setZoomedProvince(provId);
    setIsLoadingDetail(true);
    loadTimerRef.current = window.setTimeout(() => {
      setIsLoadingDetail(false);
    }, 320);
  }, []);

  const targetViewBox = useMemo<[number, number, number, number]>(() => {
    if (enabled && zoomedProvince) {
      return PROVINCE_100M_POPULATION[zoomedProvince].viewBox;
    }
    return REGION_VIEWBOX;
  }, [enabled, zoomedProvince]);

  useEffect(() => {
    const startBox = [...viewBoxRef.current] as [number, number, number, number];
    const endBox = targetViewBox;

    if (
      Math.abs(startBox[0] - endBox[0]) < 0.2 &&
      Math.abs(startBox[1] - endBox[1]) < 0.2 &&
      Math.abs(startBox[2] - endBox[2]) < 0.2 &&
      Math.abs(startBox[3] - endBox[3]) < 0.2
    ) {
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      viewBoxRef.current = endBox;
      setAnimatedViewBox(endBox);
      return;
    }

    let rafId = 0;
    const duration = 520;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - elapsed, 3.5);
      const next: [number, number, number, number] = [
        startBox[0] + (endBox[0] - startBox[0]) * eased,
        startBox[1] + (endBox[1] - startBox[1]) * eased,
        startBox[2] + (endBox[2] - startBox[2]) * eased,
        startBox[3] + (endBox[3] - startBox[3]) * eased,
      ];
      viewBoxRef.current = next;
      setAnimatedViewBox(next);
      if (elapsed < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [targetViewBox]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && enabled && zoomedProvince) {
        zoomOutToRegion();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, zoomedProvince, zoomOutToRegion]);

  useEffect(() => {
    return () => {
      if (loadTimerRef.current !== null) window.clearTimeout(loadTimerRef.current);
    };
  }, []);

  const zoomedDetail: ProvinceZoomDetail | null =
    enabled && zoomedProvince ? PROVINCE_100M_POPULATION[zoomedProvince] : null;

  const zoomScale = animatedViewBox[2] / REGION_VIEWBOX[2];

  return {
    zoomedProvince,
    zoomedDetail,
    isLoadingDetail,
    animatedViewBox,
    zoomScale,
    zoomIntoProvince,
    zoomOutToRegion,
  };
}
