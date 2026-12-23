/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import {
  Building2,
  FilePlus2,
  FileText,
  HardHat,
  Menu,
  Tags,
  X,
} from 'lucide-react';
import { ArticleEditorStudio } from './components/ArticleEditorStudio';
import { ArticlesDashboard } from './components/ArticlesDashboard';
import { CompanyProfileView } from './components/CompanyProfileView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { KeywordLibraryView } from './components/KeywordLibraryView';
import { ProjectWriterView } from './components/ProjectWriterView';
import {
  DEFAULT_COMPANY_PROFILE,
  loadCompanyProfile,
  saveCompanyProfile,
  type CompanyProfile,
} from './lib/companyProfile';
import {
  buildBlankArticle,
  createSampleHtmlArticle,
  deleteLocalArticle,
  deleteLocalKeywordSet,
  generateDocId,
  loadLocalArticles,
  loadLocalKeywordSets,
  saveLocalArticle,
  saveLocalKeywordSet,
} from './lib/localRepo';
import type { ArticleData, KeywordSet } from './types/seo';

type AppRoute = 'dashboard' | 'projects' | 'keywords' | 'company' | 'studio';

function AppContent() {
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [companyProfile, setCompanyProfile] = useState<CompanyProfile>(DEFAULT_COMPANY_PROFILE);
  const [articles, setArticles] = useState<ArticleData[]>([]);
  const [keywordSets, setKeywordSets] = useState<KeywordSet[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [activeArticle, setActiveArticle] = useState<ArticleData | null>(null);
  const [activeIsNew, setActiveIsNew] = useState(false);

  useEffect(() => {
    setCompanyProfile(loadCompanyProfile());
    setArticles(loadLocalArticles());
    setKeywordSets(loadLocalKeywordSets());
    setLoadingData(false);
  }, []);

  const handleSaveCompany = (next: CompanyProfile) => {
    setCompanyProfile(saveCompanyProfile(next));
  };

  const handleCreateNew = (seed?: {
    title?: string;
    primaryKeyword?: string;
    secondaryKeywords?: string[];
    targetLocation?: string;
    localAreas?: string[];
    searchIntent?: ArticleData['searchIntent'];
    audience?: string;
  }) => {
    setActiveArticle(buildBlankArticle(seed));
    setActiveIsNew(true);
    setRoute('studio');
    setSidebarOpen(false);
  };

  const handleCreateSample = () => {
    const saved = saveLocalArticle(createSampleHtmlArticle());
    setArticles(loadLocalArticles());
    setActiveArticle(saved);
    setActiveIsNew(false);
    setRoute('studio');
  };

  const handleOpenArticle = (article: ArticleData) => {
    setActiveArticle(article);
    setActiveIsNew(false);
    setRoute('studio');
    setSidebarOpen(false);
  };

  const handleSaveArticle = async (article: ArticleData): Promise<ArticleData> => {
    const saved = saveLocalArticle(article);
    setArticles(loadLocalArticles());
    return saved;
  };

  const handleDuplicateArticle = (article: ArticleData) => {
    const copy: ArticleData = {
      ...article,
      id: generateDocId('art'),
      title: `${article.title || article.primaryKeyword} (Bản sao)`,
      status: 'draft',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    saveLocalArticle(copy);
    setArticles(loadLocalArticles());
  };

  const handleDeleteArticle = (id: string) => {
    setArticles(deleteLocalArticle(id));
    if (activeArticle?.id === id) {
      setActiveArticle(null);
      setRoute('dashboard');
    }
  };

  const handleSaveKeywordSet = async (
    payload: Omit<KeywordSet, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    saveLocalKeywordSet({
      id: existingId || generateDocId('kw'),
      ownerId: 'company-local',
      ...payload,
    });
    setKeywordSets(loadLocalKeywordSets());
  };

  const handleDeleteKeywordSet = async (id: string) => {
    setKeywordSets(deleteLocalKeywordSet(id));
  };

  if (route === 'studio' && activeArticle) {
    return (
      <ArticleEditorStudio
        key={activeArticle.id}
        initialArticle={activeArticle}
        isNew={activeIsNew}
        companyProfile={companyProfile}
        onSave={handleSaveArticle}
        onBack={() => setRoute('dashboard')}
        onSaveKeywordCluster={async (name, primary, secondary) => {
          await handleSaveKeywordSet({
            name,
            primaryKeyword: primary,
            secondaryKeywords: secondary,
            notes: '',
          });
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex">
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Persistent Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[252px] shrink-0 bg-white border-r border-slate-200 flex flex-col transition-transform lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-[60px] px-5 border-b border-slate-200 flex items-center justify-between">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Nhà Mới SEO
          </span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex-1 overflow-y-auto space-y-6">
          <button
            type="button"
            onClick={() => handleCreateNew()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
          >
            <FilePlus2 className="w-4 h-4" />
            Viết bài mới
          </button>

          <nav className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setRoute('dashboard');
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                route === 'dashboard'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4" />
              Bài viết ({articles.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setRoute('projects');
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                route === 'projects'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <HardHat className="w-4 h-4" />
              Bài dự án
            </button>
            <button
              type="button"
              onClick={() => {
                setRoute('keywords');
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                route === 'keywords'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Tags className="w-4 h-4" />
              Gợi ý &amp; Từ khóa ({keywordSets.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setRoute('company');
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                route === 'company'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-4 h-4" />
              Thông tin công ty
            </button>
          </nav>

          {articles.length > 0 && (
            <div className="pt-4 border-t border-slate-100">
              <p className="px-3 text-[11px] font-medium text-slate-400 mb-2">
                Gần đây
              </p>
              <div className="space-y-0.5">
                {articles.slice(0, 6).map((art) => (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => handleOpenArticle(art)}
                    className="w-full text-left px-3 py-1.5 rounded-md hover:bg-slate-50 transition-colors"
                  >
                    <p className="text-xs font-medium text-slate-700 truncate">
                      {art.title || art.primaryKeyword || 'Bài viết nháp'}
                    </p>
                    <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                      {art.seoScore}/100 · {art.wordCount} từ
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 leading-relaxed space-y-1">
          <p className="font-medium text-slate-700 truncate">{companyProfile.name}</p>
          <p className="truncate">{companyProfile.hotline}</p>
          <p className="pt-1.5 mt-1.5 border-t border-slate-100 text-[11px] text-slate-400">
            Phát triển bởi <span className="font-medium text-slate-600">Đình Hiển</span>
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-20 h-[56px] bg-white border-b border-slate-200 px-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="p-1.5 text-slate-600"
            aria-label="Mở menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display text-base font-bold text-slate-900">
            Nhà Mới SEO
          </span>
          <button
            type="button"
            onClick={() => handleCreateNew()}
            className="text-xs font-semibold text-teal-700"
          >
            + Mới
          </button>
        </header>

        <main className="flex-1">
          {route === 'dashboard' && (
            <ArticlesDashboard
              articles={articles}
              loading={loadingData}
              onCreateNew={() => handleCreateNew()}
              onCreateSample={handleCreateSample}
              onOpenArticle={handleOpenArticle}
              onDuplicateArticle={handleDuplicateArticle}
              onDeleteArticle={handleDeleteArticle}
            />
          )}
          {route === 'projects' && (
            <ProjectWriterView
              companyProfile={companyProfile}
              onSaveAndOpenArticle={(article) => {
                const saved = saveLocalArticle(article);
                setArticles(loadLocalArticles());
                setActiveArticle(saved);
                setActiveIsNew(false);
                setRoute('studio');
              }}
            />
          )}
          {route === 'keywords' && (
            <KeywordLibraryView
              keywordSets={keywordSets}
              existingArticleKeywords={articles.map((a) => a.primaryKeyword).filter(Boolean)}
              loading={loadingData}
              onSaveSet={handleSaveKeywordSet}
              onDeleteSet={handleDeleteKeywordSet}
              onStartArticleFromSet={(setItem) =>
                handleCreateNew({
                  primaryKeyword: setItem.primaryKeyword,
                  secondaryKeywords: setItem.secondaryKeywords,
                  audience: setItem.notes,
                })
              }
              onStartArticleFromTopic={(topic) =>
                handleCreateNew({
                  title: topic.titleIdea,
                  primaryKeyword: topic.primaryKeyword,
                  secondaryKeywords: topic.secondaryKeywords,
                  targetLocation: topic.targetLocation,
                  localAreas: topic.localAreas,
                  searchIntent: topic.searchIntent,
                  audience: `Gia chủ tại ${topic.targetLocation} (${topic.localAreas.join(', ')}). ${topic.reason}`,
                })
              }
            />
          )}
          {route === 'company' && (
            <CompanyProfileView
              profile={companyProfile}
              onSave={handleSaveCompany}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
