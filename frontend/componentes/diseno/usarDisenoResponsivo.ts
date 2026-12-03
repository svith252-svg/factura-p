import { useWindowDimensions } from 'react-native';

export interface DisenoResponsivo {
  anchoVentana: number;
  esMovil: boolean;
  esTablet: boolean;
  esEscritorio: boolean;
}

/**
 * Hook para adaptar la interfaz entre móvil (<768px), tablet (768..1023px) y escritorio (>=1024px).
 */
export function usarDisenoResponsivo(): DisenoResponsivo {
  const { width } = useWindowDimensions();
  return {
    anchoVentana: width,
    esMovil: width < 768,
    esTablet: width >= 768 && width < 1024,
    esEscritorio: width >= 1024,
  };
}
