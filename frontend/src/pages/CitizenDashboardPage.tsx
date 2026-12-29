import React, { useEffect, useState } from 'react';
import { Shield, LogOut, Bell, CheckCircle2, RotateCcw, Clock, AlertCircle, Smartphone } from 'lucide-react';
import { apiClient } from '../api/client';
import { CitizenStatusPill } from '../components/citizen/CitizenPrimitives';

const CITIZEN_TOKEN_KEY = 'nirikshan_citizen_token';

interface CitizenProfile {
  citizenId: string;
  maskedMobile: string;
  displayName: string;
  authProvider: string;
  aadhaarVerified: boolean;
}

interface CitizenComplaintItem {
  referenceId: string;
  title: string;
  category: string;
  district: string;
  villageLocality: string;
  status: string;
  priorityLevel?: string;
  confidential?: boolean;
  responseDeadlineAt?: string;
  governmentResponseText?: string;
  citizenVerificationStatus?: string;
  createdAt: string;
}

interface CitizenNotificationItem {
  id: string;
  title: string;
  message: string;
  eventType: string;
  priority: string;
  isRead: boolean;
  createdAtUtc: string;
}

export const CitizenDashboardPanel: React.FC<{ onSubmitNew?: () => void }> = ({ onSubmitNew }) => {
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(CITIZEN_TOKEN_KEY));
  const [profile, setProfile] = useState<CitizenProfile | null>(null);
  const [complaints, setComplaints] = useState<CitizenComplaintItem[]>([]);
  const [notifications, setNotifications] = useState<CitizenNotificationItem[]>([]);
  const [aadhaarMsg, setAadhaarMsg] = useState<string>('');

  const [mobile, setMobile] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [otp, setOtp] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifyRemarks, setVerifyRemarks] = useState<Record<string, string>>({});

  const loadCitizenData = async (tok: string) => {
    try {
      const headers = { 'X-Citizen-Token': tok };
      const [meRes, compRes, notifRes] = await Promise.all([
        apiClient.get<CitizenProfile>('/public/citizen/auth/me', { headers }),
        apiClient.get<CitizenComplaintItem[]>('/public/citizen/auth/me/complaints', { headers }),
        apiClient.get<{ notifications: CitizenNotificationItem[] }>('/public/citizen/auth/me/notifications', { headers }),
      ]);
      setProfile(meRes.data);
      setComplaints(compRes.data || []);
      setNotifications(notifRes.data?.notifications || []);
    } catch {
      sessionStorage.removeItem(CITIZEN_TOKEN_KEY);
      setToken(null);
      setProfile(null);
    }
  };

  useEffect(() => {
    apiClient
      .get<{ enabled: boolean; message: string }>('/public/citizen/auth/aadhaar/status')
      .then((r) => setAadhaarMsg(r.data.message))
      .catch(() => {});
    if (token) {
      loadCitizenData(token);
    }
  }, [token]);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthMsg(null);
    try {
      const res = await apiClient.post('/public/citizen/auth/otp/request', { mobileNumber: mobile });
      setOtpRequested(true);
      setDevOtpPreview(res.data.devOtpPreview || null);
      setAuthMsg(res.data.message);
    } catch (err: any) {
      if (!err?.response) {
        setAuthError('Backend service (port 8080) is unreachable. Start Spring Boot backend and retry.');
      } else {
        setAuthError(err?.response?.data?.message || err?.response?.data?.detail || 'Failed to request OTP.');
      }
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await apiClient.post('/public/citizen/auth/otp/verify', {
        mobileNumber: mobile,
        otp,
        displayName,
      });
      sessionStorage.setItem(CITIZEN_TOKEN_KEY, res.data.sessionToken);
      window.dispatchEvent(new Event('nirikshan_citizen_auth_changed'));
      setToken(res.data.sessionToken);
      setOtp('');
      setOtpRequested(false);
    } catch (err: any) {
      setAuthError(err?.response?.data?.message || 'OTP verification failed.');
    }
  };

  const handleVerifyResolution = async (refId: string, confirmed: boolean) => {
    if (!token) return;
    try {
      await apiClient.post(
        `/public/citizen/requests/${refId}/verify`,
        { confirmed, remarks: verifyRemarks[refId] || (confirmed ? 'Confirmed resolved' : 'Issue persists') },
        { headers: { 'X-Citizen-Token': token } }
      );
      loadCitizenData(token);
    } catch (err: any) {
      setAuthError(err?.response?.data?.message || 'Failed to submit verification.');
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(CITIZEN_TOKEN_KEY);
    window.dispatchEvent(new Event('nirikshan_citizen_auth_changed'));
    setToken(null);
    setProfile(null);
    setComplaints([]);
    setNotifications([]);
  };

  if (!token || !profile) {
    return (
      <div className="civic-panel-3d overflow-hidden max-w-lg mx-auto animate-fade-up">
        <div className="relative overflow-hidden bg-gradient-to-br from-[#0B1729] via-[#102A43] to-[#0F4D5A] text-white p-6 sm:p-7 space-y-3">
          <div className="absolute inset-0 civic-grid-bg opacity-30 pointer-events-none" aria-hidden="true" />
          <div className="relative flex items-center justify-between gap-2">
            <img src="/branding/nirikshan-logo-white.svg" alt="NIRIKSHAN" className="h-6 w-auto" />
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20 text-[10px] font-bold uppercase tracking-wider text-[#5EEAD4]">
              <Smartphone className="h-3 w-3" />
              OTP Secure Access
            </span>
          </div>
          <div className="relative space-y-1 pt-2">
            <h1 className="text-2xl font-extrabold text-white tracking-tight">Citizen sign in</h1>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              Use your mobile number to view your complaints, updates, and confirm when a problem is resolved.
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          {/* Minimal 2-step indicator */}
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span
              className={`px-2.5 py-1 rounded-full ${
                !otpRequested ? 'bg-[#0B1729] text-white' : 'bg-[#E6FAF7] text-[#0B6E68]'
              }`}
            >
              1. Mobile number
            </span>
            <span className="h-0.5 flex-1 bg-[#D8E2EC]" />
            <span
              className={`px-2.5 py-1 rounded-full ${
                otpRequested ? 'bg-[#0B1729] text-white' : 'bg-[#F3F6FA] text-[#627D98]'
              }`}
            >
              2. Verify OTP
            </span>
          </div>

          {authError && (
            <div className="bg-[#FEF2F2] border border-[#FCA5A5] text-[#991B1B] rounded-xl p-3.5 text-sm flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}
          {authMsg && (
            <div className="bg-[#E6FAF7] border border-[#99E6DC] text-[#0B6E68] rounded-xl p-3.5 text-sm space-y-1">
              <div>{authMsg}</div>
              {devOtpPreview && (
                <div className="font-mono font-bold text-[#0B1729] bg-white/80 inline-block px-2.5 py-1 rounded-lg border border-[#99E6DC]">
                  Local test OTP: {devOtpPreview}
                </div>
              )}
            </div>
          )}

          {!otpRequested ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-[#0B1729] mb-1.5">10-digit mobile number</label>
                <input
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="e.g., 9876543210"
                  className="w-full civic-input bg-[#F3F6FA] focus:bg-white rounded-xl px-3.5 py-2.5"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#0B1729] mb-1.5">Your name (optional)</label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full civic-input bg-[#F3F6FA] focus:bg-white rounded-xl px-3.5 py-2.5"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 text-base font-semibold civic-btn-futuristic"
              >
                Send OTP
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-[#0B1729] mb-1.5">Enter 6-digit OTP</label>
                <input
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="6-digit code"
                  className="w-full civic-input bg-[#F3F6FA] focus:bg-white rounded-xl px-3.5 py-2.5 font-mono tracking-widest text-center text-lg"
                />
              </div>
              <div className="flex gap-2.5">
                <button
                  type="submit"
                  className="flex-1 py-3 text-base font-semibold civic-btn-futuristic"
                >
                  Verify and sign in
                </button>
                <button
                  type="button"
                  onClick={() => setOtpRequested(false)}
                  className="px-4 py-3 border border-[#D8E2EC] rounded-xl text-sm font-semibold text-[#0B1729] hover:bg-[#F3F6FA]"
                >
                  Back
                </button>
              </div>
            </form>
          )}

          <div className="bg-[#FEF3C7]/60 border border-[#FCD34D] rounded-xl p-3.5 text-xs text-[#92400E] flex items-start gap-2.5">
            <Shield className="h-4 w-4 shrink-0 mt-0.5 text-[#B45309]" />
            <div>
              <strong>Option B — Aadhaar / UIDAI eKYC:</strong>{' '}
              {aadhaarMsg || 'Disabled until authorized UIDAI ASA/KUA provider credentials are configured.'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const pendingVerification = complaints.filter((c) => c.status === 'AWAITING_CITIZEN_CONFIRMATION');
  const resolved = complaints.filter((c) => c.status === 'CLOSED');
  const reopened = complaints.filter((c) => c.status === 'REOPENED');

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Account Header */}
      <div className="relative overflow-hidden rounded-2xl bg-[#0B1729] text-white border border-[#14B8A6]/25 shadow-civic3d p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="absolute inset-0 civic-grid-bg opacity-30 pointer-events-none" aria-hidden="true" />
        <div className="relative space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#5EEAD4]">
            Private Citizen Account
          </div>
          <h2 className="text-xl font-extrabold text-white">
            Welcome, {profile.displayName} <span className="font-mono text-sm font-medium text-[#9FB3C8]">({profile.maskedMobile})</span>
          </h2>
          <p className="text-xs text-[#CBD5E1]">
            Only your own complaints and notifications are visible here.
          </p>
        </div>
        <div className="relative flex flex-wrap items-center gap-2.5">
          {onSubmitNew && (
            <button
              type="button"
              onClick={onSubmitNew}
              className="px-4 py-2.5 text-xs font-bold civic-btn-futuristic"
            >
              Submit New Complaint
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="px-4 py-2.5 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
        <div className="civic-panel-3d p-4 border-t-4 border-t-[#0B1729]">
          <div className="text-[#627D98] font-bold uppercase tracking-wider text-[10px]">My Complaints</div>
          <div className="text-3xl font-extrabold text-[#0B1729] mt-1 tabular-nums">{complaints.length}</div>
        </div>
        <div className="civic-panel-3d p-4 border-t-4 border-t-[#D97706]">
          <div className="text-[#B45309] font-bold uppercase tracking-wider text-[10px]">Pending Verification</div>
          <div className="text-3xl font-extrabold text-[#B45309] mt-1 tabular-nums">{pendingVerification.length}</div>
        </div>
        <div className="civic-panel-3d p-4 border-t-4 border-t-[#0F8B83]">
          <div className="text-[#0F8B83] font-bold uppercase tracking-wider text-[10px]">Resolved &amp; Closed</div>
          <div className="text-3xl font-extrabold text-[#0F8B83] mt-1 tabular-nums">{resolved.length}</div>
        </div>
        <div className="civic-panel-3d p-4 border-t-4 border-t-[#B91C1C]">
          <div className="text-[#991B1B] font-bold uppercase tracking-wider text-[10px]">Reopened</div>
          <div className="text-3xl font-extrabold text-[#991B1B] mt-1 tabular-nums">{reopened.length}</div>
        </div>
      </div>

      {/* Notifications */}
      <div className="civic-panel-3d p-5 space-y-3 text-xs">
        <div className="font-bold text-sm text-[#0B1729] flex items-center gap-2 border-b border-[#E6EDF5] pb-3">
          <Bell className="h-4 w-4 text-[#0F8B83]" />
          <span>My Notifications ({notifications.length})</span>
        </div>
        {notifications.length === 0 ? (
          <div className="text-[#627D98] py-2">No notifications yet.</div>
        ) : (
          <div className="space-y-2">
            {notifications.slice(0, 6).map((n) => (
              <div key={n.id} className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-3.5 flex justify-between gap-3">
                <div>
                  <div className="font-bold text-[#0B1729]">{n.title}</div>
                  <div className="text-[#334E68] mt-0.5">{n.message}</div>
                </div>
                <span className="text-[10px] font-mono text-[#627D98] shrink-0">
                  {new Date(n.createdAtUtc).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Complaints List */}
      <div className="civic-panel-3d p-5 space-y-4 text-xs">
        <div className="font-bold text-sm text-[#0B1729] border-b border-[#E6EDF5] pb-3">
          My Submitted Complaints &amp; 7-Day SLA Timeline
        </div>
        {complaints.length === 0 ? (
          <div className="text-[#627D98] py-2">You have not submitted any complaints under this account yet.</div>
        ) : (
          <div className="space-y-3">
            {complaints.map((c) => (
              <div key={c.referenceId} className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-2xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-sm text-[#0B1729]">{c.referenceId}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {c.priorityLevel && (
                      <CitizenStatusPill tone="neutral">{c.priorityLevel}</CitizenStatusPill>
                    )}
                    <CitizenStatusPill tone="teal">{c.status}</CitizenStatusPill>
                  </div>
                </div>
                <div className="font-bold text-sm text-[#0B1729]">{c.title}</div>
                <div className="text-[11px] text-[#486581] flex flex-wrap gap-3">
                  <span>{c.villageLocality}, {c.district}</span>
                  {c.responseDeadlineAt && (
                    <span className="flex items-center gap-1 text-[#0F8B83] font-semibold">
                      <Clock className="h-3.5 w-3.5" />
                      7-Day SLA Deadline: {new Date(c.responseDeadlineAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
                {c.governmentResponseText && (
                  <div className="bg-[#E6FAF7] border border-[#99E6DC] rounded-xl p-3 text-xs text-[#0B6E68]">
                    <strong>Government Response:</strong> {c.governmentResponseText}
                  </div>
                )}
                {c.status === 'AWAITING_CITIZEN_CONFIRMATION' && (
                  <div className="pt-2 space-y-2">
                    <input
                      value={verifyRemarks[c.referenceId] || ''}
                      onChange={(e) => setVerifyRemarks((p) => ({ ...p, [c.referenceId]: e.target.value }))}
                      placeholder="Optional feedback or reason if reopening..."
                      className="w-full bg-white border border-[#D8E2EC] rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-[#0F8B83]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleVerifyResolution(c.referenceId, true)}
                        className="px-4 py-2 bg-[#0F8B83] hover:bg-[#0B6E68] text-white rounded-xl font-bold flex items-center gap-1.5 transition-colors"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Confirm Resolved &amp; Close</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyResolution(c.referenceId, false)}
                        className="px-4 py-2 bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] rounded-xl font-bold flex items-center gap-1.5 transition-colors"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Not Resolved (Reopen)</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
