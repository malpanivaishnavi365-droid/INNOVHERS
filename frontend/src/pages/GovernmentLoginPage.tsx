import React, { useState } from 'react';
import { AlertCircle, KeyRound, ShieldCheck, ArrowRight } from 'lucide-react';
import { authenticateGovernmentToken, isRoleSimulatorEnabled, setActiveUser } from '../api/client';
import { PRESET_USERS, UserProfile } from '../types/auth';

interface GovernmentLoginPageProps {
  onSuccessLogin: () => void;
}

const PROTOTYPE_ACCOUNTS: UserProfile[] = [
  PRESET_USERS.admin_nationwide,
  PRESET_USERS.reviewer_nanded,
  PRESET_USERS.analyst_up,
  PRESET_USERS.inspector_water_nanded,
  PRESET_USERS.inspector_roads_nanded,
  PRESET_USERS.inspector_water_sbn,
];

export const GovernmentLoginPage: React.FC<GovernmentLoginPageProps> = ({
  onSuccessLogin,
}) => {
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const simulatorAllowed = isRoleSimulatorEnabled();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await authenticateGovernmentToken(token);
      onSuccessLogin();
    } catch (err: any) {
      const msg =
        err?.response?.status === 401
          ? 'Sign in failed (401): Invalid, expired, or unrecognized officer token.'
          : err?.response?.status === 403
          ? 'Access denied (403): Token does not have an authorized officer role or jurisdiction.'
          : err?.message || 'Unable to reach the authentication server.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handlePrototypeLogin = (profile: UserProfile) => {
    setError(null);
    setActiveUser(profile);
    onSuccessLogin();
  };

  return (
    <div className={`${simulatorAllowed ? 'max-w-5xl' : 'max-w-lg'} mx-auto py-10 px-4`}>
      <div className={`grid grid-cols-1 ${simulatorAllowed ? 'lg:grid-cols-2' : ''} gap-6 items-start`}>
        {/* Left: Standard Government JWT Sign In */}
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-6 sm:p-8 space-y-6">
          <div className="space-y-2 border-b border-[#D9E2E3] pb-5">
            <img src="/branding/nirikshan-logo.svg" alt="NIRIKSHAN" className="h-7 w-auto" />
            <h1 className="text-2xl font-semibold text-[#102A43] pt-2">
              Officer sign in
            </h1>
            <p className="text-base text-[#334E68]">
              Sign in with your government-issued token. Your role and district access are set by the server.
            </p>
          </div>

          {error && (
            <div className="bg-[#FEE2E2] border border-[#B91C1C]/30 rounded-[6px] p-3.5 text-sm text-[#B91C1C] flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="gov-jwt-input" className="block text-sm font-medium text-[#102A43] mb-1.5">
                Officer bearer token (JWT)
              </label>
              <textarea
                id="gov-jwt-input"
                required
                rows={3}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your signed officer JWT token..."
                className="w-full civic-input px-3 py-2.5 font-mono text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-base font-semibold transition-colors disabled:opacity-50"
            >
              {loading ? 'Checking your credentials...' : 'Sign in to officer portal'}
            </button>
          </form>
        </div>

        {/* Right: Side-by-Side Prototype Login Credentials (Dev / Demo Only) */}
        {simulatorAllowed && (
          <div className="bg-[#F7F9F8] border border-[#D9E2E3] rounded-[10px] p-6 sm:p-7 space-y-4">
            <div className="border-b border-[#D9E2E3] pb-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0F6E6A]">
                <KeyRound className="h-4 w-4" />
                <span>Prototype Login Credentials</span>
              </div>
              <h2 className="text-lg font-semibold text-[#102A43]">
                Quick demo role access
              </h2>
              <p className="text-xs text-[#486581]">
                Click any prototype account below to sign in immediately, or copy its token into the form on the left. Available in dev/demo mode only.
              </p>
            </div>

            <div className="space-y-2.5">
              {PROTOTYPE_ACCOUNTS.map((acct) => (
                <div
                  key={acct.id}
                  className="bg-white border border-[#D9E2E3] rounded-[8px] p-3.5 flex items-center justify-between gap-3 hover:border-[#0F6E6A] transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-semibold text-[#102A43] truncate">
                      {acct.name}
                    </div>
                    <div className="text-xs text-[#486581] flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#0F6E6A] shrink-0" />
                      <span className="truncate">{acct.badge}</span>
                    </div>
                    <div className="text-[11px] font-mono text-[#627D98] truncate">
                      Token: {acct.token}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handlePrototypeLogin(acct)}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-[6px] bg-[#102A43] hover:bg-[#0F6E6A] text-white text-xs font-semibold transition-colors"
                  >
                    <span>Login</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="text-[11px] text-[#486581] bg-white border border-[#D9E2E3] rounded-[6px] p-3">
              <strong>Citizen OTP Login:</strong> Open{' '}
              <a href="/citizen/login" className="font-semibold text-[#0F6E6A] underline">
                /citizen/login
              </a>{' '}
              to test citizen sign-in with the dev OTP preview shown on screen.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
