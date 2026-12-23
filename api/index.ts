import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';

function getApiKeyPool(): string[] {
  const pool: string[] = [];
  const multiRaw = process.env.GEMINI_API_KEYS || '';
  for (const part of multiRaw.split(/[,\n;]/)) {
    const k = part.trim();
    if (k && !pool.includes(k)) pool.push(k);
  }
  const single = (process.env.GEMINI_API_KEY || '').trim();
  if (single && !pool.includes(single)) pool.unshift(single);
  return pool;
}

const clientCache = new Map<string, GoogleGenAI>();
function getAiClient(apiKey: string): GoogleGenAI {
  let client = clientCache.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    clientCache.set(apiKey, client);
  }
  return client;
}

function isFailoverableKeyError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('429') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('403')
  );
}

const MODEL_NAME = 'gemini-helium';

function ensureApiKey(res: Response): boolean {
  if (getApiKeyPool().length === 0) {
    res.status(503).json({
      error: 'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra mục Settings > Secrets.',
    });
    return false;
  }
  return true;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Khóa API Gemini không hợp lệ hoặc không có quyền truy cập. Vui lòng kiểm tra lại trong Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Đã chạm giới hạn tần suất gọi AI. Vui lòng thử lại sau vài giây hoặc kiểm tra gói API trong Settings > Secrets.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      message: 'Không tìm thấy dịch vụ mô hình AI yêu cầu. Vui lòng thử lại sau ít phút.',
    };
  }
  return {
    status: 500,
    message: `Không thể xử lý yêu cầu AI: ${raw.slice(0, 220)}`,
  };
}

function safeStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function safeStrList(value: unknown, maxItems = 20, maxItemLen = 120): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => safeStr(item, maxItemLen))
    .filter((item) => item.length > 0)
    .slice(0, maxItems);
}

function safeJsonParse<T>(raw: string | undefined): T {
  const cleaned = (raw || '').trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(cleaned) as T;
}

function countHtmlWords(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|h[1-6]|li|div|blockquote|figcaption|td|th)>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

async function streamInteractionText(params: {
  systemInstruction: string;
  input: string;
  onDelta: (text: string) => void;
}): Promise<void> {
  const keys = getApiKeyPool();
  let stream: Awaited<ReturnType<GoogleGenAI['interactions']['create']>> | null = null;
  let lastErr: unknown;
  for (let i = 0; i < keys.length; i += 1) {
    try {
      stream = await getAiClient(keys[i]).interactions.create({
        model: MODEL_NAME,
        system_instruction: params.systemInstruction,
        input: params.input,
        stream: true,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
      });
      break;
    } catch (err) {
      lastErr = err;
      if (i < keys.length - 1 && isFailoverableKeyError(err)) continue;
      throw err;
    }
  }
  if (!stream) throw lastErr || new Error('Không thể khởi tạo luồng AI.');

  for await (const event of stream as AsyncIterable<{
    event_type?: string;
    delta?: { type?: string; text?: string };
  }>) {
    if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
      params.onDelta(event.delta.text);
    }
  }
}

const INTENT_LABELS: Record<string, string> = {
  informational: 'Thông tin / Kiến thức (Informational)',
  commercial: 'Thương mại / Bán hàng / So sánh chọn mua (Commercial)',
  guide: 'Hướng dẫn từng bước (How-to / Guide)',
  comparison: 'So sánh & Đánh giá (Comparison)',
};

const TONE_LABELS: Record<string, string> = {
  professional: 'Chuyên nghiệp, đáng tin cậy, rõ ràng',
  friendly: 'Gần gũi, dễ hiểu, tự nhiên như chuyên gia chia sẻ',
  persuasive: 'Thuyết phục, tập trung lợi ích thực tế và chuyển đổi',
  academic: 'Chuyên sâu, logic chặt chẽ, giàu số liệu và phân tích',
};

async function createJsonInteraction<T>(params: {
  prompt: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
  thinkingLevel?: 'low' | 'medium';
  images?: Array<{ mimeType: string; data: string }>;
}): Promise<T> {
  const inputPayload =
    params.images && params.images.length > 0
      ? [
          ...params.images.map((img) => ({
            type: 'image' as const,
            mime_type: img.mimeType,
            data: img.data,
          })),
          {
            type: 'text' as const,
            text: params.prompt,
          },
        ]
      : params.prompt;

  const keys = getApiKeyPool();
  let lastErr: unknown;
  for (let keyIdx = 0; keyIdx < keys.length; keyIdx += 1) {
    const client = getAiClient(keys[keyIdx]);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const interaction = await client.interactions.create({
          model: MODEL_NAME,
          input: inputPayload,
          system_instruction: params.systemInstruction,
          generation_config: {
            thinking_level: params.thinkingLevel ?? 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.schema,
          },
          store: false,
        });
        return safeJsonParse<T>(interaction.output_text);
      } catch (err) {
        lastErr = err;
        if (keyIdx < keys.length - 1 && isFailoverableKeyError(err)) {
          break; // try next server-side key
        }
        const msg = err instanceof Error ? err.message : String(err);
        const retryable = msg.includes('503') || msg.includes('500') || msg.includes('ETIMEDOUT') || msg.includes('SyntaxError');
        if (!retryable || attempt === 1) break;
        await new Promise((r) => setTimeout(r, 600));
      }
    }
    if (!isFailoverableKeyError(lastErr)) break;
  }
  throw lastErr;
}

const app = express();
app.use(express.json({ limit: '15mb' }));

function buildCompanyContext(raw: unknown): {
  summary: string;
  includeContact: boolean;
  contactHtml: string;
  websites: string[];
  defaultSerpDomain: string;
} {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = safeStr(c.name, 160) || 'Công ty Nhà Mới';
  const services =
    safeStr(c.services, 300) ||
    'Thiết kế nhà đẹp, xây nhà trọn gói, thiết kế thi công nội thất';
  const address =
    safeStr(c.address, 260) || 'Số 225 Xuân Thuỷ - Phường Đông A - Tỉnh Ninh Bình';
  const hotline = safeStr(c.hotline, 160) || 'Mr Tú 0989.03.51.52 – 0942.70.5678';
  const fanpage =
    safeStr(c.fanpage, 260) || 'https://facebook.com/ThietKeNgoaiThatNoiThat/';
  const websitesRaw = safeStrList(c.websites, 8, 220);
  const websites =
    websitesRaw.length > 0
      ? websitesRaw
      : [
          'https://thietkenhanamdinh.com/',
          'https://xaynhatrongoinamdinh.com/',
          'http://nhamoidep.com/',
        ];
  const serviceAreas = safeStr(c.serviceAreas, 200) || 'Nam Định, Ninh Bình, Hà Nam';
  const defaultSerpDomain = safeStr(c.defaultSerpDomain, 220) || websites[0];
  const seoNotes = safeStr(c.seoNotes, 600);
  const includeContact = c.includeContactBlock !== false;

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const siteLines = websites
    .map((u) => {
      const safeUrl = /^https?:\/\//i.test(u) ? u : `https://${u}`;
      return `    <li><strong>Website:</strong> <a href="${esc(safeUrl)}" target="_blank" rel="noopener">${esc(safeUrl)}</a></li>`;
    })
    .join('\n');

  const contactHtml = `<section class="company-contact">
  <h2>Liên hệ tư vấn ${esc(name)}</h2>
  <p>Nếu quý gia chủ đang tìm đơn vị <strong>${esc(services.toLowerCase())}</strong> uy tín, tận tâm và rõ ràng quy trình, hãy liên hệ ngay với <strong>${esc(name)}</strong> để được tư vấn phương án phù hợp nhất:</p>
  <ul>
    <li><strong>Trụ sở văn phòng:</strong> ${esc(address)}</li>
    <li><strong>Hotline:</strong> ${esc(hotline)}</li>
${fanpage ? `    <li><strong>Facebook Fanpage:</strong> <a href="${esc(fanpage)}" target="_blank" rel="noopener">${esc(fanpage)}</a></li>\n` : ''}${siteLines}
  </ul>
</section>`;

  const summary = `THÔNG TIN DOANH NGHIỆP:
- Tên công ty: ${name}
- Lĩnh vực hoạt động: ${services}
- Khu vực thi công DUY NHẤT: ${serviceAreas} (TUYỆT ĐỐI KHÔNG đề xuất hoặc nhắc lệch sang các tỉnh/thành khác ngoài phạm vi này)
- Trụ sở: ${address}
- Hotline: ${hotline}
- Facebook Fanpage: ${fanpage}
- Hệ thống Website: ${websites.join(', ')}${seoNotes ? `\n- Định hướng thương hiệu: ${seoNotes}` : ''}`;

  return { summary, includeContact, contactHtml, websites, defaultSerpDomain };
}

