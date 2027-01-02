import React, { useState } from 'react';
import { Shield, PhoneCall, KeyRound, AlertCircle } from 'lucide-react';
import { apiClient } from '../api/client';

const CITIZEN_TOKEN_KEY = 'nirikshan_citizen_token';

interface CitizenLoginPageProps {
  onSuccess: () => void;
}

export const CitizenLoginPage: React.FC<CitizenLoginPageProps> = ({ onSuccess }) => {
  const [mobile, setMobile] = useState('9876543210');
  const [displayName, setDisplayName] = useState('');
  const [otp, setOtp] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthMsg(null);
    setLoading(true);
    try {
      const res = await apiClient.post('/public/citizen/auth/otp/request', {
        mobileNumber: mobile.trim(),
      });
      setOtpRequested(true);
      setDevOtpPreview(res.data.devOtpPreview || null);
      if (res.data.devOtpPreview) {
        setOtp(String(res.data.devOtpPreview));
      }
      setAuthMsg(res.data.message || 'OTP generated for citizen sign in.');
    } catch (err: any) {
      if (!err?.response) {
        setAuthError('Backend service (port 8080) is unreachable. Start backend and retry.');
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
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      const res = await apiClient.post('/public/citizen/auth/otp/verify', {
        mobileNumber: mobile.trim(),
        otp: otp.trim(),
        displayName: displayName.trim() || undefined,
      });
      sessionStorage.setItem(CITIZEN_TOKEN_KEY, res.data.sessionToken);
      window.dispatchEvent(new Event('nirikshan_citizen_auth_changed'));
      onSuccess();
    } catch (err: any) {
      setAuthError(err?.response?.data?.message || 'OTP verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto my-8 bg-white border border-[#D9E2E3] rounded-[12px] p-6 shadow-sm space-y-5 text-[#102A43]">
      <div className="flex items-center gap-3 border-b border-[#E8EEEF] pb-4">
        <div className="h-10 w-10 rounded-[8px] bg-[#0F6E6A]/10 flex items-center justify-center">
          <Shield className="h-5 w-5 text-[#0F6E6A]" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-[#102A43]">Citizen Portal Sign In</h2>
          <p className="text-xs text-[#486581]">
            Verify your mobile number via Prototype OTP to enter NIRIKSHAN Citizen Portal.
          </p>
        </div>
      </div>

      {authError && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] rounded-[6px] px-3 py-2 text-xs flex items-start gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{authError}</span>
        </div>
      )}

      {authMsg && (
        <div className="bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] rounded-[6px] px-3 py-2 text-xs">
          {authMsg}
        </div>
      )}

      {!otpRequested ? (
        <form onSubmit={handleRequestOtp} className="space-y-4 text-sm">
          <div>
            <label className="block font-medium text-[#334E68] mb-1 text-xs">
              Mobile Number (Prototype / Demo)
            </label>
            <div className="relative">
              <PhoneCall className="h-4 w-4 text-[#486581] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full civic-input pl-9 pr-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-[#334E68] mb-1 text-xs">
              Your Name (Optional)
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g., Citizen Name"
              className="w-full civic-input px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading || mobile.trim().length < 10}
            className="w-full py-2.5 px-4 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-semibold disabled:opacity-50"
          >
            {loading ? 'Sending OTP...' : 'Request Prototype OTP'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-4 text-sm">
          {devOtpPreview && (
            <div className="bg-[#EFF5FD] border border-[#BFDBFE] rounded-[6px] px-3 py-2.5 text-xs text-[#0755B8]">
              <strong>Prototype OTP Preview:</strong>{' '}
              <span className="font-mono font-bold text-sm">{devOtpPreview}</span>
            </div>
          )}

          <div>
            <label className="block font-medium text-[#334E68] mb-1 text-xs">
              Enter 6-Digit OTP for {mobile}
            </label>
            <div className="relative">
              <KeyRound className="h-4 w-4 text-[#486581] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="Enter OTP"
                className="w-full civic-input pl-9 pr-3 py-2 text-sm font-mono tracking-widest"
              />
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading || otp.trim().length < 4}
              className="flex-1 py-2.5 px-4 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-semibold disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Verify OTP & Enter Portal'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOtpRequested(false);
                setDevOtpPreview(null);
                setOtp('');
                setAuthMsg(null);
              }}
              className="px-3 py-2.5 rounded-[6px] border border-[#D9E2E3] text-xs font-medium text-[#334E68]"
            >
              Change Number
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
