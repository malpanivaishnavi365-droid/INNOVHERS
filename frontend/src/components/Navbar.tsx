import React from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Map,
  BarChart3,
  ShieldCheck,
  FilePlus2,
  ClipboardCheck,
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
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
    { id: 'projects', label: 'Projects & Dossiers', icon: <FolderKanban className="h-3.5 w-3.5" /> },
    { id: 'map', label: 'GIS Map', icon: <Map className="h-3.5 w-3.5" /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: 'citizen_queue', label: 'Citizen Queue', icon: <ClipboardCheck className="h-3.5 w-3.5" /> },
    { id: 'bulk_verification', label: 'Bulk AI Verify', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
    { id: 'imports', label: 'Data Import', icon: <FilePlus2 className="h-3.5 w-3.5" /> },
  ];

  const visibleItems = navItems.filter((item) => allowedTabs.includes(item.id));
  const simulatorAllowed = isRoleSimulatorEnabled();

  return (
    <header className="bg-[#0755B8] text-white border-b border-[#064596] px-4 md:px-6 py-2.5 sticky top-0 z-50 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        {/* Brand & Title */}
        <div className="flex items-center space-x-3 lg:space-x-5 min-w-0">
          <button
            type="button"
            className="flex items-center space-x-3 text-left cursor-pointer"
            onClick={() => onSelectTab('dashboard')}
            title="NIRIKSHAN Government ERP Console"
          >
            <div className="h-9 w-9 rounded bg-[#17365D] flex items-center justify-center font-bold text-white shadow-sm text-base shrink-0 border border-white/20">
              नि
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight text-white flex items-center space-x-2 whitespace-nowrap">
                <span>NIRIKSHAN</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/15 text-white border border-white/25 whitespace-nowrap">
                  Government ERP
                </span>
              </div>
              <p className="hidden sm:block text-[10px] text-blue-100 whitespace-nowrap">
                Authorized Governance, AI Verification &amp; Redressal Console
              </p>
            </div>
          </button>

          {/* Horizontal Quick Navigation (Tablet/Laptop) */}
          <nav className="hidden xl:flex items-center space-x-1">
            {visibleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                  currentTab === item.id
                    ? 'bg-white text-[#0755B8] font-bold shadow-sm'
                    : 'text-blue-100 hover:text-white hover:bg-white/10'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}

            {selectedProjectCode && allowedTabs.includes('projects') && (
              <button
                type="button"
                onClick={() => onSelectTab('detail')}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                  currentTab === 'detail'
                    ? 'bg-[#E99A32] text-white'
                    : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                <span>Dossier: {selectedProjectCode}</span>
              </button>
            )}
          </nav>
        </div>

        {/* Right: Authenticated Officer Identity & Logout */}
        <div className="flex items-center space-x-2 shrink-0">
          {simulatorAllowed ? (
            <RoleSwitcher />
          ) : (
            <div className="flex items-center space-x-2 bg-[#17365D] border border-white/20 rounded px-3 py-1.5 text-xs text-white">
              <ShieldCheck className="h-3.5 w-3.5 text-[#E99A32]" />
              <div className="text-left">
                <div className="font-semibold leading-tight">{user.name}</div>
                <div className="text-[10px] text-blue-200 font-mono">{user.badge}</div>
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
            className="flex items-center space-x-1 px-3 py-1.5 rounded text-xs font-semibold bg-[#17365D] hover:bg-[#0F2744] text-white border border-white/20 transition"
            title="Sign out of Government Portal"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Navigation Bar */}
      <nav className="flex lg:hidden items-center space-x-1 mt-2.5 pt-2 border-t border-white/15 overflow-x-auto">
        {visibleItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded text-xs font-medium whitespace-nowrap transition-colors ${
              currentTab === item.id
                ? 'bg-white text-[#0755B8] font-bold'
                : 'text-blue-100 hover:text-white hover:bg-white/10'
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
