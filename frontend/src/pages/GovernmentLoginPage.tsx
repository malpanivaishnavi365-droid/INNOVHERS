import React, { useState } from 'react';
import { AlertCircle, Terminal } from 'lucide-react';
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
    <div className="max-w-lg mx-auto py-10 px-4 space-y-6">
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

        {simulatorAllowed && (
          <div className="pt-4 border-t border-[#D9E2E3] space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-[#334E68]">
              <Terminal className="h-4 w-4 text-[#159D98]" />
              <span>Local test role switcher (dev only)</span>
            </div>
            <RoleSwitcher />
          </div>
        )}
      </div>
    </div>
  );
};
