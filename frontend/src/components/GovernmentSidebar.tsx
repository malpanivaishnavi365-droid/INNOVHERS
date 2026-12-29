import React from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Map,
  BarChart3,
  ClipboardCheck,
  FilePlus2,
  Activity,
  ChevronLeft,
  ChevronRight,
  Shield,
  Radar,
  ScanEye,
  Scale,
} from 'lucide-react';
import type { AppRole } from '../types/auth';
import type { AllowedTab } from '../hooks/useActiveUser';
import type { NavigationTab } from '../portalRouting';

interface GovernmentSidebarProps {
  role: AppRole;
  allowedTabs: AllowedTab[];
  currentTab: NavigationTab;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectTab: (tab: NavigationTab) => void;
}

interface SidebarItem {
  id: AllowedTab;
  label: string;
  subtitle?: string;
  icon: React.ReactNode;
}

const getRoleModules = (role: AppRole): SidebarItem[] => {
  switch (role) {
    case 'NIRIKSHAN_ADMIN':
      return [
        { id: 'dashboard', label: 'Overview', subtitle: 'Urgent items & summary', icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: 'citizen_queue', label: 'Grievances', subtitle: 'Review & SLA deadlines', icon: <ClipboardCheck className="h-4 w-4" /> },
        { id: 'jansanket', label: 'JanSanket', subtitle: 'Areas where problems keep repeating', icon: <Radar className="h-4 w-4" /> },
        { id: 'drishti_ai', label: 'Drishti AI', subtitle: 'Photo checks & site evidence', icon: <ScanEye className="h-4 w-4" /> },
        { id: 'nyayalens', label: 'NyayaLens', subtitle: 'Why this decision?', icon: <Scale className="h-4 w-4" /> },
        { id: 'policy_lab', label: 'Policy Lab', subtitle: 'Live V1–V4 policy updates', icon: <Shield className="h-4 w-4" /> },
        { id: 'projects', label: 'Public works', subtitle: 'All projects & dossiers', icon: <FolderKanban className="h-4 w-4" /> },
        { id: 'analytics', label: 'Analytics', subtitle: 'Trends & budget checks', icon: <BarChart3 className="h-4 w-4" /> },
        { id: 'map', label: 'GIS map', subtitle: 'Location & site map', icon: <Map className="h-4 w-4" /> },
        { id: 'bulk_verification', label: 'Bulk AI check', subtitle: 'Check uploaded sheets', icon: <Shield className="h-4 w-4" /> },
        { id: 'imports', label: 'Data import', subtitle: 'Upload CSV or Excel', icon: <FilePlus2 className="h-4 w-4" /> },
        { id: 'observability', label: 'Audit log', subtitle: 'System & officer actions', icon: <Activity className="h-4 w-4" /> },
      ];
    case 'RISK_ANALYST':
      return [
        { id: 'dashboard', label: 'Overview', subtitle: 'State risk summary', icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: 'jansanket', label: 'JanSanket', subtitle: 'Areas where problems keep repeating', icon: <Radar className="h-4 w-4" /> },
        { id: 'drishti_ai', label: 'Drishti AI', subtitle: 'Photo checks & site evidence', icon: <ScanEye className="h-4 w-4" /> },
        { id: 'nyayalens', label: 'NyayaLens', subtitle: 'Why this decision?', icon: <Scale className="h-4 w-4" /> },
        { id: 'policy_lab', label: 'Policy Lab', subtitle: 'Live V1–V4 policy updates', icon: <Shield className="h-4 w-4" /> },
        { id: 'analytics', label: 'Analytics', subtitle: 'SLA & trend analysis', icon: <BarChart3 className="h-4 w-4" /> },
        { id: 'citizen_queue', label: 'Grievances', subtitle: 'Escalations & queue', icon: <ClipboardCheck className="h-4 w-4" /> },
        { id: 'projects', label: 'State works', icon: <FolderKanban className="h-4 w-4" /> },
        { id: 'map', label: 'GIS map', icon: <Map className="h-4 w-4" /> },
        { id: 'bulk_verification', label: 'Bulk AI check', icon: <Shield className="h-4 w-4" /> },
        { id: 'imports', label: 'Data import', icon: <FilePlus2 className="h-4 w-4" /> },
      ];
    case 'DISTRICT_REVIEWER':
      return [
        { id: 'dashboard', label: 'Overview', subtitle: 'District summary', icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: 'citizen_queue', label: 'Grievances', subtitle: 'Review & approve updates', icon: <ClipboardCheck className="h-4 w-4" /> },
        { id: 'jansanket', label: 'JanSanket', subtitle: 'Areas where problems keep repeating', icon: <Radar className="h-4 w-4" /> },
        { id: 'drishti_ai', label: 'Drishti AI', subtitle: 'Photo checks & site evidence', icon: <ScanEye className="h-4 w-4" /> },
        { id: 'nyayalens', label: 'NyayaLens', subtitle: 'Why this decision?', icon: <Scale className="h-4 w-4" /> },
        { id: 'policy_lab', label: 'Policy Lab', subtitle: 'Live V1–V4 policy updates', icon: <Shield className="h-4 w-4" /> },
        { id: 'projects', label: 'District works', icon: <FolderKanban className="h-4 w-4" /> },
        { id: 'map', label: 'GIS map', icon: <Map className="h-4 w-4" /> },
        { id: 'bulk_verification', label: 'Bulk AI check', icon: <Shield className="h-4 w-4" /> },
        { id: 'imports', label: 'Data import', icon: <FilePlus2 className="h-4 w-4" /> },
      ];
    case 'FIELD_INSPECTOR':
      return [
        { id: 'dashboard', label: 'My assignments', subtitle: 'Assigned complaints & sites', icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: 'drishti_ai', label: 'Drishti AI', subtitle: 'Photo checks & site evidence', icon: <ScanEye className="h-4 w-4" /> },
        { id: 'map', label: 'Site GIS map', icon: <Map className="h-4 w-4" /> },
      ];
    default:
      return [];
  }
};

