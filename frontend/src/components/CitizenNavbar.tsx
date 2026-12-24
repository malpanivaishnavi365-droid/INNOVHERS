import React, { useEffect, useState } from 'react';
import {
  Globe,
  FolderKanban,
  Map,
  FilePlus2,
  Eye,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { NavigationTab } from '../portalRouting';

interface CitizenNavbarProps {
  currentTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
  selectedProjectCode?: string | null;
}

export const CitizenNavbar: React.FC<CitizenNavbarProps> = ({
  currentTab,
  onSelectTab,
  selectedProjectCode,
}) => {
  const [citizenLoggedIn, setCitizenLoggedIn] = useState<boolean>(
    () => Boolean(sessionStorage.getItem('nirikshan_citizen_token'))
  );

  useEffect(() => {
    const sync = () => setCitizenLoggedIn(Boolean(sessionStorage.getItem('nirikshan_citizen_token')));
    window.addEventListener('nirikshan_citizen_auth_changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('nirikshan_citizen_auth_changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const navItems: { id: NavigationTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Home', icon: <Globe className="h-3.5 w-3.5" /> },
    { id: 'projects', label: 'Public Works', icon: <FolderKanban className="h-3.5 w-3.5" /> },
    { id: 'map', label: 'GIS Map', icon: <Map className="h-3.5 w-3.5" /> },
    { id: 'jan_aavashyakta', label: 'Jan Aavashyakta', icon: <FilePlus2 className="h-3.5 w-3.5" /> },
    { id: 'observations', label: 'Track & Observe', icon: <Eye className="h-3.5 w-3.5" /> },
  ];

  return (
    <header className="sticky top-0 z-50 bg-[#FFFFFF] shadow-sm border-b border-[#E2E8F0]">
      {/* Top Official Identity Strip (Navy + Saffron accent) */}
      <div className="bg-[#17365D] text-white text-[11px] border-b-2 border-[#E99A32]">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2 truncate">
            <span className="inline-block h-2 w-2 rounded-full bg-[#E99A32]" />
            <span className="font-medium tracking-wide truncate">
              NIRIKSHAN • Public Works Transparency &amp; Citizen Grievance Portal
            </span>
          </div>
          <div className="hidden sm:flex items-center space-x-1.5 text-[#E2E8F0] shrink-0">
            <ShieldCheck className="h-3.5 w-3.5 text-[#E99A32]" />
            <span>Citizen Services • Public Access</span>
          </div>
        </div>
      </div>

      {/* Main White Horizontal Navigation */}
      <div className="max-w-7xl mx-auto px-4 md:px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center space-x-4 lg:space-x-6 min-w-0">
          <button
            type="button"
            className="flex items-center space-x-3 text-left cursor-pointer"
            onClick={() => onSelectTab('dashboard')}
            title="NIRIKSHAN Citizen Portal Home"
          >
            <div className="h-10 w-10 rounded bg-[#17365D] flex items-center justify-center font-bold text-white shadow-sm text-base shrink-0 border-b-2 border-[#E99A32]">
              नि
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight text-[#17365D] flex items-center space-x-2 whitespace-nowrap">
                <span>NIRIKSHAN</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#FFF7ED] text-[#B45309] border border-[#FED7AA] whitespace-nowrap">
                  Citizen Portal
                </span>
              </div>
              <p className="hidden sm:block text-[11px] text-[#475569] whitespace-nowrap">
                Public Infrastructure Works, Grievance Intake &amp; Transparency
              </p>
            </div>
          </button>

          <nav className="hidden md:flex items-center space-x-1" aria-label="Citizen Portal Navigation">
            {navItems.map((item) => {
              const active = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`flex items-center space-x-1.5 px-3 py-2 rounded text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#17365D] text-white border-b-2 border-[#E99A32]'
                      : 'text-[#334155] hover:text-[#17365D] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}

            {selectedProjectCode && (
              <button
                type="button"
                onClick={() => onSelectTab('detail')}
                className={`flex items-center space-x-1.5 px-3 py-2 rounded text-xs font-semibold transition-colors ${
                  currentTab === 'detail'
                    ? 'bg-[#FFF7ED] text-[#B45309] border border-[#FDBA74]'
                    : 'text-[#B45309] hover:bg-[#FFF7ED]'
                }`}
              >
                <span>Project: {selectedProjectCode}</span>
              </button>
            )}
          </nav>
        </div>

        <div className="hidden lg:flex items-center space-x-2 shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('citizen_account')}
            className={`px-3 py-2 rounded border text-xs font-semibold flex items-center space-x-1.5 whitespace-nowrap transition ${
              currentTab === 'citizen_account'
                ? 'bg-[#17365D] text-white border-[#17365D]'
                : 'bg-[#F8FAFC] hover:bg-[#EFF5FD] text-[#17365D] border-[#CBD5E1]'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5 text-[#0755B8]" />
            <span>{citizenLoggedIn ? 'My Citizen Dashboard' : 'Citizen Login (OTP)'}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('jan_aavashyakta')}
            className="px-3.5 py-2 rounded bg-[#E99A32] hover:bg-[#D98822] text-white text-xs font-bold shadow-sm transition whitespace-nowrap"
          >
            Submit Voice / Text Complaint
          </button>
        </div>
      </div>

      {/* Mobile Navigation */}
      <nav className="flex md:hidden items-center space-x-1 px-4 pb-2.5 pt-2 border-t border-[#E2E8F0] overflow-x-auto bg-[#F8FAFC]">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            className={`flex items-center space-x-1 px-2.5 py-1.5 rounded text-xs font-semibold whitespace-nowrap ${
              currentTab === item.id
                ? 'bg-[#17365D] text-white'
                : 'text-[#475569] hover:bg-[#E2E8F0]'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => onSelectTab('citizen_account')}
          className={`flex items-center space-x-1 px-2.5 py-1.5 rounded text-xs font-semibold whitespace-nowrap ${
            currentTab === 'citizen_account'
              ? 'bg-[#17365D] text-white'
              : 'text-[#0755B8] hover:bg-[#E2E8F0]'
          }`}
        >
          <Smartphone className="h-3.5 w-3.5" />
          <span>{citizenLoggedIn ? 'My Dashboard' : 'OTP Login'}</span>
        </button>
      </nav>
    </header>
  );
};
