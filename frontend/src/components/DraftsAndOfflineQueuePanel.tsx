import React from 'react';
import { Wifi, WifiOff, RefreshCw, Trash2, FileText, Clock, CheckCircle2, AlertCircle } from 'lucide-react';
import { LocalDraftRecord, PendingSubmissionRecord } from '../utils/offlineQueue';
import { CitizenDraftDto } from '../api/silentAndOffline';

interface Props {
  isOnline: boolean;
  localDrafts: LocalDraftRecord[];
  serverDrafts: CitizenDraftDto[];
  pendingSubmissions: PendingSubmissionRecord[];
  retryingId: string | null;
  onResumeLocalDraft: (draft: LocalDraftRecord) => void;
  onDeleteLocalDraft: (id: string) => void;
  onResumeServerDraft: (draft: CitizenDraftDto) => void;
  onDeleteServerDraft: (id: string) => void;
  onRetryPending: (record: PendingSubmissionRecord) => void;
  onRemovePending: (id: string) => void;
}

export const DraftsAndOfflineQueuePanel: React.FC<Props> = ({
  isOnline,
  localDrafts,
  serverDrafts,
  pendingSubmissions,
  retryingId,
  onResumeLocalDraft,
  onDeleteLocalDraft,
  onResumeServerDraft,
  onDeleteServerDraft,
  onRetryPending,
  onRemovePending,
}) => {
  const hasAnything = localDrafts.length > 0 || serverDrafts.length > 0 || pendingSubmissions.length > 0;

  return (
    <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[#159D98]" />
          <h3 className="text-sm font-semibold text-[#102A43]">
            My Drafts &amp; Offline Submissions
          </h3>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium border ${
            isOnline
              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
              : 'bg-[#FEF3C7] border-[#FDE68A] text-[#B45309]'
          }`}
        >
          {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          <span>{isOnline ? 'Online — auto-sync ready' : 'Offline — drafts & queue saved locally'}</span>
        </span>
      </div>

      {!hasAnything ? (
        <p className="text-xs text-[#486581]">
          Unfinished reports auto-save locally in your browser (and to your citizen account when signed in).
          If connectivity drops during submission, your complaint stays pending and retries automatically with the same submission ID.
        </p>
      ) : null}

      {pendingSubmissions.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#102A43]">
            Pending &amp; Recent Offline Submissions ({pendingSubmissions.length})
          </div>
          <div className="divide-y divide-[#E8EEEF] border border-[#D9E2E3] rounded-[6px]">
            {pendingSubmissions.map((item) => (
              <div key={item.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#102A43]">{item.payload.title || 'Untitled report'}</span>
                    {item.status === 'SUBMITTED' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#DCFCE7] text-[#15803D] font-medium">
                        <CheckCircle2 className="h-3 w-3" /> Submitted ({item.referenceId})
                      </span>
                    ) : item.status === 'SUBMISSION_FAILED' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEE2E2] text-[#B91C1C] font-medium">
                        <AlertCircle className="h-3 w-3" /> Submission Failed (retry {item.retryCount})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEF3C7] text-[#B45309] font-medium">
                        <Clock className="h-3 w-3" />
                        {item.status === 'RETRYING' ? 'Retrying...' : 'Pending — Waiting for Connection'}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#486581] font-mono">
                    Submission ID: {item.clientSubmissionId}
                    {item.attachmentMeta ? ` • Attachment: ${item.attachmentMeta.name}` : ''}
                  </div>
                  {item.lastError && item.status !== 'SUBMITTED' && (
                    <div className="text-[11px] text-[#B91C1C]">{item.lastError}</div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.status !== 'SUBMITTED' && (
                    <button
                      type="button"
                      disabled={retryingId === item.id}
                      onClick={() => onRetryPending(item)}
                      className="px-2.5 py-1.5 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white font-medium inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${retryingId === item.id ? 'animate-spin' : ''}`} />
                      <span>Retry</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemovePending(item.id)}
                    className="px-2 py-1.5 rounded-[6px] border border-[#D9E2E3] text-[#486581] hover:bg-[#F7F9F8]"
                    title="Dismiss item"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(serverDrafts.length > 0 || localDrafts.length > 0) && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#102A43]">
            Saved Unfinished Drafts ({serverDrafts.length + localDrafts.length})
          </div>
          <div className="divide-y divide-[#E8EEEF] border border-[#D9E2E3] rounded-[6px]">
            {serverDrafts.map((d) => (
              <div key={`srv-${d.id}`} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold text-[#102A43]">
                    {d.title || 'Untitled citizen draft'}{' '}
                    <span className="text-[10px] font-normal px-1.5 py-0.5 rounded bg-[#E8EEEF] text-[#102A43]">
                      Account Draft • {d.draftStatus}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#486581]">
                    {[d.villageLocality, d.district, d.state].filter(Boolean).join(', ') || 'Location pending'} • Saved{' '}
                    {new Date(d.lastSavedAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onResumeServerDraft(d)}
                    className="px-2.5 py-1.5 rounded-[6px] bg-[#102A43] text-white font-medium"
                  >
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteServerDraft(d.id)}
                    className="px-2 py-1.5 rounded-[6px] border border-[#D9E2E3] text-[#486581] hover:bg-[#F7F9F8]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {localDrafts.map((d) => (
              <div key={`loc-${d.id}`} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold text-[#102A43]">
                    {d.title || 'Untitled browser draft'}{' '}
                    <span className="text-[10px] font-normal px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#B45309]">
                      Browser IndexedDB • {d.draftStatus}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#486581]">
                    {[d.villageLocality, d.district, d.state].filter(Boolean).join(', ') || 'Location pending'} • Saved{' '}
                    {new Date(d.lastSavedAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onResumeLocalDraft(d)}
                    className="px-2.5 py-1.5 rounded-[6px] bg-[#102A43] text-white font-medium"
                  >
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteLocalDraft(d.id)}
                    className="px-2 py-1.5 rounded-[6px] border border-[#D9E2E3] text-[#486581] hover:bg-[#F7F9F8]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
