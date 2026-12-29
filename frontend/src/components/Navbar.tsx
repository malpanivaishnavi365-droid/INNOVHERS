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
    <header className="bg-[#0B1729]/95 backdrop-blur-xl text-white border-b border-[#14B8A6]/25 px-4 md:px-6 py-3 sticky top-0 z-50 shadow-[0_8px_24px_-12px_rgba(3,9,20,0.45)]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            className="flex items-center gap-3 text-left shrink-0 group"
            onClick={() => onSelectTab('dashboard')}
            title="NIRIKSHAN Officer Console"
          >
            <img
              src="/branding/nirikshan-logo-white.svg"
              alt="NIRIKSHAN"
              className="h-7 w-auto transition-transform group-hover:scale-[1.02]"
            />
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#14B8A6]/15 border border-[#5EEAD4]/30 text-[#5EEAD4]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#14B8A6]" />
              Officer portal
            </span>
          </button>

          {selectedProjectCode && allowedTabs.includes('projects') && (
            <button
              type="button"
              onClick={() => onSelectTab('detail')}
              className={`hidden md:inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                currentTab === 'detail'
                  ? 'bg-[#0F8B83] text-white border-[#5EEAD4]/50 shadow-tealGlow'
                  : 'bg-white/10 text-[#E6EDF5] border-white/15 hover:bg-white/15'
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
            <div className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white backdrop-blur-md">
              <div className="text-left">
                <div className="font-semibold leading-tight">{user.name}</div>
                <div className="text-[10px] text-[#9FB3C8]">{user.badge}</div>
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
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-[#B91C1C]/80 border border-white/15 hover:border-[#FCA5A5]/40 text-white transition-all"
            title="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </div>

      <nav className="flex lg:hidden items-center gap-1.5 mt-3 pt-2.5 border-t border-white/10 overflow-x-auto pb-0.5">
        {visibleItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
              currentTab === item.id
                ? 'bg-[#14B8A6] text-[#0B1729] shadow-tealGlow'
                : 'text-[#CBD5E1] bg-white/5 hover:bg-white/10'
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
