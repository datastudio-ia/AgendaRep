import { useState, useEffect } from 'react';

/**
 * Returns the active column count matching Tailwind's
 * `grid-cols-1 md:grid-cols-2 lg:grid-cols-3` breakpoints.
 */
export function useDirectoryColumns(): number {
  const getColumns = () => {
    if (typeof window === 'undefined') return 3;
    if (window.matchMedia('(min-width: 1024px)').matches) return 3;
    if (window.matchMedia('(min-width: 768px)').matches) return 2;
    return 1;
  };

  const [columns, setColumns] = useState<number>(getColumns);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const lgQuery = window.matchMedia('(min-width: 1024px)');
    const mdQuery = window.matchMedia('(min-width: 768px)');

    const update = () => {
      if (lgQuery.matches) setColumns(3);
      else if (mdQuery.matches) setColumns(2);
      else setColumns(1);
    };

    update();
    lgQuery.addEventListener('change', update);
    mdQuery.addEventListener('change', update);
    return () => {
      lgQuery.removeEventListener('change', update);
      mdQuery.removeEventListener('change', update);
    };
  }, []);

  return columns;
}
