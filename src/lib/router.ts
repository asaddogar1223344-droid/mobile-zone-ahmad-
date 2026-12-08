import { useCallback, useEffect, useState } from 'react';

export function useRouter() {
  const [locationState, setLocationState] = useState(() => ({
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
  }));

  useEffect(() => {
    const onPopState = () => {
      setLocationState({
        pathname: window.location.pathname || '/',
        search: window.location.search || '',
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string) => {
    const [rawPath, rawSearch] = to.split('?');
    const nextPath = rawPath || '/';
    const nextSearch = rawSearch ? `?${rawSearch}` : '';
    if (window.location.pathname !== nextPath || window.location.search !== nextSearch) {
      window.history.pushState({}, '', `${nextPath}${nextSearch}`);
      setLocationState({ pathname: nextPath, search: nextSearch });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return {
    pathname: locationState.pathname,
    search: locationState.search,
    searchParams: new URLSearchParams(locationState.search),
    navigate,
  };
}
