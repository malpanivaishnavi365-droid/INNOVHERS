import React, { useEffect, useMemo, useState } from 'react';
import { fetchAnalyticsSummary, fetchDistrictAnalytics } from '../api/analytics';
import { fetchDepartmentLeaderboard, DepartmentLeaderboardEntry } from '../api/agentic';
import { fetchReviewerRequests, PublicRequestItem } from '../api/citizen';
import { fetchHotspots, HotspotAnalysisSummary } from '../api/hotspots';
import { fetchProjects } from '../api/projects';
import { AnalyticsSummaryDto, DistrictAnalyticsDto, ProjectSummaryDto } from '../types/project';
import { RecurringHotspotsSection } from '../components/RecurringHotspotsSection';

interface JanSanketPageProps {
  onOpenMap?: () => void;
  onSelectProject?: (id: string) => void;
}

export const JanSanketPage: React.FC<JanSanketPageProps> = ({ onOpenMap, onSelectProject }) => {
  const [summary, setSummary] = useState<AnalyticsSummaryDto | null>(null);
  const [districts, setDistricts] = useState<DistrictAnalyticsDto[]>([]);
  const [leaderboard, setLeaderboard] = useState<DepartmentLeaderboardEntry[]>([]);
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [complaints, setComplaints] = useState<PublicRequestItem[]>([]);
  const [hotspotSummary, setHotspotSummary] = useState<HotspotAnalysisSummary | null>(null);
  const [selectedDistrict, setSelectedDistrict] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.allSettled([
      fetchAnalyticsSummary(),
      fetchDistrictAnalytics(),
      fetchDepartmentLeaderboard(),
      fetchProjects({ size: 50 }),
      fetchReviewerRequests(),
      fetchHotspots(),
    ])
      .then(([sumRes, distRes, lbRes, projRes, reqRes, hsRes]) => {
        if (!active) return;
        if (sumRes.status === 'fulfilled') setSummary(sumRes.value);
        if (distRes.status === 'fulfilled') setDistricts(distRes.value || []);
        if (lbRes.status === 'fulfilled') setLeaderboard(lbRes.value || []);
        if (projRes.status === 'fulfilled') setProjects(projRes.value.content || []);
        if (reqRes.status === 'fulfilled') setComplaints(reqRes.value.content || []);
        if (hsRes.status === 'fulfilled') setHotspotSummary(hsRes.value || null);
        if (
          sumRes.status === 'rejected' &&
          distRes.status === 'rejected' &&
          projRes.status === 'rejected' &&
          reqRes.status === 'rejected'
        ) {
          setError('Unable to load area records right now.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const districtNames = useMemo(
    () =>
      Array.from(
        new Set([
          ...districts.map((d) => d.district),
          ...complaints.map((c) => c.district),
        ].filter(Boolean))
      ).sort(),
    [districts, complaints]
  );

  const categoryNames = useMemo(
    () =>
      Array.from(
        new Set([
          ...projects.map((p) => p.workCategory),
          ...complaints.map((c) => c.category),
        ].filter(Boolean))
      ).sort(),
    [projects, complaints]
  );

  const filteredComplaints = useMemo(
    () =>
      complaints.filter(
        (c) =>
          (selectedDistrict === 'ALL' || c.district === selectedDistrict) &&
          (selectedCategory === 'ALL' || c.category === selectedCategory)
      ),
    [complaints, selectedDistrict, selectedCategory]
  );

  const complaintsWithGps = useMemo(
    () => filteredComplaints.filter((c) => c.latitude != null && c.longitude != null).length,
    [filteredComplaints]
  );

  const categoryTrends = useMemo(() => {
    const counts = new Map<string, number>();
    filteredComplaints.forEach((c) => {
      const key = c.category || 'UNCATEGORIZED';
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);
  }, [filteredComplaints]);

  const affectedLocalities = useMemo(() => {
    const counts = new Map<string, { locality: string; district: string; count: number }>();
    filteredComplaints.forEach((c) => {
      const loc = (c.villageLocality || 'Unspecified locality').trim();
      const dist = (c.district || 'Unknown district').trim();
      const key = `${loc.toLowerCase()}|${dist.toLowerCase()}`;
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(key, { locality: loc, district: dist, count: 1 });
      }
    });
    return Array.from(counts.values()).sort((a, b) => b.count - a.count);
  }, [filteredComplaints]);

  const filteredDistricts = useMemo(
    () => (selectedDistrict === 'ALL' ? districts : districts.filter((d) => d.district === selectedDistrict)),
    [districts, selectedDistrict]
  );

  const filteredProjects = useMemo(
    () =>
      projects.filter(
        (p) =>
          (selectedDistrict === 'ALL' || p.district === selectedDistrict) &&
          (selectedCategory === 'ALL' || p.workCategory === selectedCategory)
      ),
    [projects, selectedDistrict, selectedCategory]
  );

  const mappedProjects = useMemo(
    () => filteredProjects.filter((p) => p.latitude != null && p.longitude != null),
    [filteredProjects]
  );

  const predictedRisks = useMemo(
    () =>
      filteredProjects.filter(
        (p) =>
          p.latestAssessment?.priorityLevel === 'HIGH' ||
          p.latestAssessment?.priorityLevel === 'CRITICAL' ||
          p.status === 'DELAYED'
      ),
    [filteredProjects]
  );

  return (
    <div className="space-y-8 text-[#102A43]">
      <div className="border-b border-[#D9E2E3] pb-5">
        <h1 className="text-2xl sm:text-3xl font-semibold text-[#102A43]">JanSanket</h1>
        <p className="text-base text-[#334E68] mt-1">
          JanSanket: areas where problems keep repeating. Real records are shown separately from predicted risks.
        </p>
      </div>

      {error && (
        <div className="bg-white border border-[#B91C1C]/40 rounded-[10px] p-4 text-base text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* Real Grievance Pattern KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-4">
          <div className="text-xs font-medium text-[#486581]">Total complaints analysed</div>
          <div className="text-2xl font-semibold text-[#102A43] mt-1">{filteredComplaints.length}</div>
        </div>
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-4">
          <div className="text-xs font-medium text-[#486581]">Recurring issue groups</div>
          <div className="text-2xl font-semibold text-[#0F6E6A] mt-1">
            {hotspotSummary?.incidentGroups?.length ?? 0}
          </div>
        </div>
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-4">
          <div className="text-xs font-medium text-[#486581]">Detected civic hotspots</div>
          <div className="text-2xl font-semibold text-[#B45309] mt-1">
            {hotspotSummary?.recurringHotspots?.length ?? 0}
          </div>
        </div>
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-4">
          <div className="text-xs font-medium text-[#486581]">Coordinate coverage</div>
          <div className="text-sm font-semibold text-[#102A43] mt-2">
            {complaintsWithGps} with GPS · {Math.max(0, filteredComplaints.length - complaintsWithGps)} text-only
          </div>
        </div>
      </section>

      {/* Category Trends & Most Affected Localities */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-3">
          <h2 className="text-base font-semibold text-[#102A43]">Category-wise complaint trends</h2>
          {categoryTrends.length === 0 ? (
            <p className="text-sm text-[#486581]">No citizen complaints in current filter.</p>
          ) : (
            <div className="space-y-2.5">
              {categoryTrends.slice(0, 6).map((item) => {
                const maxCount = Math.max(1, categoryTrends[0]?.count || 1);
                const widthPct = Math.round((item.count / maxCount) * 100);
                return (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#102A43]">{item.category.replace(/_/g, ' ')}</span>
                      <span className="font-semibold text-[#0F6E6A]">{item.count}</span>
                    </div>
                    <div className="h-2 rounded bg-[#E8EEEF] overflow-hidden">
                      <div className="h-full bg-[#0F6E6A]" style={{ width: `${Math.max(6, widthPct)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-3">
          <h2 className="text-base font-semibold text-[#102A43]">Most affected localities</h2>
          {affectedLocalities.length === 0 ? (
            <p className="text-sm text-[#486581]">No locality records available in current filter.</p>
          ) : (
            <div className="divide-y divide-[#D9E2E3]">
              {affectedLocalities.slice(0, 6).map((loc) => (
                <div key={`${loc.locality}-${loc.district}`} className="py-2 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-medium text-[#102A43]">{loc.locality}</div>
                    <div className="text-xs text-[#486581]">{loc.district}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#F0F4F5] text-xs font-semibold text-[#102A43]">
                    {loc.count} reports
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Map / Hotspot overview first, Filters beside it */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9E2E3] pb-3">
            <div>
              <h2 className="text-lg font-semibold text-[#102A43]">Area hotspot overview</h2>
              <p className="text-sm text-[#486581]">
                Showing {mappedProjects.length} mapped works out of {filteredProjects.length} matching records
              </p>
            </div>
            {onOpenMap && (
              <button
                type="button"
                onClick={onOpenMap}
                className="px-4 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-semibold"
              >
                Open full GIS map
              </button>
            )}
          </div>

          {loading ? (
            <div className="py-12 text-base text-[#486581]">Loading area records...</div>
          ) : filteredDistricts.length === 0 ? (
            <div className="py-10 text-base text-[#486581]">No district records match your current filter.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#D9E2E3] text-sm font-semibold text-[#334E68]">
                    <th className="py-2.5 pr-4">District</th>
                    <th className="py-2.5 pr-4">Real records</th>
                    <th className="py-2.5 pr-4">High-priority / risk</th>
                    <th className="py-2.5">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9E2E3] text-base">
                  {filteredDistricts.slice(0, 10).map((d) => {
                    const total = Math.max(1, d.totalProjects || 0);
                    const pct = Math.round(((d.highRiskCount || 0) / total) * 100);
                    return (
                      <tr key={d.district}>
                        <td className="py-3 pr-4 font-medium text-[#102A43]">
                          {d.district}
                          {d.state ? <span className="text-sm text-[#486581]">, {d.state}</span> : null}
                        </td>
                        <td className="py-3 pr-4 text-sm text-[#102A43]">{d.totalProjects}</td>
                        <td className="py-3 pr-4 text-sm font-medium text-[#B45309]">{d.highRiskCount || 0}</td>
                        <td className="py-3 w-36">
                          <div className="h-2 w-full rounded bg-[#E8EEEF] overflow-hidden">
                            <div className="h-full bg-[#159D98]" style={{ width: `${Math.max(6, pct)}%` }} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Filters beside map/overview */}
        <aside className="lg:col-span-4 bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-[#102A43]">Filter areas</h2>
            <p className="text-sm text-[#486581] mt-0.5">
              Total works in database: {summary?.totalProjects ?? projects.length}
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="js-district" className="block text-sm font-medium text-[#102A43] mb-1.5">
                District
              </label>
              <select
                id="js-district"
                value={selectedDistrict}
                onChange={(e) => setSelectedDistrict(e.target.value)}
                className="w-full civic-input px-3 py-2"
              >
                <option value="ALL">All districts</option>
                {districtNames.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="js-category" className="block text-sm font-medium text-[#102A43] mb-1.5">
                Problem category
              </label>
              <select
                id="js-category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full civic-input px-3 py-2"
              >
                <option value="ALL">All categories</option>
                {categoryNames.map((c) => (
                  <option key={c} value={c}>
                    {c.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-[#D9E2E3] space-y-2 text-sm text-[#334E68]">
            <div className="font-semibold text-[#102A43]">Data distinction</div>
            <p>
              <strong>Real records:</strong> Official works and complaints stored in PostgreSQL.
            </p>
            <p>
              <strong>Predicted risk:</strong> AI-flagged areas likely to face delays or repeat complaints.
            </p>
          </div>
        </aside>
      </section>

      {/* Predicted SLA & Repeat Risk Section (clearly separated from Real Records) */}
      <section className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D9E2E3] pb-3">
          <div>
            <h2 className="text-lg font-semibold text-[#102A43]">Predicted SLA &amp; delay alerts</h2>
            <p className="text-sm text-[#486581]">
              Flagged by AI for early supervisor attention before deadlines pass
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-[6px] bg-[#FEF3C7] text-[#B45309] text-sm font-medium">
            Predicted risk (not confirmed fact)
          </span>
        </div>

        {predictedRisks.length === 0 && leaderboard.length === 0 ? (
          <div className="py-4 text-base text-[#486581]">No high-risk delay predictions in this view.</div>
        ) : (
          <div className="divide-y divide-[#D9E2E3]">
            {leaderboard.slice(0, 5).map((dept) => (
              <div
                key={`${dept.departmentName}-${dept.category}`}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <div className="text-base font-medium text-[#102A43]">
                    {dept.departmentName} — {dept.category}
                  </div>
                  <div className="text-sm text-[#486581]">
                    {dept.totalRequests} complaints • {dept.pendingReview} waiting for review • {dept.onTimeSlaPct}% on time
                  </div>
                </div>
                <span
                  className={`text-sm font-medium px-2.5 py-1 rounded-[6px] self-start ${
                    dept.onTimeSlaPct < 80
                      ? 'bg-[#FEE2E2] text-[#B91C1C]'
                      : 'bg-[#F7F9F8] text-[#0F6E6A] border border-[#D9E2E3]'
                  }`}
                >
                  {dept.onTimeSlaPct < 80 ? 'At risk of delay' : 'Within SLA'}
                </span>
              </div>
            ))}
            {predictedRisks.slice(0, 5).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProject?.(p.id)}
                className="w-full text-left py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#F7F9F8]"
              >
                <div>
                  <div className="text-base font-medium text-[#102A43]">{p.title}</div>
                  <div className="text-sm text-[#486581]">
                    {p.workCode} • {p.district} • {p.workCategory}
                  </div>
                </div>
                <span className="text-sm font-medium text-[#B45309]">
                  {p.latestAssessment?.priorityLevel || p.status}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      <RecurringHotspotsSection
        selectedDistrict={selectedDistrict}
        selectedCategory={selectedCategory}
      />
    </div>
  );
};
