import React, { useState, useEffect, Suspense, lazy } from 'react';
import { Navbar } from './components/Navbar';
import { CitizenNavbar } from './components/CitizenNavbar';
import { GovernmentSidebar } from './components/GovernmentSidebar';
import { useActiveUser, getTabsForRole } from './hooks/useActiveUser';
import { isRoleSimulatorEnabled } from './api/client';
import {
  PortalKind,
  NavigationTab,
  resolvePortalFromLocation,
  enforcePortalRouteGuard,
  buildPortalUrl,
} from './portalRouting';
import { GuestDashboard } from './pages/dashboards/GuestDashboard';
import { AdminDashboard } from './pages/dashboards/AdminDashboard';
import { AnalystDashboard } from './pages/dashboards/AnalystDashboard';
import { ReviewerDashboard } from './pages/dashboards/ReviewerDashboard';
import { InspectorDashboard } from './pages/dashboards/InspectorDashboard';
import { CitizenLoginPage } from './pages/CitizenLoginPage';

// Route-level code splitting for secondary heavy pages (Map / Analytics / Dossier)
const ProjectListPage = lazy(() =>
  import('./pages/ProjectListPage').then((m) => ({ default: m.ProjectListPage }))
);
const ProjectDetailPage = lazy(() =>
  import('./pages/ProjectDetailPage').then((m) => ({ default: m.ProjectDetailPage }))
);
const PublicProjectListPage = lazy(() =>
  import('./pages/PublicProjectListPage').then((m) => ({ default: m.PublicProjectListPage }))
);
const PublicProjectDetailPage = lazy(() =>
  import('./pages/PublicProjectDetailPage').then((m) => ({ default: m.PublicProjectDetailPage }))
);
const ProjectMapPage = lazy(() =>
  import('./pages/ProjectMapPage').then((m) => ({ default: m.ProjectMapPage }))
);
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const JanAavashyaktaPage = lazy(() =>
  import('./pages/JanAavashyaktaPage').then((m) => ({ default: m.JanAavashyaktaPage }))
);
const CitizenDashboardPanel = lazy(() =>
  import('./pages/CitizenDashboardPage').then((m) => ({ default: m.CitizenDashboardPanel }))
);
const CitizenObservationsPage = lazy(() =>
  import('./pages/CitizenObservationsPage').then((m) => ({ default: m.CitizenObservationsPage }))
);
const ReviewerCitizenQueuePage = lazy(() =>
  import('./pages/ReviewerCitizenQueuePage').then((m) => ({ default: m.ReviewerCitizenQueuePage }))
);
const GovernmentLoginPage = lazy(() =>
  import('./pages/GovernmentLoginPage').then((m) => ({ default: m.GovernmentLoginPage }))
);
const ObservabilityPage = lazy(() =>
  import('./pages/ObservabilityPage').then((m) => ({ default: m.ObservabilityPage }))
);
const PolicyManagementPage = lazy(() =>
  import('./pages/PolicyManagementPage').then((m) => ({ default: m.PolicyManagementPage }))
);
const PolicyUpdateLabPage = lazy(() =>
  import('./pages/PolicyUpdateLabPage').then((m) => ({ default: m.PolicyUpdateLabPage }))
);
const BulkVerificationPage = lazy(() =>
  import('./pages/BulkVerificationPage').then((m) => ({ default: m.BulkVerificationPage }))
);
const DataImportPage = lazy(() =>
  import('./pages/DataImportPage').then((m) => ({ default: m.DataImportPage }))
);
const JanSanketPage = lazy(() =>
  import('./pages/JanSanketPage').then((m) => ({ default: m.JanSanketPage }))
);
const DrishtiAiPage = lazy(() =>
  import('./pages/DrishtiAiPage').then((m) => ({ default: m.DrishtiAiPage }))
);
const NyayaLensPage = lazy(() =>
  import('./pages/NyayaLensPage').then((m) => ({ default: m.NyayaLensPage }))
);

const PageLoader: React.FC = () => (
  <div className="flex items-center justify-center py-20 text-xs text-[#486581]">
    <div className="animate-pulse flex items-center space-x-2">
      <div className="h-2.5 w-2.5 rounded-full bg-[#159D98]" />
      <span>Loading view...</span>
    </div>
  </div>
);

