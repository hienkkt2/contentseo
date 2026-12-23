import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { containsKeyword } from '../lib/seoAnalyzer';
import type { HeadingLevel, OutlineNode } from '../types/seo';

interface OutlineBuilderProps {
  primaryKeyword: string;
  secondaryKeywords: string[];
  targetLocation: string;
  localAreas: string[];
  outline: OutlineNode[];
  onChangeOutline: (next: OutlineNode[]) => void;
  onGenerateOutline: () => void;
  onWriteArticle: () => void;
  isGeneratingOutline: boolean;
  isWritingArticle: boolean;
}

export function OutlineBuilder({
  primaryKeyword,
  secondaryKeywords,
  targetLocation,
  localAreas,
  outline,
  onChangeOutline,
  onGenerateOutline,
  onWriteArticle,
  isGeneratingOutline,
  isWritingArticle,
}: OutlineBuilderProps) {
  const allKeywords = [
    ...(primaryKeyword.trim() ? [{ text: primaryKeyword.trim(), isPrimary: true }] : []),
    ...secondaryKeywords
      .map((s) => s.trim())
      .filter((s) => s && s.toLowerCase() !== primaryKeyword.trim().toLowerCase())
      .map((text) => ({ text, isPrimary: false })),
  ];

  const allLocations = [
    ...(targetLocation.trim() ? [{ text: targetLocation.trim(), isMain: true }] : []),
    ...localAreas
      .map((s) => s.trim())
      .filter((s) => s && s.toLowerCase() !== targetLocation.trim().toLowerCase())
      .map((text) => ({ text, isMain: false })),
  ];

  const isKeywordInAnyHeading = (kw: string) =>
    outline.some((node) => containsKeyword(node.text, kw));

  const coveredCount = allKeywords.filter((k) => isKeywordInAnyHeading(k.text)).length;
  const locationCoveredCount = allLocations.filter((l) => isKeywordInAnyHeading(l.text)).length;

  const updateNode = (id: string, patch: Partial<OutlineNode>) => {
    onChangeOutline(
      outline.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const removeNode = (id: string) => {
    onChangeOutline(outline.filter((item) => item.id !== id));
  };

  const moveNode = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= outline.length) return;
    const copy = [...outline];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onChangeOutline(copy);
  };

  const addNodeAfter = (idx: number, level: HeadingLevel) => {
    const newNode: OutlineNode = {
      id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      level,
      text: '',
      keywords: [],
      notes: '',
    };
    const copy = [...outline];
    copy.splice(idx + 1, 0, newNode);
    onChangeOutline(copy);
  };

  const addAtEnd = (level: HeadingLevel) => {
    onChangeOutline([
      ...outline,
      {
        id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        level,
        text: '',
        keywords: [],
        notes: '',
      },
    ]);
  };

  const toggleAssignedKeyword = (node: OutlineNode, kw: string) => {
    const has = node.keywords.some((k) => k.toLowerCase() === kw.toLowerCase());
    const nextKws = has
      ? node.keywords.filter((k) => k.toLowerCase() !== kw.toLowerCase())
      : [...node.keywords, kw];
    updateNode(node.id, { keywords: nextKws });
  };

  return (
    <div className="space-y-6">
      {/* Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Dàn ý chi tiết &amp; phân bổ từ khóa trong thẻ H
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Kiểm tra và chỉnh sửa từng thẻ H1, H2, H3 cho thật tự nhiên trước khi AI triển khai thành bài viết hoàn chỉnh.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onGenerateOutline}
            disabled={isGeneratingOutline || !primaryKeyword.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {isGeneratingOutline ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {outline.length > 0 ? 'Tạo lại dàn ý' : 'Tạo dàn ý tự động'}
          </button>
          <button
            type="button"
            onClick={onWriteArticle}
            disabled={isWritingArticle || outline.length === 0 || !primaryKeyword.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {isWritingArticle ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowRight className="w-3.5 h-3.5" />
            )}
            Viết bài hoàn chỉnh
          </button>
        </div>
      </div>

      {/* Keyword & Location coverage summary */}
      {(allKeywords.length > 0 || allLocations.length > 0) && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3.5">
          {allKeywords.length > 0 && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <p className="text-xs font-medium text-slate-700">
                  Độ phủ từ khóa trực tiếp trong các thẻ H
                </p>
                <span className="font-mono text-xs tabular-nums text-slate-600">
                  {coveredCount}/{allKeywords.length} từ khóa đã có trong H1/H2/H3
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                {allKeywords.map((kw) => {
                  const present = isKeywordInAnyHeading(kw.text);
                  return (
                    <span
                      key={kw.text}
                      className={`inline-flex items-center gap-1 ${
                        present ? 'text-teal-800 font-medium' : 'text-slate-500'
                      }`}
                    >
                      {present ? (
                        <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                      ) : (
                        <span className="w-3.5 text-center text-amber-600 font-semibold shrink-0">!</span>
                      )}
                      <span>{kw.text}</span>
                      {kw.isPrimary && (
                        <span className="text-[10px] text-slate-400">(chính)</span>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {allLocations.length > 0 && (
            <div className={allKeywords.length > 0 ? 'pt-3 border-t border-slate-200/80' : ''}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <p className="text-xs font-medium text-slate-700">
                  Độ phủ địa điểm / phường xã trong thẻ H
                </p>
                <span className="font-mono text-xs tabular-nums text-sky-800 font-medium">
                  {locationCoveredCount}/{allLocations.length} khu vực đã có trong H1/H2/H3
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                {allLocations.map((loc) => {
                  const present = isKeywordInAnyHeading(loc.text);
                  return (
                    <span
                      key={loc.text}
                      className={`inline-flex items-center gap-1 ${
                        present ? 'text-sky-800 font-medium' : 'text-slate-500'
                      }`}
                    >
                      {present ? (
                        <Check className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                      ) : (
                        <span className="w-3.5 text-center text-amber-600 font-semibold shrink-0">!</span>
                      )}
                      <span>{loc.text}</span>
                      {loc.isMain && (
                        <span className="text-[10px] text-slate-400">(chính)</span>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Outline List */}
      {outline.length === 0 ? (
        <div className="py-14 px-6 border border-dashed border-slate-300 rounded-xl text-center bg-white">
          <h3 className="text-sm font-semibold text-slate-900 mb-1.5">
            Chưa có dàn ý nào
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto mb-5 leading-relaxed">
            Nhấn <strong>Tạo dàn ý tự động</strong> để hệ thống sắp xếp thẻ H1, H2, H3 mạch lạc và phân bổ đều từ khóa chính, phụ một cách tự nhiên. Bạn cũng có thể tự thêm thẻ H thủ công.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onGenerateOutline}
              disabled={isGeneratingOutline || !primaryKeyword.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              {isGeneratingOutline && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Tạo dàn ý tự động
            </button>
            <button
              type="button"
              onClick={() => addAtEnd('h1')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm thẻ H1 thủ công
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {outline.map((node, idx) => {
            const matchedInText = allKeywords.filter((kw) =>
              containsKeyword(node.text, kw.text)
            );
            const matchedLocationsInText = allLocations.filter((loc) =>
              containsKeyword(node.text, loc.text)
            );
            const indentClass =
              node.level === 'h3' ? 'ml-6 sm:ml-10' : node.level === 'h2' ? 'ml-2 sm:ml-4' : '';

            return (
              <div
                key={node.id}
                className={`bg-white border border-slate-200 rounded-lg p-3.5 transition-colors hover:border-slate-300 ${indentClass}`}
              >
                <div className="flex items-start gap-2.5">
                  <select
                    value={node.level}
                    onChange={(e) =>
                      updateNode(node.id, { level: e.target.value as HeadingLevel })
                    }
                    aria-label="Cấp thẻ tiêu đề"
                    className={`font-mono text-xs font-semibold rounded-md px-2 py-1.5 border shrink-0 bg-slate-50 focus:bg-white ${
                      node.level === 'h1'
                        ? 'text-teal-800 border-teal-200'
                        : node.level === 'h2'
                          ? 'text-slate-800 border-slate-200'
                          : 'text-slate-600 border-slate-200'
                    }`}
                  >
                    <option value="h1">H1</option>
                    <option value="h2">H2</option>
                    <option value="h3">H3</option>
                  </select>

                  <div className="flex-1 min-w-0 space-y-2">
                    <input
                      type="text"
                      value={node.text}
                      onChange={(e) => updateNode(node.id, { text: e.target.value })}
                      placeholder={`Nhập nội dung thẻ ${node.level.toUpperCase()}...`}
                      className={`w-full bg-transparent border-b border-transparent focus:border-teal-600 focus:outline-none pb-0.5 text-slate-900 ${
                        node.level === 'h1'
                          ? 'text-[15px] font-semibold'
                          : node.level === 'h2'
                            ? 'text-sm font-semibold'
                            : 'text-sm font-medium'
                      }`}
                    />

                    <input
                      type="text"
                      value={node.notes}
                      onChange={(e) => updateNode(node.id, { notes: e.target.value })}
                      placeholder="Ý chính cần triển khai trong mục này (tùy chọn)..."
                      className="w-full text-xs text-slate-600 placeholder:text-slate-400 bg-transparent focus:outline-none"
                    />

                    {/* Natural keyword & location matches + manual assign */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px]">
                      <span className="text-slate-400">Từ khóa:</span>
                      {matchedInText.length > 0 ? (
                        matchedInText.map((m) => (
                          <span
                            key={m.text}
                            className={`font-medium ${
                              m.isPrimary ? 'text-teal-700' : 'text-amber-700'
                            }`}
                          >
                            {m.text}
                          </span>
                        ))
                      ) : (
                        <span className="text-slate-400 italic">Chưa khớp từ khóa</span>
                      )}

                      {allLocations.length > 0 && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-400">Địa điểm:</span>
                          {matchedLocationsInText.length > 0 ? (
                            matchedLocationsInText.map((m) => (
                              <span key={m.text} className="font-medium text-sky-700">
                                {m.text}
                              </span>
                            ))
                          ) : (
                            <span className="text-amber-700 italic">Chưa có địa điểm</span>
                          )}
                        </>
                      )}

                      {allKeywords.length > 0 && (
                        <details className="relative inline-block ml-auto">
                          <summary className="text-teal-700 hover:text-teal-900 cursor-pointer list-none select-none font-medium">
                            + Gắn mục tiêu
                          </summary>
                          <div className="absolute right-0 mt-1.5 z-20 w-56 bg-white border border-slate-200 rounded-lg shadow-lg p-2 space-y-1">
                            <p className="text-[10px] font-medium text-slate-500 px-1.5 pb-1 border-b border-slate-100">
                              Đánh dấu từ khóa cho mục này
                            </p>
                            {allKeywords.map((kw) => {
                              const checked = node.keywords.some(
                                (k) => k.toLowerCase() === kw.text.toLowerCase()
                              );
                              return (
                                <button
                                  key={kw.text}
                                  type="button"
                                  onClick={() => toggleAssignedKeyword(node, kw.text)}
                                  className="w-full flex items-center justify-between px-1.5 py-1 text-left text-[11px] rounded hover:bg-slate-50 text-slate-700"
                                >
                                  <span className="truncate">{kw.text}</span>
                                  {checked && <Check className="w-3 h-3 text-teal-700 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        </details>
                      )}
                    </div>
                  </div>

                  {/* Row controls */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveNode(idx, -1)}
                      disabled={idx === 0}
                      className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded"
                      title="Đưa lên"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveNode(idx, 1)}
                      disabled={idx === outline.length - 1}
                      className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded"
                      title="Đưa xuống"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => addNodeAfter(idx, node.level === 'h1' ? 'h2' : 'h3')}
                      className="p-1.5 text-slate-400 hover:text-teal-700 rounded"
                      title="Thêm thẻ con bên dưới"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeNode(node.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                      title="Xóa mục này"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => addAtEnd('h2')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm thẻ H2
            </button>
            <button
              type="button"
              onClick={() => addAtEnd('h3')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm thẻ H3
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
