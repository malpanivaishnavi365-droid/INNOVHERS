import React, { useEffect, useState } from 'react';
import { PRESET_USERS, UserProfile } from '../types/auth';
import { getActiveUser, setActiveUser } from '../api/client';
import { Shield, ChevronDown, ChevronRight, ArrowLeft, Check } from 'lucide-react';

export const RoleSwitcher: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<UserProfile>(getActiveUser());
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<'main' | 'field_inspectors'>('main');

  useEffect(() => {
    const handler = () => setCurrentUser(getActiveUser());
    window.addEventListener('nirikshan_user_changed', handler);
    return () => window.removeEventListener('nirikshan_user_changed', handler);
  }, []);

  const handleSelect = (user: UserProfile) => {
    setActiveUser(user);
    setCurrentUser(user);
    setIsOpen(false);
    setView('main');
  };

  const adminNationwide = PRESET_USERS.admin_nationwide;
  const analystUp = PRESET_USERS.analyst_up;
  const reviewerVaranasi = PRESET_USERS.reviewer_varanasi;
  const reviewerGorakhpur = PRESET_USERS.reviewer_gorakhpur;

  const fieldInspectors = Object.values(PRESET_USERS).filter(
    (u) => u.role === 'FIELD_INSPECTOR'
  );

  const isCurrentInspector = currentUser.role === 'FIELD_INSPECTOR';
  const isUnauthenticated = currentUser.role === 'GUEST';

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setIsOpen(!isOpen);
          setView('main');
        }}
        className="flex items-center gap-2 bg-white hover:bg-[#F3F6FA] border border-[#D8E2EC] hover:border-[#0F8B83]/50 rounded-xl px-3 py-1.5 text-xs text-[#0B1729] transition-colors shadow-sm"
        title="Switch Government Authority Identity for Security & Jurisdiction Testing"
      >
        <Shield className="h-3.5 w-3.5 text-[#0F8B83] shrink-0" />
        <div className="text-left">
          <div className="font-bold text-[#0B1729] leading-tight">
            {isUnauthenticated ? 'Select Government Role (Dev)' : currentUser.name}
          </div>
          <div className="text-[10px] text-[#0F8B83] font-mono font-semibold">
            {isUnauthenticated ? 'Choose an officer role to simulate' : currentUser.badge}
          </div>
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-[#627D98] ml-1 shrink-0" />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 max-h-[75vh] overflow-y-auto bg-white border border-[#D8E2EC] rounded-2xl shadow-civic3d z-50 divide-y divide-[#E6EDF5]">
          {view === 'main' ? (
            <>
              <div className="px-4 py-2.5 bg-[#0B1729] text-[11px] font-bold text-white uppercase tracking-wider flex items-center justify-between">
                <span>Simulate Government Identity</span>
                <span className="text-[10px] text-[#5EEAD4] lowercase font-mono">RBAC Testing</span>
              </div>

              <div className="p-1.5 space-y-1">
                {[adminNationwide, analystUp, reviewerVaranasi, reviewerGorakhpur].map((identity) => (
                  <button
                    key={identity.id}
                    type="button"
                    onClick={() => handleSelect(identity)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl text-xs flex items-center justify-between transition-colors ${
                      currentUser.id === identity.id
                        ? 'bg-[#E6FAF7] text-[#0B1729] border border-[#99E6DC]'
                        : 'hover:bg-[#F3F6FA] text-[#0B1729] border border-transparent'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-[#0B1729]">{identity.name}</div>
                      <div className="text-[11px] text-[#486581]">{identity.badge}</div>
                    </div>
                    {currentUser.id === identity.id && (
                      <Check className="h-4 w-4 text-[#0F8B83] flex-shrink-0" />
                    )}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setView('field_inspectors')}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-xs flex items-center justify-between transition-colors ${
                    isCurrentInspector
                      ? 'bg-[#E6FAF7] text-[#0B1729] border border-[#99E6DC]'
                      : 'hover:bg-[#F3F6FA] text-[#0B1729] border border-transparent'
                  }`}
                >
                  <div className="flex-1 pr-2">
                    <div className="font-bold text-[#0B1729] flex items-center gap-1.5">
                      <span>Field Inspector</span>
                      {isCurrentInspector && (
                        <span className="text-[10px] font-mono bg-[#0F8B83] text-white px-1.5 py-0.5 rounded-md">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#486581]">
                      {isCurrentInspector ? currentUser.name : `Select Field Inspector Jurisdiction (${fieldInspectors.length})`}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-[#0F8B83]">
                    {isCurrentInspector && <Check className="h-3.5 w-3.5" />}
                    <ChevronRight className="h-4 w-4 text-[#627D98]" />
                  </div>
                </button>
              </div>

              <div className="px-4 py-2.5 bg-[#F3F6FA] text-[10px] text-[#486581] leading-normal">
                <strong className="text-[#0B1729]">Security Rule:</strong> District Reviewers &amp; Inspectors can only access their assigned jurisdiction. Cross-district access triggers fail-closed 403 Forbidden.
              </div>
            </>
          ) : (
            <>
              <div className="px-4 py-2.5 bg-[#0B1729] flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setView('main')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#5EEAD4] hover:text-white transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to All Roles</span>
                </button>
                <span className="text-[10px] text-[#9FB3C8] font-mono">Field Jurisdiction</span>
              </div>

              <div className="p-2 space-y-1.5">
                <div className="px-2 pt-1 pb-1 text-[11px] font-bold text-[#0B1729]">
                  Select Field Inspector Identity
                </div>
                {fieldInspectors.map((inspector) => {
                  const isSelected = currentUser.id === inspector.id;
                  return (
                    <button
                      key={inspector.id}
                      type="button"
                      onClick={() => handleSelect(inspector)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl text-xs flex items-center justify-between transition-colors border ${
                        isSelected
                          ? 'bg-[#E6FAF7] border-[#99E6DC] text-[#0B1729]'
                          : 'bg-[#F3F6FA] border-[#D8E2EC] hover:bg-white text-[#0B1729]'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-[#0B1729]">{inspector.name}</div>
                        <div className="text-[11px] text-[#486581]">{inspector.badge}</div>
                        <div className="text-[10px] text-[#0F8B83] font-mono font-semibold mt-0.5">
                          Assigned: {inspector.district}{inspector.state ? `, ${inspector.state}` : ''}
                        </div>
                      </div>
                      {isSelected && <Check className="h-4 w-4 text-[#0F8B83] flex-shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="px-4 py-2.5 bg-[#F3F6FA] text-[10px] text-[#486581] leading-normal">
                Activating a Field Inspector grants mobile evidence submission and field survey logging for that specific district.
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
