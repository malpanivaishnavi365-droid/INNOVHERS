import React, { useState } from 'react';
import { AlertCircle, Terminal, Lock } from 'lucide-react';
import { authenticateGovernmentToken, isRoleSimulatorEnabled } from '../api/client';
import { RoleSwitcher } from '../components/RoleSwitcher';

interface GovernmentLoginPageProps {
  onSuccessLogin: () => void;
}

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

  return (
    <div className="max-w-lg mx-auto py-10 px-4 animate-fade-up">
      <div className="civic-panel-3d overflow-hidden">
        <div className="relative overflow-hidden bg-gradient-to-br from-[#0B1729] via-[#102A43] to-[#0F4D5A] text-white p-6 sm:p-8 space-y-3">
          <div className="absolute inset-0 civic-grid-bg opacity-35 pointer-events-none" aria-hidden="true" />
          <div className="relative flex items-center justify-between gap-2">
            <img src="/branding/nirikshan-logo-white.svg" alt="NIRIKSHAN" className="h-7 w-auto" />
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20 text-[10px] font-bold uppercase tracking-wider text-[#5EEAD4]">
              <Lock className="h-3 w-3" />
              JWT Authorized
            </span>
          </div>
          <div className="relative space-y-1.5 pt-2">
            <h1 className="text-2xl font-extrabold text-white tracking-tight">
              Officer sign in
            </h1>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              Sign in with your government-issued token. Your role and district access are set by the server.
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-5">
          {error && (
            <div className="bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl p-3.5 text-sm text-[#991B1B] flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="gov-jwt-input" className="block text-sm font-semibold text-[#0B1729] mb-1.5">
                Officer bearer token (JWT)
              </label>
              <textarea
                id="gov-jwt-input"
                required
                rows={4}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your signed officer JWT token..."
                className="w-full civic-input bg-[#F3F6FA] focus:bg-white rounded-xl px-3.5 py-2.5 font-mono text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 text-base font-semibold civic-btn-futuristic disabled:opacity-50"
            >
              {loading ? 'Checking your credentials...' : 'Sign in to officer portal'}
            </button>
          </form>

          {simulatorAllowed && (
            <div className="pt-5 border-t border-[#E6EDF5] space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#486581]">
                <Terminal className="h-4 w-4 text-[#0F8B83]" />
                <span>Local test role switcher (dev only)</span>
              </div>
              <RoleSwitcher />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
