import { useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  Loader2,
  MapPin,
  Plus,
  Tags,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { apiSuggestKeywords, apiSuggestTopics } from '../lib/seoApi';
import { INTENT_LABEL_MAP, type KeywordSet, type SuggestedKeywordTopic } from '../types/seo';

interface KeywordLibraryViewProps {
  keywordSets: KeywordSet[];
  existingArticleKeywords: string[];
  loading: boolean;
  onSaveSet: (set: Omit<KeywordSet, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  onDeleteSet: (id: string) => Promise<void>;
  onStartArticleFromSet: (set: KeywordSet) => void;
  onStartArticleFromTopic: (topic: SuggestedKeywordTopic) => void;
}

const PROVINCE_OPTIONS = [
  { value: 'all', label: 'Cả 3 tỉnh' },
  { value: 'Nam Định', label: 'Nam Định' },
  { value: 'Ninh Bình', label: 'Ninh Bình' },
  { value: 'Hà Nam', label: 'Hà Nam' },
];

const SERVICE_OPTIONS = [
  'Tất cả dịch vụ',
  'Thiết kế nhà đẹp',
  'Xây nhà trọn gói',
  'Thiết kế thi công nội thất',
];

export function KeywordLibraryView({
  keywordSets,
  existingArticleKeywords,
  loading,
  onSaveSet,
  onDeleteSet,
  onStartArticleFromSet,
  onStartArticleFromTopic,
}: KeywordLibraryViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [primary, setPrimary] = useState('');
  const [secondaryText, setSecondaryText] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Regional AI Topic & Keyword Idea Generator (Nam Định, Ninh Bình, Hà Nam)
  const [province, setProvince] = useState<string>('all');
  const [serviceFilter, setServiceFilter] = useState<string>('Tất cả dịch vụ');
  const [focusNote, setFocusNote] = useState<string>('');
  const [suggestingTopics, setSuggestingTopics] = useState(false);
  const [topicError, setTopicError] = useState<string | null>(null);
  const [topicSummary, setTopicSummary] = useState('');
  const [suggestedTopics, setSuggestedTopics] = useState<SuggestedKeywordTopic[]>([]);
  const [savedTopicKeys, setSavedTopicKeys] = useState<Record<string, boolean>>({});

  const handleSuggestTopics = async () => {
    setSuggestingTopics(true);
    setTopicError(null);
    try {
      const existing = Array.from(
        new Set([
          ...existingArticleKeywords,
          ...keywordSets.map((s) => s.primaryKeyword),
        ])
      ).filter(Boolean);
      const res = await apiSuggestTopics({
        province,
        service: serviceFilter,
        focusNote: focusNote.trim(),
        existingKeywords: existing,
      });
      setSuggestedTopics(res.topics);
      setTopicSummary(res.summary);
      setSavedTopicKeys({});
    } catch (err) {
      setTopicError(err instanceof Error ? err.message : 'Không thể gợi ý từ khóa bài viết.');
    } finally {
      setSuggestingTopics(false);
    }
  };

  const handleSaveTopicToLibrary = async (topic: SuggestedKeywordTopic, key: string) => {
    try {
      await onSaveSet({
        name: `${topic.primaryKeyword} – ${topic.targetLocation}`,
        primaryKeyword: topic.primaryKeyword,
        secondaryKeywords: topic.secondaryKeywords,
        notes: `Khu vực: ${[topic.targetLocation, ...topic.localAreas].join(', ')}. ${topic.reason}`,
      });
      setSavedTopicKeys((prev) => ({ ...prev, [key]: true }));
    } catch (err) {
      setTopicError(err instanceof Error ? err.message : 'Không thể lưu bộ từ khóa.');
    }
  };

  const resetForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setName('');
    setPrimary('');
    setSecondaryText('');
    setNotes('');
    setError(null);
  };

  const openEdit = (item: KeywordSet) => {
    setEditingId(item.id);
    setName(item.name);
    setPrimary(item.primaryKeyword);
    setSecondaryText(item.secondaryKeywords.join(', '));
    setNotes(item.notes);
    setFormOpen(true);
    setError(null);
  };

  const handleSuggest = async () => {
    if (!primary.trim()) {
      setError('Nhập từ khóa chính trước khi gợi ý.');
      return;
    }
    setSuggesting(true);
    setError(null);
    try {
      const current = secondaryText
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiSuggestKeywords({
        primaryKeyword: primary.trim(),
        audience: notes,
        existingKeywords: current,
      });
      const merged = Array.from(new Set([...current, ...res.secondaryKeywords])).slice(0, 20);
      setSecondaryText(merged.join(', '));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gợi ý từ khóa.');
    } finally {
      setSuggesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!primary.trim()) {
      setError('Vui lòng nhập từ khóa chính.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const secondaries = Array.from(
        new Set(
          secondaryText
            .split(/[,\n;]/)
            .map((s) => s.trim())
            .filter(Boolean)
        )
      ).slice(0, 20);
      await onSaveSet(
        {
          name: name.trim() || primary.trim(),
          primaryKeyword: primary.trim(),
          secondaryKeywords: secondaries,
          notes: notes.trim(),
        },
        editingId || undefined
      );
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu bộ từ khóa.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-5 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Gợi ý &amp; Kho từ khóa SEO
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Gợi ý từ khóa chuẩn Local SEO cho phạm vi thi công <strong>Nam Định · Ninh Bình · Hà Nam</strong> và lưu trữ để tái sử dụng nhanh.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Thêm bộ từ khóa
        </button>
      </div>

      {/* AI Regional Keyword & Topic Discovery */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <MapPin className="w-4 h-4 text-teal-700" />
              AI gợi ý từ khóa viết bài theo khu vực thi công
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Tự động lọc đúng 3 tỉnh Nam Định, Ninh Bình, Hà Nam và tự tránh trùng với các bài đã viết.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
            {PROVINCE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setProvince(opt.value)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  province === opt.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid md:grid-cols-[220px_1fr_auto] gap-3">
          <select
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            aria-label="Mảng dịch vụ"
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
          >
            {SERVICE_OPTIONS.map((srv) => (
              <option key={srv} value={srv}>
                {srv}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={focusNote}
            onChange={(e) => setFocusNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSuggestTopics();
              }
            }}
            placeholder="Ghi chú thêm (vd: nhà mái Nhật, biệt thự 2 tầng, cải tạo nội thất...)"
            className="px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
          />
          <button
            type="button"
            onClick={() => void handleSuggestTopics()}
            disabled={suggestingTopics}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {suggestingTopics ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Wand2 className="w-4 h-4" />
            )}
            Gợi ý từ khóa
          </button>
        </div>

        {topicError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2">
            {topicError}
          </p>
        )}

        {suggestingTopics && (
          <div className="grid md:grid-cols-2 gap-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-36 bg-slate-50 border border-slate-200 rounded-lg animate-pulse" />
            ))}
          </div>
        )}

        {!suggestingTopics && suggestedTopics.length > 0 && (
          <div className="space-y-3 pt-1">
            {topicSummary && (
              <p className="text-xs text-slate-600">{topicSummary}</p>
            )}
            <div className="grid md:grid-cols-2 gap-3.5">
              {suggestedTopics.map((topic, idx) => {
                const key = `${topic.primaryKeyword}-${topic.targetLocation}-${idx}`;
                const isSaved = Boolean(savedTopicKeys[key]);
                return (
                  <div
                    key={key}
                    className="border border-slate-200 rounded-lg p-4 bg-slate-50/40 hover:bg-white hover:border-slate-300 transition-colors flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-slate-500">
                        <span className="text-sky-800">{topic.targetLocation}</span>
                        <span>·</span>
                        <span>{INTENT_LABEL_MAP[topic.searchIntent]}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                        {topic.titleIdea}
                      </h3>
                      <p className="text-xs text-teal-800 font-medium">
                        Từ khóa chính: {topic.primaryKeyword}
                      </p>
                      {topic.secondaryKeywords.length > 0 && (
                        <p className="text-[11.5px] text-slate-600 leading-relaxed">
                          Phụ: {topic.secondaryKeywords.join(' · ')}
                        </p>
                      )}
                      {topic.localAreas.length > 0 && (
                        <p className="text-[11.5px] text-sky-900/90 leading-relaxed">
                          Phường/xã gợi ý: {topic.localAreas.join(', ')}
                        </p>
                      )}
                      {topic.reason && (
                        <p className="text-[11px] text-slate-500 leading-relaxed pt-0.5">
                          {topic.reason}
                        </p>
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/80 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveTopicToLibrary(topic, key)}
                        disabled={isSaved}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:text-green-700"
                      >
                        {isSaved ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Đã lưu vào kho
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="w-3.5 h-3.5" />
                            Lưu vào kho
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartArticleFromTopic(topic)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900"
                      >
                        Viết bài ngay
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {formOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Chỉnh sửa bộ từ khóa' : 'Tạo bộ từ khóa mới'}
            </h2>
            <button type="button" onClick={resetForm} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tên nhóm / Chủ đề
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Chuỗi bài thiết kế nhà phố & biệt thự"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Từ khóa chính <span className="text-red-600">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={primary}
                  onChange={(e) => setPrimary(e.target.value)}
                  placeholder="Ví dụ: xây nhà trọn gói"
                  className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                />
                <button
                  type="button"
                  onClick={() => void handleSuggest()}
                  disabled={suggesting || !primary.trim()}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-50 whitespace-nowrap"
                >
                  {suggesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                  Gợi ý
                </button>
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Từ khóa phụ (cách nhau bởi dấu phẩy hoặc xuống dòng)
              </label>
              <textarea
                rows={3}
                value={secondaryText}
                onChange={(e) => setSecondaryText(e.target.value)}
                placeholder="báo giá xây nhà trọn gói, kinh nghiệm xây nhà, thiết kế nhà đẹp, thi công nội thất..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 resize-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Ghi chú biên tập (tùy chọn)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Độc giả mục tiêu, giọng văn ưu tiên..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {editingId ? 'Lưu thay đổi' : 'Lưu bộ từ khóa'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="grid md:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div key={n} className="h-36 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : keywordSets.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 px-6 text-center">
          <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
            <Tags className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-slate-900 mb-1">
            Chưa có bộ từ khóa nào được lưu
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto mb-5">
            Tạo sẵn các cụm từ khóa chính và phụ để đội ngũ content viết bài đồng nhất và không trùng lặp chủ đề.
          </p>
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800"
          >
            <Plus className="w-4 h-4" />
            Tạo bộ từ khóa đầu tiên
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {keywordSets.map((setItem) => (
            <div
              key={setItem.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => openEdit(setItem)}
                    className="text-left group"
                  >
                    <h3 className="text-base font-semibold text-slate-900 group-hover:text-teal-800 transition-colors">
                      {setItem.name}
                    </h3>
                    <p className="text-xs text-teal-800 font-medium mt-0.5">
                      Từ khóa chính: {setItem.primaryKeyword}
                    </p>
                  </button>
                  {confirmDeleteId === setItem.id ? (
                    <div className="flex items-center gap-2 text-xs shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          void onDeleteSet(setItem.id);
                          setConfirmDeleteId(null);
                        }}
                        className="font-semibold text-red-700"
                      >
                        Xóa
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-slate-500"
                      >
                        Hủy
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(setItem.id)}
                      className="p-1 text-slate-400 hover:text-red-600 rounded shrink-0"
                      title="Xóa bộ từ khóa"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {setItem.secondaryKeywords.length > 0 && (
                  <p className="text-xs text-slate-600 mt-3 leading-relaxed">
                    {setItem.secondaryKeywords.join(' · ')}
                  </p>
                )}
                {setItem.notes && (
                  <p className="text-[11px] text-slate-400 mt-2">{setItem.notes}</p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {setItem.secondaryKeywords.length} từ khóa phụ
                </span>
                <button
                  type="button"
                  onClick={() => onStartArticleFromSet(setItem)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900"
                >
                  Viết bài từ bộ này
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
