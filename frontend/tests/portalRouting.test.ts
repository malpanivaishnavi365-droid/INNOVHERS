import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolvePortalFromLocation,
  enforcePortalRouteGuard,
  buildPortalUrl,
} from '../src/portalRouting.ts';

test('Citizen routes resolve strictly to Citizen Portal', () => {
  assert.deepEqual(resolvePortalFromLocation('/citizen', ''), {
    portal: 'citizen',
    tab: 'dashboard',
  });
  assert.deepEqual(resolvePortalFromLocation('/citizen/projects', ''), {
    portal: 'citizen',
    tab: 'projects',
  });
  assert.deepEqual(resolvePortalFromLocation('/citizen/jan-aavashyakta', ''), {
    portal: 'citizen',
    tab: 'jan_aavashyakta',
  });
  assert.deepEqual(resolvePortalFromLocation('/citizen/track', ''), {
    portal: 'citizen',
    tab: 'observations',
  });
});

test('Citizen portal never allows gov_login or government-only tabs via query params', () => {
  assert.deepEqual(resolvePortalFromLocation('/', '?tab=gov_login'), {
    portal: 'citizen',
    tab: 'dashboard',
  });
  assert.deepEqual(resolvePortalFromLocation('/', '?tab=imports'), {
    portal: 'citizen',
    tab: 'dashboard',
  });
  assert.equal(
    enforcePortalRouteGuard('citizen', 'gov_login', false, ['dashboard']),
    'dashboard'
  );
  assert.equal(
    enforcePortalRouteGuard('citizen', 'imports', true, ['dashboard', 'imports']),
    'dashboard'
  );
});

test('Anonymous or citizen user cannot access /government/dashboard', () => {
  const resolved = resolvePortalFromLocation('/government/dashboard', '');
  assert.deepEqual(resolved, { portal: 'government', tab: 'dashboard' });

  const guarded = enforcePortalRouteGuard('government', resolved.tab, false, [
    'dashboard',
  ]);
  assert.equal(guarded, 'gov_login');
  assert.equal(buildPortalUrl('government', guarded), '/government/login');
});

test('Government login and authenticated role dashboard routing', () => {
  assert.deepEqual(resolvePortalFromLocation('/government/login', ''), {
    portal: 'government',
    tab: 'gov_login',
  });

  // After login, gov_login redirects to dashboard
  assert.equal(
    enforcePortalRouteGuard('government', 'gov_login', true, ['dashboard', 'projects']),
    'dashboard'
  );
  assert.equal(buildPortalUrl('government', 'dashboard'), '/government/dashboard');
});

test('Field Inspector cannot access Data Import or Analytics even inside Government Portal', () => {
  const inspectorTabs = ['dashboard', 'map'] as any;
  assert.equal(
    enforcePortalRouteGuard('government', 'imports', true, inspectorTabs),
    'dashboard'
  );
  assert.equal(
    enforcePortalRouteGuard('government', 'analytics', true, inspectorTabs),
    'dashboard'
  );
  assert.equal(
    enforcePortalRouteGuard('government', 'map', true, inspectorTabs),
    'map'
  );
});
