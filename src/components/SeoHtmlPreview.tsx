import type { ReactNode } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { splitHighlightSegments } from '../lib/seoAnalyzer';

interface SeoHtmlPreviewProps {
  html: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  locations?: string[];
  highlightKeywords: boolean;
  photoUrls?: Record<number, string>;
}

function renderHighlightedText(
  text: string,
  primaryKeyword: string,
  secondaryKeywords: string[],
  locations: string[],
  highlight: boolean,
  keyPrefix: string
): ReactNode {
  if (!highlight || !text) return text;
  const segments = splitHighlightSegments(text, primaryKeyword, secondaryKeywords, locations);
  return segments.map((seg, idx) => {
    if (seg.kind === 'primary') {
      return (
        <mark
          key={`${keyPrefix}-${idx}`}
          className="bg-teal-100 text-teal-950 px-0.5 rounded-sm font-medium"
          title="Từ khóa chính"
        >
          {seg.text}
        </mark>
      );
    }
    if (seg.kind === 'secondary') {
      return (
        <mark
          key={`${keyPrefix}-${idx}`}
          className="bg-amber-100 text-amber-950 px-0.5 rounded-sm"
          title="Từ khóa phụ"
        >
          {seg.text}
        </mark>
      );
    }
    if (seg.kind === 'location') {
      return (
        <mark
          key={`${keyPrefix}-${idx}`}
          className="bg-sky-100 text-sky-950 px-0.5 rounded-sm"
          title="Địa điểm / Phường xã"
        >
          {seg.text}
        </mark>
      );
    }
    return <span key={`${keyPrefix}-${idx}`}>{seg.text}</span>;
  });
}

