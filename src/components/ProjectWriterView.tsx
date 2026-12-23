import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  HardHat,
  Loader2,
  MapPin,
  Wand2,
} from 'lucide-react';
import {
  extractDomainHost,
  type CompanyProfile,
} from '../lib/companyProfile';
import { generateDocId } from '../lib/localRepo';
import { apiGenerateProjectArticle } from '../lib/seoApi';
import { analyzeSeoRealTime, toSeoSlug } from '../lib/seoAnalyzer';
import {
  TONE_OPTIONS,
  type ArticleData,
  type ProjectArticleResult,
  type ProjectStatus,
  type WritingTone,
} from '../types/seo';
import { SeoHtmlPreview } from './SeoHtmlPreview';

interface ProjectWriterViewProps {
  companyProfile: CompanyProfile;
  onSaveAndOpenArticle: (article: ArticleData) => void;
}

const SCOPE_OPTIONS = [
  'Thiết kế kiến trúc',
  'Xây nhà trọn gói',
  'Thiết kế thi công nội thất',
  'Thi công phần thô',
];

const PROVINCE_QUICK = ['Nam Định', 'Ninh Bình', 'Hà Nam'];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapFullProjectHtml(bodyHtml: string, title: string, metaDesc: string): string {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(metaDesc)}" />
  <meta name="author" content="Đình Hiển" />
