import React, { useEffect, useState } from 'react';
import { Menu, X, User, ShieldAlert, ArrowUpRight } from 'lucide-react';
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
  const [scrolled, setScrolled] = useState<boolean>(false);

  useEffect(() => {
    const sync = () => setCitizenLoggedIn(Boolean(sessionStorage.getItem('nirikshan_citizen_token')));
    window.addEventListener('nirikshan_citizen_auth_changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('nirikshan_citizen_auth_changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleNavClick = (tab: NavigationTab) => {
    setMobileMenuOpen(false);
    onSelectTab(tab);
  };

  const navItems: { id: NavigationTab; label: string; active: boolean }[] = [
    { id: 'dashboard', label: 'Home', active: currentTab === 'dashboard' },
    { id: 'projects', label: 'Public works', active: currentTab === 'projects' },
    { id: 'map', label: 'GIS map', active: currentTab === 'map' },
    { id: 'observations', label: 'Track my complaint', active: currentTab === 'observations' },
    ...(selectedProjectCode
      ? [{ id: 'detail' as NavigationTab, label: `Work (${selectedProjectCode})`, active: currentTab === 'detail' }]
      : []),
  ];

  return (
    <header
      className={`sticky top-0 z-50 transition-all duration-300 ${
        scrolled
          ? 'bg-white/90 backdrop-blur-xl border-b border-[#D8E2EC] shadow-[0_8px_30px_-12px_rgba(11,23,41,0.12)]'
          : 'bg-white/80 backdrop-blur-md border-b border-[#D8E2EC]/70'
      }`}
    >
      <div className="max-w-[1360px] mx-auto px-4 lg:px-6 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          className="flex items-center gap-3 text-left shrink-0 group"
          onClick={() => handleNavClick('dashboard')}
          title="NIRIKSHAN Citizen Portal"
        >
          <img
            src="/branding/nirikshan-logo.svg"
            alt="NIRIKSHAN"
            className="h-7 w-auto shrink-0 transition-transform duration-200 group-hover:scale-[1.02]"
          />
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E6FAF7] border border-[#99E6DC] text-[10px] font-bold uppercase tracking-wider text-[#0B6E68]">
            Citizen
          </span>
        </button>

        <nav
          className="hidden xl:flex items-center gap-1 p-1 rounded-xl bg-[#F3F6FA] border border-[#D8E2EC]/80"
          aria-label="Citizen portal navigation"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              aria-current={item.active ? 'page' : undefined}
              className={`relative px-3.5 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-all duration-200 ${
                item.active
                  ? 'bg-white text-[#0B1729] font-semibold shadow-sm ring-1 ring-[#D8E2EC]'
                  : 'text-[#486581] hover:text-[#0B1729] hover:bg-white/60'
              }`}
            >
              {item.label}
              {item.active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0.5 left-3 right-3 h-0.5 rounded-full bg-gradient-to-r from-[#0F8B83] to-[#14B8A6]"
                />
              )}
            </button>
          ))}
        </nav>

        <div className="hidden xl:flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('citizen_account')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-medium whitespace-nowrap transition-all duration-200 ${
              currentTab === 'citizen_account'
                ? 'bg-[#0B1729] text-white border-[#0B1729] shadow-sm'
                : 'bg-white hover:bg-[#F3F6FA] text-[#102A43] border-[#D8E2EC] hover:border-[#0F8B83]/40'
            }`}
          >
            <User className="h-4 w-4" />
            <span>{citizenLoggedIn ? 'My account' : 'Citizen sign in'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('jan_aavashyakta')}
            aria-current={currentTab === 'jan_aavashyakta' ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap civic-btn-futuristic ${
              currentTab === 'jan_aavashyakta' ? 'ring-2 ring-[#14B8A6] ring-offset-2' : ''
            }`}
          >
            <ShieldAlert className="h-4 w-4" />
            <span>Report a problem</span>
            <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
          </button>
        </div>

        <div className="flex xl:hidden items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('jan_aavashyakta')}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold whitespace-nowrap civic-btn-futuristic"
          >
            <span>Report a problem</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-[#D8E2EC] bg-white text-[#0B1729] hover:bg-[#F3F6FA] transition-colors"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          className="xl:hidden border-t border-[#D8E2EC] bg-white/95 backdrop-blur-xl px-4 py-4 space-y-3 animate-fade-up shadow-lg"
          aria-label="Mobile navigation"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`text-left px-4 py-3 rounded-xl text-sm font-medium transition-all ${
                  item.active
                    ? 'bg-[#0B1729] text-white shadow-sm'
                    : 'bg-[#F3F6FA] border border-[#D8E2EC] text-[#102A43] hover:border-[#0F8B83]/40'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="pt-3 border-t border-[#D8E2EC] flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => handleNavClick('citizen_account')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-[#D8E2EC] bg-white text-[#102A43] text-sm font-medium"
            >
              <User className="h-4 w-4" />
              <span>{citizenLoggedIn ? 'My account' : 'Citizen sign in'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('jan_aavashyakta')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl text-sm font-semibold civic-btn-futuristic"
            >
              <ShieldAlert className="h-4 w-4" />
              <span>Report a problem</span>
            </button>
          </div>
        </nav>
      )}
    </header>
  );
};
