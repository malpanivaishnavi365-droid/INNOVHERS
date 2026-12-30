import type { AllowedTab } from './hooks/useActiveUser';

export type PortalKind = 'citizen' | 'government';
export type NavigationTab = AllowedTab | 'detail' | 'citizen_account';

export interface ResolvedRoute {
  portal: PortalKind;
  tab: NavigationTab;
}

const CITIZEN_PATH_TO_TAB: Record<string, NavigationTab> = {
  '/': 'dashboard',
  '/citizen': 'dashboard',
  '/citizen/': 'dashboard',
  '/citizen/home': 'dashboard',
  '/citizen/projects': 'projects',
  '/citizen/map': 'map',
  '/citizen/jan-aavashyakta': 'jan_aavashyakta',
  '/citizen/track': 'observations',
  '/citizen/observations': 'observations',
  '/citizen/project': 'detail',
  '/citizen/login': 'citizen_account',
  '/citizen/dashboard': 'citizen_account',
};

const CITIZEN_TAB_TO_PATH: Partial<Record<NavigationTab, string>> = {
  dashboard: '/citizen',
  projects: '/citizen/projects',
  map: '/citizen/map',
  jan_aavashyakta: '/citizen/jan-aavashyakta',
  observations: '/citizen/track',
  detail: '/citizen/project',
  citizen_account: '/citizen/login',
};

const GOV_PATH_TO_TAB: Record<string, NavigationTab> = {
  '/government': 'dashboard',
  '/government/': 'dashboard',
  '/government/login': 'gov_login',
  '/government/dashboard': 'dashboard',
  '/government/projects': 'projects',
  '/government/map': 'map',
  '/government/analytics': 'analytics',
  '/government/jansanket': 'jansanket',
  '/government/drishti-ai': 'drishti_ai',
  '/government/nyayalens': 'nyayalens',
  '/admin/intelligence/drishti': 'drishti_ai',
  '/admin/intelligence/jansanket': 'jansanket',
  '/admin/intelligence/nyayalens': 'nyayalens',
  '/government/citizen-queue': 'citizen_queue',
  '/government/imports': 'imports',
  '/government/bulk-verification': 'bulk_verification',
  '/government/observability': 'observability',
  '/government/policies': 'policies',
  '/government/policy-lab': 'policy_lab',
  '/government/project': 'detail',
};

const GOV_TAB_TO_PATH: Partial<Record<NavigationTab, string>> = {
  gov_login: '/government/login',
  dashboard: '/government/dashboard',
  projects: '/government/projects',
  map: '/government/map',
  analytics: '/government/analytics',
  jansanket: '/government/jansanket',
  drishti_ai: '/government/drishti-ai',
  nyayalens: '/government/nyayalens',
  citizen_queue: '/government/citizen-queue',
  imports: '/government/imports',
  bulk_verification: '/government/bulk-verification',
  observability: '/government/observability',
  policies: '/government/policies',
  policy_lab: '/government/policy-lab',
  detail: '/government/project',
};

const CITIZEN_ALLOWED_TABS: NavigationTab[] = [
  'dashboard',
  'projects',
  'map',
  'jan_aavashyakta',
  'observations',
  'detail',
  'citizen_account',
];

export function resolvePortalFromLocation(pathname: string, search: string): ResolvedRoute {
  const cleanPath = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search || '');
  const tabParam = params.get('tab') as NavigationTab | null;

  if (
    cleanPath === '/government' ||
    cleanPath.startsWith('/government/') ||
    cleanPath.startsWith('/admin/intelligence/')
  ) {
    const mapped = GOV_PATH_TO_TAB[cleanPath] || 'dashboard';
    return { portal: 'government', tab: mapped };
  }

  // Citizen portal (/citizen/* or /)
  if (cleanPath in CITIZEN_PATH_TO_TAB) {
    let tab = CITIZEN_PATH_TO_TAB[cleanPath];
    // Support legacy ?tab=... query links for citizen-only tabs, never gov_login/imports/observability
    if (cleanPath === '/' && tabParam && CITIZEN_ALLOWED_TABS.includes(tabParam)) {
      tab = tabParam;
    }
    return { portal: 'citizen', tab };
  }

  // Any unknown path defaults to Citizen Portal home (never exposes Government Portal)
  return { portal: 'citizen', tab: 'dashboard' };
}

export function enforcePortalRouteGuard(
  portal: PortalKind,
  tab: NavigationTab,
  isGovernmentAuthenticated: boolean,
  allowedGovTabs: AllowedTab[]
): NavigationTab {
  if (portal === 'citizen') {
    return CITIZEN_ALLOWED_TABS.includes(tab) ? tab : 'dashboard';
  }

  // Government portal requires authentication; anonymous/citizen users are strictly routed to gov_login
  if (!isGovernmentAuthenticated) {
    return 'gov_login';
  }

  if (tab === 'gov_login') {
    return 'dashboard';
  }
  if (tab === 'detail') {
    return allowedGovTabs.includes('projects') ? 'detail' : 'dashboard';
  }
  return allowedGovTabs.includes(tab as AllowedTab) ? tab : 'dashboard';
}

export function buildPortalUrl(
  portal: PortalKind,
  tab: NavigationTab,
  projId?: string | null,
  cat?: string
): string {
  const basePath =
    portal === 'government'
      ? GOV_TAB_TO_PATH[tab] || '/government/dashboard'
      : CITIZEN_TAB_TO_PATH[tab] || '/citizen';

  const params = new URLSearchParams();
  if (projId && (tab === 'detail' || tab === 'map')) {
    params.set('project', projId);
  }
  if (portal === 'citizen' && cat && cat !== 'ALL') {
    params.set('category', cat);
  }
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
