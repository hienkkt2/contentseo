import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  Copy,
  Download,
  HardHat,
  ImagePlus,
  Loader2,
  MapPin,
  Sparkles,
  Trash2,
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

interface UploadedPhoto {
  id: string;
  fileName: string;
  mimeType: string;
  base64: string;
  previewUrl: string;
  caption: string;
}

const SCOPE_OPTIONS = [
  'Thiết kế kiến trúc',
  'Xây nhà trọn gói',
  'Thiết kế thi công nội thất',
  'Thi công phần thô',
];

const PROVINCE_QUICK = ['Nam Định', 'Ninh Bình', 'Hà Nam'];
const MAX_PHOTOS = 8;

function sanitizeSlugFileName(original: string, index: number): string {
  const withoutExt = original.replace(/\.[^.]+$/, '');
  const slug = toSeoSlug(withoutExt) || `anh-cong-trinh-${index + 1}`;
  return `${slug.slice(0, 60)}.jpg`;
}

async function compressImageFile(file: File, index: number): Promise<UploadedPhoto> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Không đọc được ảnh "${file.name}".`));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Ảnh "${file.name}" không hợp lệ.`));
    el.src = dataUrl;
  });

  const maxEdge = 1024;
  let { width, height } = img;
  if (width > maxEdge || height > maxEdge) {
    const scale = maxEdge / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ nén ảnh.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.72);
  const commaIdx = compressedDataUrl.indexOf(',');
  const base64 = commaIdx !== -1 ? compressedDataUrl.slice(commaIdx + 1) : '';

  return {
    id: `photo-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    fileName: sanitizeSlugFileName(file.name, index),
    mimeType: 'image/jpeg',
    base64,
    previewUrl: compressedDataUrl,
    caption: '',
  };
}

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
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [processingPhotos, setProcessingPhotos] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [projectName, setProjectName] = useState('');
  const [projectAddress, setProjectAddress] = useState('');
  const [targetLocation, setTargetLocation] = useState('Ninh Bình');
  const [localAreasText, setLocalAreasText] = useState('Phường Đông A');
  const [ownerName, setOwnerName] = useState('');
  const [scale, setScale] = useState('');
  const [style, setStyle] = useState('');
  const [scopes, setScopes] = useState<string[]>(['Thiết kế kiến trúc', 'Xây nhà trọn gói']);
  const [timeline, setTimeline] = useState('');
  const [highlights, setHighlights] = useState('');
  const [primaryKeyword, setPrimaryKeyword] = useState('xây nhà trọn gói');
  const [secondaryText, setSecondaryText] = useState(
    'thiết kế nhà đẹp, thi công thực tế, thiết kế thi công nội thất'
  );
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
  const [copied, setCopied] = useState<string | null>(null);

  const photoUrlsMap = useMemo(() => {
    const map: Record<number, string> = {};
    photos.forEach((p, idx) => {
      map[idx + 1] = p.previewUrl;
    });
    return map;
  }, [photos]);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      setError('Vui lòng chọn tệp hình ảnh (JPG, PNG hoặc WebP).');
      return;
    }
    const remaining = MAX_PHOTOS - photos.length;
    if (remaining <= 0) {
      setError(`Bạn đã tải tối đa ${MAX_PHOTOS} ảnh cho mỗi bài dự án.`);
      return;
    }
    const slice = files.slice(0, remaining);
    setProcessingPhotos(true);
    setError(null);
    try {
      const processed = await Promise.all(
        slice.map((f, idx) => compressImageFile(f, photos.length + idx))
      );
      setPhotos((prev) => [...prev, ...processed]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xử lý ảnh tải lên.');
    } finally {
      setProcessingPhotos(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updatePhotoCaption = (id: string, caption: string) => {
    setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, caption } : p)));
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
  };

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
    if (!projectAddress.trim()) {
      setError('Vui lòng nhập Địa chỉ công trình cụ thể để gắn vào Title và toàn bộ thẻ H.');
      return;
    }
    if (!projectName.trim() && photos.length === 0) {
      setError('Vui lòng tải lên ít nhất 1 ảnh công trình hoặc nhập Tên dự án.');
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
        photos:
          photos.length > 0
            ? photos.map((p) => ({
                fileName: p.fileName,
                mimeType: p.mimeType,
                data: p.base64,
                caption: p.caption.trim() || undefined,
              }))
            : undefined,
      });
      setResult(res);
      if (!projectName.trim() && res.projectName) {
        setProjectName(res.projectName);
      }
      setPreviewMode('preview');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo bài viết dự án.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setError('Không thể sao chép vào bộ nhớ tạm.');
    }
  };

  const handleCopy = async (kind: 'body' | 'full') => {
    if (!result) return;
    const text =
      kind === 'body'
        ? result.html
        : wrapFullProjectHtml(result.html, result.seoTitle, result.metaDescription);
    await handleCopyText(kind, text);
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
    const finalName = result.projectName || projectName.trim() || projectAddress.trim();
    const article: ArticleData = {
      id: generateDocId('proj'),
      ownerId: 'company-local',
      title: `${prefix} ${finalName}`,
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
            Viết bài dự án từ ảnh thực tế
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tải ảnh công trình <strong>đã bàn giao</strong> hoặc <strong>đang thi công</strong> lên để hệ thống tự đánh giá kiến trúc, vật liệu, tiến độ và viết bài HTML chuẩn Local SEO — gắn từ khóa &amp; địa điểm vào tiêu đề và toàn bộ thẻ H1/H2/H3.
          </p>
        </div>
      </div>

      <div className="grid xl:grid-cols-[460px_1fr] gap-6 items-start">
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

          {/* Photo upload zone */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-teal-700" />
                Ảnh công trình thực tế ({photos.length}/{MAX_PHOTOS})
              </label>
              {photos.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPhotos([])}
                  className="text-[11px] text-slate-500 hover:text-red-600"
                >
                  Xóa hết ảnh
                </button>
              )}
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (e.dataTransfer.files?.length) {
                  void handleFiles(e.dataTransfer.files);
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer border-2 border-dashed rounded-xl px-4 py-5 text-center transition-colors ${
                dragActive
                  ? 'border-teal-600 bg-teal-50/70'
                  : 'border-slate-300 bg-slate-50/70 hover:border-teal-500 hover:bg-teal-50/30'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleFiles(e.target.files);
                  }
                }}
              />
              {processingPhotos ? (
                <div className="flex items-center justify-center gap-2 text-xs text-teal-700 font-medium">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Đang nén và chuẩn bị ảnh...
                </div>
              ) : (
                <div className="space-y-1">
                  <ImagePlus className="w-6 h-6 text-teal-700 mx-auto" />
                  <p className="text-xs font-medium text-slate-800">
                    Kéo thả hoặc bấm để chọn ảnh công trình
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Hỗ trợ JPG, PNG, WebP (tối đa {MAX_PHOTOS} ảnh). Hệ thống tự nén ảnh gọn nhẹ trước khi đánh giá.
                  </p>
                </div>
              )}
            </div>

            {photos.length > 0 && (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {photos.map((photo, idx) => (
                  <div
                    key={photo.id}
                    className="flex items-center gap-2.5 p-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <div className="relative shrink-0">
                      <img
                        src={photo.previewUrl}
                        alt={photo.fileName}
                        className="w-14 h-14 object-cover rounded-md border border-slate-200"
                      />
                      <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-semibold flex items-center justify-center">
                        {idx + 1}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="text-[11px] font-mono text-slate-500 truncate">
                        {photo.fileName}
                      </p>
                      <input
                        type="text"
                        value={photo.caption}
                        onChange={(e) => updatePhotoCaption(photo.id, e.target.value)}
                        placeholder="Ghi chú góc chụp (tùy chọn, vd: Mặt tiền, Tầng 2)"
                        className="w-full px-2 py-1 text-[11px] bg-white border border-slate-200 rounded focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removePhoto(photo.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded shrink-0"
                      title="Xóa ảnh này"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Địa chỉ công trình cụ thể (bắt buộc để gắn vào Title &amp; thẻ H){' '}
              <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={projectAddress}
              onChange={(e) => setProjectAddress(e.target.value)}
              placeholder="Vd: Đường Trần Hưng Đạo, Phường Nam Định, Ninh Bình"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tên dự án / công trình{' '}
              <span className="text-slate-400 font-normal">
                {photos.length > 0 ? '(để trống AI tự đặt theo ảnh)' : '*'}
              </span>
            </label>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Vd: Biệt thự 2 tầng mái Nhật gia đình anh Hùng"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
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
              Phường / xã lân cận (phủ đều trong mọi thẻ H2/H3)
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
                placeholder="Vd: 5x18m, 3 tầng"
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
                placeholder={photos.length > 0 ? 'Để trống AI tự nhận diện' : 'Vd: Hiện đại'}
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
              Ghi chú thêm về vật liệu / yêu cầu gia chủ (tùy chọn)
            </label>
            <textarea
              rows={2}
              value={highlights}
              onChange={(e) => setHighlights(e.target.value)}
              placeholder="Thông tin bổ sung mà ảnh không thể hiện hết (vd: cọc khoan nhồi, yêu cầu phong thủy, thời gian thi công...)"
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
                Từ khóa phụ (phân bổ cùng địa điểm vào các thẻ H)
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
            disabled={generating || processingPhotos}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {photos.length > 0
                  ? 'Đang đánh giá ảnh & viết bài chuẩn SEO...'
                  : 'Đang viết bài dự án chuẩn SEO...'}
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                {photos.length > 0
                  ? `Đánh giá ${photos.length} ảnh & Viết bài dự án`
                  : 'Tạo bài viết dự án HTML'}
              </>
            )}
          </button>
        </form>

        {/* Output / Preview pane */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden min-h-[580px] flex flex-col">
          {!result ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
                <MapPin className="w-5 h-5" />
              </div>
              <h2 className="text-base font-semibold text-slate-900">
                Gửi ảnh công trình để AI đánh giá &amp; viết bài thực tế
              </h2>
              <p className="text-sm text-slate-500 max-w-md mt-1.5 leading-relaxed">
                Chỉ cần tải <strong>ảnh công trình</strong> và nhập <strong>địa chỉ cụ thể</strong> bên trái. Hệ thống sẽ quan sát ảnh để nhận định kiến trúc, vật liệu hoặc tiến độ thi công, tự viết <strong>alt/chú thích ảnh</strong> và xuất bài HTML với <strong>toàn bộ thẻ H1/H2/H3 chứa cả từ khóa và địa điểm</strong>.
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
                          {' '}· Thẻ H có địa điểm: {analysis.headingsWithLocationCount}/{analysis.h1Count + analysis.h2Count + analysis.h3Count}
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
                        previewMode === 'preview'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Xem trước
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('html')}
                      className={`px-2.5 py-1 text-xs font-medium rounded ${
                        previewMode === 'html'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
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
                      {copied === 'body' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Copy HTML
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy('full')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                    >
                      {copied === 'full' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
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
              <div className="flex-1 p-5 lg:p-7 overflow-y-auto max-h-[calc(100vh-220px)] space-y-6">
                {/* Visual evaluation summary when photos were analyzed */}
                {result.photoEvaluation && (
                  <div className="bg-sky-50/70 border border-sky-200/80 rounded-xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-sky-900 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-sky-700" />
                          Đánh giá thực tế từ ảnh công trình
                        </h3>
                        <p className="text-xs text-slate-700">
                          <strong>Nhận diện:</strong> {result.photoEvaluation.detectedStyle}
                          {result.photoEvaluation.detectedStage && (
                            <>
                              {' '}· <strong>Hiện trạng:</strong> {result.photoEvaluation.detectedStage}
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    {result.photoEvaluation.keyObservations.length > 0 && (
                      <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700 leading-relaxed">
                        {result.photoEvaluation.keyObservations.map((obs, idx) => (
                          <li key={idx}>{obs}</li>
                        ))}
                      </ul>
                    )}

                    {result.photoEvaluation.photoCaptions.length > 0 && (
                      <div className="pt-2 border-t border-sky-200/70 space-y-1.5">
                        <p className="text-[11px] font-semibold text-sky-900">
                          Gợi ý Alt &amp; Chú thích chuẩn SEO cho ảnh đăng web:
                        </p>
                        <div className="space-y-1.5">
                          {result.photoEvaluation.photoCaptions.map((pc) => (
                            <div
                              key={pc.index}
                              className="flex items-start justify-between gap-2 text-[11.5px] bg-white/80 border border-sky-200/60 rounded-lg px-2.5 py-1.5"
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-slate-800">
                                  Ảnh {pc.index}:
                                </span>{' '}
                                <span className="text-slate-600">Alt: “{pc.alt}”</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleCopyText(`alt-${pc.index}`, pc.alt)}
                                className="shrink-0 text-[11px] font-medium text-teal-700 hover:underline"
                              >
                                {copied === `alt-${pc.index}` ? 'Đã chép' : 'Copy Alt'}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {previewMode === 'preview' ? (
                  <SeoHtmlPreview
                    html={result.html}
                    primaryKeyword={result.primaryKeyword}
                    secondaryKeywords={result.secondaryKeywords}
                    locations={[projectAddress, targetLocation, ...parsedLocalAreas].filter(Boolean)}
                    highlightKeywords={true}
                    photoUrls={photoUrlsMap}
                  />
                ) : (
                  <div className="space-y-2">
                    {photos.length > 0 && (
                      <p className="text-[11px] text-slate-500">
                        Khi dán lên WordPress/CMS, chỉ cần tải các file ảnh tương ứng lên Thư viện Media rồi thay đường dẫn <code className="font-mono">src</code> (đã gắn sẵn <code className="font-mono">alt</code> và <code className="font-mono">figcaption</code> chuẩn SEO).
                      </p>
                    )}
                    <pre className="text-xs font-mono text-slate-800 leading-[1.7] whitespace-pre-wrap break-words bg-slate-50 border border-slate-200 rounded-lg p-4">
                      {result.html}
                    </pre>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
