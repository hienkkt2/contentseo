import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bold,
  Building2,
  Check,
  Columns2,
  Copy,
  Download,
  Eye,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  MapPin,
  PenLine,
  Plus,
  Save,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import {
  buildCompanyContactHtml,
  extractDomainHost,
  type CompanyProfile,
} from '../lib/companyProfile';
import { analyzeSeoRealTime, toSeoSlug } from '../lib/seoAnalyzer';
import {
  apiGenerateOutline,
  apiOptimizeMeta,
  apiRewriteSnippet,
  apiStreamArticle,
  apiSuggestAreas,
  apiSuggestKeywords,
} from '../lib/seoApi';
import {
  INTENT_OPTIONS,
  STATUS_OPTIONS,
  TONE_OPTIONS,
  type ArticleData,
  type ArticleStatus,
  type SearchIntent,
  type WritingTone,
} from '../types/seo';
import { OutlineBuilder } from './OutlineBuilder';
import { SeoHtmlPreview } from './SeoHtmlPreview';
import { SeoInspectorPanel } from './SeoInspectorPanel';

interface ArticleEditorStudioProps {
  initialArticle: ArticleData;
  isNew: boolean;
  companyProfile: CompanyProfile;
  onSave: (article: ArticleData, isNew: boolean) => Promise<ArticleData>;
  onBack: () => void;
  onSaveKeywordCluster?: (name: string, primary: string, secondary: string[]) => Promise<void>;
}