export const GovernmentSidebar: React.FC<GovernmentSidebarProps> = ({
  role,
  allowedTabs,
  currentTab,
  collapsed,
  onToggleCollapse,
  onSelectTab,
}) => {
  const modules = getRoleModules(role).filter((m) => allowedTabs.includes(m.id));

  return (
    <aside
      className={`hidden lg:flex flex-col bg-[#0B1729] text-white border-r border-[#163554] shrink-0 transition-all duration-200 ${
        collapsed ? 'w-[72px]' : 'w-64'
      }`}
    >
      <div className="px-3.5 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
        {collapsed ? (
          <img src="/branding/nirikshan-eye.svg" alt="NIRIKSHAN" className="h-6 w-auto mx-auto bg-white rounded-lg p-0.5" />
        ) : (
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#5EEAD4]">
            Officer workspace
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 rounded-lg hover:bg-white/10 text-[#9FB3C8] hover:text-white ml-auto transition-colors"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto" aria-label="Officer navigation">
        {modules.map((item) => {
          const active = currentTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              title={item.label}
              className={`relative w-full text-left flex items-start ${
                collapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2.5'
              } rounded-xl transition-all ${
                active
                  ? 'bg-gradient-to-r from-[#0F8B83]/90 to-[#0F8B83]/60 text-white shadow-[0_6px_20px_-6px_rgba(20,184,166,0.5)] ring-1 ring-[#5EEAD4]/35'
                  : 'text-[#CBD5E1] hover:bg-white/10 hover:text-white'
              }`}
            >
              {active && !collapsed && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-[#5EEAD4]"
                />
              )}
              <span className={`shrink-0 mt-0.5 ${active ? 'text-[#CCFBF1]' : 'text-[#5EEAD4]/80'}`}>
                {item.icon}
              </span>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-sm font-semibold leading-snug truncate">{item.label}</div>
                  {item.subtitle && (
                    <div className={`text-[11px] leading-tight mt-0.5 truncate ${active ? 'text-white/85' : 'text-[#829AB1]'}`}>
                      {item.subtitle}
                    </div>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="p-3.5 border-t border-white/10 bg-[#08111F]/60">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#829AB1]">
            Signed-in role
          </div>
          <div className="mt-1 inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#5EEAD4]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#14B8A6]" />
            <span>{role}</span>
          </div>
        </div>
      )}
    </aside>
  );
};
