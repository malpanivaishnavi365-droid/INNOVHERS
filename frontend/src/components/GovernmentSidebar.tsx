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
  icon: React.ReactNode;
}

const getRoleModules = (role: AppRole): SidebarItem[] => {
  switch (role) {
    case 'NIRIKSHAN_ADMIN':
      return [
        { id: 'dashboard', label: 'Ministry Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: 'projects', label: 'Projects & Dossiers', icon: <FolderKanban className="h-4 w-4" /> },
        { id: 'analytics', label: 'Budget & AI Risk', icon: <BarChart3 className="h-4 w-4" /> },
        { id: 'map', label: 'GIS Map Explorer', icon: <Map className="h-4 w-4" /> },
        { id: 'citizen_queue', label: 'Grievance Queue', icon: <ClipboardCheck className="h-4 w-4" /> },
        { id: 'bulk_verification', label: 'Bulk AI Verification', icon: <Shield className="h-4 w-4" /> },
        { id: 'imports', label: 'Excel / CSV Import', icon: <FilePlus2 className="h-4 w-4" /> },
        { id: 'observability', label: 'Audit & Observability', icon: <Activity className="h-4 w-4" /> },
      ];
    case 'RISK_ANALYST':
      return [
        { id: 'dashboard', label: 'State Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: 'analytics', label: 'Risk Analytics', icon: <BarChart3 className="h-4 w-4" /> },
        { id: 'projects', label: 'State Projects', icon: <FolderKanban className="h-4 w-4" /> },
        { id: 'map', label: 'District GIS Map', icon: <Map className="h-4 w-4" /> },
        { id: 'citizen_queue', label: 'Escalations & Queue', icon: <ClipboardCheck className="h-4 w-4" /> },
        { id: 'bulk_verification', label: 'Bulk AI Verification', icon: <Shield className="h-4 w-4" /> },
        { id: 'imports', label: 'Dataset Import', icon: <FilePlus2 className="h-4 w-4" /> },
      ];
    case 'DISTRICT_REVIEWER':
      return [
        { id: 'dashboard', label: 'District Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: 'citizen_queue', label: 'Verification Queue', icon: <ClipboardCheck className="h-4 w-4" /> },
        { id: 'bulk_verification', label: 'Bulk AI Verification', icon: <Shield className="h-4 w-4" /> },
        { id: 'projects', label: 'District Projects', icon: <FolderKanban className="h-4 w-4" /> },
        { id: 'map', label: 'District GIS Map', icon: <Map className="h-4 w-4" /> },
        { id: 'imports', label: 'Dataset Import', icon: <FilePlus2 className="h-4 w-4" /> },
      ];
    case 'FIELD_INSPECTOR':
      return [
        { id: 'dashboard', label: 'My Assignments', icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: 'map', label: 'Site GIS Map', icon: <Map className="h-4 w-4" /> },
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
      className={`hidden lg:flex flex-col bg-[#17365D] text-white border-r border-[#0F2744] shrink-0 transition-all duration-200 ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      <div className="px-3 py-3 border-b border-white/10 flex items-center justify-between">
        {!collapsed && (
          <div className="flex items-center space-x-2 text-[11px] font-bold uppercase tracking-wider text-[#CBD5E1]">
            <Shield className="h-3.5 w-3.5 text-[#E99A32]" />
            <span>ERP Modules</span>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1 rounded hover:bg-white/10 text-[#CBD5E1] ml-auto"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 p-2 space-y-1" aria-label="Government ERP Sidebar">
        {modules.map((item) => {
          const active = currentTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              title={item.label}
              className={`w-full flex items-center ${
                collapsed ? 'justify-center px-2' : 'space-x-2.5 px-3'
              } py-2.5 rounded text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#0755B8] text-white border-l-4 border-[#E99A32] shadow-sm'
                  : 'text-[#E2E8F0] hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="shrink-0">{item.icon}</span>
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="p-3 border-t border-white/10 text-[10px] text-[#94A3B8]">
          <div>Role-Based Governance</div>
          <div className="font-mono text-[#E2E8F0] mt-0.5">{role}</div>
        </div>
      )}
    </aside>
  );
};
