import { MD3LightTheme } from 'react-native-paper';

/**
 * Paleta centralizada de la plataforma, alineada con tailwind.config.js.
 */
export const PALETA = {
  fondo: '#F1F5F9',
  superficie: '#FFFFFF',
  superficieSuave: '#F8FAFC',
  borde: '#E2E8F0',
  bordeInput: '#CBD5E1',
  textoPrincipal: '#0F172A',
  textoSecundario: '#475569',
  textoTenue: '#64748B',
  primario: '#1D4ED8',
  primarioOscuro: '#1E3A8A',
  primarioSuave: '#EFF6FF',
  barraLateral: '#0B1F3A',
  barraLateralActivo: '#1D4ED8',
  exito: '#059669',
  exitoFondo: '#ECFDF5',
  alerta: '#D97706',
  alertaFondo: '#FFFBEB',
  peligro: '#DC2626',
  peligroFondo: '#FEF2F2',
  info: '#0284C7',
  infoFondo: '#F0F9FF',
} as const;

/**
 * Tema claro de React Native Paper sincronizado con la identidad visual Tailwind.
 */
export const TEMA_PAPER = {
  ...MD3LightTheme,
  roundness: 10,
  colors: {
    ...MD3LightTheme.colors,
    primary: PALETA.primario,
    onPrimary: '#FFFFFF',
    primaryContainer: PALETA.primarioSuave,
    onPrimaryContainer: PALETA.primarioOscuro,
    secondary: '#0F766E',
    onSecondary: '#FFFFFF',
    background: PALETA.fondo,
    onBackground: PALETA.textoPrincipal,
    surface: PALETA.superficie,
    onSurface: PALETA.textoPrincipal,
    surfaceVariant: PALETA.fondo,
    onSurfaceVariant: PALETA.textoSecundario,
    outline: PALETA.bordeInput,
    outlineVariant: PALETA.borde,
    error: PALETA.peligro,
    errorContainer: PALETA.peligroFondo,
  },
};
