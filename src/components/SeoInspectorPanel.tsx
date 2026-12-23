import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Monitor,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { extractDomainHost } from '../lib/companyProfile';
import type { SeoAnalysisResult, SeoCheckCategory } from '../types/seo';

interface SeoInspectorPanelProps {
  analysis: SeoAnalysisResult;
  seoTitle: string;
  metaDescription: string;
  slug: string;
  primaryKeyword: string;
  companyWebsites?: string[];
  defaultSerpDomain?: string;
}

const CATEGORY_LABELS: Record<SeoCheckCategory, string> = {
  meta: 'Tiêu đề & Mô tả Meta',
  headings: 'Thẻ H & Phân bổ từ khóa',
  local: 'SEO địa điểm (Local)',
  content: 'Nội dung & Mật độ',
  readability: 'Khả năng đọc & On-page',
};

function truncateForSerp(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trimEnd()}…`;
}

export function SeoInspectorPanel({
  analysis,
  seoTitle,
  metaDescription,
  slug,
  primaryKeyword,
  companyWebsites = ['https://thietkenhanamdinh.com/'],
  defaultSerpDomain,
}: SeoInspectorPanelProps) {
  const [tab, setTab] = useState<'checks' | 'keywords' | 'serp'>('checks');
  const [serpDevice, setSerpDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [selectedSite, setSelectedSite] = useState<string>(
    defaultSerpDomain || companyWebsites[0] || 'https://thietkenhanamdinh.com/'
  );
  const activeSite = companyWebsites.includes(selectedSite)
    ? selectedSite
    : defaultSerpDomain || companyWebsites[0] || 'https://thietkenhanamdinh.com/';
  const activeHost = extractDomainHost(activeSite);
  const activeOrigin = activeSite.replace(/\/+$/, '');

  const scoreColor =
    analysis.score >= 80
      ? 'text-green-700'
      : analysis.score >= 55
        ? 'text-amber-700'
        : 'text-red-700';

  const strokeColor =
    analysis.score >= 80
      ? '#15803D'
      : analysis.score >= 55
        ? '#B45309'
        : '#B91C1C';

  const scoreLabel =
    analysis.score >= 80
      ? 'Đạt chuẩn SEO tốt'
      : analysis.score >= 55
        ? 'Cần tối ưu thêm'
        : 'Thiếu nhiều yếu tố';

  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (analysis.score / 100) * circumference;

  const groupedChecks: Record<SeoCheckCategory, typeof analysis.checks> = {
    meta: analysis.checks.filter((c) => c.category === 'meta'),
    headings: analysis.checks.filter((c) => c.category === 'headings'),
    local: analysis.checks.filter((c) => c.category === 'local'),
    content: analysis.checks.filter((c) => c.category === 'content'),
    readability: analysis.checks.filter((c) => c.category === 'readability'),
  };

  return (
    <aside className="w-full xl:w-[348px] shrink-0 bg-white xl:border-l border-t xl:border-t-0 border-slate-200 flex flex-col xl:h-[calc(100vh-57px)] xl:sticky xl:top-[57px]">
      {/* Score Header */}
      <div className="p-5 border-b border-slate-200">
        <div className="flex items-center gap-4">
          <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
            <svg className="w-16 h-16 -rotate-90" viewBox="0 0 68 68">
              <circle
                cx="34"
                cy="34"
                r={radius}
                fill="none"
                stroke="#E4E7EC"
                strokeWidth="5"
              />
              <circle
                cx="34"
                cy="34"
                r={radius}
                fill="none"
                stroke={strokeColor}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-300"
              />
            </svg>
            <span className={`font-mono text-lg font-semibold tabular-nums ${scoreColor}`}>
              {analysis.score}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Điểm SEO real-time</p>
            <p className={`text-sm font-semibold mt-0.5 ${scoreColor}`}>{scoreLabel}</p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {analysis.wordCount} từ · {analysis.h2Count} H2 · {analysis.h3Count} H3
            </p>
          </div>
        </div>

        {/* Compact 3-metric inline row */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
          <div>
            <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {analysis.primaryDensity.toFixed(1)}%
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Mật độ chính</p>
          </div>
          <div>
            <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {analysis.coveredInHeadings}/{analysis.totalKeywords}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Từ khóa H</p>
          </div>
          <div>
            <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {analysis.totalLocations > 0
                ? `${analysis.locationCoveredInHeadings}/${analysis.totalLocations}`
                : analysis.keywordCoverageLabel}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {analysis.totalLocations > 0 ? 'Địa điểm H' : 'Tổng phủ'}
            </p>
          </div>
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70">
        <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('checks')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'checks'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kiểm tra
          </button>
          <button
            type="button"
            onClick={() => setTab('keywords')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'keywords'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Từ khóa
          </button>
          <button
            type="button"
            onClick={() => setTab('serp')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'serp'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            SERP
          </button>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {tab === 'checks' && (
          <>
            {(Object.keys(groupedChecks) as SeoCheckCategory[]).map((cat) => {
              const items = groupedChecks[cat];
              const earned = items.reduce((s, x) => s + x.points, 0);
              const total = items.reduce((s, x) => s + x.maxPoints, 0);
              return (
                <section key={cat}>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-semibold text-slate-800">
                      {CATEGORY_LABELS[cat]}
                    </h3>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {earned}/{total}đ
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
                    {items.map((item) => (
                      <div key={item.id} className="px-3 py-2.5 flex items-start gap-2.5">
                        {item.status === 'pass' ? (
                          <CheckCircle2 className="w-4 h-4 text-green-700 shrink-0 mt-0.5" />
                        ) : item.status === 'warn' ? (
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-slate-800 leading-snug">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                            {item.detail}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </>
        )}

        {tab === 'keywords' && (
          <div className="space-y-3">
            {analysis.keywordMetrics.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center leading-relaxed">
                Hãy nhập từ khóa chính và từ khóa phụ ở mục <strong>Từ khóa &amp; Meta</strong> để theo dõi độ phủ theo thời gian thực.
              </p>
            ) : (
              <>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Theo dõi vị trí xuất hiện của từng từ khóa chính và phụ trên tiêu đề SEO, thẻ H và mật độ thân bài.
                </p>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                        <th className="py-2 px-2.5">Từ khóa</th>
                        <th className="py-2 px-1.5 text-center">TĐ</th>
                        <th className="py-2 px-1.5 text-center">H</th>
                        <th className="py-2 px-2 text-right">Lần</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {analysis.keywordMetrics.map((m) => (
                        <tr key={m.keyword} className="hover:bg-slate-50/60">
                          <td className="py-2 px-2.5 min-w-0">
                            <p className="font-medium text-slate-800 truncate max-w-[155px]" title={m.keyword}>
                              {m.keyword}
                            </p>
                            <p className="text-[10px] text-slate-500 tabular-nums mt-0.5">
                              {m.isPrimary ? 'Chính' : 'Phụ'} · {m.density.toFixed(2)}%
                            </p>
                          </td>
                          <td className="py-2 px-1.5 text-center">
                            {m.inTitle ? (
                              <span className="text-green-700 font-semibold" title="Có trong tiêu đề SEO">✓</span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-2 px-1.5 text-center font-mono text-[11px] tabular-nums">
                            {m.inH1 || m.inH2H3Count > 0 ? (
                              <span className="text-teal-700 font-medium">
                                {(m.inH1 ? 1 : 0) + m.inH2H3Count}
                              </span>
                            ) : (
                              <span className="text-red-500">0</span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-[11px] tabular-nums text-slate-700">
                            {m.totalCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {analysis.missingFromHeadings.length > 0 && (
                  <div className="pt-2">
                    <p className="text-[11px] font-medium text-amber-800 mb-1">
                      Từ khóa chưa có trong thẻ H nào:
                    </p>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {analysis.missingFromHeadings.join(' · ')}
                    </p>
                  </div>
                )}
              </>
            )}

            {analysis.locationMetrics.length > 0 && (
              <div className="pt-4 mt-2 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-800">
                    Địa điểm / Phường xã
                  </p>
                  <span className="font-mono text-[11px] tabular-nums text-sky-700 font-medium">
                    {analysis.locationCoveredInHeadings}/{analysis.totalLocations} thẻ H
                  </span>
                </div>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                        <th className="py-2 px-2.5">Khu vực</th>
                        <th className="py-2 px-1.5 text-center">TĐ</th>
                        <th className="py-2 px-1.5 text-center">H</th>
                        <th className="py-2 px-2 text-right">Lần</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {analysis.locationMetrics.map((m) => (
                        <tr key={m.area} className="hover:bg-slate-50/60">
                          <td className="py-2 px-2.5 min-w-0">
                            <p className="font-medium text-slate-800 truncate max-w-[155px]" title={m.area}>
                              {m.area}
                            </p>
                            <p className="text-[10px] text-slate-500 mt-0.5">
                              {m.isMain ? 'Địa điểm chính' : 'Phường / xã'}
                            </p>
                          </td>
                          <td className="py-2 px-1.5 text-center">
                            {m.inTitle ? (
                              <span className="text-green-700 font-semibold" title="Có trong tiêu đề SEO">✓</span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-2 px-1.5 text-center font-mono text-[11px] tabular-nums">
                            {m.inH1 || m.inH2H3Count > 0 ? (
                              <span className="text-sky-700 font-medium">
                                {(m.inH1 ? 1 : 0) + m.inH2H3Count}
                              </span>
                            ) : (
                              <span className="text-red-500">0</span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-right font-mono text-[11px] tabular-nums text-slate-700">
                            {m.totalCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {analysis.missingLocationsFromHeadings.length > 0 && (
                  <div className="pt-1">
                    <p className="text-[11px] font-medium text-amber-800 mb-1">
                      Địa điểm chưa có trong thẻ H nào:
                    </p>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {analysis.missingLocationsFromHeadings.join(' · ')}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'serp' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-700">Xem trước trên Google</p>
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md border border-slate-200">
                <button
                  type="button"
                  onClick={() => setSerpDevice('desktop')}
                  className={`p-1 rounded transition-colors ${
                    serpDevice === 'desktop' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                  title="Giao diện máy tính"
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSerpDevice('mobile')}
                  className={`p-1 rounded transition-colors ${
                    serpDevice === 'mobile' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                  title="Giao diện điện thoại"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {companyWebsites.length > 1 && (
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Website hiển thị trên Google
                </label>
                <select
                  value={activeSite}
                  onChange={(e) => setSelectedSite(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600 text-slate-700"
                >
                  {companyWebsites.map((site) => (
                    <option key={site} value={site}>
                      {extractDomainHost(site)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div
              className={`border border-slate-200 rounded-lg p-3.5 bg-white ${
                serpDevice === 'mobile' ? 'max-w-[290px] mx-auto' : 'w-full'
              }`}
            >
              <div className="flex items-center gap-2 mb-1.5">
                <div className="w-5 h-5 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                  <Globe className="w-3 h-3 text-slate-500" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-800 leading-tight truncate">
                    {activeHost}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate">
                    {activeOrigin}/{slug || 'duong-dan-bai-viet'}
                  </p>
                </div>
              </div>
              <p className="text-[15px] font-medium text-[#1a0dab] leading-snug hover:underline">
                {truncateForSerp(
                  seoTitle || primaryKeyword || 'Tiêu đề SEO sẽ hiển thị tại đây',
                  serpDevice === 'mobile' ? 58 : 62
                )}
              </p>
              <p className="text-xs text-[#4d5156] mt-1 leading-relaxed">
                {truncateForSerp(
                  metaDescription ||
                    'Mô tả meta sẽ hiển thị ở đây. Nên dài 135–160 ký tự và chứa tự nhiên từ khóa chính lẫn phụ kèm lời mời gọi hành động.',
                  serpDevice === 'mobile' ? 125 : 160
                )}
              </p>
            </div>

            <div className="space-y-2 text-[11px] text-slate-600 pt-1">
              <div className="flex justify-between tabular-nums">
                <span>Tiêu đề SEO</span>
                <span
                  className={
                    seoTitle.trim().length >= 45 && seoTitle.trim().length <= 65
                      ? 'text-green-700 font-medium'
                      : 'text-amber-700 font-medium'
                  }
                >
                  {seoTitle.trim().length} / 60 ký tự
                </span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span>Mô tả Meta</span>
                <span
                  className={
                    metaDescription.trim().length >= 130 && metaDescription.trim().length <= 165
                      ? 'text-green-700 font-medium'
                      : 'text-amber-700 font-medium'
                  }
                >
                  {metaDescription.trim().length} / 158 ký tự
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
