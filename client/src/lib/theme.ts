import { useEffect, useState } from 'react';

/*
 * Light/dark theme. By default the app follows the phone's setting. The
 * header toggle switches to the other theme; if that matches the phone's
 * setting again, the pin is dropped and the app follows the phone once more.
 * A pin is kept even if the phone later switches to match it, so a phone
 * that changes theme by time of day can't undo the player's choice.
 *
 * The pin lives in localStorage and shows as `data-theme` on <html>, which
 * the palettes in tailwind.config.js key off. index.html applies it before
 * first paint with the same key and colors.
 */
export type Scheme = 'light' | 'dark';

const KEY = 'spy:theme';
const CHANGE_EVENT = 'spy:theme-change';
/** Browser chrome color per theme: the page background (noir-950). */
const THEME_COLOR: Record<Scheme, string> = { light: '#f6f3ec', dark: '#0a0a0b' };

const lightQuery = window.matchMedia('(prefers-color-scheme: light)');

const systemScheme = (): Scheme => (lightQuery.matches ? 'light' : 'dark');

function pinnedScheme(): Scheme | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

const renderedScheme = (): Scheme => pinnedScheme() ?? systemScheme();

function apply(pin: Scheme | null) {
  const root = document.documentElement;
  if (pin) root.setAttribute('data-theme', pin);
  else root.removeAttribute('data-theme');
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', pin ?? 'light dark');
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    // Unpinned: each tag keeps the color of the scheme its media query names.
    const own: Scheme = meta.getAttribute('media')?.includes('light') ? 'light' : 'dark';
    meta.setAttribute('content', THEME_COLOR[pin ?? own]);
  });
}

/** Switch to the opposite of what is on screen now. */
export function toggleScheme() {
  const target: Scheme = renderedScheme() === 'dark' ? 'light' : 'dark';
  const pin = target === systemScheme() ? null : target;
  try {
    if (pin) localStorage.setItem(KEY, pin);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: still switch for this visit.
  }
  apply(pin);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** The theme on screen now; updates on toggles, phone changes and other tabs. */
export function useScheme(): Scheme {
  const [scheme, setScheme] = useState(renderedScheme);
  useEffect(() => {
    const update = () => setScheme(renderedScheme());
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY && e.key !== null) return;
      apply(pinnedScheme());
      update();
    };
    lightQuery.addEventListener('change', update);
    window.addEventListener(CHANGE_EVENT, update);
    window.addEventListener('storage', onStorage);
    return () => {
      lightQuery.removeEventListener('change', update);
      window.removeEventListener(CHANGE_EVENT, update);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return scheme;
}
