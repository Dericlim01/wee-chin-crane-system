import { useCallback, useEffect, useState } from 'react';
import { pagePath, parseRoute, type RouteSelection } from '../routes';

export function useAppRoute() {
  const [location, setLocation] = useState(() => ({
    route: parseRoute(window.location.pathname, window.location.search),
    key: 0,
  }));
  useEffect(() => {
    if (window.location.pathname === '/')
      window.history.replaceState(
        null,
        '',
        '/overview' + window.location.search + window.location.hash,
      );
    const restore = () =>
      setLocation((current) => ({
        route: parseRoute(window.location.pathname, window.location.search),
        key: current.key + 1,
      }));
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  const navigateTo = useCallback((path: string, replace = false) => {
    if (window.location.pathname + window.location.search + window.location.hash !== path)
      window.history[replace ? 'replaceState' : 'pushState'](null, '', path);
    const url = new URL(path, window.location.origin);
    setLocation((current) => ({
      route: parseRoute(url.pathname, url.search),
      key: current.key + 1,
    }));
  }, []);
  const navigate = useCallback(
    (page: string, selection: RouteSelection = {}, replace = false) =>
      navigateTo(pagePath(page, selection), replace),
    [navigateTo],
  );
  return { route: location.route, navigationKey: location.key, navigate, navigateTo };
}
