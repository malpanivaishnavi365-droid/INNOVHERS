// User Authentication & Government Role Profiles for NIRIKSHAN

export type AppRole = 'NIRIKSHAN_ADMIN' | 'RISK_ANALYST' | 'DISTRICT_REVIEWER' | 'FIELD_INSPECTOR' | 'GUEST';

export interface UserProfile {
  id: string;
  name: string;
  role: AppRole;
  state?: string;
  district?: string;
  nationwideAccess: boolean;
  token: string;
  badge: string;
}

// Preconfigured government test identities matching the security verification scenarios
export const PRESET_USERS: Record<string, UserProfile> = {
  admin_nationwide: {
    id: 'usr-admin-01',
    name: 'Ministry Admin (Nationwide)',
    role: 'NIRIKSHAN_ADMIN',
    nationwideAccess: true,
    token: 'mock-jwt-admin-nationwide',
    badge: 'Nationwide Authority',
  },
  analyst_up: {
    id: 'usr-analyst-up',
    name: 'State Risk Analyst (Uttar Pradesh)',
    role: 'RISK_ANALYST',
    state: 'Uttar Pradesh',
    nationwideAccess: false,
    token: 'mock-jwt-analyst-up',
    badge: 'State: Uttar Pradesh',
  },
  reviewer_nanded: {
    id: 'usr-reviewer-nanded',
    name: 'District Reviewer (Nanded)',
    role: 'DISTRICT_REVIEWER',
    state: 'Maharashtra',
    district: 'Nanded',
    nationwideAccess: false,
    token: 'mock-jwt-reviewer-nanded',
    badge: 'District: Nanded, MH',
  },
  reviewer_varanasi: {
    id: 'usr-reviewer-varanasi',
    name: 'District Reviewer',
    role: 'DISTRICT_REVIEWER',
    state: 'Uttar Pradesh',
    district: 'Varanasi',
    nationwideAccess: false,
    token: 'mock-jwt-reviewer-varanasi',
    badge: 'District Review & Approval',
  },
  reviewer_gorakhpur: {
    id: 'usr-reviewer-gorakhpur',
    name: 'District Reviewer (Gorakhpur)',
    role: 'DISTRICT_REVIEWER',
    state: 'Uttar Pradesh',
    district: 'Gorakhpur',
    nationwideAccess: false,
    token: 'mock-jwt-reviewer-gorakhpur',
    badge: 'District: Gorakhpur, UP',
  },
  inspector_varanasi: {
    id: 'usr-inspector-varanasi',
    name: 'Field Inspector (Varanasi)',
    role: 'FIELD_INSPECTOR',
    state: 'Uttar Pradesh',
    district: 'Varanasi',
    nationwideAccess: false,
    token: 'mock-jwt-inspector-varanasi',
    badge: 'Field: Varanasi, UP',
  },
  inspector_gorakhpur: {
    id: 'usr-inspector-gorakhpur',
    name: 'Field Inspector (Gorakhpur)',
    role: 'FIELD_INSPECTOR',
    state: 'Uttar Pradesh',
    district: 'Gorakhpur',
    nationwideAccess: false,
    token: 'mock-jwt-inspector-gorakhpur',
    badge: 'Field: Gorakhpur, UP',
  },
  inspector_water_sbn: {
    id: 'usr-inspector-water-sbn',
    name: 'Water Inspector (Sambhajinagar)',
    role: 'FIELD_INSPECTOR',
    state: 'Maharashtra',
    district: 'Sambhajinagar',
    nationwideAccess: false,
    token: 'mock-jwt-inspector-water-sbn',
    badge: 'WATER: Sambhajinagar, MH',
  },
  inspector_water_nanded: {
    id: 'usr-inspector-water-nanded',
    name: 'Water Inspector (Nanded)',
    role: 'FIELD_INSPECTOR',
    state: 'Maharashtra',
    district: 'Nanded',
    nationwideAccess: false,
    token: 'mock-jwt-inspector-water-nanded',
    badge: 'WATER: Nanded, MH',
  },
  inspector_roads_nanded: {
    id: 'usr-inspector-roads-nanded',
    name: 'Roads Inspector (Nanded)',
    role: 'FIELD_INSPECTOR',
    state: 'Maharashtra',
    district: 'Nanded',
    nationwideAccess: false,
    token: 'mock-jwt-inspector-roads-nanded',
    badge: 'ROADS: Nanded, MH',
  },
  inspector_water_ahm: {
    id: 'usr-inspector-water-ahm',
    name: 'Water Inspector (Ahilyanagar)',
    role: 'FIELD_INSPECTOR',
    state: 'Maharashtra',
    district: 'Ahilyanagar',
    nationwideAccess: false,
    token: 'mock-jwt-inspector-water-ahm',
    badge: 'WATER: Ahilyanagar, MH',
  },
  inspector_roads_sbn: {
    id: 'usr-inspector-roads-sbn',
    name: 'Roads Inspector (Sambhajinagar)',
    role: 'FIELD_INSPECTOR',
    state: 'Maharashtra',
    district: 'Sambhajinagar',
    nationwideAccess: false,
    token: 'mock-jwt-inspector-roads-sbn',
    badge: 'ROADS: Sambhajinagar, MH',
  },
  inspector_edu_pune: {
    id: 'usr-inspector-edu-pune',
    name: 'Education Inspector (Pune)',
    role: 'FIELD_INSPECTOR',
    state: 'Maharashtra',
    district: 'Pune',
    nationwideAccess: false,
    token: 'mock-jwt-inspector-edu-pune',
    badge: 'EDUCATION: Pune, MH',
  },
  guest_public: {
    id: 'usr-guest-public',
    name: 'Public Citizen (Guest)',
    role: 'GUEST',
    nationwideAccess: false,
    token: '',
    badge: 'Public Portal (Read-Only)',
  },
};
