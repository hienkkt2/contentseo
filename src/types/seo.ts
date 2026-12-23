export type SearchIntent = 'informational' | 'commercial' | 'guide' | 'comparison';
export type WritingTone = 'professional' | 'friendly' | 'persuasive' | 'academic';
export type ArticleStatus = 'draft' | 'outlined' | 'completed' | 'published';
export type HeadingLevel = 'h1' | 'h2' | 'h3';

export interface OutlineNode {
  id: string;
  level: HeadingLevel;
  text: string;
  keywords: string[];
  notes: string;
}

export interface ArticleData {
  id: string;
  ownerId: string;
  title: string;
  seoTitle: string;
  metaDescription: string;
  slug: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  targetLocation: string;
  localAreas: string[];
  searchIntent: SearchIntent;
  tone: WritingTone;
  targetWords: number;
  audience: string;
  publishingSite?: string;
  internalLinkHint?: string;
  externalLinkSites?: string[];
  outline: OutlineNode[];
  content: string;
  status: ArticleStatus;
  seoScore: number;
  wordCount: number;
  keywordCoverage: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface KeywordSet {
  id: string;
  ownerId: string;
  name: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  notes: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface SuggestedKeywordTopic {
  titleIdea: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  targetLocation: string;
  localAreas: string[];
  searchIntent: SearchIntent;
  reason: string;
}

export type ProjectStatus = 'completed_project' | 'in_progress_project';

export interface ProjectPhotoInput {
  id: string;
  fileName: string;
  mimeType: string;
  data: string; // base64 without data URL prefix
  caption?: string;
}

export interface ProjectPhotoCaption {
  index: number; // 1-based matching uploaded photo order
  alt: string;
  caption: string;
}

export interface ProjectPhotoEvaluation {
  detectedStyle: string;
  detectedStage: string;
  keyObservations: string[];
  photoCaptions: ProjectPhotoCaption[];
}

export interface ProjectArticleRequest {
  projectName: string;
  projectStatus: ProjectStatus;
  projectAddress: string;
  targetLocation: string;
  localAreas: string[];
  ownerName: string;
  scale: string;
  style: string;
  scopes: string[];
  timeline: string;
  highlights: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  publishingSite: string;
  internalLinkHint: string;
  externalLinkSites: string[];
  tone: WritingTone;
  photos?: Array<{
    fileName: string;
    mimeType: string;
    data: string;
    caption?: string;
  }>;
}

export interface ProjectArticleResult {
  projectName?: string;
  seoTitle: string;
  metaDescription: string;
  slug: string;
  outline: OutlineNode[];
  html: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  photoEvaluation?: ProjectPhotoEvaluation | null;
}

export type SeoCheckStatus = 'pass' | 'warn' | 'fail';

export type SeoCheckCategory = 'meta' | 'headings' | 'local' | 'content' | 'readability';

export interface SeoCheckItem {
  id: string;
  category: SeoCheckCategory;
  label: string;
  status: SeoCheckStatus;
  detail: string;
  points: number;
  maxPoints: number;
}

export interface KeywordMetric {
  keyword: string;
  isPrimary: boolean;
  inTitle: boolean;
  inMeta: boolean;
  inSlug: boolean;
  inH1: boolean;
  inH2H3Count: number;
  totalCount: number;
  density: number;
  inFirst100Words: boolean;
}

export interface LocationMetric {
  area: string;
  isMain: boolean;
  inTitle: boolean;
  inMeta: boolean;
  inH1: boolean;
  inH2H3Count: number;
  totalCount: number;
}

export interface SeoAnalysisResult {
  score: number;
  wordCount: number;
  readingTimeMinutes: number;
  primaryDensity: number;
  h1Count: number;
  h2Count: number;
  h3Count: number;
  coveredKeywords: number;
  totalKeywords: number;
  coveredInHeadings: number;
  missingFromHeadings: string[];
  locationCoveredInHeadings: number;
  totalLocations: number;
  missingLocationsFromHeadings: string[];
  headingsWithLocationCount: number;
  locationMetrics: LocationMetric[];
  checks: SeoCheckItem[];
  keywordMetrics: KeywordMetric[];
  keywordCoverageLabel: string;
}

export const INTENT_OPTIONS: Array<{ value: SearchIntent; label: string }> = [
  { value: 'guide', label: 'Hướng dẫn (How-to)' },
  { value: 'informational', label: 'Thông tin / Kiến thức' },
  { value: 'commercial', label: 'Thương mại / Bán hàng' },
  { value: 'comparison', label: 'So sánh & Đánh giá' },
];

export const TONE_OPTIONS: Array<{ value: WritingTone; label: string }> = [
  { value: 'professional', label: 'Chuyên nghiệp' },
  { value: 'friendly', label: 'Gần gũi, dễ đọc' },
  { value: 'persuasive', label: 'Thuyết phục' },
  { value: 'academic', label: 'Chuyên sâu' },
];

export const STATUS_OPTIONS: Array<{ value: ArticleStatus; label: string }> = [
  { value: 'draft', label: 'Bản nháp' },
  { value: 'outlined', label: 'Đã có dàn ý' },
  { value: 'completed', label: 'Hoàn thành' },
  { value: 'published', label: 'Đã xuất bản' },
];

export const STATUS_LABEL_MAP: Record<ArticleStatus, string> = {
  draft: 'Bản nháp',
  outlined: 'Đã có dàn ý',
  completed: 'Hoàn thành',
  published: 'Đã xuất bản',
};

export const INTENT_LABEL_MAP: Record<SearchIntent, string> = {
  informational: 'Thông tin',
  commercial: 'Thương mại',
  guide: 'Hướng dẫn',
  comparison: 'So sánh',
};
