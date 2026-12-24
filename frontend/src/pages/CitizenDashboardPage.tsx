import React, { useEffect, useState } from 'react';
import { Shield, Smartphone, LogOut, Bell, CheckCircle2, RotateCcw, Clock, AlertCircle } from 'lucide-react';
import { apiClient } from '../api/client';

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
      setAuthError(err?.response?.data?.message || 'Failed to request OTP.');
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
      <div className="bg-white border border-[#DCE3EC] rounded-lg p-6 shadow-sm space-y-5 max-w-xl mx-auto">
        <div className="flex items-center gap-3 border-b border-[#DCE3EC] pb-3">
          <div className="h-10 w-10 rounded-lg bg-[#0755B8] text-white flex items-center justify-center">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#17365D]">Citizen Portal Sign-In (Mobile OTP)</h2>
            <p className="text-xs text-[#64748B]">
              Access your personal complaints, 7-day SLA deadlines, notifications, and resolution confirmation.
            </p>
          </div>
        </div>

        {authError && (
          <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded p-3 text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{authError}</span>
          </div>
        )}
        {authMsg && (
          <div className="bg-[#EFF5FD] border border-[#C8DCF7] text-[#17365D] rounded p-3 text-xs space-y-1">
            <div>{authMsg}</div>
            {devOtpPreview && (
              <div className="font-mono font-bold text-[#0755B8]">
                Local Dev Mock OTP: {devOtpPreview}
              </div>
            )}
          </div>
        )}

        {!otpRequested ? (
          <form onSubmit={handleRequestOtp} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-[#17365D] mb-1">10-Digit Mobile Number *</label>
              <input
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="e.g., 9876543210"
                className="w-full bg-[#F8FAFC] border border-[#CBD5E1] rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#17365D] mb-1">Your Name (Optional)</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Citizen name"
                className="w-full bg-[#F8FAFC] border border-[#CBD5E1] rounded-md px-3 py-2"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-[#0755B8] hover:bg-[#064596] text-white rounded-md font-bold"
            >
              Send Mobile OTP
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-[#17365D] mb-1">Enter 6-Digit OTP *</label>
              <input
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="6-digit OTP"
                className="w-full bg-[#F8FAFC] border border-[#CBD5E1] rounded-md px-3 py-2 font-mono"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 py-2.5 bg-[#0755B8] hover:bg-[#064596] text-white rounded-md font-bold"
              >
                Verify &amp; Open Citizen Dashboard
              </button>
              <button
                type="button"
                onClick={() => setOtpRequested(false)}
                className="px-3 py-2.5 border border-[#CBD5E1] rounded-md font-semibold text-[#475569]"
              >
                Back
              </button>
            </div>
          </form>
        )}

        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded p-3 text-[11px] text-[#92400E] flex items-start gap-2">
          <Shield className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <strong>Option B — Aadhaar / UIDAI eKYC:</strong>{' '}
            {aadhaarMsg || 'Disabled until authorized UIDAI ASA/KUA provider credentials are configured.'}
          </div>
        </div>
      </div>
    );
  }

  const pendingVerification = complaints.filter((c) => c.status === 'AWAITING_CITIZEN_CONFIRMATION');
  const resolved = complaints.filter((c) => c.status === 'CLOSED');
  const reopened = complaints.filter((c) => c.status === 'REOPENED');

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#DCE3EC] rounded-lg p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#17365D]">
            Welcome, {profile.displayName} ({profile.maskedMobile})
          </h2>
          <p className="text-xs text-[#64748B]">
            Private Citizen Dashboard • Only your own complaints and notifications are visible here.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onSubmitNew && (
            <button
              type="button"
              onClick={onSubmitNew}
              className="px-3.5 py-2 bg-[#0755B8] text-white rounded-md text-xs font-semibold"
            >
              Submit New Complaint
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="px-3 py-2 border border-[#CBD5E1] text-[#475569] rounded-md text-xs font-semibold flex items-center gap-1"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      {/* Summary Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white border border-[#DCE3EC] rounded-lg p-3.5">
          <div className="text-[#64748B] font-semibold">My Complaints</div>
          <div className="text-2xl font-extrabold text-[#17365D]">{complaints.length}</div>
        </div>
        <div className="bg-white border border-[#FDE68A] rounded-lg p-3.5">
          <div className="text-[#B45309] font-semibold">Pending Verification</div>
          <div className="text-2xl font-extrabold text-[#B45309]">{pendingVerification.length}</div>
        </div>
        <div className="bg-white border border-[#BBF7D0] rounded-lg p-3.5">
          <div className="text-[#15803D] font-semibold">Resolved &amp; Closed</div>
          <div className="text-2xl font-extrabold text-[#15803D]">{resolved.length}</div>
        </div>
        <div className="bg-white border border-[#FECACA] rounded-lg p-3.5">
          <div className="text-[#991B1B] font-semibold">Reopened</div>
          <div className="text-2xl font-extrabold text-[#991B1B]">{reopened.length}</div>
        </div>
      </div>

      {/* Notifications */}
      <div className="bg-white border border-[#DCE3EC] rounded-lg p-4 space-y-2 text-xs">
        <div className="font-bold text-[#17365D] flex items-center gap-1.5">
          <Bell className="h-4 w-4 text-[#0755B8]" />
          <span>My Notifications ({notifications.length})</span>
        </div>
        {notifications.length === 0 ? (
          <div className="text-[#64748B]">No notifications yet.</div>
        ) : (
          <div className="space-y-2">
            {notifications.slice(0, 6).map((n) => (
              <div key={n.id} className="bg-[#F8FAFC] border border-[#DCE3EC] rounded p-2.5 flex justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#17365D]">{n.title}</div>
                  <div className="text-[#475569]">{n.message}</div>
                </div>
                <span className="text-[10px] text-[#64748B] shrink-0">
                  {new Date(n.createdAtUtc).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* My Complaints List with Citizen Verification */}
      <div className="bg-white border border-[#DCE3EC] rounded-lg p-4 space-y-3 text-xs">
        <div className="font-bold text-[#17365D]">My Submitted Complaints &amp; 7-Day SLA Timeline</div>
        {complaints.length === 0 ? (
          <div className="text-[#64748B]">You have not submitted any complaints under this account yet.</div>
        ) : (
          <div className="space-y-3">
            {complaints.map((c) => (
              <div key={c.referenceId} className="bg-[#F8FAFC] border border-[#DCE3EC] rounded-lg p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#0755B8]">{c.referenceId}</span>
                  <div className="flex items-center gap-1.5">
                    {c.priorityLevel && (
                      <span className="px-2 py-0.5 rounded bg-white border border-[#DCE3EC] font-semibold text-[10px]">
                        {c.priorityLevel}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-[#EFF5FD] text-[#0755B8] border border-[#C8DCF7] font-semibold text-[10px]">
                      {c.status}
                    </span>
                  </div>
                </div>
                <div className="font-semibold text-[#17365D]">{c.title}</div>
                <div className="text-[11px] text-[#64748B] flex flex-wrap gap-3">
                  <span>{c.villageLocality}, {c.district}</span>
                  {c.responseDeadlineAt && (
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      7-Day SLA Deadline: {new Date(c.responseDeadlineAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
                {c.governmentResponseText && (
                  <div className="bg-white border border-[#BBF7D0] rounded p-2 text-[11px] text-[#166534]">
                    <strong>Government Response:</strong> {c.governmentResponseText}
                  </div>
                )}
                {c.status === 'AWAITING_CITIZEN_CONFIRMATION' && (
                  <div className="pt-1 space-y-2">
                    <input
                      value={verifyRemarks[c.referenceId] || ''}
                      onChange={(e) => setVerifyRemarks((p) => ({ ...p, [c.referenceId]: e.target.value }))}
                      placeholder="Optional feedback or reason if reopening..."
                      className="w-full bg-white border border-[#CBD5E1] rounded px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleVerifyResolution(c.referenceId, true)}
                        className="px-3 py-1.5 bg-[#15803D] text-white rounded font-semibold flex items-center gap-1"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Confirm Resolved &amp; Close</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyResolution(c.referenceId, false)}
                        className="px-3 py-1.5 bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] rounded font-semibold flex items-center gap-1"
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
