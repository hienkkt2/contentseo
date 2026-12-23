import { loadCompanyProfile, type CompanyProfile } from './companyProfile';
import type {
  OutlineNode,
  ProjectArticleRequest,
  ProjectArticleResult,
  SearchIntent,
  SuggestedKeywordTopic,
  WritingTone,
} from '../types/seo';

async function readJsonError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (data && typeof data.error === 'string') return data.error;
  } catch {
    // ignore parse failure
  }
  if (res.status === 404) {
    return 'Không kết nối được tới đường dẫn xử lý AI (404). Vui lòng tải lại trang hoặc thử lại sau vài giây.';
  }
  if (res.status === 502 || res.status === 503 || res.status === 504) {
    return `Máy chủ AI đang bận hoặc tạm khởi động lại (${res.status}). Vui lòng thử lại sau ít giây.`;
  }
  return `Lỗi máy chủ (${res.status}). Vui lòng thử lại.`;
}

function getCompanyPayload(override?: Partial<CompanyProfile>): CompanyProfile {
  const base = loadCompanyProfile();
  return override ? { ...base, ...override } : base;
}

export async function apiSuggestTopics(params: {
  province: string;
  service: string;
  focusNote?: string;
  existingKeywords: string[];
  company?: CompanyProfile;
}): Promise<{
  topics: SuggestedKeywordTopic[];
  summary: string;
}> {
  const res = await fetch('/api/seo/suggest-topics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, company: getCompanyPayload(params.company) }),
  });
  if (!res.ok) throw new Error(await readJsonError(res));
  return res.json();
}

export async function apiSuggestKeywords(params: {
  primaryKeyword: string;
  audience: string;
  existingKeywords: string[];
  company?: CompanyProfile;
}): Promise<{
  secondaryKeywords: string[];
  suggestedIntent: SearchIntent;
  rationale: string;
}> {
  const res = await fetch('/api/seo/suggest-keywords', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, company: getCompanyPayload(params.company) }),
  });
  if (!res.ok) throw new Error(await readJsonError(res));
  return res.json();
}

export async function apiSuggestAreas(params: {
  targetLocation: string;
  existingAreas: string[];
  company?: CompanyProfile;
}): Promise<{
  localAreas: string[];
  note: string;
}> {
  const res = await fetch('/api/seo/suggest-areas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, company: getCompanyPayload(params.company) }),
  });
  if (!res.ok) throw new Error(await readJsonError(res));
  return res.json();
}

export async function apiOptimizeMeta(params: {
  primaryKeyword: string;
  secondaryKeywords: string[];
  targetLocation?: string;
  localAreas?: string[];
  title: string;
  searchIntent: SearchIntent;
  tone: WritingTone;
  audience: string;
  company?: CompanyProfile;
}): Promise<{
  seoTitles: string[];
  metaDescriptions: string[];
  slug: string;
}> {
  const res = await fetch('/api/seo/optimize-meta', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, company: getCompanyPayload(params.company) }),
  });
  if (!res.ok) throw new Error(await readJsonError(res));
  return res.json();
}

export async function apiGenerateOutline(params: {
  primaryKeyword: string;
  secondaryKeywords: string[];
  targetLocation?: string;
  localAreas?: string[];
  searchIntent: SearchIntent;
  tone: WritingTone;
  targetWords: number;
  audience: string;
  company?: CompanyProfile;
}): Promise<{
  seoTitle: string;
  metaDescription: string;
  slug: string;
  outline: OutlineNode[];
}> {
  const res = await fetch('/api/seo/outline', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, company: getCompanyPayload(params.company) }),
  });
  if (!res.ok) throw new Error(await readJsonError(res));
  return res.json();
}

export async function apiStreamArticle(
  params: {
    primaryKeyword: string;
    secondaryKeywords: string[];
    targetLocation?: string;
    localAreas?: string[];
    publishingSite?: string;
    internalLinkHint?: string;
    externalLinkSites?: string[];
    seoTitle: string;
    metaDescription: string;
    searchIntent: SearchIntent;
    tone: WritingTone;
    targetWords: number;
    audience: string;
    outline: OutlineNode[];
    company?: CompanyProfile;
  },
  onDelta: (chunk: string) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch('/api/seo/article', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, company: getCompanyPayload(params.company) }),
    signal,
  });
  if (!res.ok) {
    throw new Error(await readJsonError(res));
  }
  if (!res.body) {
    throw new Error('Không nhận được luồng nội dung từ máy chủ.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() || '';
    for (const rawEvent of events) {
      const dataLine = rawEvent
        .split('\n')
        .find((line) => line.startsWith('data: '));
      if (!dataLine) continue;
      const jsonStr = dataLine.slice(6).trim();
      if (!jsonStr) continue;
      const payload = JSON.parse(jsonStr) as {
        type: 'delta' | 'done' | 'error';
        text?: string;
        message?: string;
      };
      if (payload.type === 'error') {
        throw new Error(payload.message || 'Lỗi khi tạo bài viết.');
      }
      if (payload.type === 'delta' && payload.text) {
        onDelta(payload.text);
      }
    }
  }
}

export async function apiRewriteSnippet(params: {
  text: string;
  instruction: string;
  keywords: string[];
  targetLocation?: string;
  localAreas?: string[];
  externalLinkSites?: string[];
  tone: WritingTone;
  company?: CompanyProfile;
}): Promise<string> {
  const res = await fetch('/api/seo/rewrite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, company: getCompanyPayload(params.company) }),
  });
  if (!res.ok) throw new Error(await readJsonError(res));
  const data = (await res.json()) as { rewritten: string };
  return data.rewritten;
}

export async function apiGenerateProjectArticle(
  params: ProjectArticleRequest & { company?: CompanyProfile }
): Promise<ProjectArticleResult> {
  const res = await fetch('/api/seo/project-article', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, company: getCompanyPayload(params.company) }),
  });
  if (!res.ok) throw new Error(await readJsonError(res));
  return res.json();
}
