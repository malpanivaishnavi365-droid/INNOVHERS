import React, { useEffect, useMemo, useState } from 'react';
import { fetchAnalyticsSummary, fetchDistrictAnalytics } from '../api/analytics';
import { fetchDepartmentLeaderboard, DepartmentLeaderboardEntry } from '../api/agentic';
import { fetchProjects } from '../api/projects';
import { AnalyticsSummaryDto, DistrictAnalyticsDto, ProjectSummaryDto } from '../types/project';
import { PageHeader } from '../components/ui/DesignSystem';

interface JanSanketPageProps {
  onOpenMap?: () => void;
  onSelectProject?: (id: string) => void;
}

export const JanSanketPage: React.FC<JanSanketPageProps> = ({ onOpenMap, onSelectProject }) => {
  const [summary, setSummary] = useState<AnalyticsSummaryDto | null>(null);
  const [districts, setDistricts] = useState<DistrictAnalyticsDto[]>([]);
  const [leaderboard, setLeaderboard] = useState<DepartmentLeaderboardEntry[]>([]);
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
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
    ])
      .then(([sumRes, distRes, lbRes, projRes]) => {
        if (!active) return;
        if (sumRes.status === 'fulfilled') setSummary(sumRes.value);
        if (distRes.status === 'fulfilled') setDistricts(distRes.value || []);
        if (lbRes.status === 'fulfilled') setLeaderboard(lbRes.value || []);
        if (projRes.status === 'fulfilled') setProjects(projRes.value.content || []);
        if (sumRes.status === 'rejected' && distRes.status === 'rejected' && projRes.status === 'rejected') {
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
    () => Array.from(new Set(districts.map((d) => d.district).filter(Boolean))).sort(),
    [districts]
  );

  const categoryNames = useMemo(
    () => Array.from(new Set(projects.map((p) => p.workCategory).filter(Boolean))).sort(),
    [projects]
  );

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
      <PageHeader
        eyebrow="Hotspot & Repeat-Issue Intelligence"
        title="JanSanket"
        description="Areas where problems keep repeating. Real records are shown separately from predicted risks."
        actions={
          onOpenMap ? (
            <button
              type="button"
              onClick={onOpenMap}
              className="px-4 py-2 text-xs font-bold civic-btn-futuristic"
            >
              Open GIS map
            </button>
          ) : undefined
        }
      />

      {error && (
        <div className="bg-white border border-[#B91C1C]/40 rounded-2xl p-4 text-base text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* Map / Hotspot overview first, Filters beside it */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-[#D8E2EC] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8E2EC] pb-3">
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
                className="px-4 py-2 rounded-xl bg-[#0F8B83] hover:bg-[#0B6E68] text-white text-sm font-semibold"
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
                  <tr className="border-b border-[#D8E2EC] text-sm font-semibold text-[#334E68]">
                    <th className="py-2.5 pr-4">District</th>
                    <th className="py-2.5 pr-4">Real records</th>
                    <th className="py-2.5 pr-4">High-priority / risk</th>
                    <th className="py-2.5">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8E2EC] text-base">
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
                          <div className="h-2 w-full rounded bg-[#E6EDF5] overflow-hidden">
                            <div className="h-full bg-[#14B8A6]" style={{ width: `${Math.max(6, pct)}%` }} />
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
        <aside className="lg:col-span-4 bg-white border border-[#D8E2EC] rounded-2xl p-5 space-y-5">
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

          <div className="pt-4 border-t border-[#D8E2EC] space-y-2 text-sm text-[#334E68]">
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
      <section className="bg-white border border-[#D8E2EC] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8E2EC] pb-3">
          <div>
            <h2 className="text-lg font-semibold text-[#102A43]">Predicted SLA &amp; delay alerts</h2>
            <p className="text-sm text-[#486581]">
              Flagged by AI for early supervisor attention before deadlines pass
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-[#FEF3C7] text-[#B45309] text-sm font-medium">
            Predicted risk (not confirmed fact)
          </span>
        </div>

        {predictedRisks.length === 0 && leaderboard.length === 0 ? (
          <div className="py-4 text-base text-[#486581]">No high-risk delay predictions in this view.</div>
        ) : (
          <div className="divide-y divide-[#D8E2EC]">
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
                  className={`text-sm font-medium px-2.5 py-1 rounded-xl self-start ${
                    dept.onTimeSlaPct < 80
                      ? 'bg-[#FEE2E2] text-[#B91C1C]'
                      : 'bg-[#F3F6FA] text-[#0F8B83] border border-[#D8E2EC]'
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
                className="w-full text-left py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#F3F6FA]"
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
    </div>
  );
};
