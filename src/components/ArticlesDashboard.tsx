import { useMemo, useState } from 'react';
import {
  Copy,
  FilePlus2,
  FileText,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import { STATUS_LABEL_MAP, STATUS_OPTIONS, type ArticleData, type ArticleStatus } from '../types/seo';

interface ArticlesDashboardProps {
  articles: ArticleData[];
  loading: boolean;
  onCreateNew: () => void;
  onCreateSample: () => void;
  onOpenArticle: (article: ArticleData) => void;
  onDuplicateArticle: (article: ArticleData) => void;
  onDeleteArticle: (id: string) => void;
}

type SortKey = 'updated' | 'score' | 'words';

function formatShortDate(d?: Date | null): string {
  if (!d) return 'Vừa xong';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function ArticlesDashboard({
  articles,
  loading,
  onCreateNew,
  onCreateSample,
  onOpenArticle,
  onDuplicateArticle,
  onDeleteArticle,
}: ArticlesDashboardProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ArticleStatus>('all');
  const [sortBy, setSortBy] = useState<SortKey>('updated');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const total = articles.length;
    const avgScore =
      total > 0
        ? Math.round(articles.reduce((s, a) => s + (a.seoScore || 0), 0) / total)
        : 0;
    const completed = articles.filter(
      (a) => a.status === 'completed' || a.status === 'published'
    ).length;
    const inProgress = total - completed;
    return { total, avgScore, completed, inProgress };
  }, [articles]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = articles.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.seoTitle.toLowerCase().includes(q) ||
        a.primaryKeyword.toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    if (sortBy === 'score') {
      sorted.sort((a, b) => (b.seoScore || 0) - (a.seoScore || 0));
    } else if (sortBy === 'words') {
      sorted.sort((a, b) => (b.wordCount || 0) - (a.wordCount || 0));
    } else {
      sorted.sort((a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0));
    }
    return sorted;
  }, [articles, searchTerm, statusFilter, sortBy]);

  return (
    <div className="max-w-6xl mx-auto px-5 lg:px-8 py-8 space-y-7">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Quản lý bài viết SEO
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi điểm chuẩn SEO, độ phủ từ khóa và tiến độ từ dàn ý đến xuất bản.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
        >
          <FilePlus2 className="w-4 h-4" />
          Tạo bài viết mới
        </button>
      </div>

      {/* Clean single-elevation hairline KPI strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Tổng bài viết</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {stats.total}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Điểm SEO trung bình</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {stats.total > 0 ? `${stats.avgScore}/100` : '—'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Hoàn thành &amp; xuất bản</p>
          <p className="font-mono text-2xl font-semibold text-teal-700 mt-1 tabular-nums">
            {stats.completed}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Bản nháp &amp; dàn ý</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {stats.inProgress}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/60 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tất cả
          </button>
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setStatusFilter(opt.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === opt.value
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm tiêu đề, từ khóa..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Sắp xếp"
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 text-slate-700"
          >
            <option value="updated">Mới cập nhật</option>
            <option value="score">Điểm SEO cao nhất</option>
            <option value="words">Số từ nhiều nhất</option>
          </select>
        </div>
      </div>

      {/* Article Table / States */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-100">
            {[1, 2, 3].map((row) => (
              <div key={row} className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-2/5 bg-slate-100 rounded" />
                  <div className="h-3 w-1/4 bg-slate-100 rounded" />
                </div>
                <div className="h-4 w-16 bg-slate-100 rounded" />
                <div className="h-4 w-16 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : articles.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
              <FileText className="w-5 h-5" />
            </div>
            <h2 className="text-base font-semibold text-slate-900 mb-1">
              Chưa có bài viết nào
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto mb-6 leading-relaxed">
              Bắt đầu bằng cách tạo bài viết đầu tiên để AI gợi ý từ khóa, lập dàn ý phân bổ thẻ H và kiểm tra độ chuẩn SEO real-time.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onCreateNew}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
              >
                <FilePlus2 className="w-4 h-4" />
                Tạo bài viết đầu tiên
              </button>
              <button
                type="button"
                onClick={onCreateSample}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Thêm 1 bài mẫu để xem thử
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">
            Không tìm thấy bài viết phù hợp với bộ lọc hiện tại.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Bài viết &amp; Từ khóa chính</th>
                  <th className="py-3 px-3 whitespace-nowrap">Trạng thái</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Điểm SEO</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Phủ TK</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Số từ</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Cập nhật</th>
                  <th className="py-3 px-5 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((art) => {
                  const scoreColor =
                    art.seoScore >= 80
                      ? 'text-green-700'
                      : art.seoScore >= 55
                        ? 'text-amber-700'
                        : 'text-red-700';

                  return (
                    <tr
                      key={art.id}
                      onClick={() => onOpenArticle(art)}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                    >
                      <td className="py-3.5 px-5 min-w-[260px] max-w-[420px]">
                        <p className="font-semibold text-slate-900 truncate group-hover:text-teal-800 transition-colors">
                          {art.title || art.seoTitle || art.primaryKeyword || 'Bài viết chưa đặt tên'}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {art.primaryKeyword || 'Chưa có từ khóa chính'}
                          {art.secondaryKeywords.length > 0 &&
                            ` · +${art.secondaryKeywords.length} từ khóa phụ`}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {STATUS_LABEL_MAP[art.status]}
                      </td>
                      <td className={`py-3.5 px-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${scoreColor}`}>
                        {art.seoScore}/100
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {art.keywordCoverage || '0/0'}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {art.wordCount.toLocaleString('vi-VN')}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatShortDate(art.updatedAt)}
                      </td>
                      <td
                        className="py-3.5 px-5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {confirmDeleteId === art.id ? (
                          <div className="inline-flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteArticle(art.id);
                                setConfirmDeleteId(null);
                              }}
                              className="font-semibold text-red-700 hover:underline"
                            >
                              Xóa
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-slate-500 hover:text-slate-800"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenArticle(art)}
                              className="p-1.5 text-slate-400 hover:text-teal-700 rounded"
                              title="Chỉnh sửa"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateArticle(art)}
                              className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
                              title="Nhân bản"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(art.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                              title="Xóa bài viết"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
