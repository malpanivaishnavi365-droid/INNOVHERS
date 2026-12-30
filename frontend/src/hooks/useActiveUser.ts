import { useState, useEffect } from 'react';
import { UserProfile, AppRole } from '../types/auth';
import { getActiveUser } from '../api/client';

export const useActiveUser = (): UserProfile => {
  const [user, setUser] = useState<UserProfile>(getActiveUser());

  useEffect(() => {
    const handler = () => setUser(getActiveUser());
    window.addEventListener('nirikshan_user_changed', handler);
    return () => window.removeEventListener('nirikshan_user_changed', handler);
  }, []);

  return user;
};

export const useRole = (): AppRole => {
  return useActiveUser().role;
};

/**
 * Returns the set of navigation tabs available for a given role.
 * FIELD_INSPECTOR and GUEST have restricted navigation matching backend RBAC.
 */
export type AllowedTab =
  | 'dashboard'
  | 'projects'
  | 'map'
  | 'analytics'
  | 'jansanket'
  | 'drishti_ai'
  | 'nyayalens'
  | 'jan_aavashyakta'
  | 'observations'
  | 'citizen_queue'
  | 'imports'
  | 'bulk_verification'
  | 'gov_login'
  | 'observability'
  | 'policies'
  | 'policy_lab';

export const getTabsForRole = (role: AppRole): AllowedTab[] => {
  switch (role) {
    case 'NIRIKSHAN_ADMIN':
      return ['dashboard', 'projects', 'map', 'analytics', 'jansanket', 'drishti_ai', 'nyayalens', 'citizen_queue', 'imports', 'bulk_verification', 'observability', 'policies', 'policy_lab'];
    case 'RISK_ANALYST':
      return ['dashboard', 'projects', 'map', 'analytics', 'jansanket', 'drishti_ai', 'nyayalens', 'citizen_queue', 'imports', 'bulk_verification', 'observability'];
    case 'DISTRICT_REVIEWER':
      return ['dashboard', 'projects', 'map', 'jansanket', 'drishti_ai', 'nyayalens', 'citizen_queue', 'imports', 'bulk_verification', 'observability'];
    case 'FIELD_INSPECTOR':
      return ['dashboard', 'drishti_ai', 'map'];
    case 'GUEST':
      return ['dashboard', 'projects', 'map', 'jan_aavashyakta', 'observations', 'gov_login'];
    default:
      return ['dashboard'];
  }
};
