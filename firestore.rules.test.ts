/**
 * Security test suite specification for firestore.rules covering the "Dirty Dozen"
 * payloads defined in security_spec.md. Run with @firebase/rules-unit-testing
 * against the local Firestore Emulator when testing rules offline.
 */

export const DIRTY_DOZEN_TEST_CASES = [
  { id: 1, name: 'Cross-tenant read denied', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Identity spoofing ownerId on create denied', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Shadow field on create denied', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field on update denied', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Unverified email write denied', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Oversized document ID denied', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Oversized content / seoTitle denied', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'secondaryKeywords > 20 or outline > 40 denied', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Invalid slug characters denied', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Mutating immutable ownerId or createdAt denied', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Client-forged createdAt/updatedAt timestamp denied', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Out-of-range or wrong-type seoScore denied', expected: 'PERMISSION_DENIED' },
] as const;

export function buildValidArticlePayload(ownerId: string, now: unknown) {
  return {
    ownerId,
    title: 'Hướng dẫn viết bài chuẩn SEO từ A đến Z',
    seoTitle: 'Cách viết bài chuẩn SEO hiệu quả năm 2026',
    metaDescription: 'Tìm hiểu quy trình viết bài chuẩn SEO tự động tối ưu từ khóa chính phụ, tiêu đề và mô tả meta dễ lên top Google.',
    slug: 'cach-viet-bai-chuan-seo',
    primaryKeyword: 'viết bài chuẩn SEO',
    secondaryKeywords: ['tối ưu từ khóa', 'mô tả meta'],
    searchIntent: 'guide',
    tone: 'professional',
    targetWords: 1200,
    audience: 'Marketer và chủ doanh nghiệp nhỏ',
    outline: [
      {
        id: 'sec-1',
        level: 'h1',
        text: 'Hướng dẫn viết bài chuẩn SEO hiệu quả',
        keywords: ['viết bài chuẩn SEO'],
        notes: 'Giới thiệu tổng quan lợi ích SEO tự nhiên.',
      },
    ],
    content: '# Hướng dẫn viết bài chuẩn SEO hiệu quả\n\nNội dung mẫu...',
    status: 'outlined',
    seoScore: 78,
    wordCount: 10,
    keywordCoverage: '3/3',
    createdAt: now,
    updatedAt: now,
  };
}