function sanitizeHref(href: string | null): string {
  if (!href) return '#';
  const trimmed = href.trim();
  if (/^(https?:\/\/|\/|#)/i.test(trimmed)) return trimmed;
  return '#';
}

function convertDomNode(
  node: Node,
  key: string,
  primaryKeyword: string,
  secondaryKeywords: string[],
  locations: string[],
  highlight: boolean,
  photoUrls: Record<number, string>
): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return renderHighlightedText(
      node.textContent || '',
      primaryKeyword,
      secondaryKeywords,
      locations,
      highlight,
      key
    );
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const children = Array.from(el.childNodes).map((child, i) =>
    convertDomNode(child, `${key}-${i}`, primaryKeyword, secondaryKeywords, locations, highlight, photoUrls)
  );

  // Strip unsafe tags entirely
  if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object') {
    return null;
  }

  switch (tag) {
    case 'h1':
      return (
        <div key={key} className="mt-2 mb-5 flex items-baseline gap-2.5">
          <span className="font-mono text-[10px] font-semibold text-teal-700 shrink-0 select-none">
            H1
          </span>
          <h1 className="font-display text-2xl sm:text-[1.75rem] font-bold text-slate-900 leading-tight">
            {children}
          </h1>
        </div>
      );
    case 'h2':
      return (
        <div key={key} className="mt-8 mb-3 pt-4 border-t border-slate-100 flex items-baseline gap-2.5">
          <span className="font-mono text-[10px] font-semibold text-slate-500 shrink-0 select-none">
            H2
          </span>
          <h2 className="font-display text-xl font-semibold text-slate-900 leading-snug">
            {children}
          </h2>
        </div>
      );
    case 'h3':
      return (
        <div key={key} className="mt-5 mb-2 flex items-baseline gap-2.5">
          <span className="font-mono text-[10px] font-semibold text-slate-400 shrink-0 select-none">
            H3
          </span>
          <h3 className="font-display text-base font-semibold text-slate-900 leading-snug">
            {children}
          </h3>
        </div>
      );
    case 'p':
      return (
        <p key={key} className="my-3.5 text-[15px] text-slate-700 leading-[1.75]">
          {children}
        </p>
      );
    case 'ul':
      return (
        <ul key={key} className="my-3.5 space-y-2 pl-5 list-disc text-[15px] text-slate-700 leading-relaxed">
          {children}
        </ul>
      );
    case 'ol':
      return (
        <ol key={key} className="my-3.5 space-y-2 pl-5 list-decimal text-[15px] text-slate-700 leading-relaxed">
          {children}
        </ol>
      );
    case 'li':
      return <li key={key}>{children}</li>;
    case 'strong':
    case 'b':
      return (
        <strong key={key} className="font-semibold text-slate-900">
          {children}
        </strong>
      );
    case 'em':
    case 'i':
      return (
        <em key={key} className="italic">
          {children}
        </em>
      );
    case 'code':
      return (
        <code key={key} className="font-mono text-[0.875em] bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded">
          {children}
        </code>
      );
    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="my-4 px-4 py-3 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-700 italic leading-relaxed"
        >
          {children}
        </blockquote>
      );
    case 'a': {
      const href = sanitizeHref(el.getAttribute('href'));
      return (
        <a
          key={key}
          href={href}
          target={href.startsWith('http') ? '_blank' : undefined}
          rel={href.startsWith('http') ? 'noopener noreferrer' : undefined}
          className="text-teal-700 underline decoration-teal-300 underline-offset-2 hover:text-teal-900"
        >
          {children}
        </a>
      );
    }
    case 'img': {
      const alt = el.getAttribute('alt') || 'Chưa có mô tả alt';
      const parentPhotoAttr = el.parentElement?.getAttribute('data-photo-index');
      const ownPhotoAttr = el.getAttribute('data-photo-index');
      const photoIdx = Number(ownPhotoAttr || parentPhotoAttr || 0);
      const mappedUrl = photoIdx > 0 ? photoUrls[photoIdx] : undefined;
      if (mappedUrl) {
        return (
          <img
            key={key}
            src={mappedUrl}
            alt={alt}
            className="w-full max-h-[460px] object-cover rounded-lg border border-slate-200 bg-slate-50"
          />
        );
      }
      return (
        <span
          key={key}
          className="my-4 flex items-center gap-3 px-4 py-3.5 rounded-lg bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-600"
        >
          <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
          <span className="min-w-0">
            <strong className="font-medium text-slate-700">Vị trí ảnh chuẩn SEO</strong>
            <span className="mx-1.5 text-slate-300">·</span>
            <span>Alt: {alt}</span>
          </span>
        </span>
      );
    }
    case 'figure':
      return (
        <figure key={key} className="my-5 space-y-2">
          {children}
        </figure>
      );
    case 'figcaption':
      return (
        <figcaption key={key} className="text-xs text-slate-500 text-center italic">
          {children}
        </figcaption>
      );
    case 'br':
      return <br key={key} />;
    case 'table':
      return (
        <div key={key} className="my-4 overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-sm text-left border-collapse">{children}</table>
        </div>
      );
    case 'thead':
      return <thead key={key} className="bg-slate-50 border-b border-slate-200">{children}</thead>;
    case 'tbody':
      return <tbody key={key} className="divide-y divide-slate-100">{children}</tbody>;
    case 'tr':
      return <tr key={key}>{children}</tr>;
    case 'th':
      return <th key={key} className="px-3 py-2 font-semibold text-slate-800">{children}</th>;
    case 'td':
      return <td key={key} className="px-3 py-2 text-slate-700">{children}</td>;
    case 'section':
      return (
        <section
          key={key}
          className={
            el.classList.contains('company-contact')
              ? 'mt-8 p-5 rounded-xl bg-slate-50 border border-slate-200'
              : el.classList.contains('project-specs')
                ? 'my-5 p-4 rounded-xl bg-sky-50/50 border border-sky-200/80'
                : 'my-4'
          }
        >
          {children}
        </section>
      );
    default:
      return <div key={key}>{children}</div>;
  }
}

export function SeoHtmlPreview({
  html,
  primaryKeyword,
  secondaryKeywords,
  locations = [],
  highlightKeywords,
  photoUrls = {},
}: SeoHtmlPreviewProps) {
  if (!html.trim()) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Chưa có nội dung HTML để xem trước. Hãy nhấn tạo bài hoàn chỉnh từ dàn ý hoặc dán mã HTML vào khung bên trái.
      </div>
    );
  }

  // Safely parse HTML using browser DOMParser and convert to React nodes (zero dangerouslySetInnerHTML)
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const nodes = Array.from(doc.body.childNodes).map((node, i) =>
    convertDomNode(node, `root-${i}`, primaryKeyword, secondaryKeywords, locations, highlightKeywords, photoUrls)
  );

  return <article className="max-w-[70ch] mx-auto pb-12">{nodes}</article>;
}
