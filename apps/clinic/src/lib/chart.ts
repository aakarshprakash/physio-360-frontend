import { resolvedTheme } from '@physio/core';
import { useEffect, useState } from 'react';

/*
 * Chart palette. Series 1 is the brand blue; series 2 is amber so the pair stays distinguishable for colour-blind users.
 * Marks keep >= 3:1 against their surface (light #FFFFFF, dark #0C2338). Not re-run through the dataviz palette checker after the retheme.
 */
const PALETTES = {
  light: { series: ['#1E88E5', '#D97706'], grid: '#DCE8F3', axis: '#6B8299', text: '#46607A', surface: '#FFFFFF', cursor: '#B6CCE0' },
  dark: { series: ['#64B5F6', '#F2A33A'], grid: '#1B3A58', axis: '#86A3BF', text: '#A9C2D9', surface: '#0C2338', cursor: '#2E5F8C' },
} as const;

export type ChartPalette = (typeof PALETTES)['light' | 'dark'];

/** Current chart colours; updates when the theme toggles or the OS scheme changes. */
export function useChartPalette(): ChartPalette {
  const [mode, setMode] = useState(resolvedTheme());

  useEffect(() => {
    const update = () => setMode(resolvedTheme());
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', update);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', update);
    };
  }, []);

  return PALETTES[mode];
}
