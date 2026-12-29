import React from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Map,
  BarChart3,
  ShieldCheck,
  FilePlus2,
  ClipboardCheck,
  Radar,
  ScanEye,
  Scale,
  LogOut,
} from 'lucide-react';
import { RoleSwitcher } from './RoleSwitcher';
import { useActiveUser, getTabsForRole, AllowedTab } from '../hooks/useActiveUser';
import { isRoleSimulatorEnabled, logoutToGuest } from '../api/client';
import type { NavigationTab } from '../portalRouting';

export type { NavigationTab };

interface NavbarProps {
  currentTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
  onLogout?: () => void;
  selectedProjectCode?: string | null;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  onSelectTab,
  onLogout,
  selectedProjectCode,
}) => {
  const user = useActiveUser();
  const allowedTabs = getTabsForRole(user.role);

  const navItems: { id: AllowedTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'citizen_queue', label: 'Grievances', icon: <ClipboardCheck className="h-4 w-4" /> },
    { id: 'jansanket', label: 'JanSanket', icon: <Radar className="h-4 w-4" /> },
    { id: 'drishti_ai', label: 'Drishti AI', icon: <ScanEye className="h-4 w-4" /> },
    { id: 'nyayalens', label: 'NyayaLens', icon: <Scale className="h-4 w-4" /> },
    { id: 'projects', label: 'Public works', icon: <FolderKanban className="h-4 w-4" /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'map', label: 'GIS map', icon: <Map className="h-4 w-4" /> },
    { id: 'bulk_verification', label: 'Bulk AI check', icon: <ShieldCheck className="h-4 w-4" /> },
    { id: 'imports', label: 'Data import', icon: <FilePlus2 className="h-4 w-4" /> },
  ];

  const visibleItems = navItems.filter((item) => allowedTabs.includes(item.id));
  const simulatorAllowed = isRoleSimulatorEnabled();

  return (
    <header className="bg-[#102A43] text-white border-b border-[#1E3A56] px-4 md:px-6 py-3 sticky top-0 z-50">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            className="flex items-center gap-3 text-left shrink-0"
            onClick={() => onSelectTab('dashboard')}
            title="NIRIKSHAN Officer Console"
          >
            <img src="/branding/nirikshan-logo-white.svg" alt="NIRIKSHAN" className="h-7 w-auto" />
            <span className="hidden sm:inline-block text-xs font-medium px-2.5 py-0.5 rounded-[6px] bg-white/10 text-[#E8EEEF]">
              Officer portal
            </span>
          </button>

          {selectedProjectCode && allowedTabs.includes('projects') && (
            <button
              type="button"
              onClick={() => onSelectTab('detail')}
              className={`hidden md:inline-flex items-center px-3 py-1.5 rounded-[6px] text-sm font-medium transition-colors ${
                currentTab === 'detail'
                  ? 'bg-[#0F6E6A] text-white'
                  : 'bg-white/10 text-white hover:bg-white/15'
              }`}
            >
              Work: {selectedProjectCode}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {simulatorAllowed ? (
            <RoleSwitcher />
          ) : (
            <div className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-[6px] px-3 py-1.5 text-sm text-white">
              <div className="text-left">
                <div className="font-medium leading-tight">{user.name}</div>
                <div className="text-xs text-[#BCCACE]">{user.badge}</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              logoutToGuest();
              if (onLogout) {
                onLogout();
              } else {
                onSelectTab('gov_login');
              }
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-[6px] text-sm font-medium bg-white/10 hover:bg-white/20 text-white transition-colors"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </div>

      <nav className="flex lg:hidden items-center gap-1 mt-3 pt-2.5 border-t border-white/10 overflow-x-auto">
        {visibleItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-sm font-medium whitespace-nowrap ${
              currentTab === item.id
                ? 'bg-[#0F6E6A] text-white'
                : 'text-[#E8EEEF] hover:bg-white/10'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </header>
  );
};