</head>
<body>
${bodyHtml.trim()}
</body>
</html>`;
}

export function ProjectWriterView({
  companyProfile,
  onSaveAndOpenArticle,
}: ProjectWriterViewProps) {
  const [projectStatus, setProjectStatus] = useState<ProjectStatus>('completed_project');
  const [projectName, setProjectName] = useState('');
  const [projectAddress, setProjectAddress] = useState('');
  const [targetLocation, setTargetLocation] = useState('Ninh Bình');
  const [localAreasText, setLocalAreasText] = useState('Phường Đông A');
  const [ownerName, setOwnerName] = useState('');
  const [scale, setScale] = useState('');
  const [style, setStyle] = useState('Hiện đại, tối ưu công năng');
  const [scopes, setScopes] = useState<string[]>(['Thiết kế kiến trúc', 'Xây nhà trọn gói']);
  const [timeline, setTimeline] = useState('');
  const [highlights, setHighlights] = useState('');
  const [primaryKeyword, setPrimaryKeyword] = useState('xây nhà trọn gói');
  const [secondaryText, setSecondaryText] = useState('thiết kế nhà đẹp, thi công thực tế, thiết kế thi công nội thất');
  const [tone, setTone] = useState<WritingTone>('professional');

  const defaultPubSite =
    companyProfile.defaultSerpDomain ||
    companyProfile.websites[0] ||
    'https://thietkenhanamdinh.com/';
  const [publishingSite, setPublishingSite] = useState(defaultPubSite);
  const [internalLinkHint, setInternalLinkHint] = useState('');

  const sisterSites = useMemo(() => {
    const pubNorm = publishingSite.replace(/\/+$/, '').toLowerCase();
    return companyProfile.websites.filter(
      (u) => u.replace(/\/+$/, '').toLowerCase() !== pubNorm
    );
  }, [companyProfile.websites, publishingSite]);

  const [selectedExternal, setSelectedExternal] = useState<string[]>(sisterSites);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProjectArticleResult | null>(null);
  const [previewMode, setPreviewMode] = useState<'preview' | 'html'>('preview');
  const [copied, setCopied] = useState<'body' | 'full' | null>(null);

  const toggleScope = (item: string) => {
    setScopes((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const toggleExternal = (url: string) => {
    setSelectedExternal((prev) =>
      prev.includes(url) ? prev.filter((u) => u !== url) : [...prev, url]
    );
  };

  const parsedLocalAreas = useMemo(
    () =>
      localAreasText
        .split(/[,\n;]/)
        .map((s) => s.trim())
        .filter(Boolean),
    [localAreasText]
  );

  const parsedSecondary = useMemo(
    () =>
      secondaryText
        .split(/[,\n;]/)
        .map((s) => s.trim())
        .filter(Boolean),
    [secondaryText]
  );

  const analysis = useMemo(() => {
    if (!result) return null;
    return analyzeSeoRealTime({
      title: result.seoTitle,
      seoTitle: result.seoTitle,
      metaDescription: result.metaDescription,
      slug: result.slug,
      primaryKeyword: result.primaryKeyword,
      secondaryKeywords: result.secondaryKeywords,
      targetLocation,
      localAreas: parsedLocalAreas,
      publishingSite,
      targetWords: 1100,
      outline: result.outline,
      content: result.html,
    });
  }, [result, targetLocation, parsedLocalAreas, publishingSite]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectName.trim() || !projectAddress.trim()) {
      setError('Vui lòng nhập Tên dự án và Địa chỉ công trình cụ thể.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const res = await apiGenerateProjectArticle({
        projectName: projectName.trim(),
        projectStatus,
        projectAddress: projectAddress.trim(),
        targetLocation: targetLocation.trim(),
        localAreas: parsedLocalAreas,
        ownerName: ownerName.trim(),
        scale: scale.trim(),
        style: style.trim(),
        scopes,
        timeline: timeline.trim(),
        highlights: highlights.trim(),
        primaryKeyword: primaryKeyword.trim(),
        secondaryKeywords: parsedSecondary,
        publishingSite,
        internalLinkHint: internalLinkHint.trim(),
        externalLinkSites: selectedExternal,
        tone,
      });
      setResult(res);
      setPreviewMode('preview');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo bài viết dự án.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (kind: 'body' | 'full') => {
    if (!result) return;
    const text =
      kind === 'body'
        ? result.html
        : wrapFullProjectHtml(result.html, result.seoTitle, result.metaDescription);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setError('Không thể sao chép vào bộ nhớ tạm.');
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const filename = `${result.slug || toSeoSlug(result.seoTitle || projectName) || 'bai-du-an'}.html`;
    const full = wrapFullProjectHtml(result.html, result.seoTitle, result.metaDescription);
    const blob = new Blob([full], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveAndOpen = () => {
    if (!result || !analysis) return;
    const prefix =
      projectStatus === 'in_progress_project' ? '[Đang thi công]' : '[Dự án bàn giao]';
    const article: ArticleData = {
      id: generateDocId('proj'),
      ownerId: 'company-local',
      title: `${prefix} ${projectName.trim()}`,
      seoTitle: result.seoTitle,
      metaDescription: result.metaDescription,
      slug: result.slug,
      primaryKeyword: result.primaryKeyword,
      secondaryKeywords: result.secondaryKeywords,
      targetLocation: targetLocation.trim(),
      localAreas: parsedLocalAreas,
      publishingSite,
      internalLinkHint: internalLinkHint.trim(),
      externalLinkSites: selectedExternal,
      searchIntent: 'commercial',
      tone,
      targetWords: 1100,
      audience: `Gia chủ tại ${projectAddress.trim()} (${targetLocation.trim()})`,
      outline: result.outline,
      content: result.html,
      status: 'completed',
      seoScore: analysis.score,
      wordCount: analysis.wordCount,
      keywordCoverage: analysis.keywordCoverageLabel,
    };
    onSaveAndOpenArticle(article);
  };

  return (
    <div className="max-w-7xl mx-auto px-5 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <HardHat className="w-6 h-6 text-teal-700" />
            Viết bài dự án thi công
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Chuyên viết bài công trình <strong>đã bàn giao</strong> hoặc <strong>đang thi công</strong>, tự gắn địa chỉ cụ thể vào tiêu đề SEO, thẻ H, liên kết nội bộ và liên kết chéo sang hệ thống web công ty.
          </p>
        </div>
      </div>

      <div className="grid xl:grid-cols-[440px_1fr] gap-6 items-start">
        {/* Form */}
        <form
          onSubmit={(e) => void handleGenerate(e)}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          {/* Status switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setProjectStatus('completed_project')}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors ${
                projectStatus === 'completed_project'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đã thi công / Bàn giao
            </button>
            <button
              type="button"
              onClick={() => setProjectStatus('in_progress_project')}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors ${
                projectStatus === 'in_progress_project'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đang thi công / Tiến độ
            </button>
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tên dự án / công trình <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Vd: Biệt thự 2 tầng mái Nhật gia đình anh Hùng"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Địa chỉ công trình cụ thể (đưa thẳng vào Title &amp; H1) <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={projectAddress}
              onChange={(e) => setProjectAddress(e.target.value)}
              placeholder="Vd: Đường Trần Hưng Đạo, Phường Nam Định, Ninh Bình"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Khu vực / Tỉnh chính
              </label>
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={targetLocation}
                  onChange={(e) => setTargetLocation(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
                />
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {PROVINCE_QUICK.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setTargetLocation(p)}
                      className={`hover:underline ${
                        targetLocation === p ? 'text-sky-700 font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Chủ đầu tư / Gia chủ
              </label>
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Vd: Anh Hùng – Chị Lan"
                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Phường / xã lân cận (phân bổ thêm trong thẻ H2/H3)
            </label>
            <input
              type="text"
              value={localAreasText}
              onChange={(e) => setLocalAreasText(e.target.value)}
              placeholder="Vd: Phường Đông A, Phường Nam Định, Phường Thiên Trường"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Quy mô / Diện tích
              </label>
              <input
                type="text"
                value={scale}
                onChange={(e) => setScale(e.target.value)}
                placeholder="Vd: 5x18m, 3 tầng, 4 PN"
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phong cách kiến trúc
              </label>
              <input
                type="text"
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                placeholder="Vd: Hiện đại, Tân cổ điển"
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Hạng mục Công ty Nhà Mới thực hiện
            </label>
            <div className="grid grid-cols-2 gap-2">
              {SCOPE_OPTIONS.map((item) => (
                <label
                  key={item}
                  className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={scopes.includes(item)}
                    onChange={() => toggleScope(item)}
                    className="accent-teal-700 w-3.5 h-3.5 rounded"
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {projectStatus === 'in_progress_project'
                ? 'Tiến độ thực tế hiện tại'
                : 'Thời điểm hoàn thiện / bàn giao'}
            </label>
            <input
              type="text"
              value={timeline}
              onChange={(e) => setTimeline(e.target.value)}
              placeholder={
                projectStatus === 'in_progress_project'
                  ? 'Vd: Khởi công 02/2026 – Đang đổ mái tầng 2'
                  : 'Vd: Hoàn thiện & bàn giao tháng 08/2026'
              }
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Điểm nhấn kỹ thuật, vật liệu &amp; câu chuyện công trình
            </label>
            <textarea
              rows={3}
              value={highlights}
              onChange={(e) => setHighlights(e.target.value)}
              placeholder="Ghi ngắn gọn đặc điểm đất, yêu cầu riêng của gia chủ, giải pháp thông gió/móng, vật liệu sử dụng... (AI sẽ viết sát thực tế, không tự bịa số)"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 resize-none"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Từ khóa chính
                </label>
                <input
                  type="text"
                  value={primaryKeyword}
                  onChange={(e) => setPrimaryKeyword(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Giọng văn
                </label>
                <select
                  value={tone}
                  onChange={(e) => setTone(e.target.value as WritingTone)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                >
                  {TONE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Từ khóa phụ
              </label>
              <input
                type="text"
                value={secondaryText}
                onChange={(e) => setSecondaryText(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Trang đăng chính (nội bộ)
              </label>
              <select
                value={publishingSite}
                onChange={(e) => {
                  const next = e.target.value;
                  setPublishingSite(next);
                  const nextNorm = next.replace(/\/+$/, '').toLowerCase();
                  setSelectedExternal(
                    companyProfile.websites.filter(
                      (u) => u.replace(/\/+$/, '').toLowerCase() !== nextNorm
                    )
                  );
                }}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              >
                {companyProfile.websites.map((u) => (
                  <option key={u} value={u}>
                    {extractDomainHost(u)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                URL nội bộ gợi ý (tùy chọn)
              </label>
              <input
                type="text"
                value={internalLinkHint}
                onChange={(e) => setInternalLinkHint(e.target.value)}
                placeholder="Vd: /du-an-xay-nha-tron-goi"
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>

            {sisterSites.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-slate-600">
                  Liên kết chéo sang web khác:
                </p>
                <div className="flex flex-wrap gap-3">
                  {sisterSites.map((site) => (
                    <label
                      key={site}
                      className="inline-flex items-center gap-1.5 text-[11.5px] text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedExternal.includes(site)}
                        onChange={() => toggleExternal(site)}
                        className="accent-teal-700 w-3.5 h-3.5 rounded"
                      />
                      <span className="font-mono">{extractDomainHost(site)}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={generating}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Đang viết bài dự án chuẩn SEO...
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                Tạo bài viết dự án HTML
              </>
            )}
          </button>
        </form>

        {/* Output / Preview pane */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden min-h-[540px] flex flex-col">
          {!result ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
                <MapPin className="w-5 h-5" />
              </div>
              <h2 className="text-base font-semibold text-slate-900">
                Chưa có bài viết dự án nào được tạo
              </h2>
              <p className="text-sm text-slate-500 max-w-md mt-1.5 leading-relaxed">
                Điền tên công trình, <strong>địa chỉ cụ thể</strong>, quy mô và trạng thái (<em>đã bàn giao</em> hoặc <em>đang thi công</em>) bên trái. Hệ thống sẽ xuất bài HTML kèm bảng thông số dự án, thẻ tiêu đề chứa địa chỉ, thẻ H chuẩn Local SEO và đủ liên kết nội bộ lẫn liên kết chéo.
              </p>
            </div>
          ) : (
            <>
              {/* Result Meta Header */}
              <div className="p-5 border-b border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] font-medium text-teal-800">
                      Tiêu đề SEO (&lt;title&gt;) · {result.seoTitle.length} ký tự
                      {analysis && (
                        <span className="text-slate-500 font-mono tabular-nums ml-2">
                          · Điểm SEO: {analysis.score}/100 · {analysis.wordCount} từ
                        </span>
                      )}
                    </p>
                    <h2 className="text-base font-bold text-slate-900 leading-snug">
                      {result.seoTitle}
                    </h2>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {result.metaDescription}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">
                      /{result.slug}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/70 rounded-md">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('preview')}
                      className={`px-2.5 py-1 text-xs font-medium rounded ${
                        previewMode === 'preview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Xem trước
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('html')}
                      className={`px-2.5 py-1 text-xs font-medium rounded ${
                        previewMode === 'html' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Mã HTML
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy('body')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100"
                    >
                      {copied === 'body' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      Copy HTML
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy('full')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                    >
                      {copied === 'full' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      Full HTML
                    </button>
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Tải .html
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveAndOpen}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800"
                    >
                      Lưu &amp; Mở sửa SEO
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 p-5 lg:p-7 overflow-y-auto max-h-[calc(100vh-220px)]">
                {previewMode === 'preview' ? (
                  <SeoHtmlPreview
                    html={result.html}
                    primaryKeyword={result.primaryKeyword}
                    secondaryKeywords={result.secondaryKeywords}
                    locations={[projectAddress, targetLocation, ...parsedLocalAreas].filter(Boolean)}
                    highlightKeywords={true}
                  />
                ) : (
                  <pre className="text-xs font-mono text-slate-800 leading-[1.7] whitespace-pre-wrap break-words bg-slate-50 border border-slate-200 rounded-lg p-4">
                    {result.html}
                  </pre>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
