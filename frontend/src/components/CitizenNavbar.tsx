import React, { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  useEffect(() => {
    const sync = () => setCitizenLoggedIn(Boolean(sessionStorage.getItem('nirikshan_citizen_token')));
    window.addEventListener('nirikshan_citizen_auth_changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('nirikshan_citizen_auth_changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const handleNavClick = (tab: NavigationTab) => {
    setMobileMenuOpen(false);
    onSelectTab(tab);
  };

  const navItems: { id: NavigationTab; label: string; active: boolean }[] = [
    { id: 'dashboard', label: 'Home', active: currentTab === 'dashboard' },
    { id: 'projects', label: 'Public works', active: currentTab === 'projects' },
    { id: 'map', label: 'GIS map', active: currentTab === 'map' },
    { id: 'jan_aavashyakta', label: 'Report a problem', active: currentTab === 'jan_aavashyakta' },
    { id: 'observations', label: 'Track my complaint', active: currentTab === 'observations' },
    ...(selectedProjectCode
      ? [{ id: 'detail' as NavigationTab, label: `Work (${selectedProjectCode})`, active: currentTab === 'detail' }]
      : []),
  ];

  return (
    <header className="sticky top-0 z-50 bg-white border-b border-[#D9E2E3]">
      <div className="max-w-[1360px] mx-auto px-4 lg:px-6 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          className="flex items-center gap-3 text-left shrink-0"
          onClick={() => handleNavClick('dashboard')}
          title="NIRIKSHAN Citizen Portal"
        >
          <img src="/branding/nirikshan-logo.svg" alt="NIRIKSHAN" className="h-7 w-auto shrink-0" />
        </button>

        <nav className="hidden xl:flex items-center gap-1" aria-label="Citizen portal navigation">
          {navItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`px-3 py-2 rounded-[6px] text-sm font-medium whitespace-nowrap transition-colors ${
                item.active
                  ? 'bg-[#F7F9F8] text-[#102A43] font-semibold border border-[#D9E2E3]'
                  : 'text-[#334E68] hover:text-[#102A43] hover:bg-[#F7F9F8]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="hidden xl:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              window.location.href = '/government/login';
            }}
            className="px-3.5 py-2 rounded-[6px] border border-[#D9E2E3] bg-[#F7F9F8] hover:bg-[#102A43] hover:text-white text-[#102A43] text-sm font-medium whitespace-nowrap transition-colors"
            title="Prototype Officer Login & Demo Credentials"
          >
            Officer login
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('citizen_account')}
            className={`px-3.5 py-2 rounded-[6px] border text-sm font-medium whitespace-nowrap transition-colors ${
              currentTab === 'citizen_account'
                ? 'bg-[#102A43] text-white border-[#102A43]'
                : 'bg-white hover:bg-[#F7F9F8] text-[#102A43] border-[#D9E2E3]'
            }`}
          >
            {citizenLoggedIn ? 'My account' : 'Citizen sign in'}
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('jan_aavashyakta')}
            className="px-4 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-semibold whitespace-nowrap transition-colors"
          >
            Report a problem
          </button>
          {citizenLoggedIn && (
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem('nirikshan_citizen_token');
                window.dispatchEvent(new Event('nirikshan_citizen_auth_changed'));
              }}
              className="px-3 py-2 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] text-sm font-medium whitespace-nowrap transition-colors"
            >
              Sign out
            </button>
          )}
        </div>

        <div className="flex xl:hidden items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('jan_aavashyakta')}
            className="hidden sm:inline-flex px-3.5 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-semibold whitespace-nowrap"
          >
            Report a problem
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="h-10 w-10 inline-flex items-center justify-center rounded-[6px] border border-[#D9E2E3] bg-white text-[#102A43] hover:bg-[#F7F9F8]"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav className="xl:hidden border-t border-[#D9E2E3] bg-[#F7F9F8] px-4 py-4 space-y-2" aria-label="Mobile navigation">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {navItems.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`text-left px-3 py-2.5 rounded-[6px] text-sm font-medium ${
                  item.active
                    ? 'bg-[#102A43] text-white'
                    : 'bg-white border border-[#D9E2E3] text-[#102A43]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="pt-2 border-t border-[#D9E2E3] flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => {
                window.location.href = '/government/login';
              }}
              className="px-3.5 py-2.5 rounded-[6px] border border-[#D9E2E3] bg-white text-[#102A43] text-sm font-medium text-center"
            >
              Officer login
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('citizen_account')}
              className="px-3.5 py-2.5 rounded-[6px] border border-[#D9E2E3] bg-white text-[#102A43] text-sm font-medium text-center"
            >
              {citizenLoggedIn ? 'My account' : 'Citizen sign in'}
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('jan_aavashyakta')}
              className="px-4 py-2.5 rounded-[6px] bg-[#0F6E6A] text-white text-sm font-semibold text-center"
            >
              Report a problem
            </button>
          </div>
        </nav>
      )}
    </header>
  );
};
