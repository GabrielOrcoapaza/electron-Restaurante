import { useState, useEffect } from 'react';

export type Breakpoint = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

interface UseResponsiveReturn {
  width: number;
  height: number;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isXs: boolean;
  breakpoint: Breakpoint;
  /** Pantalla POS táctil 4:3 típica (ej. NCR 15" 1024×768). */
  isPosTouchScreen: boolean;
  /** Una sola columna: ancho estrecho o POS 4:3 con poco alto. */
  isStackedLayout: boolean;
  /** UI compacta (espaciados/fuentes de tablet): incluye POS 4:3 en 1024 px de ancho. */
  isCompactUi: boolean;
}

/**
 * Hook para detectar el tamaño de pantalla y proporcionar breakpoints responsive
 * Soporta tablets pequeñas, medianas y pantallas de PC (excluye móviles/xs)
 * 
 * Breakpoints (por ancho):
 * - xs: < 640px (móviles - bloqueado)
 * - sm: 640px - 767px (tablets pequeñas)
 * - md: 768px - 1023px (tablets medianas)
 * - lg: 1024px - 1279px (desktop pequeño / POS 1024×768)
 * - xl: 1280px - 1535px (desktop medio)
 * - 2xl: >= 1536px (desktop grande)
 *
 * Pantallas POS 4:3 (1024×768 nativo o escalado ~683×512 CSS): isPosTouchScreen
 * activa layout apilado y UI compacta.
 */
export const useResponsive = (): UseResponsiveReturn => {
  const [dimensions, setDimensions] = useState({
    width: typeof window !== 'undefined' ? window.innerWidth : 1920,
    height: typeof window !== 'undefined' ? window.innerHeight : 1080,
  });

  useEffect(() => {
    const handleResize = () => {
      setDimensions({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    // Establecer dimensiones iniciales
    handleResize();

    // Escuchar cambios de tamaño
    window.addEventListener('resize', handleResize);

    // Limpiar listener al desmontar
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  const getBreakpoint = (width: number): Breakpoint => {
    if (width < 640) return 'xs';
    if (width < 768) return 'sm';
    if (width < 1024) return 'md';
    if (width < 1280) return 'lg';
    if (width < 1536) return 'xl';
    return '2xl';
  };

  const breakpoint = getBreakpoint(dimensions.width);
  const isXs = dimensions.width < 640;
  const isMobile = dimensions.width < 768;
  const isTablet = dimensions.width >= 768 && dimensions.width < 1024;
  const isDesktop = dimensions.width >= 1024;

  const aspectRatio = dimensions.height > 0
    ? dimensions.width / dimensions.height
    : 16 / 9;

  /** Viewport CSS sin escala OS (1024×768 al 100%). */
  const isClassicPosCssViewport =
    dimensions.width >= 1000 &&
    dimensions.width <= 1400 &&
    dimensions.height <= 820 &&
    aspectRatio <= 1.45;

  /**
   * Panel 1024×768 con escala Windows (125–150%): viewport ~819×614 o ~683×512 CSS.
   * DevTools: dispositivo 1024×768 con DPR 1.5, o escribir 683×512.
   */
  const isScaledPosCssViewport =
    dimensions.width >= 640 &&
    dimensions.width <= 920 &&
    dimensions.height >= 470 &&
    dimensions.height <= 650 &&
    aspectRatio >= 1.25 &&
    aspectRatio <= 1.42;

  const isPosTouchScreen =
    isClassicPosCssViewport || isScaledPosCssViewport;

  const isStackedLayout = dimensions.width < 1024 || isPosTouchScreen;
  const isCompactUi = dimensions.width < 1024 || isPosTouchScreen;

  return {
    width: dimensions.width,
    height: dimensions.height,
    isMobile,
    isTablet,
    isDesktop,
    isXs,
    breakpoint,
    isPosTouchScreen,
    isStackedLayout,
    isCompactUi,
  };
};
