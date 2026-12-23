import React, { useState } from 'react';
import { Shield, Lock, AlertCircle, Terminal } from 'lucide-react';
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
          ? 'Authentication failed (HTTP 401): Invalid, expired, or unrecognized government token.'
          : err?.response?.status === 403
          ? 'Access denied (HTTP 403): Token lacks authorized government role or jurisdiction.'
          : err?.message || 'Unable to reach authentication server.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto py-8 space-y-6">
      <div className="bg-white border border-[#DCE3EC] rounded-lg p-6 md:p-8 shadow-sm space-y-5 border-t-4 border-t-[#0755B8]">
        <div className="flex items-center gap-3 border-b border-[#DCE3EC] pb-4">
          <div className="h-10 w-10 rounded-lg bg-[#0755B8] flex items-center justify-center text-white">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#0755B8]">
              Authorized Personnel Only
            </div>
            <h1 className="text-xl font-extrabold text-[#17365D]">
              Government Officer Sign-In
            </h1>
          </div>
        </div>

        <p className="text-xs text-[#475569] leading-relaxed">
          Sign in with your government-issued OAuth2 / JWT bearer credential. Your role (Ministry Admin, State Risk Analyst, District Reviewer, or Field Inspector) and geographic jurisdiction are determined strictly by the server-side authentication authority.
        </p>

        {error && (
          <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-md p-3 text-xs text-[#991B1B] flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label htmlFor="gov-jwt-input" className="block font-semibold text-[#17365D] mb-1.5">
              Government Bearer Token (JWT)
            </label>
            <textarea
              id="gov-jwt-input"
              required
              rows={3}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste your signed government JWT token..."
              className="w-full bg-[#F8FAFC] border border-[#CBD5E1] rounded-md px-3 py-2.5 font-mono text-[11px] text-[#17365D] focus:outline-none focus:border-[#0755B8]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-[#0755B8] hover:bg-[#064596] text-white rounded-md font-bold transition disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <Shield className="h-4 w-4" />
            <span>{loading ? 'Verifying Server-Side Identity...' : 'Authenticate & Open Assigned Dashboard'}</span>
          </button>
        </form>
      </div>

      {/* Development / RBAC Testing Simulator (Compiled out in Production) */}
      {simulatorAllowed && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-[#92400E]">
              <Terminal className="h-4 w-4 text-[#E99A32]" />
              <span>Development &amp; RBAC Testing Simulator</span>
            </div>
            <span className="text-[10px] font-mono bg-white px-2 py-0.5 rounded border border-[#FDE68A] text-[#92400E]">
              DEV / TEST ONLY
            </span>
          </div>
          <p className="text-[11px] text-[#92400E] leading-relaxed">
            Available only in explicit development/testing environments (<code className="font-mono">import.meta.env.DEV</code> or <code className="font-mono">VITE_ENABLE_ROLE_SIMULATOR=true</code>). Disabled in production builds.
          </p>
          <div className="pt-1">
            <RoleSwitcher />
          </div>
        </div>
      )}
    </div>
  );
};