type StudioTab = 'setup' | 'outline' | 'content';
type EditorViewMode = 'write' | 'split' | 'preview';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapFullHtmlDocument(bodyHtml: string, title: string, metaDesc: string): string {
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

function stripCodeFences(raw: string): string {
  return raw.replace(/^```html\s*/i, '').replace(/```$/i, '').trim();
}

export function ArticleEditorStudio({
  initialArticle,
  isNew,
  companyProfile,
  onSave,
  onBack,
  onSaveKeywordCluster,
}: ArticleEditorStudioProps) {
  const [draft, setDraft] = useState<ArticleData>(initialArticle);
  const [isNewRecord, setIsNewRecord] = useState<boolean>(isNew);
  const [tab, setTab] = useState<StudioTab>(
    initialArticle.content.trim()
      ? 'content'
      : initialArticle.outline.length > 0
        ? 'outline'
        : 'setup'
  );
  const [viewMode, setViewMode] = useState<EditorViewMode>('split');
  const [highlightKeywords, setHighlightKeywords] = useState<boolean>(true);
  const [kwInput, setKwInput] = useState('');
  const [areaInput, setAreaInput] = useState('');

  // Save state
  const [dirty, setDirty] = useState(isNew);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // AI states
  const [suggestingKws, setSuggestingKws] = useState(false);
  const [suggestedKws, setSuggestedKws] = useState<string[]>([]);
  const [suggestRationale, setSuggestRationale] = useState('');

  const [suggestingAreas, setSuggestingAreas] = useState(false);
  const [suggestedAreas, setSuggestedAreas] = useState<string[]>([]);
  const [suggestAreaNote, setSuggestAreaNote] = useState('');

  const [optimizingMeta, setOptimizingMeta] = useState(false);
  const [titleOptions, setTitleOptions] = useState<string[]>([]);
  const [metaOptions, setMetaOptions] = useState<string[]>([]);

  const [generatingOutline, setGeneratingOutline] = useState(false);
  const [writingArticle, setWritingArticle] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Rewrite snippet modal/bar
  const [rewriteOpen, setRewriteOpen] = useState(false);
  const [rewriteInstruction, setRewriteInstruction] = useState(
    'Lồng ghép từ khóa tự nhiên hơn, câu văn gọn và mạch lạc'
  );
  const [rewriting, setRewriting] = useState(false);
  const [copiedType, setCopiedType] = useState<'body' | 'full' | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const latestDraftRef = useRef(draft);
  const latestIsNewRef = useRef(isNewRecord);

  const allLocations = useMemo(
    () =>
      [draft.targetLocation, ...(draft.localAreas || [])]
        .map((s) => s.trim())
        .filter(Boolean),
    [draft.targetLocation, draft.localAreas]
  );

  const publishingSite =
    draft.publishingSite ||
    companyProfile.defaultSerpDomain ||
    companyProfile.websites[0] ||
    'https://thietkenhanamdinh.com/';

  const availableSisterSites = useMemo(() => {
    const pubNorm = publishingSite.replace(/\/+$/, '').toLowerCase();
    const list = companyProfile.websites.filter(
      (u) => u.replace(/\/+$/, '').toLowerCase() !== pubNorm
    );
    return list;
  }, [companyProfile.websites, publishingSite]);

  const activeExternalSites = useMemo(
    () =>
      draft.externalLinkSites !== undefined
        ? draft.externalLinkSites
        : availableSisterSites,
    [draft.externalLinkSites, availableSisterSites]
  );

  const toggleExternalSite = (url: string) => {
    const exists = activeExternalSites.includes(url);
    const next = exists
      ? activeExternalSites.filter((u) => u !== url)
      : [...activeExternalSites, url];
    updateDraft({ externalLinkSites: next });
  };

  const analysis = useMemo(
    () =>
      analyzeSeoRealTime({
        title: draft.title,
        seoTitle: draft.seoTitle,
        metaDescription: draft.metaDescription,
        slug: draft.slug,
        primaryKeyword: draft.primaryKeyword,
        secondaryKeywords: draft.secondaryKeywords,
        targetLocation: draft.targetLocation,
        localAreas: draft.localAreas,
        publishingSite,
        targetWords: draft.targetWords,
        outline: draft.outline,
        content: draft.content,
      }),
    [
      draft.title,
      draft.seoTitle,
      draft.metaDescription,
      draft.slug,
      draft.primaryKeyword,
      draft.secondaryKeywords,
      draft.targetLocation,
      draft.localAreas,
      publishingSite,
      draft.targetWords,
      draft.outline,
      draft.content,
    ]
  );

  useEffect(() => {
    latestDraftRef.current = {
      ...draft,
      seoScore: analysis.score,
      wordCount: analysis.wordCount,
      keywordCoverage: analysis.keywordCoverageLabel,
    };
  }, [draft, analysis]);

  useEffect(() => {
    latestIsNewRef.current = isNewRecord;
  }, [isNewRecord]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const flashNotice = (msg: string) => {
    setNoticeMsg(msg);
    window.setTimeout(() => setNoticeMsg((curr) => (curr === msg ? null : curr)), 3000);
  };

  const updateDraft = (patch: Partial<ArticleData>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
    setSaveState('idle');
    setErrorMsg(null);
  };

  const persistNow = async (override?: Partial<ArticleData>) => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const payload: ArticleData = {
      ...latestDraftRef.current,
      ...(override || {}),
      title:
        (override?.title ?? latestDraftRef.current.title) ||
        latestDraftRef.current.seoTitle ||
        latestDraftRef.current.primaryKeyword ||
        'Bài viết chưa đặt tên',
    };
    setSaveState('saving');
    setErrorMsg(null);
    try {
      const saved = await onSave(payload, latestIsNewRef.current);
      setIsNewRecord(false);
      latestIsNewRef.current = false;
      setDraft((curr) => ({
        ...curr,
        id: saved.id,
        updatedAt: saved.updatedAt,
        createdAt: saved.createdAt,
        seoScore: saved.seoScore,
        wordCount: saved.wordCount,
        keywordCoverage: saved.keywordCoverage,
      }));
      setDirty(false);
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu bài viết.');
    }
  };

  // Debounced auto-save when dirty & not actively streaming
  useEffect(() => {
    if (!dirty || writingArticle) return;
    if (!draft.primaryKeyword.trim() && !draft.title.trim() && !draft.content.trim()) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void persistNow();
    }, 1800);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [draft, dirty, writingArticle]);

  // Secondary keywords input helper (Enter or comma paste)
  const addSecondaryKeywordsFromString = (raw: string) => {
    const pieces = raw
      .split(/[,\n;]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (pieces.length === 0) return;
    const existingLower = new Set(
      [draft.primaryKeyword, ...draft.secondaryKeywords].map((k) => k.trim().toLowerCase())
    );
    const additions: string[] = [];
    for (const p of pieces) {
      if (!existingLower.has(p.toLowerCase()) && draft.secondaryKeywords.length + additions.length < 20) {
        existingLower.add(p.toLowerCase());
        additions.push(p);
      }
    }
    if (additions.length > 0) {
      updateDraft({ secondaryKeywords: [...draft.secondaryKeywords, ...additions] });
    }
    setKwInput('');
  };

  const removeSecondaryKeyword = (kw: string) => {
    updateDraft({
      secondaryKeywords: draft.secondaryKeywords.filter((k) => k !== kw),
    });
  };

  const handleSuggestKeywords = async () => {
    if (!draft.primaryKeyword.trim()) {
      setErrorMsg('Hãy nhập từ khóa chính trước khi gợi ý từ khóa phụ.');
      return;
    }
    setSuggestingKws(true);
    setErrorMsg(null);
    try {
      const res = await apiSuggestKeywords({
        primaryKeyword: draft.primaryKeyword,
        audience: draft.audience,
        existingKeywords: draft.secondaryKeywords,
      });
      setSuggestedKws(res.secondaryKeywords);
      setSuggestRationale(res.rationale);
      if (res.suggestedIntent) {
        updateDraft({ searchIntent: res.suggestedIntent });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi gợi ý từ khóa.');
    } finally {
      setSuggestingKws(false);
    }
  };

  const handleAddSuggested = (kw: string) => {
    addSecondaryKeywordsFromString(kw);
    setSuggestedKws((prev) => prev.filter((item) => item !== kw));
  };

  const handleAddAllSuggested = () => {
    addSecondaryKeywordsFromString(suggestedKws.join(', '));
    setSuggestedKws([]);
  };

  // Local areas input helper (Enter or comma/newline paste)
  const addLocalAreasFromString = (raw: string) => {
    const pieces = raw
      .split(/[,\n;]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (pieces.length === 0) return;
    const currentAreas = draft.localAreas || [];
    const existingLower = new Set(
      [draft.targetLocation, ...currentAreas].map((k) => k.trim().toLowerCase())
    );
    const additions: string[] = [];
    for (const p of pieces) {
      if (!existingLower.has(p.toLowerCase()) && currentAreas.length + additions.length < 20) {
        existingLower.add(p.toLowerCase());
        additions.push(p);
      }
    }
    if (additions.length > 0) {
      updateDraft({ localAreas: [...currentAreas, ...additions] });
    }
    setAreaInput('');
  };

  const removeLocalArea = (area: string) => {
    updateDraft({
      localAreas: (draft.localAreas || []).filter((a) => a !== area),
    });
  };

  const handleSuggestAreas = async () => {
    if (!draft.targetLocation.trim()) {
      setErrorMsg('Hãy nhập Địa điểm chính trước khi AI gợi ý phường/xã.');
      return;
    }
    setSuggestingAreas(true);
    setErrorMsg(null);
    try {
      const res = await apiSuggestAreas({
        targetLocation: draft.targetLocation.trim(),
        existingAreas: draft.localAreas || [],
      });
      setSuggestedAreas(res.localAreas);
      setSuggestAreaNote(res.note);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi gợi ý phường/xã.');
    } finally {
      setSuggestingAreas(false);
    }
  };

  const handleAddSuggestedArea = (area: string) => {
    addLocalAreasFromString(area);
    setSuggestedAreas((prev) => prev.filter((item) => item !== area));
  };

  const handleAddAllSuggestedAreas = () => {
    addLocalAreasFromString(suggestedAreas.join(', '));
    setSuggestedAreas([]);
  };

  const handleOptimizeMeta = async () => {
    if (!draft.primaryKeyword.trim()) {
      setErrorMsg('Hãy nhập từ khóa chính trước khi tối ưu tiêu đề & mô tả meta.');
      return;
    }
    setOptimizingMeta(true);
    setErrorMsg(null);
    try {
      const res = await apiOptimizeMeta({
        primaryKeyword: draft.primaryKeyword,
        secondaryKeywords: draft.secondaryKeywords,
        targetLocation: draft.targetLocation,
        localAreas: draft.localAreas,
        title: draft.title || draft.seoTitle,
        searchIntent: draft.searchIntent,
        tone: draft.tone,
        audience: draft.audience,
      });
      setTitleOptions(res.seoTitles);
      setMetaOptions(res.metaDescriptions);
      if (!draft.slug.trim() && res.slug) {
        updateDraft({ slug: res.slug });
      }
      if (!draft.seoTitle.trim() && res.seoTitles[0]) {
        updateDraft({
          seoTitle: res.seoTitles[0],
          title: draft.title || res.seoTitles[0],
          slug: res.slug || toSeoSlug(res.seoTitles[0]),
        });
      }
      if (!draft.metaDescription.trim() && res.metaDescriptions[0]) {
        updateDraft({ metaDescription: res.metaDescriptions[0] });
      }
      flashNotice('Đã tạo các phương án tiêu đề và mô tả meta tối ưu SEO.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi tối ưu tiêu đề & meta.');
    } finally {
      setOptimizingMeta(false);
    }
  };

  const handleGenerateOutline = async () => {
    if (!draft.primaryKeyword.trim()) {
      setErrorMsg('Hãy nhập từ khóa chính trước khi tạo dàn ý.');
      return;
    }
    setGeneratingOutline(true);
    setErrorMsg(null);
    try {
      const res = await apiGenerateOutline({
        primaryKeyword: draft.primaryKeyword,
        secondaryKeywords: draft.secondaryKeywords,
        targetLocation: draft.targetLocation,
        localAreas: draft.localAreas,
        searchIntent: draft.searchIntent,
        tone: draft.tone,
        targetWords: draft.targetWords,
        audience: draft.audience,
      });
      const h1Text = res.outline.find((n) => n.level === 'h1')?.text || '';
      const nextPatch: Partial<ArticleData> = {
        outline: res.outline,
        seoTitle: res.seoTitle || draft.seoTitle,
        metaDescription: res.metaDescription || draft.metaDescription,
        slug: res.slug || draft.slug,
        title: draft.title || h1Text || res.seoTitle || draft.primaryKeyword,
        status: draft.content.trim() ? draft.status : 'outlined',
      };
      updateDraft(nextPatch);
      setTab('outline');
      flashNotice('Đã lập xong dàn ý chi tiết kèm phân bổ từ khóa tự nhiên vào các thẻ H.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi tạo dàn ý chi tiết.');
    } finally {
      setGeneratingOutline(false);
    }
  };

  const handleWriteArticle = async () => {
    if (!draft.primaryKeyword.trim() || draft.outline.length === 0) {
      setErrorMsg('Hãy hoàn thiện dàn ý trước khi viết bài hoàn chỉnh.');
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setWritingArticle(true);
    setErrorMsg(null);
    setTab('content');
    setViewMode('split');

    let accumulated = '';
    updateDraft({ content: '' });

    try {
      await apiStreamArticle(
        {
          primaryKeyword: draft.primaryKeyword,
          secondaryKeywords: draft.secondaryKeywords,
          targetLocation: draft.targetLocation,
          localAreas: draft.localAreas,
          publishingSite,
          internalLinkHint: draft.internalLinkHint,
          externalLinkSites: activeExternalSites,
          seoTitle: draft.seoTitle || draft.title,
          metaDescription: draft.metaDescription,
          searchIntent: draft.searchIntent,
          tone: draft.tone,
          targetWords: draft.targetWords,
          audience: draft.audience,
          outline: draft.outline,
        },
        (delta) => {
          accumulated += delta;
          setDraft((prev) => ({
            ...prev,
            content: accumulated,
          }));
        },
        controller.signal
      );

      const cleaned = stripCodeFences(accumulated);
      const finalStatus: ArticleStatus =
        draft.status === 'published' ? 'published' : 'completed';
      setDraft((prev) => ({
        ...prev,
        content: cleaned,
        status: finalStatus,
      }));
      setDirty(true);
      flashNotice('Đã viết xong bài HTML chuẩn SEO từ dàn ý.');
      await persistNow({ content: cleaned, status: finalStatus });
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        flashNotice('Đã dừng tạo bài viết.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Lỗi khi viết bài hoàn chỉnh.');
      }
    } finally {
      setWritingArticle(false);
      abortRef.current = null;
    }
  };

  const insertHtmlSnippet = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = draft.content.slice(start, end) || placeholder;
    const nextContent =
      draft.content.slice(0, start) + before + selected + after + draft.content.slice(end);
    updateDraft({ content: nextContent });
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + before.length + selected.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleRewriteSelection = async () => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const hasSelection = end > start;
    const targetText = hasSelection
      ? draft.content.slice(start, end)
      : draft.content.trim();
    if (!targetText) {
      setErrorMsg('Hãy bôi đen đoạn văn hoặc viết nội dung trước khi tối ưu.');
      return;
    }
    setRewriting(true);
    setErrorMsg(null);
    try {
      const rewritten = await apiRewriteSnippet({
        text: targetText,
        instruction: rewriteInstruction,
        keywords: analysis.missingFromHeadings.length
          ? analysis.missingFromHeadings.slice(0, 3)
          : [draft.primaryKeyword, ...draft.secondaryKeywords.slice(0, 2)],
        targetLocation: draft.targetLocation,
        localAreas: analysis.missingLocationsFromHeadings.length
          ? analysis.missingLocationsFromHeadings.slice(0, 4)
          : draft.localAreas,
        externalLinkSites: activeExternalSites,
        tone: draft.tone,
      });
      if (hasSelection) {
        updateDraft({
          content: draft.content.slice(0, start) + rewritten + draft.content.slice(end),
        });
      } else {
        updateDraft({ content: rewritten });
      }
      setRewriteOpen(false);
      flashNotice('Đã tối ưu lại đoạn văn bản.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể viết lại đoạn văn.');
    } finally {
      setRewriting(false);
    }
  };

  const copyContent = async (type: 'body' | 'full') => {
    const cleanBody = stripCodeFences(draft.content);
    const value =
      type === 'body'
        ? cleanBody
        : wrapFullHtmlDocument(cleanBody, draft.seoTitle || draft.title, draft.metaDescription);
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(type);
      flashNotice(type === 'body' ? 'Đã sao chép mã HTML nội dung (dán thẳng vào CMS/WordPress).' : 'Đã sao chép file HTML đầy đủ kèm thẻ title & meta.');
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      setErrorMsg('Không thể sao chép vào bộ nhớ tạm.');
    }
  };

  const downloadHtmlFile = () => {
    const filenameBase = draft.slug || toSeoSlug(draft.title || draft.primaryKeyword) || 'bai-viet-seo';
    const content = wrapFullHtmlDocument(
      stripCodeFences(draft.content),
      draft.seoTitle || draft.title,
      draft.metaDescription
    );
    const blob = new Blob([content], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenameBase}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveAsCluster = async () => {
    if (!onSaveKeywordCluster || !draft.primaryKeyword.trim()) return;
    try {
      await onSaveKeywordCluster(
        draft.primaryKeyword.trim(),
        draft.primaryKeyword.trim(),
        draft.secondaryKeywords
      );
      flashNotice('Đã lưu bộ từ khóa này vào Kho từ khóa.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu bộ từ khóa.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA]">
      {/* Studio Top Bar */}
      <header className="sticky top-0 z-30 h-[57px] bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 py-1.5 pr-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Danh sách bài viết</span>
          </button>
          <span className="text-slate-300 shrink-0">/</span>
          <input
            type="text"
            value={draft.title}
            onChange={(e) => updateDraft({ title: e.target.value })}
            placeholder="Nhập tiêu đề bài viết..."
            className="min-w-0 flex-1 sm:w-72 lg:w-96 text-sm font-semibold text-slate-900 bg-transparent focus:outline-none truncate"
          />
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
            {saveState === 'saving'
              ? 'Đang lưu...'
              : saveState === 'saved' && !dirty
                ? 'Đã lưu'
                : dirty
                  ? 'Chưa lưu'
                  : ''}
          </span>
          <select
            value={draft.status}
            onChange={(e) => updateDraft({ status: e.target.value as ArticleStatus })}
            aria-label="Trạng thái bài viết"
            className="hidden sm:block text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-teal-600"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void persistNow()}
            disabled={saveState === 'saving'}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {saveState === 'saving' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Lưu bài
          </button>
        </div>
      </header>

      {/* Main Split: Editor Column + Live SEO Inspector */}
      <div className="flex-1 flex flex-col xl:flex-row">
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Workflow Stepper Tabs */}
          <div className="bg-white border-b border-slate-200 px-4 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setTab('setup')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'setup'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                1. Từ khóa &amp; Meta
              </button>
              <button
                type="button"
                onClick={() => setTab('outline')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'outline'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2. Dàn ý &amp; Thẻ H ({draft.outline.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('content')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'content'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                3. Bài viết HTML
              </button>
            </div>

            {tab === 'content' && draft.content && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void copyContent('body')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 whitespace-nowrap"
                  title="Sao chép phần nội dung HTML để dán thẳng vào WordPress/CMS"
                >
                  {copiedType === 'body' ? (
                    <Check className="w-3.5 h-3.5 text-green-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Copy HTML
                </button>
                <button
                  type="button"
                  onClick={() => void copyContent('full')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  title="Sao chép tài liệu HTML hoàn chỉnh gồm <title> và <meta description>"
                >
                  {copiedType === 'full' ? (
                    <Check className="w-3.5 h-3.5 text-green-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Copy full HTML
                </button>
                <button
                  type="button"
                  onClick={downloadHtmlFile}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  title="Tải xuống file .html chuẩn SEO"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải .html
                </button>
              </div>
            )}
          </div>

          {/* Alerts */}
          {(errorMsg || noticeMsg) && (
            <div className="px-4 lg:px-8 pt-4">
              {errorMsg && (
                <div className="flex items-start justify-between gap-3 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  <span>{errorMsg}</span>
                  <button type="button" onClick={() => setErrorMsg(null)} className="shrink-0">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {!errorMsg && noticeMsg && (
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
                  <span>{noticeMsg}</span>
                  <button type="button" onClick={() => setNoticeMsg(null)} className="shrink-0">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 1: KEYWORDS & META SETUP */}
          {tab === 'setup' && (
            <div className="flex-1 px-4 lg:px-8 py-6 max-w-4xl w-full mx-auto space-y-8">
              {/* Keyword Brief Section */}
              <section className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Bộ từ khóa &amp; định hướng nội dung
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Nhập từ khóa chính và phụ để AI lập dàn ý phân bổ tự nhiên vào tiêu đề và các thẻ H.
                    </p>
                  </div>
                  {onSaveKeywordCluster && draft.primaryKeyword.trim() && (
                    <button
                      type="button"
                      onClick={() => void handleSaveAsCluster()}
                      className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
                    >
                      + Lưu vào Kho từ khóa
                    </button>
                  )}
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Từ khóa chính <span className="text-red-600">*</span>
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={draft.primaryKeyword}
                        onChange={(e) => updateDraft({ primaryKeyword: e.target.value })}
                        placeholder="Ví dụ: thiết kế nhà đẹp, xây nhà trọn gói, thi công nội thất..."
                        className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSuggestKeywords()}
                        disabled={suggestingKws || !draft.primaryKeyword.trim()}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        {suggestingKws ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5" />
                        )}
                        AI gợi ý từ khóa phụ
                      </button>
                    </div>
                  </div>

                  {/* Secondary keywords */}
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Từ khóa phụ / LSI (nhấn Enter hoặc dán cách nhau bởi dấu phẩy)
                    </label>
                    <div className="bg-white border border-slate-200 rounded-lg p-2.5 focus-within:border-teal-600 transition-colors">
                      {draft.secondaryKeywords.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {draft.secondaryKeywords.map((kw) => (
                            <span
                              key={kw}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 text-xs text-slate-800"
                            >
                              {kw}
                              <button
                                type="button"
                                onClick={() => removeSecondaryKeyword(kw)}
                                className="text-slate-400 hover:text-red-600"
                                aria-label={`Xóa từ khóa ${kw}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={kwInput}
                          onChange={(e) => setKwInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ',') {
                              e.preventDefault();
                              addSecondaryKeywordsFromString(kwInput);
                            }
                          }}
                          onPaste={(e) => {
                            const text = e.clipboardData.getData('text');
                            if (text.includes(',') || text.includes('\n')) {
                              e.preventDefault();
                              addSecondaryKeywordsFromString(text);
                            }
                          }}
                          placeholder="Thêm từ khóa phụ rồi nhấn Enter..."
                          className="flex-1 text-sm bg-transparent focus:outline-none py-0.5 px-1"
                        />
                        {kwInput.trim() && (
                          <button
                            type="button"
                            onClick={() => addSecondaryKeywordsFromString(kwInput)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50 rounded"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Thêm
                          </button>
                        )}
                      </div>
                    </div>

                    {/* AI suggested secondary keywords */}
                    {suggestedKws.length > 0 && (
                      <div className="mt-3 p-3.5 bg-white border border-teal-200 rounded-lg space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-medium text-teal-900">
                            Gợi ý từ khóa phụ từ AI {suggestRationale && <span className="font-normal text-slate-500">· {suggestRationale}</span>}
                          </p>
                          <button
                            type="button"
                            onClick={handleAddAllSuggested}
                            className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
                          >
                            + Thêm tất cả ({suggestedKws.length})
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {suggestedKws.map((kw) => (
                            <button
                              key={kw}
                              type="button"
                              onClick={() => handleAddSuggested(kw)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-300 text-xs text-slate-700 transition-colors"
                            >
                              <Plus className="w-3 h-3 text-teal-700" />
                              {kw}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Local SEO: Target Location & Wards/Communes */}
                  <div className="md:col-span-2 pt-3 border-t border-slate-100 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-sky-700" />
                        <span className="text-xs font-semibold text-slate-800">
                          SEO theo địa điểm (Local SEO cho thẻ H)
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500">
                        Từ khóa + địa điểm / phường xã sẽ được phân bổ vào H1, H2, H3
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={draft.targetLocation}
                        onChange={(e) => updateDraft({ targetLocation: e.target.value })}
                        placeholder="Địa điểm chính: Ví dụ Ninh Bình, Nam Định, Hà Nội..."
                        className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSuggestAreas()}
                        disabled={suggestingAreas || !draft.targetLocation.trim()}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        {suggestingAreas ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5" />
                        )}
                        AI gợi ý phường/xã
                      </button>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-lg p-2.5 focus-within:border-sky-600 transition-colors">
                      {(draft.localAreas || []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {(draft.localAreas || []).map((area) => (
                            <span
                              key={area}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-50 border border-sky-100 text-xs text-sky-900"
                            >
                              {area}
                              <button
                                type="button"
                                onClick={() => removeLocalArea(area)}
                                className="text-sky-400 hover:text-red-600"
                                aria-label={`Xóa khu vực ${area}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={areaInput}
                          onChange={(e) => setAreaInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ',') {
                              e.preventDefault();
                              addLocalAreasFromString(areaInput);
                            }
                          }}
                          onPaste={(e) => {
                            const text = e.clipboardData.getData('text');
                            if (text.includes(',') || text.includes('\n')) {
                              e.preventDefault();
                              addLocalAreasFromString(text);
                            }
                          }}
                          placeholder="Thêm phường / xã / khu vực (vd: Phường Đông A, Phường Nam Định...) rồi nhấn Enter"
                          className="flex-1 text-sm bg-transparent focus:outline-none py-0.5 px-1"
                        />
                        {areaInput.trim() && (
                          <button
                            type="button"
                            onClick={() => addLocalAreasFromString(areaInput)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50 rounded"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Thêm
                          </button>
                        )}
                      </div>
                    </div>

                    {suggestedAreas.length > 0 && (
                      <div className="p-3.5 bg-white border border-sky-200 rounded-lg space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-medium text-sky-900">
                            Gợi ý phường/xã từ AI{' '}
                            {suggestAreaNote && (
                              <span className="font-normal text-slate-500">· {suggestAreaNote}</span>
                            )}
                          </p>
                          <button
                            type="button"
                            onClick={handleAddAllSuggestedAreas}
                            className="text-xs font-semibold text-sky-700 hover:text-sky-900 whitespace-nowrap"
                          >
                            + Thêm tất cả ({suggestedAreas.length})
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {suggestedAreas.map((area) => (
                            <button
                              key={area}
                              type="button"
                              onClick={() => handleAddSuggestedArea(area)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-xs text-slate-700 transition-colors"
                            >
                              <Plus className="w-3 h-3 text-sky-700" />
                              {area}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Ý định tìm kiếm (Search Intent)
                    </label>
                    <select
                      value={draft.searchIntent}
                      onChange={(e) =>
                        updateDraft({ searchIntent: e.target.value as SearchIntent })
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                    >
                      {INTENT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Giọng văn
                      </label>
                      <select
                        value={draft.tone}
                        onChange={(e) => updateDraft({ tone: e.target.value as WritingTone })}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                      >
                        {TONE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Số từ mục tiêu
                      </label>
                      <select
                        value={draft.targetWords}
                        onChange={(e) =>
                          updateDraft({ targetWords: Number(e.target.value) || 1200 })
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 font-mono tabular-nums"
                      >
                        <option value={800}>800 từ</option>
                        <option value={1200}>1.200 từ</option>
                        <option value={1800}>1.800 từ</option>
                        <option value={2500}>2.500 từ</option>
                      </select>
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Đối tượng độc giả / Ghi chú thương hiệu (tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={draft.audience}
                      onChange={(e) => updateDraft({ audience: e.target.value })}
                      placeholder="Ví dụ: Gia chủ tại Nam Định, Ninh Bình, tránh dùng từ ngữ quá hàn lâm..."
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                    />
                  </div>

                  {/* Internal & Cross-site Links Config */}
                  <div className="md:col-span-2 pt-3 border-t border-slate-100 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Link2 className="w-3.5 h-3.5 text-teal-700" />
                        <span className="text-xs font-semibold text-slate-800">
                          Liên kết nội bộ &amp; Website khác cùng hệ thống
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500">
                        AI sẽ tự động chèn cả liên kết nội bộ lẫn liên kết chéo khi viết bài
                      </span>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Trang đăng bài chính (liên kết nội bộ)
                        </label>
                        <select
                          value={publishingSite}
                          onChange={(e) => {
                            const nextPub = e.target.value;
                            const nextPubNorm = nextPub.replace(/\/+$/, '').toLowerCase();
                            const nextSister = companyProfile.websites.filter(
                              (u) => u.replace(/\/+$/, '').toLowerCase() !== nextPubNorm
                            );
                            updateDraft({
                              publishingSite: nextPub,
                              externalLinkSites: nextSister,
                            });
                          }}
                          className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                        >
                          {companyProfile.websites.map((site) => (
                            <option key={site} value={site}>
                              {extractDomainHost(site)} ({site})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          URL bài viết nội bộ gợi ý (tùy chọn)
                        </label>
                        <input
                          type="text"
                          value={draft.internalLinkHint || ''}
                          onChange={(e) => updateDraft({ internalLinkHint: e.target.value })}
                          placeholder="Ví dụ: /mau-thiet-ke-nha-pho, /bao-gia-thiet-ke"
                          className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                        />
                      </div>
                    </div>

                    {availableSisterSites.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-medium text-slate-600">
                          Chèn liên kết chéo sang website khác của công ty:
                        </p>
                        <div className="flex flex-wrap gap-3">
                          {availableSisterSites.map((site) => {
                            const checked = activeExternalSites.includes(site);
                            return (
                              <label
                                key={site}
                                className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleExternalSite(site)}
                                  className="accent-teal-700 w-3.5 h-3.5 rounded"
                                />
                                <span className="font-mono text-[11.5px]">{extractDomainHost(site)}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Title, Meta & Slug Section */}
              <section className="space-y-4 pt-6 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Tiêu đề SEO, Mô tả Meta &amp; URL Slug
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Có thể tự viết hoặc để AI đề xuất nhiều phương án đạt chuẩn độ dài hiển thị Google.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleOptimizeMeta()}
                    disabled={optimizingMeta || !draft.primaryKeyword.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {optimizingMeta ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5 text-teal-700" />
                    )}
                    Tối ưu tiêu đề &amp; meta bằng AI
                  </button>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-700">Tiêu đề SEO (Title tag)</label>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        draft.seoTitle.trim().length >= 45 && draft.seoTitle.trim().length <= 65
                          ? 'text-green-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {draft.seoTitle.trim().length}/60 ký tự
                    </span>
                  </div>
                  <input
                    type="text"
                    value={draft.seoTitle}
                    onChange={(e) => updateDraft({ seoTitle: e.target.value })}
                    placeholder="Ví dụ: Thiết kế nhà đẹp tại Phường Đông A, Ninh Bình – Nhà Mới"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                  {titleOptions.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {titleOptions.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => updateDraft({ seoTitle: opt, title: draft.title || opt })}
                          className={`w-full text-left px-3 py-2 rounded-md border text-xs flex items-center justify-between gap-3 transition-colors ${
                            draft.seoTitle === opt
                              ? 'border-teal-600 bg-teal-50/70 text-teal-950'
                              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <span className="min-w-0 truncate">{opt}</span>
                          <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                            {opt.length} kt
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-700">Mô tả Meta (Meta Description)</label>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        draft.metaDescription.trim().length >= 130 &&
                        draft.metaDescription.trim().length <= 165
                          ? 'text-green-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {draft.metaDescription.trim().length}/158 ký tự
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={draft.metaDescription}
                    onChange={(e) => updateDraft({ metaDescription: e.target.value })}
                    placeholder="Tóm tắt hấp dẫn 135–160 ký tự, lồng ghép tự nhiên từ khóa chính và phụ..."
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 resize-none"
                  />
                  {metaOptions.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {metaOptions.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => updateDraft({ metaDescription: opt })}
                          className={`w-full text-left px-3 py-2 rounded-md border text-xs flex items-start justify-between gap-3 transition-colors ${
                            draft.metaDescription === opt
                              ? 'border-teal-600 bg-teal-50/70 text-teal-950'
                              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <span className="leading-relaxed">{opt}</span>
                          <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums pt-0.5">
                            {opt.length} kt
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-700">Đường dẫn URL (Slug)</label>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft({
                          slug: toSeoSlug(draft.seoTitle || draft.primaryKeyword),
                        })
                      }
                      className="text-[11px] font-medium text-teal-700 hover:text-teal-900"
                    >
                      Tạo từ tiêu đề
                    </button>
                  </div>
                  <div className="flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden focus-within:border-teal-600">
                    <span className="px-3 py-2 text-xs text-slate-400 bg-slate-50 border-r border-slate-200 font-mono">
                      /
                    </span>
                    <input
                      type="text"
                      value={draft.slug}
                      onChange={(e) => updateDraft({ slug: toSeoSlug(e.target.value) })}
                      placeholder="duong-dan-bai-viet-chuan-seo"
                      className="flex-1 px-3 py-2 text-sm font-mono text-slate-800 bg-transparent focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-4 flex flex-wrap items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setTab('outline')}
                    className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    Tự soạn dàn ý
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleGenerateOutline()}
                    disabled={generatingOutline || !draft.primaryKeyword.trim()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors"
                  >
                    {generatingOutline ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Đang lập dàn ý chi tiết...
                      </>
                    ) : (
                      <>
                        <Wand2 className="w-4 h-4" />
                        Tạo dàn ý &amp; phân bổ từ khóa
                      </>
                    )}
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: OUTLINE BUILDER */}
          {tab === 'outline' && (
            <div className="flex-1 px-4 lg:px-8 py-6 max-w-4xl w-full mx-auto">
              <OutlineBuilder
                primaryKeyword={draft.primaryKeyword}
                secondaryKeywords={draft.secondaryKeywords}
                targetLocation={draft.targetLocation}
                localAreas={draft.localAreas || []}
                outline={draft.outline}
                onChangeOutline={(next) => updateDraft({ outline: next })}
                onGenerateOutline={() => void handleGenerateOutline()}
                onWriteArticle={() => void handleWriteArticle()}
                isGeneratingOutline={generatingOutline}
                isWritingArticle={writingArticle}
              />
            </div>
          )}

          {/* TAB 3: FULL ARTICLE EDITOR */}
          {tab === 'content' && (
            <div className="flex-1 flex flex-col">
              {/* Formatting & AI Toolbar */}
              <div className="px-4 lg:px-6 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-0.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => insertHtmlSnippet('\n<h2>', '</h2>\n', 'Tiêu đề H2')}
                    className="p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 rounded"
                    title="Chèn thẻ <h2>"
                  >
                    <Heading2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertHtmlSnippet('\n<h3>', '</h3>\n', 'Tiêu đề H3')}
                    className="p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 rounded"
                    title="Chèn thẻ <h3>"
                  >
                    <Heading3 className="w-4 h-4" />
                  </button>
                  <span className="w-px h-4 bg-slate-200 mx-1" />
                  <button
                    type="button"
                    onClick={() => insertHtmlSnippet('<strong>', '</strong>', 'chữ in đậm')}
                    className="p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 rounded"
                    title="Thẻ <strong>"
                  >
                    <Bold className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertHtmlSnippet('<em>', '</em>', 'chữ in nghiêng')}
                    className="p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 rounded"
                    title="Thẻ <em>"
                  >
                    <Italic className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertHtmlSnippet('\n<ul>\n  <li>', '</li>\n</ul>\n', 'Mục danh sách')
                    }
                    className="p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 rounded"
                    title="Chèn danh sách <ul>"
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertHtmlSnippet('\n<ol>\n  <li>', '</li>\n</ol>\n', 'Bước thực hiện')
                    }
                    className="p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 rounded"
                    title="Chèn danh sách <ol>"
                  >
                    <ListOrdered className="w-4 h-4" />
                  </button>
                  <span className="w-px h-4 bg-slate-200 mx-1" />
                  <details className="relative inline-block">
                    <summary
                      className="list-none cursor-pointer p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 rounded flex items-center"
                      title="Chèn liên kết nội bộ hoặc sang website khác"
                    >
                      <Link2 className="w-4 h-4" />
                    </summary>
                    <div className="absolute left-0 mt-1.5 z-20 w-72 bg-white border border-slate-200 rounded-lg shadow-lg p-1.5 space-y-0.5 text-xs">
                      <button
                        type="button"
                        onClick={(e) => {
                          insertHtmlSnippet(
                            '<a href="/duong-dan-bai-viet">',
                            '</a>',
                            'xem thêm dịch vụ liên quan'
                          );
                          e.currentTarget.closest('details')?.removeAttribute('open');
                        }}
                        className="w-full text-left px-2.5 py-2 rounded hover:bg-slate-50 text-slate-800"
                      >
                        <p className="font-medium">Liên kết nội bộ</p>
                        <p className="text-[11px] text-slate-500 font-mono truncate">
                          /duong-dan ({extractDomainHost(publishingSite)})
                        </p>
                      </button>
                      {availableSisterSites.length > 0 && (
                        <div className="border-t border-slate-100 my-1 pt-1">
                          <p className="px-2.5 py-1 text-[10px] font-medium text-slate-400">
                            Liên kết sang website khác của công ty
                          </p>
                          {availableSisterSites.map((site) => {
                            const safeUrl = /^https?:\/\//i.test(site) ? site : `https://${site}`;
                            const host = extractDomainHost(site);
                            const anchor = host.includes('xaynhatrongoi')
                              ? 'xây nhà trọn gói Nhà Mới'
                              : host.includes('thietkenha')
                                ? 'thiết kế nhà đẹp Nhà Mới'
                                : 'mẫu nhà đẹp Nhà Mới';
                            return (
                              <button
                                key={site}
                                type="button"
                                onClick={(e) => {
                                  insertHtmlSnippet(
                                    `<a href="${safeUrl}" target="_blank" rel="noopener">`,
                                    '</a>',
                                    anchor
                                  );
                                  e.currentTarget.closest('details')?.removeAttribute('open');
                                }}
                                className="w-full text-left px-2.5 py-1.5 rounded hover:bg-teal-50 text-slate-700"
                              >
                                <p className="font-medium text-teal-800 truncate">{host}</p>
                                <p className="text-[10px] text-slate-500 font-mono truncate">{safeUrl}</p>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </details>
                  <button
                    type="button"
                    onClick={() =>
                      insertHtmlSnippet(
                        '\n<figure>\n  <img src="https://example.com/anh.jpg" alt="',
                        '" />\n  <figcaption>Chú thích ảnh</figcaption>\n</figure>\n',
                        'Mô tả ảnh chứa từ khóa'
                      )
                    }
                    className="p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 rounded"
                    title="Chèn thẻ <figure> + <img alt>"
                  >
                    <ImageIcon className="w-4 h-4" />
                  </button>
                  <span className="w-px h-4 bg-slate-200 mx-1" />
                  <button
                    type="button"
                    onClick={() => setRewriteOpen((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded"
                    title="Tối ưu lại đoạn HTML bôi đen bằng AI"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Tối ưu đoạn
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const block = buildCompanyContactHtml(companyProfile);
                      const next = draft.content.trim()
                        ? `${draft.content.trimEnd()}\n\n${block}`
                        : block;
                      updateDraft({ content: next });
                      flashNotice(`Đã chèn khung liên hệ HTML của ${companyProfile.name}.`);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white rounded border border-transparent hover:border-slate-200"
                    title={`Chèn khung liên hệ HTML của ${companyProfile.name}`}
                  >
                    <Building2 className="w-3.5 h-3.5 text-teal-700" />
                    <span className="hidden sm:inline">Chèn liên hệ</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setHighlightKeywords((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border transition-colors ${
                      highlightKeywords
                        ? 'bg-teal-50 border-teal-200 text-teal-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                    title="Đánh dấu vị trí từ khóa chính và phụ trong xem trước"
                  >
                    <Highlighter className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Đánh dấu từ khóa</span>
                  </button>

                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/70 rounded-md">
                    <button
                      type="button"
                      onClick={() => setViewMode('write')}
                      className={`p-1 rounded ${
                        viewMode === 'write' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                      }`}
                      title="Chỉ sửa mã HTML"
                    >
                      <PenLine className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('split')}
                      className={`hidden md:block p-1 rounded ${
                        viewMode === 'split' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                      }`}
                      title="Chia đôi mã HTML và xem trước"
                    >
                      <Columns2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('preview')}
                      className={`p-1 rounded ${
                        viewMode === 'preview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                      }`}
                      title="Xem trước bài viết"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {writingArticle ? (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-md hover:bg-red-700 whitespace-nowrap"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      Dừng
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleWriteArticle()}
                      disabled={draft.outline.length === 0 || !draft.primaryKeyword.trim()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      {draft.content.trim() ? 'Viết lại HTML' : 'Viết bài HTML'}
                    </button>
                  )}
                </div>
              </div>

              {/* Inline Rewrite Bar */}
              {rewriteOpen && (
                <div className="px-4 lg:px-6 py-3 bg-teal-50/60 border-b border-teal-200 flex flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    value={rewriteInstruction}
                    onChange={(e) => setRewriteInstruction(e.target.value)}
                    placeholder="Yêu cầu chỉnh sửa (bôi đen đoạn HTML cần sửa hoặc áp dụng toàn bài)..."
                    className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-600"
                  />
                  <button
                    type="button"
                    onClick={() => void handleRewriteSelection()}
                    disabled={rewriting}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    {rewriting && <Loader2 className="w-3 h-3 animate-spin" />}
                    Áp dụng AI
                  </button>
                  <button
                    type="button"
                    onClick={() => setRewriteOpen(false)}
                    className="text-xs text-slate-600 hover:text-slate-900 px-2"
                  >
                    Hủy
                  </button>
                </div>
              )}

              {/* Editor + Preview panes */}
              <div
                className={`flex-1 grid min-h-[540px] ${
                  viewMode === 'split' ? 'md:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {viewMode !== 'preview' && (
                  <div
                    className={`bg-white flex flex-col ${
                      viewMode === 'split' ? 'border-b md:border-b-0 md:border-r border-slate-200' : ''
                    }`}
                  >
                    <div className="px-5 py-2 border-b border-slate-100 bg-slate-50/60 text-[11px] font-mono text-slate-500 flex items-center justify-between">
                      <span>Mã HTML sạch (sẵn sàng dán vào CMS / WordPress)</span>
                      <span className="tabular-nums">{draft.content.length} kt</span>
                    </div>
                    <textarea
                      ref={textareaRef}
                      value={draft.content}
                      onChange={(e) => updateDraft({ content: e.target.value })}
                      spellCheck={false}
                      placeholder={
                        draft.outline.length > 0
                          ? 'Nhấn "Viết bài HTML" ở thanh trên để AI xuất mã HTML sạch bám sát dàn ý đã duyệt, hoặc tự soạn HTML tại đây...'
                          : 'Hãy chuyển sang bước "2. Dàn ý & Thẻ H" để lập dàn ý trước khi viết, hoặc dán mã HTML bài viết tại đây...'
                      }
                      className="flex-1 w-full p-5 text-[13px] leading-[1.7] text-slate-800 font-mono resize-none focus:outline-none min-h-[480px]"
                    />
                  </div>
                )}

                {viewMode !== 'write' && (
                  <div className="bg-white overflow-y-auto p-5 lg:p-8 max-h-[calc(100vh-170px)]">
                    {writingArticle && (
                      <p className="text-xs text-teal-700 font-medium mb-4 inline-flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Đang tạo mã HTML trực tiếp theo dàn ý...
                      </p>
                    )}
                    {highlightKeywords && draft.content.trim() && (
                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 pb-4 mb-4 border-b border-slate-100">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-xs bg-teal-200" />
                          Từ khóa chính
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-xs bg-amber-200" />
                          Từ khóa phụ
                        </span>
                        {allLocations.length > 0 && (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-sky-200" />
                            Địa điểm / Phường xã
                          </span>
                        )}
                      </div>
                    )}
                    <SeoHtmlPreview
                      html={draft.content}
                      primaryKeyword={draft.primaryKeyword}
                      secondaryKeywords={draft.secondaryKeywords}
                      locations={allLocations}
                      highlightKeywords={highlightKeywords}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Persistent Real-time SEO Inspector */}
        <SeoInspectorPanel
          analysis={analysis}
          seoTitle={draft.seoTitle}
          metaDescription={draft.metaDescription}
          slug={draft.slug}
          primaryKeyword={draft.primaryKeyword}
          companyWebsites={companyProfile.websites}
          defaultSerpDomain={companyProfile.defaultSerpDomain}
        />
      </div>
    </div>
  );
}