// 0. Suggest ready-to-write Local SEO article keyword topics scoped strictly to Nam Định, Ninh Bình, Hà Nam
app.post('/api/seo/suggest-topics', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  const provinceRaw = safeStr(req.body?.province, 80) || 'all';
  const service = safeStr(req.body?.service, 120) || 'Tất cả dịch vụ';
  const focusNote = safeStr(req.body?.focusNote, 300);
  const existingKeywords = safeStrList(req.body?.existingKeywords, 40, 140);
  const company = buildCompanyContext(req.body?.company);

  const provinceText =
    provinceRaw === 'all'
      ? 'Nam Định, Ninh Bình và Hà Nam (chia đều mỗi tỉnh 2 chủ đề)'
      : `chỉ riêng khu vực ${provinceRaw}`;

  try {
    const result = await createJsonInteraction<{
      topics: Array<{
        titleIdea: string;
        primaryKeyword: string;
        secondaryKeywords: string[];
        targetLocation: string;
        localAreas: string[];
        searchIntent: 'informational' | 'commercial' | 'guide' | 'comparison';
        reason: string;
      }>;
      summary: string;
    }>({
      systemInstruction: `Bạn là Giám đốc chiến lược Local SEO tiếng Việt chuyên ngành kiến trúc, xây nhà trọn gói và nội thất.
Công ty CHỈ thi công tại 3 khu vực: **Nam Định, Ninh Bình, Hà Nam**.
TUYỆT ĐỐI KHÔNG gợi ý từ khóa hay địa danh thuộc Hà Nội, Hải Phòng, TP.HCM, Thanh Hóa, Đà Nẵng hoặc tỉnh khác.

YÊU CẦU CHO MỖI Ý TƯỞNG CHỦ ĐỀ (tổng cộng 6 ý tưởng khác biệt, không trùng lặp):
- primaryKeyword: ngắn gọn 2–6 từ, đúng nhu cầu tìm kiếm thật của gia chủ (có thể tự nhiên như "thiết kế nhà phố", "xây nhà trọn gói", "thiết kế biệt thự tân cổ điển", "thi công nội thất phòng khách"...).
- secondaryKeywords: 4–6 từ khóa phụ/LSI phù hợp để phân bổ tự nhiên vào thẻ H2/H3.
- targetLocation: CHỈ được là một trong "Nam Định", "Ninh Bình" hoặc "Hà Nam" (khớp yêu cầu người dùng).
- localAreas: 3–4 tên phường, xã, khu vực thực tế có căn cứ nằm đúng địa bàn đó (ví dụ định dạng "Phường Đông A", "Phường Nam Định", "Phường Hoa Lư", "Phường Phủ Lý", "Xã Hải Hậu", "Thị xã Duy Tiên"...). Không bịa địa danh giả.
- titleIdea: tiêu đề bài viết gợi ý hấp dẫn, chứa tự nhiên primaryKeyword + targetLocation (dưới 75 ký tự).
- reason: 1 câu ngắn lý giải vì sao gia chủ khu vực này quan tâm chủ đề đó.`,
      prompt: `${company.summary}

Phạm vi gợi ý: ${provinceText}
Mảng dịch vụ ưu tiên: ${service}
Ghi chú / mùa vụ / loại công trình muốn đẩy mạnh: ${focusNote || 'Đa dạng giữa nhà phố, biệt thự, nhà cấp 4 mái Nhật/Thái, xây trọn gói, nội thất gỗ'}
Các từ khóa đã có / đã viết (TUYỆT ĐỐI tránh trùng): ${existingKeywords.length ? existingKeywords.join(', ') : 'Chưa có'}

Hãy đề xuất 6 bộ từ khóa Local SEO sẵn sàng viết bài ngay.`,
      schema: {
        type: 'object',
        properties: {
          topics: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                titleIdea: { type: 'string' },
                primaryKeyword: { type: 'string' },
                secondaryKeywords: {
                  type: 'array',
                  items: { type: 'string' },
                },
                targetLocation: { type: 'string' },
                localAreas: {
                  type: 'array',
                  items: { type: 'string' },
                },
                searchIntent: {
                  type: 'string',
                  enum: ['informational', 'commercial', 'guide', 'comparison'],
                },
                reason: { type: 'string' },
              },
              required: [
                'titleIdea',
                'primaryKeyword',
                'secondaryKeywords',
                'targetLocation',
                'localAreas',
                'searchIntent',
                'reason',
              ],
            },
          },
          summary: { type: 'string' },
        },
        required: ['topics', 'summary'],
      },
      thinkingLevel: 'low',
    });

    const topics = (Array.isArray(result.topics) ? result.topics : [])
      .slice(0, 8)
      .map((t) => ({
        titleIdea: safeStr(t.titleIdea, 180),
        primaryKeyword: safeStr(t.primaryKeyword, 120),
        secondaryKeywords: safeStrList(t.secondaryKeywords, 8, 100),
        targetLocation: safeStr(t.targetLocation, 80),
        localAreas: safeStrList(t.localAreas, 6, 80),
        searchIntent: (['informational', 'commercial', 'guide', 'comparison'].includes(t.searchIntent)
          ? t.searchIntent
          : 'guide') as 'informational' | 'commercial' | 'guide' | 'comparison',
        reason: safeStr(t.reason, 260),
      }))
      .filter((t) => t.primaryKeyword.length > 0 && t.titleIdea.length > 0);

    res.json({
      topics,
      summary: safeStr(result.summary, 280),
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 1. Suggest secondary & LSI keywords
app.post('/api/seo/suggest-keywords', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  const primaryKeyword = safeStr(req.body?.primaryKeyword, 120);
  const audience = safeStr(req.body?.audience, 400);
  const existingKeywords = safeStrList(req.body?.existingKeywords, 20);
  const company = buildCompanyContext(req.body?.company);

  if (!primaryKeyword) {
    res.status(400).json({ error: 'Vui lòng nhập từ khóa chính trước khi gợi ý.' });
    return;
  }

  try {
    const result = await createJsonInteraction<{
      secondaryKeywords: string[];
      suggestedIntent: 'informational' | 'commercial' | 'guide' | 'comparison';
      rationale: string;
    }>({
      systemInstruction:
        'Bạn là chuyên gia nghiên cứu từ khóa SEO tiếng Việt trong lĩnh vực kiến trúc, xây dựng và nội thất. Đề xuất các từ khóa phụ và từ khóa ngữ nghĩa (LSI) có ý định tìm kiếm thực tế tại Việt Nam, ngắn gọn 2–6 từ, tự nhiên, không trùng lặp với từ khóa đã có.',
      prompt: `${company.summary}

Từ khóa chính: "${primaryKeyword}"
Đối tượng độc giả / ghi chú thêm: "${audience || 'Gia chủ có nhu cầu thiết kế nhà đẹp, xây nhà trọn gói, nội thất'}"
Từ khóa phụ đã có (không lặp lại): ${existingKeywords.length ? existingKeywords.join(', ') : 'Chưa có'}

Hãy gợi ý 8–10 từ khóa phụ/LSI phù hợp nhất để phân bổ tự nhiên vào thẻ H2/H3 và nội dung bài viết. Đồng thời xác định search intent phù hợp nhất.`,
      schema: {
        type: 'object',
        properties: {
          secondaryKeywords: {
            type: 'array',
            items: { type: 'string' },
            description: '8 to 10 relevant Vietnamese secondary/LSI keywords.',
          },
          suggestedIntent: {
            type: 'string',
            enum: ['informational', 'commercial', 'guide', 'comparison'],
          },
          rationale: {
            type: 'string',
            description: '1 short Vietnamese sentence explaining the keyword cluster angle.',
          },
        },
        required: ['secondaryKeywords', 'suggestedIntent', 'rationale'],
      },
      thinkingLevel: 'low',
    });

    res.json({
      secondaryKeywords: safeStrList(result.secondaryKeywords, 12, 120),
      suggestedIntent: result.suggestedIntent,
      rationale: safeStr(result.rationale, 300),
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 1b. Suggest real wards/communes/adjacent local areas for Local SEO
app.post('/api/seo/suggest-areas', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  const targetLocation = safeStr(req.body?.targetLocation, 120);
  const existingAreas = safeStrList(req.body?.existingAreas, 24);
  const company = buildCompanyContext(req.body?.company);

  if (!targetLocation) {
    res.status(400).json({ error: 'Vui lòng nhập địa điểm chính trước khi gợi ý phường/xã.' });
    return;
  }

  try {
    const result = await createJsonInteraction<{
      localAreas: string[];
      note: string;
    }>({
      systemInstruction:
        'Bạn là chuyên gia hành chính Việt Nam và Local SEO. Nhiệm vụ là gợi ý 8–12 tên phường, xã hoặc khu vực lân cận có thật tại địa phương mà người dùng nhập vào, ưu tiên định dạng rõ ràng (ví dụ: "Phường Đông A", "Phường Nam Định", "Xã Hải Hậu"...). Tôn trọng chính xác tên tỉnh/thành người dùng cung cấp (lưu ý sau đợt sắp xếp đơn vị hành chính Việt Nam năm 2025, một số phường/xã thuộc địa bàn Nam Định cũ đã hợp nhất vào tỉnh Ninh Bình — chỉ liệt kê các phường/xã thực tế có căn cứ, không bịa tên giả). Không lặp lại các khu vực đã có.',
      prompt: `${company.summary}

Địa điểm chính người dùng chọn: "${targetLocation}"
Các phường/xã đã có (không lặp lại): ${existingAreas.length ? existingAreas.join(', ') : 'Chưa có'}

Hãy gợi ý 8–12 phường/xã hoặc khu vực trọng điểm phù hợp để phục vụ bài viết SEO theo địa điểm trong lĩnh vực thiết kế nhà đẹp, xây nhà trọn gói và nội thất.`,
      schema: {
        type: 'object',
        properties: {
          localAreas: {
            type: 'array',
            items: { type: 'string' },
            description: '8 to 12 real Vietnamese wards, communes, or adjacent local areas.',
          },
          note: {
            type: 'string',
            description: '1 short Vietnamese note about the suggested area list.',
          },
        },
        required: ['localAreas', 'note'],
      },
      thinkingLevel: 'low',
    });

    res.json({
      localAreas: safeStrList(result.localAreas, 14, 120),
      note: safeStr(result.note, 260),
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 2. Auto-optimize SEO Title, Meta Description & URL Slug
app.post('/api/seo/optimize-meta', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  const primaryKeyword = safeStr(req.body?.primaryKeyword, 120);
  const secondaryKeywords = safeStrList(req.body?.secondaryKeywords, 20);
  const targetLocation = safeStr(req.body?.targetLocation, 120);
  const localAreas = safeStrList(req.body?.localAreas, 20);
  const title = safeStr(req.body?.title, 200);
  const searchIntent = safeStr(req.body?.searchIntent, 30) || 'informational';
  const tone = safeStr(req.body?.tone, 30) || 'professional';
  const audience = safeStr(req.body?.audience, 400);
  const company = buildCompanyContext(req.body?.company);

  if (!primaryKeyword) {
    res.status(400).json({ error: 'Vui lòng nhập từ khóa chính trước khi tối ưu tiêu đề & mô tả meta.' });
    return;
  }

  const localContextBlock =
    targetLocation || localAreas.length
      ? `\nSEO ĐỊA ĐIỂM (LOCAL SEO - BẮT BUỘC TRONG <title>):\n- Địa điểm / địa chỉ chính: ${targetLocation || 'Chưa nhập'}\n- Phường / xã / khu vực mục tiêu: ${localAreas.length ? localAreas.join(', ') : 'Chưa nhập'}\n- Yêu cầu: MỌI phương án seoTitles BẮT BUỘC phải chứa địa chỉ/địa điểm (${targetLocation || localAreas[0]}) tự nhiên, rõ ràng; ưu tiên kết hợp thêm phường/xã tiêu biểu nếu vẫn giữ chuẩn độ dài.`
      : '';

  try {
    const result = await createJsonInteraction<{
      seoTitles: string[];
      metaDescriptions: string[];
      slug: string;
    }>({
      systemInstruction:
        'Bạn là biên tập viên SEO tiếng Việt chuyên ngành thiết kế kiến trúc, xây nhà trọn gói và nội thất, am hiểu Local SEO theo địa chỉ/địa điểm. Viết tiêu đề SEO hấp dẫn, tự nhiên, độ dài 50–65 ký tự, BẮT BUỘC đặt từ khóa chính gần đầu câu VÀ BẮT BUỘC chứa địa chỉ/địa điểm (tỉnh/phường/xã nếu có). Viết mô tả meta CHUẨN 140–158 ký tự, chứa từ khóa chính + ít nhất 1 từ khóa phụ + địa chỉ/phường xã (nếu có) tự nhiên, có lời kêu gọi hành động tinh tế. Slug URL không dấu, chữ thường, chỉ gồm a-z, 0-9 và dấu gạch ngang.',
      prompt: `${company.summary}

Từ khóa chính: "${primaryKeyword}"
Từ khóa phụ: ${secondaryKeywords.length ? secondaryKeywords.join(', ') : 'Chưa có'}${localContextBlock}
Tiêu đề làm việc hiện tại: "${title || 'Chưa có'}"
Ý định tìm kiếm: ${INTENT_LABELS[searchIntent] || searchIntent}
Giọng văn: ${TONE_LABELS[tone] || tone}
Đối tượng / ghi chú: ${audience || 'Gia chủ tìm kiếm dịch vụ uy tín'}

Tạo:
- 4 phương án seoTitles (mỗi phương án 50–65 ký tự, tự nhiên, kích thích CTR, BẮT BUỘC chứa chính xác từ khóa chính${targetLocation || localAreas.length ? ` VÀ địa chỉ/địa điểm "${targetLocation || localAreas[0]}"` : ''}).
- 3 phương án metaDescriptions (mỗi phương án 138–158 ký tự, chứa từ khóa chính, từ khóa phụ${targetLocation || localAreas.length ? ' và địa chỉ/phường xã' : ''}).
- 1 slug ngắn gọn, chuẩn SEO không dấu.`,
      schema: {
        type: 'object',
        properties: {
          seoTitles: {
            type: 'array',
            items: { type: 'string' },
          },
          metaDescriptions: {
            type: 'array',
            items: { type: 'string' },
          },
          slug: { type: 'string' },
        },
        required: ['seoTitles', 'metaDescriptions', 'slug'],
      },
      thinkingLevel: 'low',
    });

    const cleanSlug = safeStr(result.slug, 140)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    res.json({
      seoTitles: safeStrList(result.seoTitles, 4, 140),
      metaDescriptions: safeStrList(result.metaDescriptions, 3, 280),
      slug: cleanSlug,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 3. Auto-generate detailed SEO Outline with natural keyword & Local area allocation across Title & H-tags
app.post('/api/seo/outline', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  const primaryKeyword = safeStr(req.body?.primaryKeyword, 120);
  const secondaryKeywords = safeStrList(req.body?.secondaryKeywords, 20);
  const targetLocation = safeStr(req.body?.targetLocation, 120);
  const localAreas = safeStrList(req.body?.localAreas, 20);
  const searchIntent = safeStr(req.body?.searchIntent, 30) || 'guide';
  const tone = safeStr(req.body?.tone, 30) || 'professional';
  const targetWords = Math.min(5000, Math.max(400, Number(req.body?.targetWords) || 1200));
  const audience = safeStr(req.body?.audience, 500);
  const company = buildCompanyContext(req.body?.company);

  if (!primaryKeyword) {
    res.status(400).json({ error: 'Vui lòng nhập từ khóa chính để tạo dàn ý.' });
    return;
  }

  const h2Target = targetWords >= 2200 ? '7–9' : targetWords >= 1500 ? '5–7' : '4–6';
  const hasLocal = Boolean(targetLocation || localAreas.length > 0);
  const allAreasText = [
    ...(targetLocation ? [`Địa điểm chính: ${targetLocation}`] : []),
    ...(localAreas.length ? [`Phường/xã/khu vực cần phủ: ${localAreas.join(', ')}`] : []),
  ].join('\n');

  const localRule = hasLocal
    ? `\nYÊU CẦU BẮT BUỘC VỀ LOCAL SEO TRONG THẺ H (cực kỳ quan trọng):
- Mục tiêu bài viết là SEO theo địa điểm (${[targetLocation, ...localAreas].filter(Boolean).join(', ')}).
- Thẻ H1 BẮT BUỘC chứa CHÍNH XÁC cả từ khóa chính VÀ "${targetLocation || localAreas[0]}" một cách tự nhiên.
- Các thẻ H2 và H3 phải KẾT HỢP tự nhiên giữa [từ khóa chính hoặc phụ] + [địa điểm chính HOẶC 1 phường/xã cụ thể trong danh sách] (ví dụ tự nhiên như "Quy trình xây nhà trọn gói tại Phường Đông A" hoặc "Báo giá thiết kế nhà đẹp Ninh Bình khu vực Phường Nam Định").
- PHÂN BỔ ĐỀU 100% các phường/xã được cung cấp (${localAreas.length ? localAreas.join(', ') : targetLocation}) rải khắp các thẻ H2/H3 — tránh nhồi 3–4 tên phường vào chung 1 tiêu đề, giữ đúng nguyên văn tên địa điểm/phường xã người dùng nhập để không sai lệch tỉnh/thành.`
    : '';

  try {
    const result = await createJsonInteraction<{
      seoTitle: string;
      metaDescription: string;
      slug: string;
      outline: Array<{
        level: 'h1' | 'h2' | 'h3';
        text: string;
        keywords: string[];
        notes: string;
      }>;
    }>({
      systemInstruction: `Bạn là Giám đốc nội dung SEO (Head of Content) chuyên ngành thiết kế nhà đẹp, xây nhà trọn gói và thiết kế thi công nội thất tại Việt Nam, đặc biệt giỏi Local SEO theo từng địa phương, phường xã. Nhiệm vụ của bạn là lập dàn ý (outline) chi tiết, logic và thực tiễn trước khi viết bài hoàn chỉnh.

YÊU CẦU BẮT BUỘC VỀ PHÂN BỔ TỪ KHÓA (chống nhồi nhét):
1. Phần tử ĐẦU TIÊN phải là thẻ H1 chứa chính xác từ khóa chính${hasLocal ? ` và địa điểm "${targetLocation || localAreas[0]}"` : ''} một cách tự nhiên, lôi cuốn.
2. Tạo ${h2Target} thẻ H2 bao quát đầy đủ ý định tìm kiếm của gia chủ (đặc điểm/xu hướng, bố trí công năng/vật liệu, dự toán chi phí/quy trình thi công, lưu ý thực tế), xen kẽ các thẻ H3 chi tiết, có phần Câu hỏi thường gặp (FAQ) và Kết luận. Không cần tạo riêng thẻ H2 liên hệ nếu hệ thống đã tự gắn khung liên hệ cuối bài.
3. PHÂN BỔ TỰ NHIÊN từ khóa chính vào tiêu đề SEO, H1 và 2–3 thẻ H2 quan trọng nhất (không lặp lại cứng nhắc ở mọi thẻ H).
4. PHÂN BỔ ĐỀU 100% các từ khóa phụ (nếu có) vào đúng các thẻ H2 hoặc H3 phù hợp ngữ cảnh nhất — mỗi thẻ H chỉ nên gắn 1–2 từ khóa để câu văn tự nhiên như người viết thực thụ.
5. Trường "keywords" của mỗi mục CHỈ liệt kê đúng các từ khóa chính/phụ thực sự xuất hiện tự nhiên trong văn bản thẻ H đó (exact match không phân biệt hoa thường).
6. Trường "notes" ghi rõ 2–3 ý chính cần triển khai trong mục đó để bước viết bài đầy đủ, sâu sắc và không lan man.
7. Tối ưu seoTitle (50–65 ký tự, BẮT BUỘC có từ khóa chính gần đầu${hasLocal ? ` VÀ BẮT BUỘC chứa địa chỉ/địa điểm "${targetLocation || localAreas[0]}"` : ''}), metaDescription (140–158 ký tự, có từ khóa chính + phụ${hasLocal ? ' + địa chỉ/phường xã' : ''} + lời kêu gọi hành động), slug không dấu.${localRule}`,
      prompt: `${company.summary}

Từ khóa chính: "${primaryKeyword}"
Danh sách từ khóa phụ cần phân bổ tự nhiên vào thẻ H2/H3:
${secondaryKeywords.length ? secondaryKeywords.map((kw, i) => `${i + 1}. ${kw}`).join('\n') : '(Chưa có từ khóa phụ — tự triển khai cấu trúc hợp lý quanh từ khóa chính)'}
${hasLocal ? `\nKHU VỰC LOCAL SEO CẦN PHÂN BỔ VÀO CÁC THẺ H:\n${allAreasText}\n` : ''}Ý định tìm kiếm: ${INTENT_LABELS[searchIntent] || searchIntent}
Giọng văn: ${TONE_LABELS[tone] || tone}
Độ dài bài viết mục tiêu: ${targetWords} từ
Đối tượng độc giả / ghi chú thêm: ${audience || 'Gia chủ đang tìm hiểu thiết kế, thi công nhà ở và nội thất tại địa phương'}

Hãy lập dàn ý chi tiết theo đúng cấu trúc JSON yêu cầu.`,
      schema: {
        type: 'object',
        properties: {
          seoTitle: { type: 'string' },
          metaDescription: { type: 'string' },
          slug: { type: 'string' },
          outline: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                level: { type: 'string', enum: ['h1', 'h2', 'h3'] },
                text: { type: 'string' },
                keywords: { type: 'array', items: { type: 'string' } },
                notes: { type: 'string' },
              },
              required: ['level', 'text', 'keywords', 'notes'],
            },
          },
        },
        required: ['seoTitle', 'metaDescription', 'slug', 'outline'],
      },
      thinkingLevel: 'low',
    });

    const outline = (Array.isArray(result.outline) ? result.outline : [])
      .slice(0, 36)
      .map((item, idx) => ({
        id: `h-${Date.now()}-${idx}`,
        level: (['h1', 'h2', 'h3'].includes(item.level) ? item.level : 'h2') as 'h1' | 'h2' | 'h3',
        text: safeStr(item.text, 220),
        keywords: safeStrList(item.keywords, 10, 120),
        notes: safeStr(item.notes, 550),
      }))
      .filter((item) => item.text.length > 0);

    const cleanSlug = safeStr(result.slug, 140)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    res.json({
      seoTitle: safeStr(result.seoTitle, 160),
      metaDescription: safeStr(result.metaDescription, 320),
      slug: cleanSlug,
      outline,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 4. Write full SEO article from approved Outline (SSE Streaming)
app.post('/api/seo/article', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  const primaryKeyword = safeStr(req.body?.primaryKeyword, 120);
  const secondaryKeywords = safeStrList(req.body?.secondaryKeywords, 20);
  const targetLocation = safeStr(req.body?.targetLocation, 120);
  const localAreas = safeStrList(req.body?.localAreas, 20);
  const company = buildCompanyContext(req.body?.company);
  const publishingSite = safeStr(req.body?.publishingSite, 220) || company.defaultSerpDomain;
  const internalLinkHint = safeStr(req.body?.internalLinkHint, 500);
  const externalSitesProvided = Array.isArray(req.body?.externalLinkSites);
  const externalLinkSites = externalSitesProvided
    ? safeStrList(req.body?.externalLinkSites, 8, 220)
    : company.websites.filter((u) => u.replace(/\/+$/, '').toLowerCase() !== publishingSite.replace(/\/+$/, '').toLowerCase());
  const seoTitle = safeStr(req.body?.seoTitle, 160);
  const metaDescription = safeStr(req.body?.metaDescription, 320);
  const searchIntent = safeStr(req.body?.searchIntent, 30) || 'guide';
  const tone = safeStr(req.body?.tone, 30) || 'professional';
  const targetWords = Math.min(5000, Math.max(400, Number(req.body?.targetWords) || 1200));
  const audience = safeStr(req.body?.audience, 500);
  const outlineRaw = Array.isArray(req.body?.outline) ? req.body.outline : [];

  if (!primaryKeyword || outlineRaw.length === 0) {
    res.status(400).json({ error: 'Cần có từ khóa chính và dàn ý chi tiết trước khi viết bài hoàn chỉnh.' });
    return;
  }

  const effectiveExternalList =
    externalLinkSites.length > 0
      ? externalLinkSites
      : company.websites.filter((u) => u.replace(/\/+$/, '').toLowerCase() !== publishingSite.replace(/\/+$/, '').toLowerCase());

  const hasLocal = Boolean(targetLocation || localAreas.length > 0);
  const slicedOutline = outlineRaw.slice(0, 36);
  const bodyNodesCount = Math.max(
    1,
    slicedOutline.filter((item: { level?: string }) => item.level !== 'h1').length
  );
  const introTargetWords = Math.max(85, Math.round(targetWords * 0.08));
  const minWords = Math.round(targetWords * 0.92);
  const maxWords = Math.round(targetWords * 1.08);
  const wordsPerSection = Math.max(
    115,
    Math.round((targetWords - introTargetWords) / bodyNodesCount)
  );
  const h2WordsBudget = Math.max(140, Math.round(wordsPerSection * 0.96));
  const h3WordsBudget = Math.max(100, Math.round(wordsPerSection * 0.78));

  const outlineFormatted = slicedOutline
    .map((item: { level?: string; text?: string; keywords?: string[]; notes?: string }) => {
      const tag = item.level === 'h1' ? 'h1' : item.level === 'h3' ? 'h3' : 'h2';
      const kws = Array.isArray(item.keywords) && item.keywords.length > 0
        ? ` [Từ khóa tự nhiên trong thẻ này: ${item.keywords.join(', ')}]`
        : '';
      const budget =
        tag === 'h1'
          ? ` [Đoạn mở bài <p> sau H1: viết 2 đoạn, khoảng ${introTargetWords} chữ]`
          : ` [Định mức mục này: ~${tag === 'h2' ? h2WordsBudget : h3WordsBudget} chữ — viết đầy đủ 2–3 đoạn <p> sâu sắc + gạch đầu dòng <ul><li> hoặc ví dụ thực tế]`;
      const note = item.notes ? `\n  → Ý triển khai: ${item.notes}` : '';
      return `<${tag}>${item.text || ''}</${tag}>${kws}${budget}${note}`;
    })
    .join('\n');

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    let streamedHtml = '';
    const systemInstruction = `Bạn là cây bút SEO tiếng Việt chuyên sâu trong lĩnh vực thiết kế nhà đẹp, xây nhà trọn gói và thiết kế thi công nội thất, đặc biệt am hiểu viết bài Local SEO theo từng địa điểm và phường/xã. Hãy viết bài viết dưới dạng MÃ HTML SẠCH (semantic HTML) sẵn sàng dán trực tiếp vào WordPress/CMS, bám sát TUYỆT ĐỐI dàn ý (outline) đã được duyệt.

QUY TẮC ĐẾM SỐ TỪ TIẾNG VIỆT & ĐỘ DÀI BẮT BUỘC (CỰC KỲ QUAN TRỌNG):
- Cách tính chuẩn như Microsoft Word / Google Docs / WordPress: **1 từ = 1 tiếng cách nhau bởi dấu cách** (ví dụ: "xây nhà trọn gói tại Ninh Bình" = 7 từ).
- KHÔNG được viết tóm tắt ngắn gọn. Toàn bộ bài viết (CHỈ tính chữ hiển thị, KHÔNG tính thẻ HTML và KHÔNG tính khối liên hệ cuối bài) PHẢI đạt **TỐI THIỂU ${minWords} từ**, lý tưởng **${targetWords}–${maxWords} từ**!
- Bám sát định mức từng mục đã ghi trong dàn ý: mỗi mục <h2> viết đủ ~${h2WordsBudget} từ (2–3 đoạn <p> + danh sách <ul><li> hoặc ví dụ thực tế); mỗi mục <h3> viết đủ ~${h3WordsBudget} từ.

QUY TẮC ĐỊNH DẠNG HTML BẮT BUỘC:
1. CHỈ xuất các thẻ nội dung HTML sạch bên trong bài viết (<h1>, <h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong>, <em>, <blockquote>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <a href="...">, <figure>, <img>, <figcaption>). KHÔNG xuất <!doctype>, <html>, <head>, <body>, KHÔNG dùng Markdown (#, **, -), KHÔNG bọc trong \`\`\`html, KHÔNG thêm lời chào.
2. GIỮ NGUYÊN hệ thống thẻ <h1>, <h2>, <h3> đúng như dàn ý đã duyệt (bao gồm chính xác các địa điểm, phường/xã đã gắn trong từng thẻ H).
3. Đoạn mở bài <p> (khoảng ${introTargetWords} từ) PHẢI chứa chính xác từ khóa chính${hasLocal ? ` và địa điểm "${targetLocation || localAreas[0]}"` : ''} ngay trong 100 từ đầu tiên, chạm đúng nỗi băn khoăn của gia chủ.
4. Phân bổ từ khóa chính tự nhiên với mật độ khoảng 1.0%–1.8% toàn bài (tuyệt đối không nhồi nhét máy móc). Đảm bảo MỌI từ khóa phụ${hasLocal ? ' VÀ MỌI phường/xã/khu vực mục tiêu' : ''} xuất hiện ít nhất 1–2 lần một cách tự nhiên đúng ngữ cảnh (giữ đúng nguyên văn tên địa phương người dùng nhập).
5. Trình bày chuẩn UX đọc web: mỗi <p> dài 2–4 câu đầy đặn, giàu giá trị thực tiễn; dùng <ul>/<ol> + <li> hợp lý; nhấn mạnh ý chính bằng <strong> vừa phải; chèn 1–2 vị trí gợi ý hình ảnh chuẩn SEO dạng <figure><img src="url-anh" alt="Mô tả ảnh chứa từ khóa và địa điểm tự nhiên" /><figcaption>Chú thích ảnh ngắn gọn</figcaption></figure>.
6. QUY TẮC LIÊN KẾT BẮT BUỘC TRONG NỘI DUNG CHÍNH (KHÔNG tính khối liên hệ cuối bài):
   - **Liên kết nội bộ (1–2 link)**: Chèn thẻ <a href="..."> trỏ về trang cùng website đăng bài (${publishingSite}) — KHÔNG thêm target="_blank". ${internalLinkHint ? `Ưu tiên dùng đúng các đường dẫn/bài viết nội bộ người dùng gợi ý: ${internalLinkHint}.` : 'Dùng đường dẫn tương đối gọn gàng gợi ý (ví dụ: <a href="/mau-thiet-ke-nha-dep">mẫu thiết kế nhà đẹp</a> hoặc đường dẫn bài viết liên quan phù hợp).'}
   - **Liên kết sang website khác cùng hệ thống công ty (1–2 link)**: ${effectiveExternalList.length > 0 ? `Chèn tự nhiên ít nhất 1–2 thẻ <a href="..." target="_blank" rel="noopener"> dẫn sang các website do công ty quản lý (${effectiveExternalList.join(', ')}) với anchor text tự nhiên đúng ngữ cảnh (ví dụ khi nhắc tới xây nhà trọn gói hãy liên kết sang https://xaynhatrongoinamdinh.com/).` : 'Chèn tự nhiên 1 thẻ <a href="https://xaynhatrongoinamdinh.com/" target="_blank" rel="noopener"> với anchor text tự nhiên.'}
   - Phân bổ các liên kết ở các mục <h2>/<h3> khác nhau, không dồn nhiều link vào cùng một đoạn văn.
7. KHÔNG tự bịa số điện thoại hay địa chỉ khác ngoài thông tin doanh nghiệp được cung cấp. ${company.includeContact ? 'KHÔNG cần tự viết khối liên hệ ở cuối bài vì hệ thống sẽ tự động ghép khung liên hệ HTML chuẩn xác ngay bên dưới.' : ''}
8. Không bịa số liệu báo giá, địa danh giả hoặc thống kê không có căn cứ; ưu tiên lời khuyên kỹ thuật và kinh nghiệm thực tế phù hợp điều kiện thi công tại địa phương.`;

    await streamInteractionText({
      systemInstruction,
      input: `${company.summary}

CHIẾN LƯỢC LIÊN KẾT CHO BÀI VIẾT NÀY:
- Website đăng bài (nguồn liên kết nội bộ): ${publishingSite}${internalLinkHint ? `\n- Đường dẫn nội bộ ưu tiên: ${internalLinkHint}` : ''}
- Website khác cùng hệ thống cần chèn liên kết chéo (target="_blank" rel="noopener"): ${effectiveExternalList.length > 0 ? effectiveExternalList.join(', ') : 'https://xaynhatrongoinamdinh.com/'}

Hãy viết bài viết chuẩn SEO hoàn chỉnh bằng tiếng Việt dưới dạng HTML sạch theo thông tin sau:
- Từ khóa chính: "${primaryKeyword}"
- Từ khóa phụ: ${secondaryKeywords.length ? secondaryKeywords.join(', ') : 'Không có'}
${hasLocal ? `- Địa điểm chính: "${targetLocation || 'Chưa nhập'}"\n- Phường / xã / khu vực mục tiêu: ${localAreas.length ? localAreas.join(', ') : 'Chưa nhập'}\n` : ''}- Tiêu đề SEO: "${seoTitle}"
- Mô tả Meta: "${metaDescription}"
- Ý định tìm kiếm: ${INTENT_LABELS[searchIntent] || searchIntent}
- Giọng văn: ${TONE_LABELS[tone] || tone}
- **ĐỘ DÀI BẮT BUỘC**: tối thiểu **${minWords} từ**, mục tiêu **${targetWords}–${maxWords} từ** (đếm theo từng tiếng cách nhau bởi dấu cách như Microsoft Word/WordPress; KHÔNG tính thẻ HTML).
- Đối tượng / ghi chú thêm: ${audience || (targetLocation ? `Gia chủ tại ${targetLocation} và các khu vực ${localAreas.join(', ')}` : 'Gia chủ có nhu cầu thiết kế và thi công trọn gói')}

DÀN Ý CHI TIẾT ĐÃ DUYỆT (BẮT BUỘC triển khai đầy đủ đúng định mức chữ của từng mục):
${outlineFormatted}`,
      onDelta: (chunk) => {
        streamedHtml += chunk;
        sendEvent({ type: 'delta', text: chunk });
      },
    });

    // Auto-expansion safety net if the first pass falls short of 88% of targetWords
    const actualWords = countHtmlWords(streamedHtml);
    if (actualWords < Math.round(targetWords * 0.88) && actualWords > 100) {
      const deficit = Math.max(250, Math.round(targetWords - actualWords));
      const areaNote = hasLocal
        ? `khu vực ${[targetLocation, ...localAreas].filter(Boolean).join(', ')}`
        : 'thực tế tại Việt Nam';
      sendEvent({ type: 'delta', text: '\n\n' });
      await streamInteractionText({
        systemInstruction: `Bạn là biên tập viên SEO tiếng Việt chuyên ngành kiến trúc, xây nhà trọn gói và nội thất. Bài viết đang còn thiếu khoảng ${deficit} từ (tính theo tiếng cách nhau bởi dấu cách như Microsoft Word/WordPress). Hãy viết **PHẦN NỘI DUNG BỔ SUNG** giàu giá trị chuyên môn để nối tiếp mượt mà ngay cuối bài (KHÔNG lặp lại <h1>, KHÔNG nhắc lại lời mở bài, KHÔNG viết lại các ý đã nói, KHÔNG thêm khối liên hệ vì hệ thống tự gắn, KHÔNG dùng Markdown hay bọc \`\`\`html). Mọi thẻ <h2> và <h3> mới PHẢI lồng ghép tự nhiên từ khóa "${primaryKeyword}" (hoặc từ khóa phụ) cùng địa điểm nếu có.`,
        input: `${company.summary}

Từ khóa chính: "${primaryKeyword}"
Từ khóa phụ: ${secondaryKeywords.length ? secondaryKeywords.join(', ') : 'Không có'}
Địa điểm / khu vực: ${areaNote}
Số từ hiện tại của bài: ${actualWords} từ
Số từ cần viết BỔ SUNG: **${deficit}–${deficit + 100} từ** (chỉ tính chữ hiển thị, không tính thẻ HTML)

Gợi ý hướng triển khai sâu sắc không trùng lặp (chọn 2–3 thẻ <h2> phù hợp):
- Bảng <table> checklist/so sánh các tiêu chí kỹ thuật, vật liệu hoặc hồ sơ pháp lý cần kiểm tra trước khi thi công (không tự bịa đơn giá).
- Kinh nghiệm thực tế hạn chế phát sinh chi phí, tối ưu thông gió/ánh sáng và chống thấm theo khí hậu địa phương.
- Bộ câu hỏi thường gặp (FAQ) chuyên sâu (3–4 câu hỏi <h3> kèm câu trả lời chi tiết 3–4 câu).

Phần cuối bài đã viết trước đó (để nối mạch, KHÔNG lặp lại):
${streamedHtml.slice(-1400)}`,
        onDelta: (chunk) => {
          sendEvent({ type: 'delta', text: chunk });
        },
      });
    }

    if (company.includeContact) {
      sendEvent({ type: 'delta', text: `\n\n${company.contactHtml}` });
    }
    sendEvent({ type: 'done' });
    res.end();
  } catch (err) {
    const formatted = formatGeminiError(err);
    sendEvent({ type: 'error', message: formatted.message });
    res.end();
  }
});

// 5. Rewrite / polish a snippet or weave in missing keywords & locations naturally (HTML-aware)
app.post('/api/seo/rewrite', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  const text = safeStr(req.body?.text, 8000);
  const instruction = safeStr(req.body?.instruction, 500);
  const keywords = safeStrList(req.body?.keywords, 12);
  const targetLocation = safeStr(req.body?.targetLocation, 120);
  const localAreas = safeStrList(req.body?.localAreas, 16);
  const externalLinkSites = safeStrList(req.body?.externalLinkSites, 8, 220);
  const tone = safeStr(req.body?.tone, 30) || 'professional';
  const company = buildCompanyContext(req.body?.company);

  if (!text) {
    res.status(400).json({ error: 'Vui lòng cung cấp đoạn văn bản cần tối ưu.' });
    return;
  }

  const areaHint = [targetLocation, ...localAreas].filter(Boolean);

  try {
    const keys = getApiKeyPool();
    let rewritten = '';
    let lastErr: unknown;
    for (let i = 0; i < keys.length; i += 1) {
      try {
        const interaction = await getAiClient(keys[i]).interactions.create({
          model: MODEL_NAME,
          system_instruction:
            'Bạn là biên tập viên SEO tiếng Việt chuyên ngành kiến trúc, xây dựng và nội thất. Viết lại đoạn HTML theo yêu cầu một cách tự nhiên, mạch lạc, GIỮ NGUYÊN định dạng thẻ HTML sạch cùng các liên kết nội bộ/ngoài <a href="..."> hiện có (không dùng Markdown, không bọc ```html) và chỉ trả về duy nhất đoạn HTML đã viết lại.',
          input: `${company.summary}

Giọng văn: ${TONE_LABELS[tone] || tone}
Từ khóa cần lồng ghép tự nhiên: ${keywords.length ? keywords.join(', ') : 'Không yêu cầu thêm'}
${areaHint.length ? `Địa điểm / phường xã liên quan: ${areaHint.join(', ')}\n` : ''}${externalLinkSites.length ? `Website khác cùng hệ thống có thể liên kết chéo (target="_blank" rel="noopener"): ${externalLinkSites.join(', ')}\n` : ''}Yêu cầu chỉnh sửa: ${instruction || 'Làm mượt câu chữ, súc tích và chuẩn SEO hơn'}

Đoạn HTML gốc:
${text}`,
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
        });
        rewritten = (interaction.output_text || '').trim();
        lastErr = undefined;
        break;
      } catch (err) {
        lastErr = err;
        if (i < keys.length - 1 && isFailoverableKeyError(err)) continue;
        throw err;
      }
    }
    if (lastErr) throw lastErr;

    res.json({ rewritten });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

// 6. Dedicated Project Case-Study Writer with multimodal photo analysis (completed & in-progress construction projects)
app.post('/api/seo/project-article', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  const rawProjectName = safeStr(req.body?.projectName, 180);
  const projectStatus =
    req.body?.projectStatus === 'in_progress_project'
      ? 'in_progress_project'
      : 'completed_project';
  const projectAddress = safeStr(req.body?.projectAddress, 260);
  const targetLocation = safeStr(req.body?.targetLocation, 120) || 'Ninh Bình';
  const localAreas = safeStrList(req.body?.localAreas, 16, 100);
  const ownerName = safeStr(req.body?.ownerName, 120);
  const scale = safeStr(req.body?.scale, 220);
  const style = safeStr(req.body?.style, 160);
  const scopes = safeStrList(req.body?.scopes, 8, 120);
  const timeline = safeStr(req.body?.timeline, 200);
  const highlights = safeStr(req.body?.highlights, 1200);
  const rawPrimary = safeStr(req.body?.primaryKeyword, 120);
  const secondaryKeywords = safeStrList(req.body?.secondaryKeywords, 16, 100);
  const company = buildCompanyContext(req.body?.company);
  const publishingSite = safeStr(req.body?.publishingSite, 220) || company.defaultSerpDomain;
  const internalLinkHint = safeStr(req.body?.internalLinkHint, 400);
  const externalSitesRaw = Array.isArray(req.body?.externalLinkSites)
    ? safeStrList(req.body?.externalLinkSites, 8, 220)
    : company.websites.filter(
        (u) => u.replace(/\/+$/, '').toLowerCase() !== publishingSite.replace(/\/+$/, '').toLowerCase()
      );
  const tone = safeStr(req.body?.tone, 30) || 'professional';

  // Validate uploaded photos (optional, up to 8 compressed images)
  const rawPhotos = Array.isArray(req.body?.photos) ? req.body.photos.slice(0, 8) : [];
  const photos: Array<{ fileName: string; mimeType: string; data: string; caption: string }> = [];
  for (let i = 0; i < rawPhotos.length; i += 1) {
    const item = rawPhotos[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') continue;
    const mimeRaw = safeStr(item.mimeType, 40).toLowerCase();
    const mimeType = ALLOWED_IMAGE_MIME.has(mimeRaw) ? mimeRaw : 'image/jpeg';
    let data = typeof item.data === 'string' ? item.data.trim() : '';
    const commaIdx = data.indexOf(',');
    if (data.startsWith('data:') && commaIdx !== -1) {
      data = data.slice(commaIdx + 1).trim();
    }
    if (!data || data.length > 4_000_000) continue;
    const fileName =
      safeStr(item.fileName, 120).replace(/[^a-zA-Z0-9._-]/g, '-') ||
      `anh-cong-trinh-${i + 1}.jpg`;
    const caption = safeStr(item.caption, 200);
    photos.push({ fileName, mimeType, data, caption });
  }

  if (!projectAddress) {
    res.status(400).json({
      error: 'Vui lòng nhập Địa chỉ công trình cụ thể để tối ưu Title và thẻ H theo địa điểm.',
    });
    return;
  }

  if (!rawProjectName && photos.length === 0) {
    res.status(400).json({
      error: 'Vui lòng nhập Tên dự án hoặc tải lên ít nhất 1 ảnh công trình để hệ thống đánh giá và viết bài.',
    });
    return;
  }

  const hasPhotos = photos.length > 0;
  const projectName = rawProjectName || `Công trình thực tế tại ${projectAddress}`;

  const primaryKeyword =
    rawPrimary ||
    (scopes[0] ? scopes[0].toLowerCase() : 'xây nhà trọn gói');
  const statusLabel =
    projectStatus === 'in_progress_project'
      ? 'Đang thi công / Cập nhật tiến độ thực tế'
      : 'Đã thi công & bàn giao hoàn thiện';

  const effectiveExternal =
    externalSitesRaw.length > 0
      ? externalSitesRaw
      : ['https://xaynhatrongoinamdinh.com/'];

  const allLocalOptions = [targetLocation, ...localAreas].filter(Boolean);
  const localRotationHint = allLocalOptions.length
    ? allLocalOptions.join(', ')
    : projectAddress;

  const photoInstructionBlock = hasPhotos
    ? `PHÂN TÍCH ẢNH CÔNG TRÌNH THỰC TẾ (CỰC KỲ QUAN TRỌNG — đã gửi kèm ${photos.length} ảnh theo đúng thứ tự Ảnh 1 → Ảnh ${photos.length}):
- Hãy QUAN SÁT KỸ từng bức ảnh để đánh giá trung thực: phong cách kiến trúc, số tầng ước lượng (nếu thấy rõ), loại mái (mái Nhật, mái Thái, mái bằng...), màu sắc/vật liệu mặt tiền, cảnh quan sân vườn/cổng rào, tiến độ thi công thực tế (móng, cốt thép, cốp pha, xây tô hay đã hoàn thiện sơn bả, nội thất...).
- Ghi lại nhận xét chân thực vào "photoEvaluation":
  + detectedStyle: Mô tả ngắn gọn loại hình/phong cách nhìn thấy trong ảnh.
  + detectedStage: Tình trạng/giai đoạn thực tế nhìn thấy trong ảnh (vd: "Hoàn thiện mặt tiền & ngoại thất", "Đang thi công phần thô tầng 2"...).
  + keyObservations: 3–6 gạch đầu dòng cụ thể bám sát chi tiết nhìn thấy trong ảnh. KHÔNG bịa diện tích đất, giá tiền hay vật liệu không thấy rõ.
  + photoCaptions: mảng ĐÚNG ${photos.length} phần tử (index từ 1 đến ${photos.length}), mỗi phần tử gồm alt chuẩn SEO (có từ khóa + địa điểm/địa chỉ) và caption mô tả đúng góc chụp của ảnh đó.
- LỒNG GHÉP ${photos.length} thẻ <figure data-photo-index="N"> tương ứng (N từ 1 đến ${photos.length}) xen kẽ đúng vào các mục nội dung phù hợp trong bài HTML:
  <figure data-photo-index="N"><img src="${photos[0].fileName}" alt="Alt chuẩn SEO chứa từ khóa + địa điểm" /><figcaption>Chú thích thực tế cho ảnh N</figcaption></figure>
  (Thay src bằng đúng tên file tương ứng: ${photos.map((p, idx) => `Ảnh ${idx + 1} = "${p.fileName}"`).join(', ')}).
- Hãy chọn "projectName" ngắn gọn, chính xác theo đúng công trình nhìn thấy trên ảnh (nếu người dùng chưa nhập tên cụ thể thì đặt lại cho chuẩn xác, dễ nhớ).`
    : `- Chưa có ảnh tải lên: chèn 2–3 vị trí gợi ý ảnh <figure><img src="url-anh-cong-trinh" alt="Mô tả ảnh dự án + địa chỉ cụ thể" /><figcaption>Chú thích ảnh ngắn gọn</figcaption></figure>, và trả về "photoEvaluation": null.`;

  const structureGuide =
    projectStatus === 'in_progress_project'
      ? `BỐ CỤC BÀI VIẾT DỰ ÁN ĐANG THI CÔNG (MỌI thẻ H1, H2, H3 PHẢI có từ khóa + địa điểm/địa chỉ/phường xã):
- <h1>: Dự án đang thi công + từ khóa chính + địa chỉ "${projectAddress}".
- <p> mở bài: Chạm thực tế nhu cầu gia chủ và nhắc trực tiếp "${primaryKeyword}" cùng địa chỉ "${projectAddress}" trong 100 từ đầu tiên.
- <h2>: Tổng quan công trình + từ khóa + "${projectAddress}" kèm <section class="project-specs"> ghi CHÍNH XÁC thông tin đã nhập + nhận định từ ảnh thực tế (không bịa số).
- <h2>: Cập nhật tiến độ thực tế + từ khóa phụ/chính + địa điểm/phường xã (phân tích sâu theo đúng hình ảnh công trường nếu có).
- <h2>: Tiêu chuẩn kỹ thuật, vật liệu & giám sát + từ khóa + địa điểm/phường xã (chia các <h3> cụ thể, MỌI <h3> cũng chứa từ khóa + địa điểm/phường xã).
- <h2>: Kế hoạch hoàn thiện & bàn giao + từ khóa + địa điểm.
- <h2>: Kinh nghiệm & lưu ý thi công cho gia chủ + từ khóa + phường/xã lân cận (${localRotationHint}).`
      : `BỐ CỤC BÀI VIẾT DỰ ÁN ĐÃ BÀN GIAO (MỌI thẻ H1, H2, H3 PHẢI có từ khóa + địa điểm/địa chỉ/phường xã):
- <h1>: Công trình đã hoàn thiện + từ khóa chính + địa chỉ "${projectAddress}".
- <p> mở bài: Giới thiệu dự án hoàn thiện thực tế, chứa "${primaryKeyword}" và địa chỉ "${projectAddress}" trong 100 từ đầu tiên.
- <h2>: Thông tin dự án + từ khóa + "${projectAddress}" kèm <section class="project-specs"> ghi CHÍNH XÁC thông tin đã nhập + đánh giá từ ảnh thực tế.
- <h2>: Yêu cầu gia chủ & giải pháp công năng + từ khóa + địa điểm/phường xã.
- <h2>: Đánh giá kiến trúc, vật liệu & hoàn thiện + từ khóa + địa điểm/phường xã (kèm các <h3> chi tiết từng góc nhìn/không gian thấy trong ảnh, MỌI <h3> cũng chứa từ khóa + địa điểm/phường xã).
- <h2>: Kết quả bàn giao thực tế & lý do gia chủ tin chọn + từ khóa + địa điểm.
- <h2>: Gợi ý cho gia chủ chuẩn bị xây nhà + từ khóa + phường/xã lân cận (${localRotationHint}).`;

  const photoMetadataList = hasPhotos
    ? `\nDANH SÁCH ẢNH ĐÃ GỬI KÈM (theo đúng thứ tự):\n${photos
        .map(
          (p, i) =>
            `- Ảnh ${i + 1}: file="${p.fileName}"${p.caption ? ` | Ghi chú người dùng: "${p.caption}"` : ''}`
        )
        .join('\n')}`
    : '';

  try {
    const result = await createJsonInteraction<{
      projectName: string;
      seoTitle: string;
      metaDescription: string;
      slug: string;
      photoEvaluation?: {
        detectedStyle: string;
        detectedStage: string;
        keyObservations: string[];
        photoCaptions: Array<{
          index: number;
          alt: string;
          caption: string;
        }>;
      } | null;
      outline: Array<{
        level: 'h1' | 'h2' | 'h3';
        text: string;
        keywords: string[];
        notes: string;
      }>;
      html: string;
    }>({
      images: photos.map((p) => ({ mimeType: p.mimeType, data: p.data })),
      systemInstruction: `Bạn là Giám đốc nội dung & Kiến trúc sư tư vấn của Công ty Nhà Mới, chuyên đánh giá ảnh công trình thực tế và viết BÀI VIẾT DỰ ÁN (Case Study / Nhật ký thi công) chuẩn Local SEO dưới dạng HTML sạch.

QUY TẮC BẮT BUỘC:
1. **seoTitle (50–70 ký tự)**: BẮT BUỘC chứa cả từ khóa chính VÀ ĐỊA CHỈ/ĐỊA ĐIỂM công trình (ưu tiên phường/xã + tỉnh trong "${projectAddress}") một cách tự nhiên, uy tín.
2. **metaDescription (138–160 ký tự)**: Chứa loại công trình/dự án, địa chỉ cụ thể "${projectAddress}", trạng thái (${statusLabel}) và lời mời gọi tư vấn tinh tế.
3. **QUY TẮC BẮT BUỘC CHO TOÀN BỘ THẺ H (<h1>, <h2>, <h3>)**:
   - **MỌI thẻ H1, H2 và H3** trong bài viết ĐỀU PHẢI chứa tự nhiên **CẢ [từ khóa chính hoặc từ khóa phụ] VÀ [địa điểm / địa chỉ / phường xã]**!
   - Không được để bất kỳ thẻ H2 hay H3 nào thiếu từ khóa hoặc thiếu địa điểm.
   - Xoay vòng linh hoạt giữa địa chỉ cụ thể, "${targetLocation}" và từng phường/xã lân cận (${localAreas.length ? localAreas.join(', ') : targetLocation}) để đọc tự nhiên như người viết thực thụ, không lặp lại máy móc.
4. ${photoInstructionBlock}
5. **html**: CHỈ xuất mã HTML sạch nội dung bài viết (<h1>, <h2>, <h3>, <p>, <ul>, <ol>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <strong>, <em>, <figure>, <img>, <figcaption>, <section class="project-specs">, <a href="...">). KHÔNG dùng Markdown, KHÔNG bọc \`\`\`html, KHÔNG xuất <html>/<head>/<body>.
6. **Trung thực tuyệt đối**: Chỉ dùng đúng thông tin người dùng cung cấp + chi tiết thực sự nhìn thấy trong ảnh. KHÔNG tự bịa giá tiền hợp đồng, không bịa lời nhận xét giả, không bịa diện tích chưa nhập, không bịa số điện thoại hay tỉnh ngoài phạm vi (Nam Định, Ninh Bình, Hà Nam).
7. **Liên kết**:
   - Chèn **1–2 liên kết nội bộ** trỏ về trang đăng bài (${publishingSite}) không dùng target="_blank"${internalLinkHint ? `, ưu tiên dùng: ${internalLinkHint}` : ' (vd: <a href="/du-an-thiet-ke-nha-dep">các dự án thiết kế nhà đẹp</a>)'}.
   - Chèn **1–2 liên kết sang website khác cùng hệ thống** (${effectiveExternal.join(', ')}) với target="_blank" rel="noopener" và anchor text tự nhiên (vd khi nói tới thi công trọn gói hãy trỏ về https://xaynhatrongoinamdinh.com/).
8. KHÔNG tự viết khối liên hệ cuối bài vì hệ thống sẽ tự động gắn khung liên hệ chuẩn xác của công ty ngay bên dưới.`,
      prompt: `${company.summary}

HỒ SƠ DỰ ÁN THỰC TẾ:
- Trạng thái công trình: ${statusLabel}
- Tên dự án do người dùng nhập: ${rawProjectName || '(Chưa nhập — hãy tự đặt tên dự án ngắn gọn theo ảnh thực tế + địa chỉ)'}
- Địa chỉ công trình cụ thể: ${projectAddress}
- Khu vực / Tỉnh chính: ${targetLocation}
- Phường / xã lân cận muốn phủ Local SEO trong các thẻ H: ${localAreas.length ? localAreas.join(', ') : 'Chưa nhập'}
- Chủ đầu tư / Gia chủ: ${ownerName || 'Gia chủ địa phương (không bịa tên riêng giả)'}
- Quy mô / Diện tích / Số tầng: ${scale || (hasPhotos ? 'Nhận xét theo thực tế nhìn thấy trong ảnh, không bịa m2' : 'Đang cập nhật')}
- Phong cách kiến trúc: ${style || (hasPhotos ? 'Tự đánh giá chính xác theo ảnh công trình gửi kèm' : 'Hiện đại, tối ưu công năng')}
- Hạng mục thực hiện: ${scopes.length ? scopes.join(', ') : 'Thiết kế nhà đẹp, thi công xây dựng'}
- Năm / Tiến độ thực tế: ${timeline || (projectStatus === 'in_progress_project' ? 'Đang thi công' : 'Đã hoàn thiện bàn giao')}
- Điểm nhấn / Ghi chú thêm: ${highlights || (hasPhotos ? 'Đánh giá chi tiết ưu điểm kiến trúc, vật liệu, tiến độ từ loạt ảnh thực tế gửi kèm' : 'Chú trọng thông gió, ánh sáng tự nhiên, kết cấu bền vững và hồ sơ thi công minh bạch')}
- Từ khóa chính: "${primaryKeyword}"
- Từ khóa phụ: ${secondaryKeywords.length ? secondaryKeywords.join(', ') : 'Tự lồng ghép tự nhiên theo hạng mục'}
- Giọng văn: ${TONE_LABELS[tone] || tone}${photoMetadataList}

CHIẾN LƯỢC LIÊN KẾT:
- Website đăng bài (liên kết nội bộ): ${publishingSite}${internalLinkHint ? `\n- Đường dẫn nội bộ ưu tiên: ${internalLinkHint}` : ''}
- Website khác cùng hệ thống cần chèn liên kết chéo: ${effectiveExternal.join(', ')}

${structureGuide}

Trước khi trả kết quả, hãy tự rà soát lại:
1. MỌI thẻ <h1>, <h2>, <h3> trong html và outline ĐÃ CÓ cả từ khóa (chính/phụ) VÀ địa điểm/địa chỉ/phường xã hay chưa? Nếu thiếu thẻ nào hãy bổ sung tự nhiên ngay.
2. **ĐỘ DÀI TIẾNG VIỆT**: tính theo từng tiếng cách nhau bởi dấu cách như Word/WordPress (ví dụ "xây nhà trọn gói" = 4 từ). Không viết tóm tắt ngắn: mỗi mục <h2> triển khai tối thiểu ~180–220 từ (2–3 đoạn <p> sâu sắc + <ul><li> thực tế), mỗi mục <h3> ~110–140 từ để tổng phần nội dung chính đạt **1.150–1.400 từ** (không tính thẻ HTML và không tính khung liên hệ cuối bài).

Hãy xuất JSON gồm projectName, seoTitle, metaDescription, slug, photoEvaluation, outline (khớp chính xác các thẻ H1/H2/H3 trong html), và html hoàn chỉnh khoảng 1.150–1.400 từ.`,
      schema: {
        type: 'object',
        properties: {
          projectName: { type: 'string' },
          seoTitle: { type: 'string' },
          metaDescription: { type: 'string' },
          slug: { type: 'string' },
          photoEvaluation: {
            type: 'object',
            properties: {
              detectedStyle: { type: 'string' },
              detectedStage: { type: 'string' },
              keyObservations: {
                type: 'array',
                items: { type: 'string' },
              },
              photoCaptions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    index: { type: 'integer' },
                    alt: { type: 'string' },
                    caption: { type: 'string' },
                  },
                  required: ['index', 'alt', 'caption'],
                },
              },
            },
            required: ['detectedStyle', 'detectedStage', 'keyObservations', 'photoCaptions'],
          },
          outline: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                level: { type: 'string', enum: ['h1', 'h2', 'h3'] },
                text: { type: 'string' },
                keywords: { type: 'array', items: { type: 'string' } },
                notes: { type: 'string' },
              },
              required: ['level', 'text', 'keywords', 'notes'],
            },
          },
          html: { type: 'string' },
        },
        required: ['projectName', 'seoTitle', 'metaDescription', 'slug', 'outline', 'html'],
      },
      thinkingLevel: 'medium',
    });

    const outline = (Array.isArray(result.outline) ? result.outline : [])
      .slice(0, 32)
      .map((item, idx) => ({
        id: `proj-h-${Date.now()}-${idx}`,
        level: (['h1', 'h2', 'h3'].includes(item.level) ? item.level : 'h2') as 'h1' | 'h2' | 'h3',
        text: safeStr(item.text, 240),
        keywords: safeStrList(item.keywords, 10, 120),
        notes: safeStr(item.notes, 450),
      }))
      .filter((item) => item.text.length > 0);

    const cleanSlug = safeStr(result.slug, 140)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    const rawHtml = (result.html || '')
      .trim()
      .replace(/^```html\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    const finalHtml = company.includeContact
      ? `${rawHtml}\n\n${company.contactHtml}`
      : rawHtml;

    const photoEvaluation =
      hasPhotos && result.photoEvaluation
        ? {
            detectedStyle: safeStr(result.photoEvaluation.detectedStyle, 220),
            detectedStage: safeStr(result.photoEvaluation.detectedStage, 220),
            keyObservations: safeStrList(result.photoEvaluation.keyObservations, 8, 280),
            photoCaptions: (Array.isArray(result.photoEvaluation.photoCaptions)
              ? result.photoEvaluation.photoCaptions
              : []
            )
              .slice(0, 8)
              .map((pc, idx) => ({
                index: Number(pc.index) > 0 ? Number(pc.index) : idx + 1,
                alt: safeStr(pc.alt, 220),
                caption: safeStr(pc.caption, 260),
              })),
          }
        : null;

    res.json({
      projectName: safeStr(result.projectName, 180) || projectName,
      seoTitle: safeStr(result.seoTitle, 160),
      metaDescription: safeStr(result.metaDescription, 320),
      slug: cleanSlug,
      outline,
      html: finalHtml,
      primaryKeyword,
      secondaryKeywords,
      photoEvaluation,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Return JSON 404 for unknown API paths instead of falling through to SPA HTML
app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({
    error: 'Không tìm thấy đường dẫn API yêu cầu. Vui lòng tải lại trang.',
  });
});

export default app;