// Safe helper to synchronize clean portal URL paths without reloading
const syncBrowserUrl = (portal: PortalKind, tab: NavigationTab, projId: string | null, cat?: string) => {
  try {
    const targetUrl = buildPortalUrl(portal, tab, projId, cat);
    if (window.location.pathname + window.location.search !== targetUrl) {
      window.history.replaceState({}, '', targetUrl);
    }
  } catch {
    // Ignore in non-browser or test environments
  }
};

export const App: React.FC = () => {
  const user = useActiveUser();
  const prototypeOpenAccess = isRoleSimulatorEnabled();
  const isGovernmentAuthenticated = user.role !== 'GUEST';
  const effectiveGovAuthenticated = isGovernmentAuthenticated || prototypeOpenAccess;
  const effectiveGovRole = isGovernmentAuthenticated ? user.role : (prototypeOpenAccess ? 'NIRIKSHAN_ADMIN' : 'GUEST');
  const allowedTabs = getTabsForRole(effectiveGovRole);

  const [isCitizenAuthenticated, setIsCitizenAuthenticated] = useState<boolean>(() => {
    try {
      return Boolean(sessionStorage.getItem('nirikshan_citizen_token'));
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const syncCitizenAuth = () => {
      try {
        setIsCitizenAuthenticated(Boolean(sessionStorage.getItem('nirikshan_citizen_token')));
      } catch {
        setIsCitizenAuthenticated(false);
      }
    };
    window.addEventListener('nirikshan_citizen_auth_changed', syncCitizenAuth);
    window.addEventListener('storage', syncCitizenAuth);
    return () => {
      window.removeEventListener('nirikshan_citizen_auth_changed', syncCitizenAuth);
      window.removeEventListener('storage', syncCitizenAuth);
    };
  }, []);

  const initialRoute = (() => {
    try {
      return resolvePortalFromLocation(window.location.pathname, window.location.search);
    } catch {
      return { portal: 'citizen' as PortalKind, tab: 'dashboard' as NavigationTab };
    }
  })();

  const [portal, setPortal] = useState<PortalKind>(initialRoute.portal);
  const [currentTab, setCurrentTab] = useState<NavigationTab>(() => {
    if (prototypeOpenAccess && initialRoute.portal === 'government' && initialRoute.tab === 'gov_login') {
      return 'gov_login';
    }
    return enforcePortalRouteGuard(initialRoute.portal, initialRoute.tab, effectiveGovAuthenticated, allowedTabs);
  });

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('project') || null;
    } catch {
      return null;
    }
  });

  const [publicCategory, setPublicCategory] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('category') || 'ALL').toUpperCase();
    } catch {
      return 'ALL';
    }
  });
  const [publicStatus, setPublicStatus] = useState<string>('ALL');

  const [publicSearch, setPublicSearch] = useState<string>('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);

  // Handle browser popstate events (Back / Forward buttons)
  useEffect(() => {
    const handlePopState = () => {
      try {
        const resolved = resolvePortalFromLocation(window.location.pathname, window.location.search);
        const params = new URLSearchParams(window.location.search);
        const projParam = params.get('project') || null;
        const catParam = (params.get('category') || 'ALL').toUpperCase();
        setPortal(resolved.portal);
        setCurrentTab(
          prototypeOpenAccess && resolved.portal === 'government' && resolved.tab === 'gov_login'
            ? 'gov_login'
            : enforcePortalRouteGuard(resolved.portal, resolved.tab, effectiveGovAuthenticated, allowedTabs)
        );
        setSelectedProjectId(projParam);
        setPublicCategory(catParam);
      } catch {
        // ignore
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [effectiveGovAuthenticated, allowedTabs, prototypeOpenAccess]);

  // Enforce strict portal separation and fail-closed route guard (in production)
  useEffect(() => {
    if (prototypeOpenAccess && portal === 'government' && currentTab === 'gov_login') {
      syncBrowserUrl(portal, currentTab, null, publicCategory);
      return;
    }
    const guardedTab = enforcePortalRouteGuard(portal, currentTab, effectiveGovAuthenticated, allowedTabs);
    if (guardedTab !== currentTab) {
      setCurrentTab(guardedTab);
      if (guardedTab === 'dashboard' || guardedTab === 'gov_login') {
        setSelectedProjectId(null);
      }
      syncBrowserUrl(portal, guardedTab, guardedTab === 'detail' ? selectedProjectId : null, publicCategory);
    } else {
      syncBrowserUrl(portal, currentTab, currentTab === 'detail' || currentTab === 'map' ? selectedProjectId : null, publicCategory);
    }
  }, [portal, effectiveGovAuthenticated, currentTab, allowedTabs, selectedProjectId, publicCategory, prototypeOpenAccess]);

  const handleSelectTab = (tab: NavigationTab) => {
    if (prototypeOpenAccess && portal === 'government' && tab === 'gov_login') {
      setCurrentTab('gov_login');
      syncBrowserUrl(portal, 'gov_login', null, publicCategory);
      return;
    }
    const guarded = enforcePortalRouteGuard(portal, tab, effectiveGovAuthenticated, allowedTabs);
    setCurrentTab(guarded);
    const activeProj = guarded === 'map' || guarded === 'detail' ? selectedProjectId : null;
    syncBrowserUrl(portal, guarded, activeProj, publicCategory);
  };

  const handleSelectProject = (projectId: string) => {
    if (portal === 'government' && !allowedTabs.includes('projects')) {
      return;
    }
    setSelectedProjectId(projectId);
    setCurrentTab('detail');
    syncBrowserUrl(portal, 'detail', projectId, publicCategory);
  };

  const handleBackToProjects = () => {
    const targetTab = portal === 'citizen' || allowedTabs.includes('projects') ? 'projects' : 'dashboard';
    setCurrentTab(targetTab);
    syncBrowserUrl(portal, targetTab, null, publicCategory);
  };

  const handleNavigateToListing = (category?: string, searchTerm?: string, statusFilter?: string) => {
    const cat = category ? category.toUpperCase() : 'ALL';
    setPublicCategory(cat);
    setPublicStatus(statusFilter ? statusFilter.toUpperCase() : 'ALL');
    if (searchTerm !== undefined) setPublicSearch(searchTerm);
    setCurrentTab('projects');
    syncBrowserUrl(portal, 'projects', null, cat);
  };

  const handleNavigateToMap = (projectId?: string) => {
    const targetProject = projectId || selectedProjectId;
    if (targetProject) {
      setSelectedProjectId(targetProject);
    }
    setCurrentTab('map');
    syncBrowserUrl(portal, 'map', targetProject, publicCategory);
  };

  const renderRoleDashboard = () => {
    if (portal === 'citizen') {
      return (
        <GuestDashboard
          onNavigateToMap={() => handleNavigateToMap()}
          onNavigateToListing={handleNavigateToListing}
          onSelectProject={handleSelectProject}
          onNavigateToJanAavashyakta={() => handleSelectTab('jan_aavashyakta')}
          onNavigateToTrack={() => handleSelectTab('observations')}
        />
      );
    }
    switch (effectiveGovRole) {
      case 'NIRIKSHAN_ADMIN':
        return (
          <AdminDashboard
            onSelectProject={handleSelectProject}
            onNavigateToProjects={() => handleSelectTab('projects')}
            onNavigateToMap={() => handleSelectTab('map')}
            onNavigateToAnalytics={() => handleSelectTab('analytics')}
          />
        );
      case 'RISK_ANALYST':
        return (
          <AnalystDashboard
            onSelectProject={handleSelectProject}
            onNavigateToProjects={() => handleSelectTab('projects')}
            onNavigateToAnalytics={() => handleSelectTab('analytics')}
          />
        );
      case 'DISTRICT_REVIEWER':
        return (
          <ReviewerDashboard
            onSelectProject={handleSelectProject}
            onNavigateToProjects={() => handleSelectTab('projects')}
            onNavigateToMap={() => handleSelectTab('map')}
          />
        );
      case 'FIELD_INSPECTOR':
        return <InspectorDashboard onNavigateToMap={() => handleSelectTab('map')} />;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1E293B] flex flex-col font-sans selection:bg-[#0755B8] selection:text-white">
      {/* Independent Portal Header */}
      {portal === 'citizen' ? (
        isCitizenAuthenticated || prototypeOpenAccess ? (
          <CitizenNavbar
            currentTab={currentTab}
            onSelectTab={handleSelectTab}
            selectedProjectCode={selectedProjectId ? 'Active Work' : null}
          />
        ) : (
          <header className="bg-white border-b border-[#D9E2E3] px-4 md:px-6 h-16 flex items-center justify-between">
            <div className="max-w-[1360px] mx-auto w-full flex items-center justify-between">
              <div className="flex items-center gap-3">
                <img src="/branding/nirikshan-logo.svg" alt="NIRIKSHAN" className="h-7 w-auto" />
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-[6px] bg-[#F0F4F8] text-[#334E68]">
                  Citizen Portal
                </span>
              </div>
              <span className="text-xs text-[#486581]">Prototype OTP Sign In</span>
            </div>
          </header>
        )
      ) : effectiveGovAuthenticated ? (
        <Navbar
          currentTab={currentTab}
          onSelectTab={handleSelectTab}
          onLogout={() => {
            setCurrentTab('gov_login');
            syncBrowserUrl('government', 'gov_login', null);
          }}
          selectedProjectCode={selectedProjectId ? 'Active Dossier' : null}
        />
      ) : (
        <header className="bg-[#0755B8] text-white border-b border-[#064596] px-4 md:px-6 py-3 sticky top-0 z-50 shadow-sm">
          <div className="max-w-7xl mx-auto flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="h-9 w-9 rounded bg-[#17365D] flex items-center justify-center font-bold text-white shadow-sm text-base border border-white/20">
                नि
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-white flex items-center space-x-2">
                  <span>NIRIKSHAN</span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/15 text-white border border-white/25">
                    Government Portal
                  </span>
                </h1>
                <p className="text-[10px] text-blue-100">
                  Authorized Government Governance &amp; Verification Console
                </p>
              </div>
            </div>
          </div>
        </header>
      )}

      {/* Main Content Area */}
      {portal === 'government' && effectiveGovAuthenticated && currentTab !== 'gov_login' ? (
        <div className="flex-1 flex min-h-0">
          <GovernmentSidebar
            role={effectiveGovRole}
            allowedTabs={allowedTabs}
            currentTab={currentTab}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
            onSelectTab={handleSelectTab}
          />
          <main className="flex-1 min-w-0 p-4 md:p-6 max-w-7xl mx-auto w-full">
            {currentTab === 'dashboard' && renderRoleDashboard()}
            <Suspense fallback={<PageLoader />}>
              {currentTab === 'projects' && allowedTabs.includes('projects') && (
                <ProjectListPage onSelectProject={handleSelectProject} />
              )}
              {currentTab === 'map' && allowedTabs.includes('map') && (
                <ProjectMapPage
                  onSelectProject={handleSelectProject}
                  initialProjectId={selectedProjectId || undefined}
                />
              )}
              {currentTab === 'analytics' && allowedTabs.includes('analytics') && <AnalyticsPage />}
              {currentTab === 'citizen_queue' && allowedTabs.includes('citizen_queue') && (
                <ReviewerCitizenQueuePage />
              )}
              {currentTab === 'imports' && allowedTabs.includes('imports') && <DataImportPage />}
              {currentTab === 'bulk_verification' && allowedTabs.includes('bulk_verification') && (
                <BulkVerificationPage />
              )}
              {currentTab === 'jansanket' && allowedTabs.includes('jansanket') && (
                <JanSanketPage
                  onOpenMap={() => handleSelectTab('map')}
                  onSelectProject={handleSelectProject}
                />
              )}
              {currentTab === 'drishti_ai' && allowedTabs.includes('drishti_ai') && (
                <DrishtiAiPage />
              )}
              {currentTab === 'nyayalens' && allowedTabs.includes('nyayalens') && (
                <NyayaLensPage />
              )}
              {currentTab === 'observability' && allowedTabs.includes('observability') && (
                <ObservabilityPage />
              )}
              {currentTab === 'policies' && allowedTabs.includes('policies') && (
                <PolicyManagementPage />
              )}
              {currentTab === 'policy_lab' && allowedTabs.includes('policy_lab') && (
                <PolicyUpdateLabPage />
              )}
              {currentTab === 'detail' && selectedProjectId && allowedTabs.includes('projects') && (
                <ProjectDetailPage projectId={selectedProjectId} onBack={handleBackToProjects} />
              )}
            </Suspense>
          </main>
        </div>
      ) : (
        <main className={`flex-1 w-full ${portal === 'citizen' && currentTab === 'dashboard' ? '' : 'max-w-7xl mx-auto p-4 md:p-6'}`}>
          {portal === 'citizen' ? (
            !isCitizenAuthenticated && !prototypeOpenAccess ? (
              <CitizenLoginPage onSuccess={() => setIsCitizenAuthenticated(true)} />
            ) : (
            <>
              {currentTab === 'dashboard' && renderRoleDashboard()}
              <Suspense fallback={<PageLoader />}>
                {currentTab === 'projects' && (
                  <div className="max-w-7xl mx-auto p-4 md:p-6">
                    <PublicProjectListPage
                      onSelectProject={handleSelectProject}
                      onNavigateToMap={handleNavigateToMap}
                      initialCategory={publicCategory}
                      initialSearch={publicSearch}
                      initialStatus={publicStatus}
                    />
                  </div>
                )}
                {currentTab === 'map' && (
                  <div className="max-w-7xl mx-auto p-4 md:p-6">
                    <ProjectMapPage
                      onSelectProject={handleSelectProject}
                      initialProjectId={selectedProjectId || undefined}
                      initialCategory={publicCategory}
                      initialSearch={publicSearch}
                    />
                  </div>
                )}
                {currentTab === 'jan_aavashyakta' && (
                  <div className="max-w-7xl mx-auto p-4 md:p-6">
                    <JanAavashyaktaPage />
                  </div>
                )}
                {currentTab === 'citizen_account' && (
                  <div className="max-w-7xl mx-auto p-4 md:p-6">
                    <CitizenDashboardPanel onSubmitNew={() => handleSelectTab('jan_aavashyakta')} />
                  </div>
                )}
                {currentTab === 'observations' && (
                  <div className="max-w-7xl mx-auto p-4 md:p-6">
                    <CitizenObservationsPage initialProjectId={selectedProjectId || undefined} />
                  </div>
                )}
                {currentTab === 'detail' && selectedProjectId && (
                  <div className="max-w-7xl mx-auto p-4 md:p-6">
                    <PublicProjectDetailPage
                      projectId={selectedProjectId}
                      onBack={handleBackToProjects}
                      onNavigateToMap={handleNavigateToMap}
                      onNavigateToHome={() => handleSelectTab('dashboard')}
                      onNavigateToObservation={(projId) => {
                        setSelectedProjectId(projId);
                        handleSelectTab('observations');
                      }}
                    />
                  </div>
                )}
              </Suspense>
            </>
            )
          ) : (
            <Suspense fallback={<PageLoader />}>
              <GovernmentLoginPage
                onSuccessLogin={() => {
                  setCurrentTab('dashboard');
                  syncBrowserUrl('government', 'dashboard', null);
                }}
              />
            </Suspense>
          )}
        </main>
      )}

      {/* Independent Portal Footer */}
      {portal === 'citizen' ? (
        <footer className="border-t-2 border-[#159D98] bg-[#102A43] py-6 px-6 text-xs text-[#E8EEEF]">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <img src="/branding/nirikshan-logo-white.svg" alt="NIRIKSHAN" className="h-5 w-auto" />
              <span className="text-[#E8EEEF]/80">• Civic Intelligence &amp; Citizen Grievance Redressal</span>
            </div>
            <div className="text-[11px] text-[#68B8AE]">
              Approved Public Project Snapshots &amp; Multilingual Citizen Redressal
            </div>
          </div>
        </footer>
      ) : (
        <footer className="border-t border-[#E8EEEF] bg-white py-3.5 px-6 text-center text-xs text-[#486581]">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <img src="/branding/nirikshan-eye.svg" alt="NIRIKSHAN" className="h-4 w-auto" />
              <strong className="text-[#102A43]">NIRIKSHAN</strong>
              <span>• Civic Intelligence &amp; Governance Console</span>
            </div>
            <div className="text-[11px] text-[#486581] flex items-center gap-3">
              <span>Role-Based Access Control Active</span>
              {isGovernmentAuthenticated && allowedTabs.includes('nyayalens') && (
                <button
                  onClick={() => handleSelectTab('nyayalens')}
                  className="text-[#159D98] font-semibold hover:underline"
                >
                  NyayaLens Audit
                </button>
              )}
            </div>
          </div>
        </footer>
      )}
    </div>
  );
};

export default App;
