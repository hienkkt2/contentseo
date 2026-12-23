import { useState } from 'react';
import { Check, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  buildCompanyContactHtml,
  DEFAULT_COMPANY_PROFILE,
  extractDomainHost,
  type CompanyProfile,
} from '../lib/companyProfile';

interface CompanyProfileViewProps {
  profile: CompanyProfile;
  onSave: (next: CompanyProfile) => void;
}

export function CompanyProfileView({ profile, onSave }: CompanyProfileViewProps) {
  const [form, setForm] = useState<CompanyProfile>(profile);
  const [newWebsite, setNewWebsite] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSites = form.websites.map((w) => w.trim()).filter(Boolean);
    const next: CompanyProfile = {
      ...form,
      name: form.name.trim() || DEFAULT_COMPANY_PROFILE.name,
      websites: cleanedSites,
      defaultSerpDomain: cleanedSites.includes(form.defaultSerpDomain)
        ? form.defaultSerpDomain
        : cleanedSites[0] || DEFAULT_COMPANY_PROFILE.defaultSerpDomain,
    };
    onSave(next);
    setForm(next);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleAddWebsite = () => {
    const raw = newWebsite.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    if (!form.websites.includes(normalized)) {
      setForm((prev) => ({
        ...prev,
        websites: [...prev.websites, normalized],
      }));
    }
    setNewWebsite('');
  };

  const handleReset = () => {
    setForm(DEFAULT_COMPANY_PROFILE);
    onSave(DEFAULT_COMPANY_PROFILE);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="max-w-4xl mx-auto px-5 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Thông tin công ty
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            AI sẽ tự động dùng thông tin này khi gợi ý từ khóa, lập dàn ý, chèn liên kết nội bộ và gắn khung liên hệ HTML ở cuối bài.
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Khôi phục mặc định
        </button>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Tên công ty / Thương hiệu
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Hotline liên hệ
            </label>
            <input
              type="text"
              value={form.hotline}
              onChange={(e) => setForm({ ...form, hotline: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Lĩnh vực / Dịch vụ chính
            </label>
            <input
              type="text"
              value={form.services}
              onChange={(e) => setForm({ ...form, services: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Trụ sở văn phòng
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Khu vực thi công mục tiêu (AI chỉ gợi ý từ khóa &amp; viết bài trong phạm vi này)
            </label>
            <input
              type="text"
              value={form.serviceAreas}
              onChange={(e) => setForm({ ...form, serviceAreas: e.target.value })}
              placeholder="Nam Định, Ninh Bình, Hà Nam"
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Facebook Fanpage
            </label>
            <input
              type="url"
              value={form.fanpage}
              onChange={(e) => setForm({ ...form, fanpage: e.target.value })}
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>
        </div>

        {/* Websites */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-700">
              Hệ thống Website công ty (liên kết nội bộ, liên kết chéo &amp; xem trước SERP)
            </label>
            <span className="text-[11px] text-slate-500">
              Chọn 1 trang chính làm mặc định đăng bài (các trang còn lại dùng liên kết chéo)
            </span>
          </div>
          <div className="space-y-2">
            {form.websites.map((site) => (
              <div
                key={site}
                className="flex items-center justify-between gap-3 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg"
              >
                <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
                  <input
                    type="radio"
                    name="defaultSerpDomain"
                    checked={form.defaultSerpDomain === site}
                    onChange={() => setForm({ ...form, defaultSerpDomain: site })}
                    className="accent-teal-700"
                  />
                  <span className="text-xs font-mono text-slate-800 truncate">{site}</span>
                  {form.defaultSerpDomain === site ? (
                    <span className="text-[11px] text-teal-700 font-medium whitespace-nowrap">
                      · Trang đăng chính / Nội bộ ({extractDomainHost(site)})
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500 whitespace-nowrap">
                      · Liên kết chéo
                    </span>
                  )}
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      websites: prev.websites.filter((w) => w !== site),
                    }))
                  }
                  className="p-1 text-slate-400 hover:text-red-600 rounded"
                  title="Xóa website"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newWebsite}
              onChange={(e) => setNewWebsite(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddWebsite();
                }
              }}
              placeholder="Thêm website khác (ví dụ: https://nhamoi.vn/)"
              className="flex-1 px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
            <button
              type="button"
              onClick={handleAddWebsite}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm
            </button>
          </div>
        </div>

        {/* SEO Brand Notes */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <label className="block text-xs font-medium text-slate-700">
            Định hướng giọng văn &amp; lưu ý thương hiệu cho AI
          </label>
          <textarea
            rows={3}
            value={form.seoNotes}
            onChange={(e) => setForm({ ...form, seoNotes: e.target.value })}
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 resize-none"
          />
          <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={form.includeContactBlock}
              onChange={(e) =>
                setForm({ ...form, includeContactBlock: e.target.checked })
              }
              className="accent-teal-700 w-4 h-4 rounded"
            />
            <span>
              Tự động gắn khung liên hệ HTML (địa chỉ, hotline Mr Tú, fanpage &amp; website) vào cuối bài viết AI
            </span>
          </label>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <span className="text-xs text-green-700 font-medium flex items-center gap-1.5">
            {savedNotice && (
              <>
                <Check className="w-4 h-4" />
                Đã lưu thông tin công ty.
              </>
            )}
          </span>
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
          >
            <Save className="w-4 h-4" />
            Lưu thông tin công ty
          </button>
        </div>
      </form>

      {/* Preview of generated HTML contact block */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
        <p className="text-xs font-semibold text-slate-800">
          Xem trước đoạn mã HTML khung liên hệ cuối bài
        </p>
        <pre className="text-[11.5px] font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-4 overflow-x-auto leading-relaxed whitespace-pre-wrap">
          {buildCompanyContactHtml(form)}
        </pre>
      </div>
    </div>
  );
}
