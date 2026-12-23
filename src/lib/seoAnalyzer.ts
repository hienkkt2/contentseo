import type {
  KeywordMetric,
  LocationMetric,
  OutlineNode,
  SeoAnalysisResult,
  SeoCheckItem,
} from '../types/seo';

export function removeVietnameseDiacritics(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export function toSeoSlug(input: string): string {
  return removeVietnameseDiacritics(input)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function countKeywordOccurrences(text: string, keyword: string): number {
  const cleanKw = keyword.trim().toLowerCase();
  if (!cleanKw || !text) return 0;
  const hay = text.toLowerCase();
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = hay.indexOf(cleanKw, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + cleanKw.length;
  }
  return count;
}

export function containsKeyword(text: string, keyword: string): boolean {
  if (!keyword.trim() || !text) return false;
  return text.toLowerCase().includes(keyword.trim().toLowerCase());
}

function isLikelyHtml(input: string): boolean {
  return /<\s*(h[1-6]|p|ul|ol|li|div|article|section|strong|em|figure|blockquote)\b/i.test(input);
}

export function stripContentToPlainText(raw: string): string {
  if (!raw) return '';
  if (isLikelyHtml(raw)) {
    // Strip script/style blocks first, then extract text safely via regex + entity decode
    const cleaned = raw
      .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|h[1-6]|li|div|blockquote|figcaption)>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned;
  }
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, ' $1 ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countWords(text: string): number {
  const clean = stripContentToPlainText(text);
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

interface ParsedHeading {
  level: 'h1' | 'h2' | 'h3';
  text: string;
}

export function extractHeadingsFromContent(raw: string): ParsedHeading[] {
  if (!raw) return [];
  if (isLikelyHtml(raw)) {
    const headings: ParsedHeading[] = [];
    const regex = /<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(raw)) !== null) {
      const level = match[1].toLowerCase() as 'h1' | 'h2' | 'h3';
      const text = stripContentToPlainText(match[2]);
      if (text) headings.push({ level, text });
    }
    return headings;
  }
  const lines = raw.split(/\r?\n/);
  const headings: ParsedHeading[] = [];
  for (const line of lines) {
    const match = line.match(/^(#{1,3})\s+(.+?)\s*#*$/);
    if (match) {
      const level = match[1].length === 1 ? 'h1' : match[1].length === 2 ? 'h2' : 'h3';
      headings.push({
        level,
        text: match[2].replace(/\*\*/g, '').replace(/__/g, '').trim(),
      });
    }
  }
  return headings;
}

function getParagraphs(raw: string): string[] {
  if (isLikelyHtml(raw)) {
    const paras: string[] = [];
    const regex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(raw)) !== null) {
      const txt = stripContentToPlainText(match[1]);
      if (txt) paras.push(txt);
    }
    return paras;
  }
  return raw
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p && !p.startsWith('#') && !p.startsWith('-') && !p.startsWith('*') && !/^\d+\./.test(p))
    .map((p) => stripContentToPlainText(p));
}

