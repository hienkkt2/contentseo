import { toSeoSlug } from './seoAnalyzer';
import type { ArticleData, KeywordSet } from '../types/seo';

const ARTICLES_KEY = 'vietchuan_seo_articles_v1';
const KEYWORDS_KEY = 'vietchuan_seo_keyword_sets_v1';
const LOCAL_OWNER_ID = 'company-local';

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function reviveDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return raw;
  if (typeof raw === 'string' || typeof raw === 'number') {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function loadLocalArticles(): ArticleData[] {
  try {
    const raw = localStorage.getItem(ARTICLES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
    if (!Array.isArray(parsed)) return [];
    const items: ArticleData[] = parsed.map((d) => ({
      id: String(d.id || generateDocId('art')),
      ownerId: LOCAL_OWNER_ID,
      title: String(d.title || ''),
      seoTitle: String(d.seoTitle || ''),
      metaDescription: String(d.metaDescription || ''),
      slug: String(d.slug || ''),
      primaryKeyword: String(d.primaryKeyword || ''),
      secondaryKeywords: Array.isArray(d.secondaryKeywords) ? (d.secondaryKeywords as string[]) : [],
      targetLocation: String(d.targetLocation || ''),
      localAreas: Array.isArray(d.localAreas) ? (d.localAreas as string[]) : [],
      searchIntent: (d.searchIntent as ArticleData['searchIntent']) || 'guide',
      tone: (d.tone as ArticleData['tone']) || 'professional',
      targetWords: Number(d.targetWords) || 1200,
      audience: String(d.audience || ''),
      publishingSite: typeof d.publishingSite === 'string' ? d.publishingSite : undefined,
      internalLinkHint: typeof d.internalLinkHint === 'string' ? d.internalLinkHint : undefined,
      externalLinkSites: Array.isArray(d.externalLinkSites)
        ? (d.externalLinkSites as string[]).map(String).filter(Boolean)
        : undefined,
      outline: Array.isArray(d.outline) ? (d.outline as ArticleData['outline']) : [],
      content: String(d.content || ''),
      status: (d.status as ArticleData['status']) || 'draft',
      seoScore: Number(d.seoScore) || 0,
      wordCount: Number(d.wordCount) || 0,
      keywordCoverage: String(d.keywordCoverage || '0/0'),
      createdAt: reviveDate(d.createdAt),
      updatedAt: reviveDate(d.updatedAt),
    }));
    items.sort((a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0));
    return items;
  } catch {
    return [];
  }
}

function writeLocalArticles(items: ArticleData[]): void {
  localStorage.setItem(ARTICLES_KEY, JSON.stringify(items));
}

export function saveLocalArticle(article: ArticleData): ArticleData {
  const now = new Date();
  const items = loadLocalArticles();
  const saved: ArticleData = {
    ...article,
    ownerId: LOCAL_OWNER_ID,
    slug: toSeoSlug(article.slug || article.seoTitle || article.primaryKeyword),
    createdAt: article.createdAt || now,
    updatedAt: now,
  };
  const idx = items.findIndex((a) => a.id === saved.id);
  if (idx === -1) {
    items.unshift(saved);
  } else {
    items[idx] = saved;
  }
  items.sort((a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0));
  writeLocalArticles(items);
  return saved;
}

export function deleteLocalArticle(id: string): ArticleData[] {
  const next = loadLocalArticles().filter((a) => a.id !== id);
  writeLocalArticles(next);
  return next;
}

export function loadLocalKeywordSets(): KeywordSet[] {
  try {
    const raw = localStorage.getItem(KEYWORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
    if (!Array.isArray(parsed)) return [];
    const sets: KeywordSet[] = parsed.map((d) => ({
      id: String(d.id || generateDocId('kw')),
      ownerId: LOCAL_OWNER_ID,
      name: String(d.name || ''),
      primaryKeyword: String(d.primaryKeyword || ''),
      secondaryKeywords: Array.isArray(d.secondaryKeywords) ? (d.secondaryKeywords as string[]) : [],
      notes: String(d.notes || ''),
      createdAt: reviveDate(d.createdAt),
      updatedAt: reviveDate(d.updatedAt),
    }));
    sets.sort((a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0));
    return sets;
  } catch {
    return [];
  }
}

function writeLocalKeywordSets(sets: KeywordSet[]): void {
  localStorage.setItem(KEYWORDS_KEY, JSON.stringify(sets));
}

export function saveLocalKeywordSet(item: KeywordSet): KeywordSet {
  const now = new Date();
  const sets = loadLocalKeywordSets();
  const saved: KeywordSet = {
    ...item,
    ownerId: LOCAL_OWNER_ID,
    createdAt: item.createdAt || now,
    updatedAt: now,
  };
  const idx = sets.findIndex((s) => s.id === saved.id);
  if (idx === -1) {
    sets.unshift(saved);
  } else {
    sets[idx] = saved;
  }
  writeLocalKeywordSets(sets);
  return saved;
}

export function deleteLocalKeywordSet(id: string): KeywordSet[] {
  const next = loadLocalKeywordSets().filter((s) => s.id !== id);
  writeLocalKeywordSets(next);
  return next;
}

export function buildBlankArticle(seed?: {
  title?: string;
  primaryKeyword?: string;
  secondaryKeywords?: string[];
  targetLocation?: string;
  localAreas?: string[];
  searchIntent?: ArticleData['searchIntent'];
  audience?: string;
}): ArticleData {
  return {
    id: generateDocId('art'),
    ownerId: LOCAL_OWNER_ID,
    title: seed?.title || '',
    seoTitle: '',
    metaDescription: '',
    slug: '',
    primaryKeyword: seed?.primaryKeyword || '',
    secondaryKeywords: seed?.secondaryKeywords || [],
    targetLocation: seed?.targetLocation ?? 'Ninh Bình',
    localAreas: seed?.localAreas ?? ['Phường Đông A'],
    searchIntent: seed?.searchIntent || 'guide',
    tone: 'professional',
    targetWords: 1200,
    audience:
      seed?.audience ||
      'Gia chủ tại Nam Định, Ninh Bình, Hà Nam đang tìm đơn vị thiết kế nhà đẹp, xây nhà trọn gói và nội thất',
    outline: [],
    content: '',
    status: 'draft',
    seoScore: 0,
    wordCount: 0,
    keywordCoverage: '0/0',
  };
}

export function createSampleHtmlArticle(): ArticleData {
  return {
    id: generateDocId('art'),
    ownerId: LOCAL_OWNER_ID,
    title: 'Thiết kế nhà đẹp tại Ninh Bình – Kinh nghiệm tối ưu công năng & chi phí',
    seoTitle: 'Thiết kế nhà đẹp tại Ninh Bình uy tín – Công ty Nhà Mới',
    metaDescription:
      'Kinh nghiệm thiết kế nhà đẹp tại Ninh Bình từ Công ty Nhà Mới: bố trí công năng, xây nhà trọn gói và nội thất tại Phường Đông A & lân cận.',
    slug: 'thiet-ke-nha-dep-tai-ninh-binh',
    primaryKeyword: 'thiết kế nhà đẹp',
    secondaryKeywords: [
      'xây nhà trọn gói',
      'thiết kế thi công nội thất',
      'bố trí công năng',
      'kinh nghiệm xây nhà',
    ],
    targetLocation: 'Ninh Bình',
    localAreas: ['Phường Đông A', 'Phường Nam Định', 'Phường Thiên Trường', 'Phường Vị Khê'],
    searchIntent: 'guide',
    tone: 'professional',
    targetWords: 1200,
    audience: 'Gia chủ tại Phường Đông A và các phường xã lân cận tỉnh Ninh Bình đang chuẩn bị xây nhà',
    outline: [
      {
        id: 'sample-h1',
        level: 'h1',
        text: 'Kinh nghiệm thiết kế nhà đẹp tại Ninh Bình tối ưu công năng & chi phí',
        keywords: ['thiết kế nhà đẹp'],
        notes: 'Mở đầu nêu nhu cầu xây dựng nhà ở hiện đại tại Ninh Bình và vai trò hồ sơ thiết kế.',
      },
      {
        id: 'sample-h2-1',
        level: 'h2',
        text: 'Vì sao gia chủ Phường Đông A nên đầu tư thiết kế nhà đẹp trước khi khởi công?',
        keywords: ['thiết kế nhà đẹp'],
        notes: 'Phân tích đặc điểm đất và lợi ích kiểm soát chi phí tại Phường Đông A.',
      },
      {
        id: 'sample-h2-2',
        level: 'h2',
        text: 'Nguyên tắc bố trí công năng khoa học cho nhà phố tại Phường Nam Định',
        keywords: ['bố trí công năng'],
        notes: 'Tối ưu ánh sáng, thông gió tự nhiên, phân chia không gian sinh hoạt chung và riêng.',
      },
      {
        id: 'sample-h3-1',
        level: 'h3',
        text: 'Đồng bộ thiết kế thi công nội thất tại khu vực Phường Thiên Trường',
        keywords: ['thiết kế thi công nội thất'],
        notes: 'Đồng nhất phong cách kiến trúc và nội thất giúp tiết kiệm chi phí phát sinh.',
      },
      {
        id: 'sample-h2-3',
        level: 'h2',
        text: 'Kinh nghiệm xây nhà tiết kiệm ngân sách cho gia chủ Phường Vị Khê',
        keywords: ['kinh nghiệm xây nhà'],
        notes: 'Lập dự toán rõ ràng, chọn vật liệu bền bỉ phù hợp khí hậu miền Bắc.',
      },
      {
        id: 'sample-h2-4',
        level: 'h2',
        text: 'Khi nào nên lựa chọn dịch vụ xây nhà trọn gói tại Ninh Bình?',
        keywords: ['xây nhà trọn gói'],
        notes: 'Phù hợp gia chủ bận rộn, cần tiến độ chuẩn và bảo hành xuyên suốt.',
      },
    ],
    content: `<h1>Kinh nghiệm thiết kế nhà đẹp tại Ninh Bình tối ưu công năng &amp; chi phí</h1>

<p>Một bản <strong>thiết kế nhà đẹp</strong> tại Ninh Bình không chỉ dừng lại ở mặt tiền ấn tượng mà còn phải đáp ứng trọn vẹn thói quen sinh hoạt, thông thoáng ánh sáng và cân đối ngân sách của gia đình. Chuẩn bị kỹ lưỡng hồ sơ kiến trúc ngay từ đầu là bước nền giúp quá trình thi công diễn ra suôn sẻ và hạn chế tối đa chi phí phát sinh.</p>

<figure>
  <img src="https://thietkenhanamdinh.com/images/thiet-ke-nha-dep.jpg" alt="Mẫu thiết kế nhà đẹp tại Ninh Bình do Công ty Nhà Mới thực hiện" />
  <figcaption>Phương án kiến trúc đồng bộ mặt tiền, ánh sáng tự nhiên và không gian sinh hoạt.</figcaption>
</figure>

<h2>Vì sao gia chủ Phường Đông A nên đầu tư thiết kế nhà đẹp trước khi khởi công?</h2>

<p>Tại khu vực <strong>Phường Đông A</strong>, nhiều gia chủ từng bắt tay vào xây dựng theo kinh nghiệm truyền miệng và gặp tình trạng không gian thiếu sáng, bí khí hoặc phải chỉnh sửa nhiều lần. Khi sở hữu hồ sơ <strong>thiết kế nhà đẹp</strong> đầy đủ, bạn nhận được những lợi ích rõ rệt:</p>

<ul>
  <li>Chủ động dự trù khối lượng vật tư và kiểm soát sát ngân sách trước khi đào móng.</li>
  <li>Thống nhất trước phương án kết cấu, điện nước và thẩm mỹ mặt tiền trên bản vẽ 3D.</li>
  <li>Rút ngắn thời gian thi công ngoài công trường nhờ chỉ dẫn kỹ thuật rõ ràng.</li>
</ul>

<h2>Nguyên tắc bố trí công năng khoa học cho nhà phố tại Phường Nam Định</h2>

<p>Khâu <strong>bố trí công năng</strong> quyết định trực tiếp cảm giác thoải mái của các thành viên trong nhiều năm sử dụng, đặc biệt với những lô đất nhà phố tại <strong>Phường Nam Định</strong>. Kiến trúc sư cần phân tách hợp lý giữa khu vực tiếp khách, bếp ăn và không gian nghỉ ngơi riêng tư, đồng thời ưu tiên giếng trời hoặc cửa sổ đón gió tự nhiên.</p>

<h3>Đồng bộ thiết kế thi công nội thất tại khu vực Phường Thiên Trường</h3>

<p>Triển khai song song kiến trúc và <strong>thiết kế thi công nội thất</strong> cho các công trình ở <strong>Phường Thiên Trường</strong> giúp hệ thống ổ cắm, đèn trần, điều hòa và kích thước đồ gỗ khớp chính xác với mặt bằng thực tế. Nhờ đó không gian vừa liền mạch thẩm mỹ vừa tránh lãng phí do phải đục phá lại sau khi hoàn thiện phần thô.</p>

<h2>Kinh nghiệm xây nhà tiết kiệm ngân sách cho gia chủ Phường Vị Khê</h2>

<p>Theo <strong>kinh nghiệm xây nhà</strong> thực tế của đội ngũ kỹ sư Công ty Nhà Mới khi đồng hành cùng nhiều gia đình tại <strong>Phường Vị Khê</strong>, gia chủ nên chốt kỹ danh mục vật liệu hoàn thiện trước khi ký hợp đồng thi công và luôn dành một khoản dự phòng hợp lý. Bạn có thể tham khảo thêm <a href="/mau-thiet-ke-nha-dep-ninh-binh">các mẫu thiết kế nhà đẹp tại Ninh Bình</a> để chọn phong cách phù hợp với khuôn đất.</p>

<h2>Khi nào nên lựa chọn dịch vụ xây nhà trọn gói tại Ninh Bình?</h2>

<p>Với những gia đình bận rộn không có nhiều thời gian giám sát vật tư hàng ngày tại <strong>Ninh Bình</strong>, giải pháp <strong>xây nhà trọn gói</strong> là lựa chọn an tâm nhờ một đầu mối chịu trách nhiệm từ khâu thiết kế, thi công phần thô đến hoàn thiện nội thất. Gia chủ có thể xem chi tiết quy trình và hồ sơ thực tế tại <a href="https://xaynhatrongoinamdinh.com/" target="_blank" rel="noopener">chuyên trang xây nhà trọn gói Nhà Mới</a>.</p>

<section class="company-contact">
  <h2>Liên hệ tư vấn Công ty Nhà Mới</h2>
  <p>Nếu quý gia chủ đang tìm đơn vị <strong>thiết kế nhà đẹp, xây nhà trọn gói, thiết kế thi công nội thất</strong> uy tín, tận tâm và rõ ràng quy trình, hãy liên hệ ngay với <strong>Công ty Nhà Mới</strong> để được tư vấn phương án phù hợp nhất:</p>
  <ul>
    <li><strong>Trụ sở văn phòng:</strong> Số 225 Xuân Thuỷ - Phường Đông A - Tỉnh Ninh Bình</li>
    <li><strong>Hotline:</strong> Mr Tú 0989.03.51.52 – 0942.70.5678</li>
    <li><strong>Facebook Fanpage:</strong> <a href="https://facebook.com/ThietKeNgoaiThatNoiThat/" target="_blank" rel="noopener">https://facebook.com/ThietKeNgoaiThatNoiThat/</a></li>
    <li><strong>Website:</strong> <a href="https://thietkenhanamdinh.com/" target="_blank" rel="noopener">https://thietkenhanamdinh.com/</a></li>
    <li><strong>Website:</strong> <a href="https://xaynhatrongoinamdinh.com/" target="_blank" rel="noopener">https://xaynhatrongoinamdinh.com/</a></li>
    <li><strong>Website:</strong> <a href="http://nhamoidep.com/" target="_blank" rel="noopener">http://nhamoidep.com/</a></li>
  </ul>
</section>`,
    status: 'completed',
    seoScore: 96,
    wordCount: 640,
    keywordCoverage: '5/5',
  };
}
