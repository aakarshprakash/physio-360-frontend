import { useEffect, useLayoutEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

/** Sign-in and welcome pages are always light, whatever the OS or saved theme says; the previous theme returns when leaving. */
export function useLightTheme() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute('data-theme');
    root.setAttribute('data-theme', 'light');
    return () => (previous ? root.setAttribute('data-theme', previous) : root.removeAttribute('data-theme'));
  }, []);
}

export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/** A single URL search param as state, so filters survive reloads and can be shared. */
export function useUrlState(key: string, fallback = ''): [string, (value: string) => void] {
  const [params, setParams] = useSearchParams();
  const value = params.get(key) ?? fallback;
  const setValue = (next: string) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === '' || next === fallback) p.delete(key);
        else p.set(key, next);
        if (key !== 'page') p.delete('page');
        return p;
      },
      { replace: true },
    );
  return [value, setValue];
}