export function analyzeSeoRealTime(input: {
  title: string;
  seoTitle: string;
  metaDescription: string;
  slug: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  targetLocation?: string;
  localAreas?: string[];
  publishingSite?: string;
  targetWords: number;
  outline: OutlineNode[];
  content: string;
}): SeoAnalysisResult {
  const primary = input.primaryKeyword.trim();
  const secondaries = Array.from(
    new Set(
      input.secondaryKeywords
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && s.toLowerCase() !== primary.toLowerCase())
    )
  );
  const allKeywords = primary ? [primary, ...secondaries] : secondaries;

  const mainLocation = (input.targetLocation || '').trim();
  const subAreas = Array.from(
    new Set(
      (input.localAreas || [])
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && s.toLowerCase() !== mainLocation.toLowerCase())
    )
  );
  const allLocations = mainLocation ? [mainLocation, ...subAreas] : subAreas;

  const plainBody = stripContentToPlainText(input.content);
  const words = plainBody ? plainBody.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const readingTimeMinutes = Math.max(1, Math.round(wordCount / 220));
  const first100Words = words.slice(0, 100).join(' ');

  const parsedHeadings = extractHeadingsFromContent(input.content);
  const activeHeadings: ParsedHeading[] =
    parsedHeadings.length > 0
      ? parsedHeadings
      : input.outline.map((node) => ({ level: node.level, text: node.text }));
  const usingOutlineSource = parsedHeadings.length === 0 && input.outline.length > 0;

  const h1List = activeHeadings.filter((h) => h.level === 'h1');
  const h2List = activeHeadings.filter((h) => h.level === 'h2');
  const h3List = activeHeadings.filter((h) => h.level === 'h3');
  const subHeadings = [...h2List, ...h3List];

  const effectiveSlug = input.slug.trim();
  const slugNormalized = removeVietnameseDiacritics(effectiveSlug).replace(/-/g, ' ');
  const primarySlugNorm = removeVietnameseDiacritics(primary);

  const keywordMetrics: KeywordMetric[] = allKeywords.map((kw, idx) => {
    const isPrimary = idx === 0 && primary.length > 0;
    const kwWordCount = Math.max(1, kw.split(/\s+/).filter(Boolean).length);
    const totalCount = wordCount > 0 ? countKeywordOccurrences(plainBody, kw) : 0;
    const density = wordCount > 0 ? (totalCount * kwWordCount * 100) / wordCount : 0;
    const kwNorm = removeVietnameseDiacritics(kw);

    return {
      keyword: kw,
      isPrimary,
      inTitle: containsKeyword(input.seoTitle, kw),
      inMeta: containsKeyword(input.metaDescription, kw),
      inSlug: kwNorm.length > 0 && slugNormalized.includes(kwNorm),
      inH1: h1List.some((h) => containsKeyword(h.text, kw)),
      inH2H3Count: subHeadings.filter((h) => containsKeyword(h.text, kw)).length,
      totalCount,
      density: Math.round(density * 100) / 100,
      inFirst100Words: containsKeyword(first100Words, kw),
    };
  });

  const primaryMetric = primary ? keywordMetrics[0] : null;
  const secondaryMetrics = primary ? keywordMetrics.slice(1) : keywordMetrics;
  const primaryDensity = primaryMetric ? primaryMetric.density : 0;

  const coveredInHeadings = keywordMetrics.filter(
    (m) => m.inH1 || m.inH2H3Count > 0
  ).length;
  const missingFromHeadings = keywordMetrics
    .filter((m) => !m.inH1 && m.inH2H3Count === 0)
    .map((m) => m.keyword);

  const coveredKeywords =
    wordCount > 0
      ? keywordMetrics.filter((m) => m.totalCount > 0 || m.inTitle || m.inH1 || m.inH2H3Count > 0).length
      : keywordMetrics.filter((m) => m.inTitle || m.inMeta || m.inH1 || m.inH2H3Count > 0).length;

  const locationMetrics: LocationMetric[] = allLocations.map((area, idx) => {
    const isMain = idx === 0 && mainLocation.length > 0;
    const totalCount = wordCount > 0 ? countKeywordOccurrences(plainBody, area) : 0;
    return {
      area,
      isMain,
      inTitle: containsKeyword(input.seoTitle, area),
      inMeta: containsKeyword(input.metaDescription, area),
      inH1: h1List.some((h) => containsKeyword(h.text, area)),
      inH2H3Count: subHeadings.filter((h) => containsKeyword(h.text, area)).length,
      totalCount,
    };
  });

  const locationCoveredInHeadings = locationMetrics.filter(
    (m) => m.inH1 || m.inH2H3Count > 0
  ).length;
  const missingLocationsFromHeadings = locationMetrics
    .filter((m) => !m.inH1 && m.inH2H3Count === 0)
    .map((m) => m.area);
  const headingsWithLocationCount = activeHeadings.filter((h) =>
    allLocations.some((loc) => containsKeyword(h.text, loc))
  ).length;
  const subHeadingsWithComboCount = subHeadings.filter(
    (h) =>
      allKeywords.some((kw) => containsKeyword(h.text, kw)) &&
      allLocations.some((loc) => containsKeyword(h.text, loc))
  ).length;

  const checks: SeoCheckItem[] = [];

  // === META & TITLE CHECKS (30 pts) ===
  const seoTitleLen = input.seoTitle.trim().length;
  checks.push({
    id: 'seo-title-length',
    category: 'meta',
    label: 'Độ dài tiêu đề SEO (50–60 ký tự)',
    status: seoTitleLen >= 45 && seoTitleLen <= 65 ? 'pass' : seoTitleLen > 0 ? 'warn' : 'fail',
    detail:
      seoTitleLen === 0
        ? 'Chưa có tiêu đề SEO.'
        : seoTitleLen >= 45 && seoTitleLen <= 65
          ? `${seoTitleLen} ký tự — hiển thị đẹp trên Google.`
          : seoTitleLen < 45
            ? `${seoTitleLen} ký tự — hơi ngắn, nên bổ sung thêm ý thu hút.`
            : `${seoTitleLen} ký tự — có thể bị Google cắt bớt.`,
    points: seoTitleLen >= 45 && seoTitleLen <= 65 ? 8 : seoTitleLen > 0 ? 4 : 0,
    maxPoints: 8,
  });

  const primaryInTitle = primary ? containsKeyword(input.seoTitle, primary) : false;
  const titlePos = primary && primaryInTitle ? input.seoTitle.toLowerCase().indexOf(primary.toLowerCase()) : -1;
  checks.push({
    id: 'primary-in-title',
    category: 'meta',
    label: 'Từ khóa chính trong tiêu đề SEO',
    status: primaryInTitle && titlePos <= 28 ? 'pass' : primaryInTitle ? 'warn' : 'fail',
    detail: !primary
      ? 'Hãy nhập từ khóa chính trước.'
      : primaryInTitle && titlePos <= 28
        ? 'Xuất hiện tự nhiên ở nửa đầu tiêu đề.'
        : primaryInTitle
          ? 'Có trong tiêu đề, nên đưa gần đầu hơn nếu tự nhiên.'
          : `Thiếu "${primary}" trong tiêu đề SEO.`,
    points: primaryInTitle && titlePos <= 28 ? 8 : primaryInTitle ? 5 : 0,
    maxPoints: 8,
  });

  const metaLen = input.metaDescription.trim().length;
  checks.push({
    id: 'meta-length',
    category: 'meta',
    label: 'Độ dài mô tả Meta (135–160 ký tự)',
    status: metaLen >= 130 && metaLen <= 165 ? 'pass' : metaLen > 0 ? 'warn' : 'fail',
    detail:
      metaLen === 0
        ? 'Chưa có mô tả meta.'
        : metaLen >= 130 && metaLen <= 165
          ? `${metaLen} ký tự — chuẩn hiển thị SERP.`
          : metaLen < 130
            ? `${metaLen} ký tự — nên viết dài hơn (135–160 ký tự).`
            : `${metaLen} ký tự — quá dài, dễ bị cắt trên di động.`,
    points: metaLen >= 130 && metaLen <= 165 ? 6 : metaLen > 0 ? 3 : 0,
    maxPoints: 6,
  });

  const primaryInMeta = primary ? containsKeyword(input.metaDescription, primary) : false;
  const anySecondaryInMeta = secondaries.some((kw) => containsKeyword(input.metaDescription, kw));
  checks.push({
    id: 'keywords-in-meta',
    category: 'meta',
    label: 'Từ khóa chính & phụ trong mô tả Meta',
    status:
      primaryInMeta && (secondaries.length === 0 || anySecondaryInMeta)
        ? 'pass'
        : primaryInMeta
          ? 'warn'
          : 'fail',
    detail: !primary
      ? 'Chưa nhập từ khóa chính.'
      : primaryInMeta && (secondaries.length === 0 || anySecondaryInMeta)
        ? 'Đã lồng ghép cả từ khóa chính và phụ tự nhiên.'
        : primaryInMeta
          ? 'Đã có từ khóa chính; gợi ý thêm 1 từ khóa phụ.'
          : 'Chưa chứa từ khóa chính trong mô tả meta.',
    points:
      primaryInMeta && (secondaries.length === 0 || anySecondaryInMeta)
        ? 4
        : primaryInMeta
          ? 2
          : 0,
    maxPoints: 4,
  });

  const slugHasPrimary = primarySlugNorm.length > 0 && slugNormalized.includes(primarySlugNorm);
  checks.push({
    id: 'slug-primary',
    category: 'meta',
    label: 'URL Slug ngắn gọn chứa từ khóa chính',
    status: slugHasPrimary && effectiveSlug.length <= 75 ? 'pass' : effectiveSlug ? 'warn' : 'fail',
    detail: !effectiveSlug
      ? 'Chưa có đường dẫn URL slug.'
      : slugHasPrimary
        ? `/${effectiveSlug} — chuẩn SEO không dấu.`
        : 'Đường dẫn URL chưa chứa từ khóa chính.',
    points: slugHasPrimary && effectiveSlug.length <= 75 ? 4 : effectiveSlug ? 1 : 0,
    maxPoints: 4,
  });

  // === HEADINGS & KEYWORD ALLOCATION CHECKS (30 pts) ===
  const h1HasPrimary = primary ? h1List.some((h) => containsKeyword(h.text, primary)) : false;
  const srcNote = usingOutlineSource ? ' (từ dàn ý)' : '';
  checks.push({
    id: 'h1-check',
    category: 'headings',
    label: 'Duy nhất 1 thẻ <h1> chứa từ khóa chính',
    status: h1List.length === 1 && h1HasPrimary ? 'pass' : h1List.length > 0 ? 'warn' : 'fail',
    detail:
      h1List.length === 0
        ? 'Chưa có thẻ H1.'
        : h1List.length > 1
          ? `Có ${h1List.length} thẻ H1 — chỉ nên giữ đúng 1 thẻ H1.`
          : h1HasPrimary
            ? `Đúng 1 thẻ H1 và có từ khóa chính${srcNote}.`
            : `Có 1 thẻ H1 nhưng thiếu từ khóa chính${srcNote}.`,
    points: h1List.length === 1 && h1HasPrimary ? 8 : h1List.length > 0 ? 4 : 0,
    maxPoints: 8,
  });

  checks.push({
    id: 'h-structure',
    category: 'headings',
    label: 'Cấu trúc thẻ <h2> / <h3> hợp lý',
    status: h2List.length >= 3 ? 'pass' : h2List.length >= 1 ? 'warn' : 'fail',
    detail:
      h2List.length === 0
        ? 'Chưa có thẻ H2 nào. Hãy tạo dàn ý trước khi viết.'
        : `${h2List.length} H2 · ${h3List.length} H3${srcNote}.`,
    points: h2List.length >= 3 ? 6 : h2List.length >= 1 ? 3 : 0,
    maxPoints: 6,
  });

  const primaryInSubH = primaryMetric ? primaryMetric.inH2H3Count : 0;
  checks.push({
    id: 'primary-in-h2',
    category: 'headings',
    label: 'Từ khóa chính phân bổ vào thẻ H2/H3',
    status: primaryInSubH >= 1 && primaryInSubH <= 4 ? 'pass' : primaryInSubH > 4 ? 'warn' : 'fail',
    detail:
      primaryInSubH === 0
        ? 'Nên đưa từ khóa chính tự nhiên vào 1–3 thẻ H2.'
        : primaryInSubH <= 4
          ? `Xuất hiện tự nhiên trong ${primaryInSubH} thẻ H2/H3${srcNote}.`
          : `Lặp trong ${primaryInSubH} thẻ — dễ gây cảm giác nhồi nhét.`,
    points: primaryInSubH >= 1 && primaryInSubH <= 4 ? 8 : primaryInSubH > 4 ? 5 : 0,
    maxPoints: 8,
  });

  const secondaryInHCount = secondaryMetrics.filter((m) => m.inH2H3Count > 0 || m.inH1).length;
  const secondaryHRatio = secondaries.length > 0 ? secondaryInHCount / secondaries.length : 1;
  checks.push({
    id: 'secondary-in-h',
    category: 'headings',
    label: 'Từ khóa phụ phân bổ trong thẻ H2/H3',
    status: secondaries.length === 0 ? 'warn' : secondaryHRatio >= 0.7 ? 'pass' : secondaryHRatio >= 0.4 ? 'warn' : 'fail',
    detail:
      secondaries.length === 0
        ? 'Chưa thêm từ khóa phụ để phân bổ vào dàn ý.'
        : `Đã phủ ${secondaryInHCount}/${secondaries.length} từ khóa phụ vào các thẻ H${srcNote}.`,
    points: secondaries.length === 0 ? 2 : Math.round(secondaryHRatio * 8),
    maxPoints: 8,
  });

  // === LOCAL SEO CHECKS (20 pts when location specified, neutral 0 maxPoints otherwise) ===
  if (allLocations.length === 0) {
    checks.push({
      id: 'local-not-set',
      category: 'local',
      label: 'Chưa thiết lập địa điểm / phường xã mục tiêu',
      status: 'warn',
      detail: 'Nếu bài viết SEO theo khu vực, hãy nhập Địa điểm chính và các phường/xã ở bước 1.',
      points: 0,
      maxPoints: 0,
    });
  } else {
    const anyLocInTitle = locationMetrics.some((m) => m.inTitle);
    const anyLocInMeta = locationMetrics.some((m) => m.inMeta);
    checks.push({
      id: 'local-title-meta',
      category: 'local',
      label: 'Địa chỉ / địa điểm trong Tiêu đề SEO (<title>) & Meta',
      status: anyLocInTitle && anyLocInMeta ? 'pass' : anyLocInTitle || anyLocInMeta ? 'warn' : 'fail',
      detail:
        anyLocInTitle && anyLocInMeta
          ? 'Tiêu đề SEO và mô tả meta đều đã có địa chỉ / địa điểm.'
          : anyLocInTitle
            ? 'Tiêu đề SEO đã có địa điểm; nên bổ sung thêm vào mô tả meta.'
            : anyLocInMeta
              ? `Mô tả meta đã có địa điểm, nhưng Tiêu đề SEO (<title>) đang thiếu "${mainLocation || allLocations[0]}".`
              : `Tiêu đề SEO và mô tả meta chưa chứa địa chỉ/địa điểm ("${mainLocation || allLocations[0]}").`,
      points: anyLocInTitle && anyLocInMeta ? 4 : anyLocInTitle || anyLocInMeta ? 2 : 0,
      maxPoints: 4,
    });

    const h1HasLoc = h1List.some((h) => allLocations.some((loc) => containsKeyword(h.text, loc)));
    checks.push({
      id: 'local-h1',
      category: 'local',
      label: 'Thẻ <h1> kết hợp từ khóa chính & địa điểm',
      status: h1HasPrimary && h1HasLoc ? 'pass' : h1HasLoc || h1HasPrimary ? 'warn' : 'fail',
      detail:
        h1HasPrimary && h1HasLoc
          ? `Thẻ H1 đã gồm cả từ khóa chính lẫn địa điểm${srcNote}.`
          : !h1HasLoc
            ? `Thẻ H1 chưa chứa địa điểm (${mainLocation || allLocations[0]})${srcNote}.`
            : `Thẻ H1 có địa điểm nhưng thiếu từ khóa chính${srcNote}.`,
      points: h1HasPrimary && h1HasLoc ? 5 : h1HasLoc || h1HasPrimary ? 2 : 0,
      maxPoints: 5,
    });

    const locHRatio = allLocations.length > 0 ? locationCoveredInHeadings / allLocations.length : 1;
    const comboOk = subHeadingsWithComboCount >= Math.min(2, Math.max(1, subHeadings.length));
    checks.push({
      id: 'local-headings-combo',
      category: 'local',
      label: 'Thẻ H2/H3 kết hợp từ khóa & địa điểm/phường xã',
      status:
        locHRatio >= 0.7 && comboOk
          ? 'pass'
          : locationCoveredInHeadings > 0 || subHeadingsWithComboCount > 0
            ? 'warn'
            : 'fail',
      detail: `Đã phủ ${locationCoveredInHeadings}/${allLocations.length} địa điểm vào thẻ H · ${subHeadingsWithComboCount} thẻ H2/H3 có cả từ khóa & khu vực${srcNote}.`,
      points: Math.round(locHRatio * 4) + (comboOk ? 3 : subHeadingsWithComboCount > 0 ? 1 : 0),
      maxPoints: 7,
    });

    const locInBodyCount = locationMetrics.filter((m) => m.totalCount > 0).length;
    const locBodyRatio = allLocations.length > 0 ? locInBodyCount / allLocations.length : 1;
    checks.push({
      id: 'local-body',
      category: 'local',
      label: 'Địa điểm & phường xã xuất hiện trong nội dung',
      status:
        wordCount === 0
          ? 'fail'
          : locBodyRatio >= 0.8
            ? 'pass'
            : locInBodyCount > 0
              ? 'warn'
              : 'fail',
      detail:
        wordCount === 0
          ? 'Chưa có nội dung bài viết để kiểm tra địa điểm.'
          : `${locInBodyCount}/${allLocations.length} khu vực đã xuất hiện tự nhiên trong bài.`,
      points: wordCount === 0 ? 0 : Math.round(locBodyRatio * 4),
      maxPoints: 4,
    });
  }

  // === CONTENT & KEYWORD DENSITY CHECKS (25 pts) ===
  const minWords = Math.max(400, Math.round(input.targetWords * 0.8));
  checks.push({
    id: 'word-count',
    category: 'content',
    label: `Độ dài bài viết (mục tiêu ~${input.targetWords} từ)`,
    status: wordCount >= minWords ? 'pass' : wordCount >= 300 ? 'warn' : 'fail',
    detail:
      wordCount === 0
        ? 'Chưa có nội dung bài viết.'
        : `${wordCount} từ / mục tiêu ${input.targetWords} từ (${readingTimeMinutes} phút đọc).`,
    points: wordCount >= minWords ? 7 : wordCount >= 300 ? 4 : 0,
    maxPoints: 7,
  });

  const inIntro = primaryMetric ? primaryMetric.inFirst100Words : false;
  checks.push({
    id: 'primary-intro',
    category: 'content',
    label: 'Từ khóa chính trong 100 từ đầu tiên',
    status: inIntro ? 'pass' : 'fail',
    detail: inIntro
      ? 'Đã xuất hiện tự nhiên ở đoạn mở bài.'
      : wordCount === 0
        ? 'Cần viết phần mở bài chứa từ khóa chính.'
        : 'Chưa thấy từ khóa chính ở 100 từ đầu.',
    points: inIntro ? 6 : 0,
    maxPoints: 6,
  });

  checks.push({
    id: 'primary-density',
    category: 'content',
    label: 'Mật độ từ khóa chính (chuẩn 0.8%–2.2%)',
    status:
      wordCount === 0
        ? 'fail'
        : primaryDensity >= 0.7 && primaryDensity <= 2.4
          ? 'pass'
          : 'warn',
    detail:
      wordCount === 0
        ? 'Chưa có nội dung để đo mật độ.'
        : `${primaryDensity.toFixed(2)}% (${primaryMetric?.totalCount ?? 0} lần).${primaryDensity > 2.4 ? ' Hơi cao, nên giảm bớt để tự nhiên.' : primaryDensity < 0.7 ? ' Hơi thấp, gợi ý bổ sung thêm.' : ' Rất tự nhiên.'}`,
    points:
      wordCount === 0
        ? 0
        : primaryDensity >= 0.7 && primaryDensity <= 2.4
          ? 6
          : primaryDensity > 0
            ? 3
            : 0,
    maxPoints: 6,
  });

  const secBodyCovered = secondaryMetrics.filter((m) => m.totalCount > 0).length;
  const secBodyRatio = secondaries.length > 0 ? secBodyCovered / secondaries.length : 1;
  checks.push({
    id: 'secondary-in-body',
    category: 'content',
    label: 'Độ phủ từ khóa phụ trong nội dung',
    status:
      secondaries.length === 0
        ? 'warn'
        : wordCount === 0
          ? 'fail'
          : secBodyRatio >= 0.8
            ? 'pass'
            : secBodyRatio >= 0.5
              ? 'warn'
              : 'fail',
    detail:
      secondaries.length === 0
        ? 'Thêm từ khóa phụ để tối ưu SEO ngữ nghĩa.'
        : `${secBodyCovered}/${secondaries.length} từ khóa phụ đã xuất hiện trong bài.`,
    points:
      secondaries.length === 0
        ? 2
        : wordCount === 0
          ? 0
          : Math.round(secBodyRatio * 6),
    maxPoints: 6,
  });

  // === READABILITY & ON-PAGE CHECKS (15 pts) ===
  const paragraphs = getParagraphs(input.content);
  const longParagraphs = paragraphs.filter((p) => countWords(p) > 120).length;
  checks.push({
    id: 'paragraph-length',
    category: 'readability',
    label: 'Đoạn văn <p> ngắn gọn, dễ đọc',
    status: paragraphs.length === 0 ? 'fail' : longParagraphs === 0 ? 'pass' : 'warn',
    detail:
      paragraphs.length === 0
        ? 'Chưa có đoạn văn để đánh giá.'
        : longParagraphs === 0
          ? 'Các đoạn văn đều súc tích, thân thiện với màn hình nhỏ.'
          : `${longParagraphs} đoạn hơi dài (>120 từ), nên tách nhỏ.`,
    points: paragraphs.length === 0 ? 0 : longParagraphs === 0 ? 5 : 3,
    maxPoints: 5,
  });

  const hasList = /<(ul|ol)\b[^>]*>/i.test(input.content) || /^(\s*[-*+]|\s*\d+\.)\s+/m.test(input.content);
  const hasImage = /<img\b[^>]*alt=["'][^"']+["']/i.test(input.content) || /!\[[^\]]+\]\([^)]+\)/.test(input.content);

  // Extract links inside article body (excluding contact footer box)
  const contentWithoutContact = input.content.replace(
    /<section[^>]*class=["'][^"']*company-contact[^"']*["'][^>]*>[\s\S]*?<\/section>/gi,
    ' '
  );
  const extractHost = (rawUrl: string): string => {
    try {
      const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      return new URL(normalized).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return rawUrl.toLowerCase().replace(/^https?:\/\//i, '').replace(/^www\./, '').replace(/\/.*$/, '');
    }
  };
  const publishingHost = input.publishingSite ? extractHost(input.publishingSite) : '';

  const foundHrefs: string[] = [];
  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi;
  let anchorMatch: RegExpExecArray | null;
  while ((anchorMatch = anchorRegex.exec(contentWithoutContact)) !== null) {
    const href = anchorMatch[1].trim();
    if (href && !href.startsWith('mailto:') && !href.startsWith('tel:') && !href.startsWith('javascript:')) {
      foundHrefs.push(href);
    }
  }
  const mdLinkRegex = /(?<!!)\[[^\]]+\]\(([^)\s]+)\)/g;
  while ((anchorMatch = mdLinkRegex.exec(contentWithoutContact)) !== null) {
    foundHrefs.push(anchorMatch[1].trim());
  }

  let internalLinkCount = 0;
  const externalHosts = new Set<string>();
  let externalLinkCount = 0;

  for (const href of foundHrefs) {
    if (href.startsWith('/') || href.startsWith('#') || href.startsWith('./')) {
      internalLinkCount += 1;
    } else if (/^https?:\/\//i.test(href)) {
      const host = extractHost(href);
      if (publishingHost && host === publishingHost) {
        internalLinkCount += 1;
      } else if (host) {
        externalLinkCount += 1;
        externalHosts.add(host);
      }
    }
  }

  checks.push({
    id: 'formatting-list',
    category: 'readability',
    label: 'Có danh sách <ul> / <ol> rõ ràng',
    status: hasList ? 'pass' : 'warn',
    detail: hasList
      ? 'Giúp người đọc quét thông tin nhanh hơn.'
      : 'Gợi ý thêm danh sách <ul> hoặc <ol> để tăng trải nghiệm đọc.',
    points: hasList ? 3 : 0,
    maxPoints: 3,
  });

  checks.push({
    id: 'media-alt',
    category: 'readability',
    label: 'Thẻ <img> có thuộc tính alt chuẩn SEO',
    status: hasImage ? 'pass' : 'warn',
    detail: hasImage
      ? 'Đã có vị trí hình ảnh kèm thuộc tính alt.'
      : 'Thêm <img src="..." alt="mô tả ảnh"> để tối ưu SEO ảnh.',
    points: hasImage ? 3 : 0,
    maxPoints: 3,
  });

  checks.push({
    id: 'internal-link',
    category: 'readability',
    label: 'Có liên kết nội bộ trong nội dung bài',
    status: internalLinkCount > 0 ? 'pass' : 'warn',
    detail:
      internalLinkCount > 0
        ? `Đã có ${internalLinkCount} liên kết nội bộ${publishingHost ? ` (${publishingHost} hoặc đường dẫn /...)` : ''}.`
        : 'Nên chèn 1–2 liên kết nội bộ <a href="/..."> trỏ sang bài viết cùng trang.',
    points: internalLinkCount > 0 ? 2 : 0,
    maxPoints: 2,
  });

  checks.push({
    id: 'external-link',
    category: 'readability',
    label: 'Có liên kết sang website khác (cùng hệ thống / ngoài)',
    status: externalLinkCount > 0 ? 'pass' : 'warn',
    detail:
      externalLinkCount > 0
        ? `Đã có ${externalLinkCount} liên kết ngoài (${Array.from(externalHosts).slice(0, 3).join(', ')}).`
        : 'Nên chèn ít nhất 1 liên kết dẫn sang website khác (vd: xaynhatrongoinamdinh.com).',
    points: externalLinkCount > 0 ? 2 : 0,
    maxPoints: 2,
  });

  const totalPoints = checks.reduce((sum, c) => sum + c.points, 0);
  const maxPoints = checks.reduce((sum, c) => sum + c.maxPoints, 0);
  const score = maxPoints > 0 ? Math.round((totalPoints / maxPoints) * 100) : 0;

  return {
    score,
    wordCount,
    readingTimeMinutes,
    primaryDensity,
    h1Count: h1List.length,
    h2Count: h2List.length,
    h3Count: h3List.length,
    coveredKeywords,
    totalKeywords: allKeywords.length,
    coveredInHeadings,
    missingFromHeadings,
    locationCoveredInHeadings,
    totalLocations: allLocations.length,
    missingLocationsFromHeadings,
    headingsWithLocationCount,
    locationMetrics,
    checks,
    keywordMetrics,
    keywordCoverageLabel: `${coveredKeywords}/${allKeywords.length}`,
  };
}

