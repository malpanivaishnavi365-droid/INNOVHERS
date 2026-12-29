import React, { useEffect, useState } from 'react';
import { fetchProjects, fetchProjectEvidence } from '../api/projects';
import { ProjectEvidenceDto, ProjectSummaryDto } from '../types/project';
import { CameraPhotoCapture, CapturedPhotoPayload } from '../components/CameraPhotoCapture';

export const DrishtiAiPage: React.FC = () => {
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [evidence, setEvidence] = useState<ProjectEvidenceDto | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<CapturedPhotoPayload | null>(null);
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [loadingEvidence, setLoadingEvidence] = useState(false);

  useEffect(() => {
    fetchProjects({ size: 25 })
      .then((res) => {
        const list = res.content || [];
        setProjects(list);
        if (list.length > 0) setSelectedId(list[0].id);
      })
      .catch(() => setProjects([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setEvidence(null);
      return;
    }
    setLoadingEvidence(true);
    setSelectedPhotoIdx(0);
    fetchProjectEvidence(selectedId)
      .then((ev) => setEvidence(ev))
      .catch(() => setEvidence(null))
      .finally(() => setLoadingEvidence(false));
  }, [selectedId]);

  const photos = evidence?.photos || [];
  const activeStoredPhoto = photos[selectedPhotoIdx] || null;
  const previewUrl = capturedPhoto?.previewUrl || activeStoredPhoto?.photoUrl || null;

  return (
    <div className="space-y-8 text-[#102A43]">
      <div className="border-b border-[#D9E2E3] pb-5">
        <h1 className="text-2xl sm:text-3xl font-semibold text-[#102A43]">Drishti AI</h1>
        <p className="text-base text-[#334E68] mt-1">
          Drishti AI: photo checks awaiting officer review. Automated checks are marked “Not yet verified” until an officer inspects them.
        </p>
      </div>

      {/* Work selector & upload */}
      <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        <div className="space-y-2">
          <label htmlFor="drishti-project" className="block text-sm font-medium text-[#102A43]">
            Select public work
          </label>
          {loading ? (
            <div className="text-base text-[#486581]">Loading works...</div>
          ) : (
            <select
              id="drishti-project"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full civic-input px-3 py-2.5"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.workCode} — {p.title} ({p.district})
                </option>
              ))}
            </select>
          )}
        </div>

        <div>
          <CameraPhotoCapture
            value={capturedPhoto}
            onChange={setCapturedPhoto}
            label="Upload or capture site photo"
          />
        </div>
      </div>

      {/* Large photo on left, findings beside it */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#D9E2E3] pb-3">
            <h2 className="text-lg font-semibold text-[#102A43]">Site photograph</h2>
            <span className="px-2.5 py-1 rounded-[6px] bg-[#FEF3C7] text-[#B45309] text-sm font-medium">
              Not yet verified
            </span>
          </div>

          {loadingEvidence ? (
            <div className="py-16 text-center text-base text-[#486581]">Loading stored photographs...</div>
          ) : previewUrl ? (
            <div className="rounded-[6px] border border-[#D9E2E3] overflow-hidden bg-[#F7F9F8]">
              <img
                src={previewUrl}
                alt="Site inspection photograph"
                className="w-full max-h-[420px] object-contain mx-auto"
              />
            </div>
          ) : (
            <div className="py-16 text-center text-base text-[#486581] border border-dashed border-[#D9E2E3] rounded-[6px] bg-[#F7F9F8]">
              No photograph selected or stored for this work yet. Upload a photo above to inspect it.
            </div>
          )}

          {photos.length > 1 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {photos.map((ph, idx) => (
                <button
                  key={ph.id}
                  type="button"
                  onClick={() => {
                    setCapturedPhoto(null);
                    setSelectedPhotoIdx(idx);
                  }}
                  className={`px-3 py-1.5 rounded-[6px] text-sm border ${
                    !capturedPhoto && idx === selectedPhotoIdx
                      ? 'bg-[#0F6E6A] text-white border-[#0F6E6A]'
                      : 'bg-white text-[#102A43] border-[#D9E2E3]'
                  }`}
                >
                  {ph.stageName || `Photo ${idx + 1}`}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Findings beside photo */}
        <aside className="lg:col-span-5 bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
          <div className="border-b border-[#D9E2E3] pb-3">
            <h2 className="text-lg font-semibold text-[#102A43]">Photo findings</h2>
            <p className="text-sm text-[#486581]">
              Officer verification status: <strong className="text-[#B45309]">Not yet verified</strong>
            </p>
          </div>

          <dl className="divide-y divide-[#D9E2E3] text-base">
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-[#486581]">Source</dt>
              <dd className="font-medium text-[#102A43] text-right">
                {capturedPhoto ? capturedPhoto.file.name : activeStoredPhoto?.caption || activeStoredPhoto?.stageName || '—'}
              </dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-[#486581]">GPS coordinates</dt>
              <dd className="font-mono text-sm text-[#102A43] text-right">
                {capturedPhoto?.latitude != null && capturedPhoto?.longitude != null
                  ? `${capturedPhoto.latitude.toFixed(5)}, ${capturedPhoto.longitude.toFixed(5)}`
                  : activeStoredPhoto?.latitude != null && activeStoredPhoto?.longitude != null
                  ? `${activeStoredPhoto.latitude.toFixed(5)}, ${activeStoredPhoto.longitude.toFixed(5)}`
                  : 'Not available'}
              </dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-[#486581]">Captured time</dt>
              <dd className="text-sm text-[#102A43] text-right">
                {capturedPhoto?.capturedAt
                  ? new Date(capturedPhoto.capturedAt).toLocaleString()
                  : activeStoredPhoto?.capturedAt
                  ? new Date(activeStoredPhoto.capturedAt).toLocaleString()
                  : '—'}
              </dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-[#486581]">Verification</dt>
              <dd className="text-sm font-semibold text-[#B45309] text-right">
                Not yet verified by officer
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
};
