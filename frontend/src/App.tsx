import React, { useState, useEffect, Suspense, lazy } from 'react';
import { Navbar } from './components/Navbar';
import { CitizenNavbar } from './components/CitizenNavbar';
import { GovernmentSidebar } from './components/GovernmentSidebar';
import { useActiveUser, getTabsForRole } from './hooks/useActiveUser';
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
const PolicyLabPage = lazy(() =>
  import('./pages/PolicyLabPage').then((m) => ({ default: m.PolicyLabPage }))
);

const PageLoader: React.FC = () => (
  <div className="flex items-center justify-center py-24 text-sm text-[#486581]">
    <div className="civic-glass rounded-2xl px-6 py-4 flex items-center gap-3">
      <div className="relative flex h-3 w-3">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#14B8A6] opacity-75" />
        <span className="relative inline-flex rounded-full h-3 w-3 bg-[#0F8B83]" />
      </div>
      <span className="font-medium text-[#102A43]">Loading view...</span>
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
  const isGovernmentAuthenticated = user.role !== 'GUEST';
  const allowedTabs = getTabsForRole(user.role);

  const initialRoute = (() => {
    try {
      return resolvePortalFromLocation(window.location.pathname, window.location.search);
    } catch {
      return { portal: 'citizen' as PortalKind, tab: 'dashboard' as NavigationTab };
    }
  })();

  const [portal, setPortal] = useState<PortalKind>(initialRoute.portal);
  const [currentTab, setCurrentTab] = useState<NavigationTab>(() =>
    enforcePortalRouteGuard(initialRoute.portal, initialRoute.tab, isGovernmentAuthenticated, allowedTabs)
  );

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
          enforcePortalRouteGuard(resolved.portal, resolved.tab, isGovernmentAuthenticated, allowedTabs)
        );
        setSelectedProjectId(projParam);
        setPublicCategory(catParam);
      } catch {
        // ignore
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isGovernmentAuthenticated, allowedTabs]);

  // Enforce strict portal separation and fail-closed route guard
  useEffect(() => {
    const guardedTab = enforcePortalRouteGuard(portal, currentTab, isGovernmentAuthenticated, allowedTabs);
    if (guardedTab !== currentTab) {
      setCurrentTab(guardedTab);
      if (guardedTab === 'dashboard' || guardedTab === 'gov_login') {
        setSelectedProjectId(null);
      }
      syncBrowserUrl(portal, guardedTab, guardedTab === 'detail' ? selectedProjectId : null, publicCategory);
    } else {
      syncBrowserUrl(portal, currentTab, currentTab === 'detail' || currentTab === 'map' ? selectedProjectId : null, publicCategory);
    }
  }, [portal, isGovernmentAuthenticated, currentTab, allowedTabs, selectedProjectId, publicCategory]);

  const handleSelectTab = (tab: NavigationTab) => {
    const guarded = enforcePortalRouteGuard(portal, tab, isGovernmentAuthenticated, allowedTabs);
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
    switch (user.role) {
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
        <div
      className={`min-h-screen flex flex-col font-sans ${
        portal === 'citizen'
          ? 'bg-[#F3F6FA] text-[#0B1729] selection:bg-[#0F8B83] selection:text-white'
          : 'bg-[#F3F6FA] text-[#0B1729] selection:bg-[#0F8B83] selection:text-white'
      }`}
    >
      {/* Independent Portal Header */}
      {portal === 'citizen' ? (
        <CitizenNavbar
          currentTab={currentTab}
          onSelectTab={handleSelectTab}
          selectedProjectCode={selectedProjectId ? 'Active Work' : null}
        />
      ) : isGovernmentAuthenticated ? (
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
        <header className="relative overflow-hidden bg-[#0B1729] text-white border-b border-[#14B8A6]/30 px-4 md:px-6 py-3.5 sticky top-0 z-50 shadow-glassDark">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <img src="/branding/nirikshan-logo-white.svg" alt="NIRIKSHAN" className="h-7 w-auto" />
              <div className="border-l border-white/15 pl-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#5EEAD4]">
                  Government Portal
                </div>
                <p className="text-[11px] text-[#9FB3C8]">
                  Authorized Government Governance &amp; Verification Console
                </p>
              </div>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-[#CBD5E1]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#14B8A6]" />
              RBAC Protected
            </span>
          </div>
        </header>
      )}

      {/* Main Content Area */}
      {portal === 'government' && isGovernmentAuthenticated ? (
        <div className="flex-1 flex min-h-0">
          <GovernmentSidebar
            role={user.role}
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
              {currentTab === 'policy_lab' && allowedTabs.includes('policy_lab') && (
                <PolicyLabPage />
              )}
              {currentTab === 'observability' && allowedTabs.includes('observability') && (
                <ObservabilityPage />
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
        <footer className="relative overflow-hidden bg-[#0B1729] text-[#E6EDF5] border-t border-[#14B8A6]/30">
          <div className="absolute inset-0 civic-grid-bg opacity-30 pointer-events-none" aria-hidden="true" />
          <div className="absolute -top-24 right-1/4 h-48 w-96 rounded-full bg-[#14B8A6]/10 blur-3xl pointer-events-none" aria-hidden="true" />
          <div className="relative max-w-[1360px] mx-auto px-4 sm:px-6 py-10">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8 border-b border-white/10">
              <div className="md:col-span-5 space-y-3">
                <img src="/branding/nirikshan-logo-white.svg" alt="NIRIKSHAN" className="h-7 w-auto" />
                <p className="text-sm text-[#9FB3C8] max-w-md leading-relaxed">
                  Civic Intelligence, Public Works Transparency &amp; Multilingual Citizen Grievance Redressal Platform.
                </p>
              </div>
              <div className="md:col-span-4 space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#14B8A6]">
                  Citizen Services
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#CBD5E1]">
                  <button type="button" onClick={() => handleSelectTab('projects')} className="hover:text-[#14B8A6] transition-colors">
                    Public works
                  </button>
                  <button type="button" onClick={() => handleSelectTab('map')} className="hover:text-[#14B8A6] transition-colors">
                    GIS map
                  </button>
                  <button type="button" onClick={() => handleSelectTab('jan_aavashyakta')} className="hover:text-[#14B8A6] transition-colors">
                    Jan Aavashyakta
                  </button>
                  <button type="button" onClick={() => handleSelectTab('observations')} className="hover:text-[#14B8A6] transition-colors">
                    Observations
                  </button>
                </div>
              </div>
              <div className="md:col-span-3 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#14B8A6]">
                  Transparency Standard
                </div>
                <p className="text-xs text-[#9FB3C8] leading-relaxed">
                  Decision-support platform operating on approved public project snapshots and verified audit trails.
                </p>
              </div>
            </div>
            <div className="pt-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#829AB1]">
              <span>NIRIKSHAN Civic Transparency Portal</span>
              <span className="text-[#2DD4BF]">Approved Public Project Snapshots &amp; Multilingual Redressal</span>
            </div>
          </div>
        </footer>
      ) : (
        <footer className="border-t border-[#D8E2EC] bg-white py-3.5 px-6 text-center text-xs text-[#486581]">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <img src="/branding/nirikshan-eye.svg" alt="NIRIKSHAN" className="h-4 w-auto" />
              <strong className="text-[#0B1729]">NIRIKSHAN</strong>
              <span>• Civic Intelligence &amp; Governance Console</span>
            </div>
            <div className="text-[11px] text-[#486581] flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#14B8A6]" />
                Role-Based Access Control Active
              </span>
              {isGovernmentAuthenticated && allowedTabs.includes('nyayalens') && (
                <button
                  onClick={() => handleSelectTab('nyayalens')}
                  className="text-[#0F8B83] font-semibold hover:text-[#0B6E68] hover:underline"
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
