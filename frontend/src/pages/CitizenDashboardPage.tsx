import React, { useEffect, useState } from 'react';
import { Shield, LogOut, Bell, CheckCircle2, RotateCcw, AlertCircle, MessageSquare } from 'lucide-react';
import { apiClient } from '../api/client';
import { SlaTimeline } from '../components/SlaTimeline';
import {
  CitizenFollowupItem,
  fetchCitizenFollowups,
  submitCitizenFollowupReply,
} from '../api/silentAndOffline';
import {
  EscalationTimelineDto,
  disputeAndReopenComplaint,
  fetchCitizenEscalationTimeline,
} from '../api/escalations';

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
  const [complaintFilter, setComplaintFilter] = useState<'ALL' | 'PENDING' | 'RESOLVED' | 'REOPENED'>('ALL');
  const [otpLoading, setOtpLoading] = useState(false);
  const [followupsByRef, setFollowupsByRef] = useState<Record<string, CitizenFollowupItem[]>>({});
  const [replyTextByRef, setReplyTextByRef] = useState<Record<string, string>>({});
  const [replyBusyRef, setReplyBusyRef] = useState<string | null>(null);
  const [escalationByRef, setEscalationByRef] = useState<Record<string, EscalationTimelineDto>>({});
  const [disputeBusyRef, setDisputeBusyRef] = useState<string | null>(null);

  const loadCitizenData = async (tok: string) => {
    try {
      const headers = { 'X-Citizen-Token': tok };
      const [meRes, compRes, notifRes] = await Promise.all([
        apiClient.get<CitizenProfile>('/public/citizen/auth/me', { headers }),
        apiClient.get<CitizenComplaintItem[]>('/public/citizen/auth/me/complaints', { headers }),
        apiClient.get<{ notifications: CitizenNotificationItem[] }>('/public/citizen/auth/me/notifications', { headers }),
      ]);
      setProfile(meRes.data);
      const list = compRes.data || [];
      setComplaints(list);
      setNotifications(notifRes.data?.notifications || []);
      const fMap: Record<string, CitizenFollowupItem[]> = {};
      for (const c of list.slice(0, 12)) {
        if (c.status === 'CLARIFICATION_REQUIRED' || c.status === 'CITIZEN_RESPONSE_PENDING' || c.status === 'UNDER_VERIFICATION') {
          try {
            fMap[c.referenceId] = await fetchCitizenFollowups(c.referenceId, tok, null);
          } catch {
            // ignore
          }
        }
      }
      setFollowupsByRef(fMap);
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
    if (otpLoading) return;
    setAuthError(null);
    setAuthMsg(null);
    setOtpLoading(true);
    try {
      const res = await apiClient.post('/public/citizen/auth/otp/request', { mobileNumber: mobile.trim() });
      setOtpRequested(true);
      const preview = res.data.devOtpPreview || null;
      setDevOtpPreview(preview);
      if (preview) {
        setOtp(String(preview));
      }
      setAuthMsg(
        preview
          ? res.data.message
          : `${res.data.message || 'OTP generated.'} (Note: No SMS gateway is connected on this server; start backend with local-demo + mock-jwt-enabled=true for preview OTP.)`
      );
    } catch (err: any) {
      if (!err?.response) {
        setAuthError('Backend service (port 8080) is unreachable. Start Spring Boot backend and retry.');
      } else {
        const status = err.response.status;
        const msg = err?.response?.data?.message || err?.response?.data?.detail;
        setAuthError(
          msg ||
            (status >= 500
              ? `OTP service error (HTTP ${status}). Verify Spring Boot backend (port 8080) and PostgreSQL are running.`
              : `Failed to request OTP (HTTP ${status}).`)
        );
      }
    } finally {
      setOtpLoading(false);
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
      <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-6 sm:p-8 space-y-6 max-w-lg mx-auto">
        <div className="space-y-2 border-b border-[#D9E2E3] pb-5">
          <img src="/branding/nirikshan-logo.svg" alt="NIRIKSHAN" className="h-7 w-auto" />
          <h1 className="text-2xl font-semibold text-[#102A43] pt-2">Citizen sign in</h1>
          <p className="text-base text-[#334E68]">
            Use your mobile number to view your complaints, updates, and confirm when a problem is resolved.
          </p>
        </div>

        {authError && (
          <div className="bg-[#FEE2E2] border border-[#B91C1C]/30 text-[#B91C1C] rounded-[6px] p-3.5 text-sm flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{authError}</span>
          </div>
        )}
        {authMsg && (
          <div className="bg-[#F7F9F8] border border-[#D9E2E3] text-[#102A43] rounded-[6px] p-3.5 text-sm space-y-1">
            <div>{authMsg}</div>
            {devOtpPreview && (
              <div className="font-mono font-semibold text-[#0F6E6A]">
                Local test OTP: {devOtpPreview}
              </div>
            )}
          </div>
        )}

        {!otpRequested ? (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-[#102A43] mb-1.5">10-digit mobile number</label>
              <input
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="e.g., 9876543210"
                className="w-full civic-input px-3 py-2.5"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#102A43] mb-1.5">Your name (optional)</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Enter your name"
                className="w-full civic-input px-3 py-2.5"
              />
            </div>
            <button
              type="submit"
              disabled={otpLoading}
              className="w-full py-3 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] disabled:opacity-60 text-white text-base font-semibold transition-colors"
            >
              {otpLoading ? 'Sending OTP...' : 'Send OTP'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-[#102A43] mb-1.5">Enter 6-digit OTP</label>
              <input
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="6-digit code"
                className="w-full civic-input px-3 py-2.5 font-mono"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 py-3 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-base font-semibold transition-colors"
              >
                Verify and sign in
              </button>
              <button
                type="button"
                onClick={() => setOtpRequested(false)}
                className="px-4 py-3 border border-[#D9E2E3] rounded-[6px] text-base font-medium text-[#102A43] hover:bg-[#F7F9F8]"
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

  const pendingVerification = complaints.filter((c) =>
    ['AWAITING_CITIZEN_CONFIRMATION', 'UNDER_REVIEW', 'FIELD_VERIFICATION_IN_PROGRESS', 'UNDER_VERIFICATION'].includes(c.status)
  );
  const awaitingConfirm = complaints.filter((c) => c.status === 'AWAITING_CITIZEN_CONFIRMATION');
  const resolved = complaints.filter((c) => c.status === 'CLOSED' || c.status === 'RESOLVED');
  const reopened = complaints.filter((c) => c.status === 'REOPENED' || c.status === 'DISPUTED' || c.status === 'HUMAN_INTERVENTION_REQUIRED');
  const visibleComplaints =
    complaintFilter === 'PENDING'
      ? pendingVerification
      : complaintFilter === 'RESOLVED'
      ? resolved
      : complaintFilter === 'REOPENED'
      ? reopened
      : complaints;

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

      {/* Visible action/error feedback while logged in */}
      {authError && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg px-4 py-2.5 text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{authError}</span>
          </span>
          <button type="button" onClick={() => setAuthError(null)} className="underline text-[11px] font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {/* Prominent Banner: Awaiting Citizen Response from Ministry / District Authority */}
      {awaitingConfirm.length > 0 && (
        <div className="bg-[#FFFBEB] border-2 border-[#F59E0B] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#92400E] shadow-sm">
          <div>
            <div className="font-bold text-sm text-[#78350F]">
              Awaiting Your Response — {awaitingConfirm.length} Grievance{awaitingConfirm.length === 1 ? '' : 's'} Approved by Ministry / District Authority
            </div>
            <div className="mt-0.5">
              Please confirm whether the issue is resolved to close it, or click <strong>Not Resolved (Reopen)</strong>.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setComplaintFilter('PENDING')}
            className="px-3.5 py-2 rounded-md bg-[#B45309] hover:bg-[#92400E] text-white font-bold shrink-0"
          >
            Review &amp; Respond ({awaitingConfirm.length})
          </button>
        </div>
      )}

      {/* Clickable Summary Filter Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <button
          type="button"
          onClick={() => setComplaintFilter('ALL')}
          className={`text-left rounded-lg p-3.5 border transition ${
            complaintFilter === 'ALL'
              ? 'bg-[#EFF5FD] border-[#0755B8] ring-2 ring-[#0755B8]/20'
              : 'bg-white border-[#DCE3EC] hover:border-[#0755B8]'
          }`}
        >
          <div className="text-[#64748B] font-semibold">My Complaints</div>
          <div className="text-2xl font-extrabold text-[#17365D]">{complaints.length}</div>
        </button>
        <button
          type="button"
          onClick={() => setComplaintFilter('PENDING')}
          className={`text-left rounded-lg p-3.5 border transition ${
            complaintFilter === 'PENDING'
              ? 'bg-[#FFFBEB] border-[#B45309] ring-2 ring-[#B45309]/20'
              : 'bg-white border-[#FDE68A] hover:border-[#B45309]'
          }`}
        >
          <div className="text-[#B45309] font-semibold">Pending Verification</div>
          <div className="text-2xl font-extrabold text-[#B45309]">{pendingVerification.length}</div>
          {awaitingConfirm.length > 0 && (
            <div className="text-[10px] font-bold text-[#92400E] mt-0.5">
              {awaitingConfirm.length} ready for your confirmation
            </div>
          )}
        </button>
        <button
          type="button"
          onClick={() => setComplaintFilter('RESOLVED')}
          className={`text-left rounded-lg p-3.5 border transition ${
            complaintFilter === 'RESOLVED'
              ? 'bg-[#F0FDF4] border-[#15803D] ring-2 ring-[#15803D]/20'
              : 'bg-white border-[#BBF7D0] hover:border-[#15803D]'
          }`}
        >
          <div className="text-[#15803D] font-semibold">Resolved &amp; Closed</div>
          <div className="text-2xl font-extrabold text-[#15803D]">{resolved.length}</div>
        </button>
        <button
          type="button"
          onClick={() => setComplaintFilter('REOPENED')}
          className={`text-left rounded-lg p-3.5 border transition ${
            complaintFilter === 'REOPENED'
              ? 'bg-[#FEF2F2] border-[#991B1B] ring-2 ring-[#991B1B]/20'
              : 'bg-white border-[#FECACA] hover:border-[#991B1B]'
          }`}
        >
          <div className="text-[#991B1B] font-semibold">Reopened</div>
          <div className="text-2xl font-extrabold text-[#991B1B]">{reopened.length}</div>
        </button>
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-[#17365D]">
            {complaintFilter === 'PENDING'
              ? `Pending Verification (${visibleComplaints.length})`
              : complaintFilter === 'RESOLVED'
              ? `Resolved & Closed (${visibleComplaints.length})`
              : complaintFilter === 'REOPENED'
              ? `Reopened (${visibleComplaints.length})`
              : `My Submitted Complaints (${visibleComplaints.length})`}
          </div>
          {token && (
            <button
              type="button"
              onClick={() => void loadCitizenData(token)}
              className="px-2.5 py-1 rounded border border-[#DCE3EC] bg-[#F8FAFC] text-[11px] font-semibold text-[#17365D] hover:bg-[#EFF5FD]"
            >
              Refresh
            </button>
          )}
        </div>
        {visibleComplaints.length === 0 ? (
          <div className="text-[#64748B]">
            {complaints.length === 0
              ? 'You have not submitted any complaints under this account yet.'
              : 'No complaints match this tab.'}
          </div>
        ) : (
          <div className="space-y-3">
            {visibleComplaints.map((c) => (
              <div key={c.referenceId} className="bg-[#F8FAFC] border border-[#DCE3EC] rounded-lg p-3.5 space-y-2">
                {c.status === 'AWAITING_CITIZEN_CONFIRMATION' && (
                  <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded px-2.5 py-1.5 text-[11px] font-bold text-[#92400E]">
                    Government Approved Resolution — Please confirm if resolved or reopen below.
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#0755B8]">{c.referenceId}</span>
                  <div className="flex items-center gap-1.5">
                    {c.priorityLevel && (
                      <span className="px-2 py-0.5 rounded bg-white border border-[#DCE3EC] font-semibold text-[10px]">
                        {c.priorityLevel}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded border font-semibold text-[10px] ${
                      c.status === 'HUMAN_INTERVENTION_REQUIRED'
                        ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                        : 'bg-[#EFF5FD] text-[#0755B8] border-[#C8DCF7]'
                    }`}>
                      {c.status === 'AWAITING_CITIZEN_CONFIRMATION'
                        ? 'Awaiting Citizen Response'
                        : c.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>
                <div className="font-semibold text-[#17365D]">{c.title}</div>
                <div className="text-[11px] text-[#64748B]">
                  {c.villageLocality}, {c.district}
                </div>
                <SlaTimeline
                  status={c.status}
                  createdAt={c.createdAt}
                  deadlineAt={c.responseDeadlineAt}
                  escalationLevel={escalationByRef[c.referenceId]?.escalationLevel || 0}
                />
                {c.governmentResponseText && (
                  <div className="bg-white border border-[#BBF7D0] rounded p-2 text-[11px] text-[#166534]">
                    <strong>Government Response:</strong> {c.governmentResponseText}
                  </div>
                )}
                {(followupsByRef[c.referenceId] || []).map((f) => (
                  <div key={f.id} className="bg-white border border-[#FDE68A] rounded p-2.5 space-y-2 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-semibold text-[#B45309] flex items-center gap-1">
                        <MessageSquare className="h-3.5 w-3.5" />
                        Officer Follow-Up Request ({f.responseStatus})
                      </span>
                      <span className="text-[10px] text-[#64748B]">
                        Deadline: {new Date(f.responseDeadlineAt).toLocaleString()}
                        {f.reminderCount > 0 ? ` • Reminders sent: ${f.reminderCount}` : ''}
                      </span>
                    </div>
                    <div className="text-[#17365D]">{f.reason}</div>
                    {f.citizenResponseText ? (
                      <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded p-2 text-[#166534]">
                        <strong>Your Reply:</strong> {f.citizenResponseText}
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          value={replyTextByRef[c.referenceId] || ''}
                          onChange={(e) => setReplyTextByRef((p) => ({ ...p, [c.referenceId]: e.target.value }))}
                          placeholder="Enter your reply to the officer..."
                          className="flex-1 bg-[#FAF8F5] border border-[#CBD5E1] rounded px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={replyBusyRef === c.referenceId || !(replyTextByRef[c.referenceId] || '').trim()}
                          onClick={async () => {
                            if (!token) return;
                            setReplyBusyRef(c.referenceId);
                            try {
                              await submitCitizenFollowupReply(c.referenceId, replyTextByRef[c.referenceId].trim(), token, null);
                              setReplyTextByRef((p) => ({ ...p, [c.referenceId]: '' }));
                              await loadCitizenData(token);
                            } finally {
                              setReplyBusyRef(null);
                            }
                          }}
                          className="px-3 py-1.5 bg-[#0F6E6A] text-white rounded font-semibold disabled:opacity-50"
                        >
                          {replyBusyRef === c.referenceId ? 'Sending...' : 'Send Reply'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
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
                      <button
                        type="button"
                        disabled={disputeBusyRef === c.referenceId}
                        onClick={async () => {
                          if (!token) return;
                          setDisputeBusyRef(c.referenceId);
                          setAuthError(null);
                          try {
                            const reason = (verifyRemarks[c.referenceId] || '').trim() || 'Citizen disputed resolution; issue persists.';
                            const stableKey = `ui-disp-${c.referenceId}-${Array.from(reason).reduce((a, ch) => ((a * 31 + ch.charCodeAt(0)) | 0), 7).toString(16)}`;
                            const tl = await disputeAndReopenComplaint(c.referenceId, reason, token, null, stableKey);
                            setEscalationByRef((p) => ({ ...p, [c.referenceId]: tl }));
                            await loadCitizenData(token);
                          } catch (err: any) {
                            setAuthError(err?.response?.data?.message || 'Unable to submit dispute. Please retry.');
                          } finally {
                            setDisputeBusyRef(null);
                          }
                        }}
                        className="px-3 py-1.5 bg-[#102A43] text-white rounded font-semibold disabled:opacity-50"
                      >
                        {disputeBusyRef === c.referenceId ? 'Reopening...' : 'Dispute & Escalate'}
                      </button>
                    </div>
                  </div>
                )}
                {c.status === 'CLOSED' && (
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <input
                      value={verifyRemarks[c.referenceId] || ''}
                      onChange={(e) => setVerifyRemarks((p) => ({ ...p, [c.referenceId]: e.target.value }))}
                      placeholder="Reason to dispute closed resolution..."
                      className="flex-1 bg-white border border-[#CBD5E1] rounded px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={disputeBusyRef === c.referenceId}
                      onClick={async () => {
                        if (!token) return;
                        setDisputeBusyRef(c.referenceId);
                        setAuthError(null);
                        try {
                          const reason = (verifyRemarks[c.referenceId] || '').trim() || 'Citizen disputed closed resolution.';
                          const stableKey = `ui-disp-${c.referenceId}-${Array.from(reason).reduce((a, ch) => ((a * 31 + ch.charCodeAt(0)) | 0), 7).toString(16)}`;
                          const tl = await disputeAndReopenComplaint(c.referenceId, reason, token, null, stableKey);
                          setEscalationByRef((p) => ({ ...p, [c.referenceId]: tl }));
                          await loadCitizenData(token);
                        } catch (err: any) {
                          setAuthError(err?.response?.data?.message || 'Unable to dispute closed complaint.');
                        } finally {
                          setDisputeBusyRef(null);
                        }
                      }}
                      className="px-3 py-1.5 bg-[#102A43] text-white rounded font-semibold disabled:opacity-50"
                    >
                      {disputeBusyRef === c.referenceId ? 'Reopening...' : 'Dispute & Reopen Same ID'}
                    </button>
                  </div>
                )}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!token) return;
                      if (escalationByRef[c.referenceId]) {
                        setEscalationByRef((p) => {
                          const next = { ...p };
                          delete next[c.referenceId];
                          return next;
                        });
                        return;
                      }
                      try {
                        const tl = await fetchCitizenEscalationTimeline(c.referenceId, token, null);
                        setEscalationByRef((p) => ({ ...p, [c.referenceId]: tl }));
                      } catch {
                        // ignore
                      }
                    }}
                    className="text-[11px] text-[#0F6E6A] underline font-medium"
                  >
                    {escalationByRef[c.referenceId] ? 'Hide Escalation Timeline' : 'View Escalation & Deadline Timeline'}
                  </button>
                  {escalationByRef[c.referenceId] && (
                    <div className="mt-2 bg-white border border-[#D9E2E3] rounded p-2.5 space-y-1.5 text-[11px]">
                      <div className="font-semibold text-[#102A43]">
                        ID: {escalationByRef[c.referenceId].referenceId} • Created: {new Date(escalationByRef[c.referenceId].createdAt).toLocaleString()}
                      </div>
                      <div className="font-semibold text-[#102A43]">
                        Tier: {escalationByRef[c.referenceId].currentEscalationTier} • Status: {escalationByRef[c.referenceId].status}
                        {escalationByRef[c.referenceId].currentOwnerRef ? ` • Owner: ${escalationByRef[c.referenceId].currentOwnerRef}` : ''}
                        {escalationByRef[c.referenceId].humanInterventionRequired ? ' • HUMAN INTERVENTION REQUIRED' : ''}
                      </div>
                      {escalationByRef[c.referenceId].events.length === 0 ? (
                        <div className="text-[#64748B]">No escalations recorded yet (Duty Officer tier).</div>
                      ) : (
                        escalationByRef[c.referenceId].events.map((ev) => (
                          <div key={ev.id} className="border-t border-[#E8EEEF] pt-1 text-[#334E68] space-y-0.5">
                            <div>
                              <strong>{ev.previousLevel} → {ev.newLevel}</strong> ({ev.triggerType}) • {ev.triggerReason}
                            </div>
                            <div className="text-[10px] text-[#64748B]">
                              Owner: {ev.previousOwner || 'Initial'} → {ev.newOwner}
                              {ev.previousDeadline && ` • Prev Deadline: ${new Date(ev.previousDeadline).toLocaleString()}`}
                              {ev.newDeadline && ` • Next Deadline: ${new Date(ev.newDeadline).toLocaleString()}`}
                              {` • Notification: ${ev.notificationStatus}`}
                              {ev.humanReviewStatus && ev.humanReviewStatus !== 'NOT_REQUIRED' ? ` • Review: ${ev.humanReviewStatus}` : ''}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
