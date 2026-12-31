export interface RecentCitizenSubmission {
  referenceId: string;
  trackingToken: string;
  title?: string;
  submittedAt: string;
}

const STORAGE_KEY = 'nirikshan_recent_submissions';

export function getRecentSubmissions(): RecentCitizenSubmission[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRecentSubmission(entry: RecentCitizenSubmission): RecentCitizenSubmission[] {
  try {
    const existing = getRecentSubmissions().filter((x) => x.referenceId !== entry.referenceId);
    const next = [entry, ...existing].slice(0, 20);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('nirikshan_recent_submissions_changed'));
    return next;
  } catch {
    return [entry];
  }
}