export function splitHighlightSegments(
  text: string,
  primaryKeyword: string,
  secondaryKeywords: string[],
  locations: string[] = []
): Array<{ text: string; kind: 'plain' | 'primary' | 'secondary' | 'location' }> {
  const entries: Array<{ kw: string; kind: 'primary' | 'secondary' | 'location'; rank: number }> = [];
  const seen = new Set<string>();

  const pushUnique = (raw: string, kind: 'primary' | 'secondary' | 'location', rank: number) => {
    const clean = raw.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({ kw: clean, kind, rank });
  };

  pushUnique(primaryKeyword, 'primary', 3);
  for (const s of secondaryKeywords) {
    pushUnique(s, 'secondary', 2);
  }
  for (const loc of locations) {
    pushUnique(loc, 'location', 1);
  }

  if (entries.length === 0 || !text) return [{ text, kind: 'plain' }];

  entries.sort((a, b) => {
    if (b.kw.length !== a.kw.length) return b.kw.length - a.kw.length;
    return b.rank - a.rank;
  });
  const pattern = new RegExp(
    `(${entries.map((e) => escapeRegex(e.kw)).join('|')})`,
    'gi'
  );
  const parts = text.split(pattern);
  return parts
    .filter((p) => p.length > 0)
    .map((part) => {
      const lower = part.toLowerCase();
      const hit = entries.find((e) => e.kw.toLowerCase() === lower);
      return {
        text: part,
        kind: hit ? hit.kind : 'plain',
      };
    });
}
