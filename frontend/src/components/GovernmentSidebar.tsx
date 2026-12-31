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
  SlidersHorizontal,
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
        { id: 'projects', label: 'Public works', subtitle: 'All projects & dossiers', icon: <FolderKanban className="h-4 w-4" /> },
        { id: 'analytics', label: 'Analytics', subtitle: 'Trends & budget checks', icon: <BarChart3 className="h-4 w-4" /> },
        { id: 'map', label: 'GIS map', subtitle: 'Location & site map', icon: <Map className="h-4 w-4" /> },
        { id: 'bulk_verification', label: 'Bulk AI check', subtitle: 'Check uploaded sheets', icon: <Shield className="h-4 w-4" /> },
        { id: 'imports', label: 'Data import', subtitle: 'Upload CSV or Excel', icon: <FilePlus2 className="h-4 w-4" /> },
        { id: 'policies', label: 'Live policies', subtitle: 'Policy versions & rollback', icon: <SlidersHorizontal className="h-4 w-4" /> },
        { id: 'policy_lab', label: 'Policy Update Lab', subtitle: 'One-click V2/V3/V4 & evaluator', icon: <Shield className="h-4 w-4" /> },
        { id: 'observability', label: 'Audit log', subtitle: 'System & officer actions', icon: <Activity className="h-4 w-4" /> },
      ];
    case 'RISK_ANALYST':
      return [
        { id: 'dashboard', label: 'Overview', subtitle: 'State risk summary', icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: 'jansanket', label: 'JanSanket', subtitle: 'Areas where problems keep repeating', icon: <Radar className="h-4 w-4" /> },
        { id: 'drishti_ai', label: 'Drishti AI', subtitle: 'Photo checks & site evidence', icon: <ScanEye className="h-4 w-4" /> },
        { id: 'nyayalens', label: 'NyayaLens', subtitle: 'Why this decision?', icon: <Scale className="h-4 w-4" /> },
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
      className={`hidden lg:flex flex-col bg-[#102A43] text-white border-r border-[#1E3A56] shrink-0 transition-all duration-150 ${
        collapsed ? 'w-16' : 'w-64'
      }`}
    >
      <div className="px-3 py-3 border-b border-white/10 flex items-center justify-between gap-2">
        {collapsed ? (
          <img src="/branding/nirikshan-eye.svg" alt="NIRIKSHAN" className="h-6 w-auto mx-auto bg-white rounded-[6px] p-0.5" />
        ) : (
          <span className="text-sm font-medium text-[#D9E2E3]">Officer workspace</span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 rounded-[6px] hover:bg-white/10 text-[#D9E2E3] ml-auto"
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
              className={`w-full text-left flex items-start ${
                collapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2.5'
              } rounded-[6px] transition-colors ${
                active
                  ? 'bg-[#0F6E6A] text-white'
                  : 'text-[#E8EEEF] hover:bg-white/10'
              }`}
            >
              <span className="shrink-0 mt-0.5">{item.icon}</span>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-sm font-medium leading-snug truncate">{item.label}</div>
                  {item.subtitle && (
                    <div className={`text-xs leading-tight mt-0.5 truncate ${active ? 'text-white/85' : 'text-[#BCCACE]'}`}>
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
        <div className="p-3 border-t border-white/10 text-xs text-[#BCCACE] space-y-2">
          <div>
            <div>Signed-in role</div>
            <div className="font-mono text-white mt-0.5">{role}</div>
          </div>
          <a
            href="/government/login"
            className="block text-center px-2.5 py-1.5 rounded-[6px] bg-white/10 hover:bg-[#0F6E6A] text-white font-semibold transition-colors"
          >
            Prototype Login / Switch Role
          </a>
        </div>
      )}
    </aside>
  );
};
