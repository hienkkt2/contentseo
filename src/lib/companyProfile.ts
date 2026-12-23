export interface CompanyProfile {
  name: string;
  services: string;
  address: string;
  hotline: string;
  fanpage: string;
  websites: string[];
  serviceAreas: string;
  seoNotes: string;
  includeContactBlock: boolean;
  defaultSerpDomain: string;
}

const COMPANY_STORAGE_KEY = 'vietchuan_company_profile_v1';

export const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  name: 'Công ty Nhà Mới',
  services: 'Thiết kế nhà đẹp, xây nhà trọn gói, thiết kế thi công nội thất',
  address: 'Số 225 Xuân Thuỷ - Phường Đông A - Tỉnh Ninh Bình',
  hotline: 'Mr Tú 0989.03.51.52 – 0942.70.5678',
  fanpage: 'https://facebook.com/ThietKeNgoaiThatNoiThat/',
  websites: [
    'https://thietkenhanamdinh.com/',
    'https://xaynhatrongoinamdinh.com/',
    'http://nhamoidep.com/',
  ],
  serviceAreas: 'Nam Định, Ninh Bình, Hà Nam',
  seoNotes:
    'Chỉ tập trung thi công và phục vụ khách hàng tại Nam Định, Ninh Bình và Hà Nam (không viết lệch sang tỉnh khác). Giọng văn chuyên nghiệp, tận tâm và thực tế như kiến trúc sư/kỹ sư tư vấn trực tiếp cho gia chủ. Tránh cam kết giá rẻ phi thực tế; nhấn mạnh công năng tối ưu, thẩm mỹ bền vững, hồ sơ thiết kế chi tiết và quy trình thi công minh bạch.',
  includeContactBlock: true,
  defaultSerpDomain: 'https://thietkenhanamdinh.com/',
};

export function loadCompanyProfile(): CompanyProfile {
  try {
    const raw = localStorage.getItem(COMPANY_STORAGE_KEY);
    if (!raw) return DEFAULT_COMPANY_PROFILE;
    const parsed = JSON.parse(raw) as Partial<CompanyProfile>;
    const websites =
      Array.isArray(parsed.websites) && parsed.websites.length > 0
        ? parsed.websites.map((w) => String(w).trim()).filter(Boolean)
        : DEFAULT_COMPANY_PROFILE.websites;
    return {
      name: String(parsed.name || DEFAULT_COMPANY_PROFILE.name).trim(),
      services: String(parsed.services || DEFAULT_COMPANY_PROFILE.services).trim(),
      address: String(parsed.address || DEFAULT_COMPANY_PROFILE.address).trim(),
      hotline: String(parsed.hotline || DEFAULT_COMPANY_PROFILE.hotline).trim(),
      fanpage: String(parsed.fanpage || DEFAULT_COMPANY_PROFILE.fanpage).trim(),
      websites,
      serviceAreas: String(parsed.serviceAreas || DEFAULT_COMPANY_PROFILE.serviceAreas).trim(),
      seoNotes:
        typeof parsed.seoNotes === 'string'
          ? parsed.seoNotes.trim()
          : DEFAULT_COMPANY_PROFILE.seoNotes,
      includeContactBlock:
        typeof parsed.includeContactBlock === 'boolean'
          ? parsed.includeContactBlock
          : true,
      defaultSerpDomain: String(parsed.defaultSerpDomain || websites[0] || DEFAULT_COMPANY_PROFILE.defaultSerpDomain).trim(),
    };
  } catch {
    return DEFAULT_COMPANY_PROFILE;
  }
}

export function saveCompanyProfile(profile: CompanyProfile): CompanyProfile {
  localStorage.setItem(COMPANY_STORAGE_KEY, JSON.stringify(profile));
  return profile;
}

export function extractDomainHost(url: string): string {
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname;
  } catch {
    return url.replace(/^https?:\/\//i, '').replace(/\/.*$/, '') || 'nhamoidep.com';
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildCompanyContactHtml(profile: CompanyProfile): string {
  const websiteItems = profile.websites
    .filter(Boolean)
    .map((url) => {
      const safeUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
      return `  <li><strong>Website:</strong> <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener">${escapeHtml(safeUrl)}</a></li>`;
    })
    .join('\n');

  const fanpageLine = profile.fanpage
    ? `  <li><strong>Facebook Fanpage:</strong> <a href="${escapeHtml(profile.fanpage)}" target="_blank" rel="noopener">${escapeHtml(profile.fanpage)}</a></li>\n`
    : '';

  return `<section class="company-contact">
  <h2>Liên hệ tư vấn ${escapeHtml(profile.name)}</h2>
  <p>Nếu quý gia chủ đang tìm đơn vị <strong>${escapeHtml(profile.services.toLowerCase())}</strong> uy tín, tận tâm và minh bạch quy trình, hãy liên hệ ngay với <strong>${escapeHtml(profile.name)}</strong> để được đội ngũ kiến trúc sư tư vấn phương án phù hợp nhất:</p>
  <ul>
    <li><strong>Trụ sở văn phòng:</strong> ${escapeHtml(profile.address)}</li>
    <li><strong>Hotline:</strong> ${escapeHtml(profile.hotline)}</li>
${fanpageLine}${websiteItems}
  </ul>
</section>`;
}
