import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bookmark, BookmarkCheck, CheckCircle2, FileCheck2, HelpCircle, XCircle } from 'lucide-react';
import type { EligibilityResult, GovernmentScheme } from '../../../backend/types/index.ts';
import {
  EligibilityStatusText,
  ErrorBanner,
  LoadingSkeleton,
  VerificationStatusText,
} from '../components/UiPrimitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import { DashboardLayout } from '../layouts/DashboardLayout.tsx';
import { PublicLayout } from '../layouts/PublicLayout.tsx';
import { apiRequest } from '../services/api.ts';
import {
  translateAvailability,
  translateClassification,
  translateState,
} from '../translations/domainLabels.ts';

export function SchemeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { language, localizeScheme, t } = useLanguage();
  const navigate = useNavigate();

  const [rawScheme, setRawScheme] = useState<GovernmentScheme | null>(null);
  const [eligibility, setEligibility] = useState<EligibilityResult | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trackingBusy, setTrackingBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    apiRequest<{ scheme: GovernmentScheme; eligibility: EligibilityResult | null }>(
      `/api/schemes/${id}?lang=${encodeURIComponent(language)}`
    )
      .then((res) => {
        setRawScheme(res.scheme);
        setEligibility(res.eligibility);
      })
      .catch((err) => setError(err instanceof Error ? err.message : t.common.errorGeneric))
      .finally(() => setLoading(false));
  }, [id, language, t.common.errorGeneric]);

  useEffect(() => {
    if (!user || !id) return;
    apiRequest<{ items: { schemeId: string }[] }>('/api/saved-schemes')
      .then((res) => setIsSaved(res.items.some((i) => i.schemeId === id)))
      .catch(() => {});
  }, [user, id]);

  const scheme = rawScheme ? localizeScheme(rawScheme) : null;
  const hi = language === 'hi';
  const tr = (value: string) => hi ? ({
    'Check official eligibility':'आधिकारिक पात्रता नियम देखें',
    'Confirm current dates on official portal':'वर्तमान आवेदन तिथियाँ आधिकारिक पोर्टल पर देखें',
    'Not independently verified':'स्वतंत्र सत्यापन अभी बाकी है',
    'Official eligibility rules require manual verification.':'आधिकारिक पात्रता नियमों की पुष्टि आवश्यक है।'
  } as Record<string,string>)[value] || value : value;
  const guide = hi ? ['आधिकारिक स्रोत पर पात्रता और आवेदन की वर्तमान स्थिति जाँचें।','योजना में बताए गए आवश्यक दस्तावेज तैयार करें।','आधिकारिक निर्देशों के अनुसार ऑनलाइन या संबंधित कार्यालय में आवेदन करें।','यदि आवेदन संख्या या रसीद मिले तो सुरक्षित रखें।','आधिकारिक पोर्टल या कार्यालय से स्थिति जाँचें।'] : ['Check eligibility and current application availability at the official source.','Prepare the documents specified by the scheme.','Follow official instructions for online or office-based submission.','Keep any application reference or receipt issued.','Check progress with the official provider.'];

  const isNsp = scheme?.id === 'nsp-post-matric';
  const candidateUrl = isNsp ? 'https://scholarships.gov.in/ApplicationForm/' : scheme?.id === 'pm-kisan' ? 'https://pmkisan.gov.in/' : undefined;
  const applyUrl = (() => { try { const url = new URL(candidateUrl || ''); return url.protocol === 'https:' && !/(^|\.)myscheme\.gov\.in$/i.test(url.hostname) ? url.href : undefined; } catch { return undefined; } })();
  const steps = isNsp ? (hi ? ['NSP पर OTR पंजीकरण और पहचान सत्यापन पूरा करें।','छात्र लॉगिन में प्रवेश करके व्यक्तिगत और शैक्षणिक जानकारी भरें।','Apply Fresh में श्रेणी चुनें और आवेदन संख्या बनाएँ।','My Applications में फॉर्म खोलें, पात्र योजना चुनें और आवश्यक दस्तावेज अपलोड करें।','विवरण जाँचकर अंतिम आवेदन जमा करें और संख्या सुरक्षित रखें।'] : ['Complete OTR registration and identity verification on NSP.','Sign in as a student and enter personal and academic details.','Choose a category in Apply Fresh and generate an application ID.','Open the form in My Applications, select an eligible scheme and upload required documents.','Review and submit the application, then retain its reference.']) : (scheme?.applicationProcedure.filter(s=>s.trim()).length ? scheme.applicationProcedure : guide);

  const handleToggleSave = async () => {
    if (!user || !scheme) {
      navigate('/login');
      return;
    }
    if (isSaved) {
      await apiRequest(`/api/saved-schemes/${scheme.id}`, { method: 'DELETE' });
      setIsSaved(false);
    } else {
      await apiRequest('/api/saved-schemes', {
        method: 'POST',
        body: JSON.stringify({ schemeId: scheme.id }),
      });
      setIsSaved(true);
    }
  };

  const handleStartTracking = async () => {
    if (!user || !scheme) {
      navigate('/login');
      return;
    }
    setTrackingBusy(true);
    try {
      await apiRequest('/api/applications', {
        method: 'POST',
        body: JSON.stringify({ schemeId: scheme.id, currentStatus: 'Preparing Documents' }),
      });
      navigate('/tracker');
    } catch (err) {
      if ((err as { status?: number })?.status === 409) {
        navigate('/tracker');
      } else {
        setError(err instanceof Error ? err.message : t.common.errorGeneric);
      }
    } finally {
      setTrackingBusy(false);
    }
  };

  const Content = (
    <div className="space-y-6">
      <Link
        to="/schemes"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B6777] hover:text-[#0F1D2E] dark:text-[#A9B4C2] dark:hover:text-[#F4F1EA]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>{t.common.back} {t.schemes.backToDirectory}</span>
      </Link>

      {error && <ErrorBanner message={error} />}
      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : scheme ? (
        <div className="space-y-6">
          {/* Header Card */}
          <section className="rounded-2xl border border-[#E6E1D6] bg-white p-6 sm:p-8 dark:border-[#1F2E42] dark:bg-[#111C2B]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <p className="text-xs font-medium text-[#5B6777] dark:text-[#A9B4C2]">
                  {scheme.department} · {translateClassification(scheme.classification, language)} · {translateState(scheme.applicableState, language)}
                </p>
                <h2 className="mt-2 font-display text-2xl font-bold text-[#0F1D2E] sm:text-3xl dark:text-[#F4F1EA]">
                  {scheme.name}
                </h2>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <VerificationStatusText status={scheme.verificationStatus} />
                  <span className="font-mono tabular-nums text-[#5B6777] dark:text-[#A9B4C2]">
                    {t.schemes.lastVerified}: {tr(scheme.lastVerifiedDate)}
                  </span>
                  <span className="text-[#5B6777] dark:text-[#A9B4C2]">
                    {translateAvailability(scheme.applicationAvailability, language)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleToggleSave}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#E6E1D6] px-4 py-2.5 text-xs font-semibold hover:bg-[#FAF8F4] dark:border-[#1F2E42] dark:hover:bg-[#19293D]"
                >
                  {isSaved ? (
                    <>
                      <BookmarkCheck className="h-4 w-4 text-[#1F6F78] dark:text-[#CBB07A]" />
                      <span>{t.schemes.saved}</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-4 w-4" />
                      <span>{t.schemes.saveScheme}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleStartTracking}
                  disabled={trackingBusy}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0F1D2E] px-4 py-2.5 text-xs font-semibold text-[#FAF8F4] hover:bg-[#1C304A] dark:bg-[#CBB07A] dark:text-[#0A121C]"
                >
                  <FileCheck2 className="h-4 w-4" />
                  <span>{trackingBusy ? t.common.loading : t.schemes.startTracking}</span>
                </button>
              </div>
            </div>

            <p className="mt-5 text-sm leading-relaxed text-[#465362] dark:text-[#A9B4C2]">
              {scheme.officialDescription}
            </p><div role="note" className="my-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm">{hi ? 'आवेदन से पहले पात्रता, दस्तावेज और आवेदन प्रक्रिया देखें। आवेदन की तैयारी और संदर्भ संख्या अपने ट्रैकर में रखें। अंतिम पात्रता, समय सीमा और स्वीकृति संबंधित सरकारी विभाग तय करता है।' : 'Review eligibility, documents and application steps before applying. Track your preparation and reference here. Final eligibility, deadlines and approval are determined by the government department.'}</div>

            <div className="mt-6 grid gap-4 border-t border-[#E6E1D6] pt-5 sm:grid-cols-2 lg:grid-cols-4 dark:border-[#1F2E42]">
              <div>
                <p className="text-xs font-semibold text-[#5F7F6E] dark:text-[#78A08B]">{t.schemes.ageCriteriaLabel}</p>
                <p className="mt-1 text-xs text-[#0F1D2E] dark:text-[#F4F1EA]">{tr(scheme.ageRestrictionsText)}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#5F7F6E] dark:text-[#78A08B]">{t.schemes.incomeCriteriaLabel}</p>
                <p className="mt-1 text-xs text-[#0F1D2E] dark:text-[#F4F1EA]">{tr(scheme.incomeRestrictionsText)}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#5F7F6E] dark:text-[#78A08B]">{t.schemes.educationCriteriaLabel}</p>
                <p className="mt-1 text-xs text-[#0F1D2E] dark:text-[#F4F1EA]">{tr(scheme.educationRequirementsText)}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#5F7F6E] dark:text-[#78A08B]">{t.schemes.applicationDatesLabel}</p>
                <p className="mt-1 text-xs text-[#0F1D2E] dark:text-[#F4F1EA]">{tr(scheme.applicationDatesText)}</p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-[#E6E1D6] pt-5 dark:border-[#1F2E42]">
              <a href="#application-guide" className="rounded-xl bg-[#1F6F78] px-5 py-3 text-sm font-semibold text-white">{hi?'आवेदन की तैयारी करें':'Start application preparation'}</a>
              <span className="text-xs text-[#64748B] dark:text-[#8E9BAE]">
                {t.schemes.directPortalNote}
              </span>
            </div>
          </section>

          <section id="application-guide" className="scroll-mt-24 rounded-2xl border border-[#E6E1D6] bg-white p-6 dark:border-[#1F2E42] dark:bg-[#111C2B]">
            <h3 className="text-lg font-bold">{hi ? 'आवेदन कैसे करें?' : 'How to apply'}</h3>
            <p className="mt-2 text-sm opacity-80">{hi ? 'सामान्य मार्गदर्शन — योजना के वास्तविक नियम नीचे दिए आधिकारिक स्रोत से जाँचें।' : 'General guidance — confirm scheme-specific requirements with the official source.'}</p>
            <ol className="mt-4 space-y-3">{steps.map((step,i)=><li key={step} className="flex gap-3 text-sm"><span className="font-bold text-teal-600">{i+1}.</span>{step}</li>)}</ol>
            <div className="mt-5 flex flex-wrap gap-3">{applyUrl ? <a href={applyUrl} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-[#1F6F78] px-4 py-3 text-sm font-semibold text-white">{hi?'आधिकारिक पोर्टल पर आवेदन करें':'Continue to official application'}</a> : <p className="text-sm opacity-80">{hi?'सीधा आवेदन लिंक अभी सत्यापित नहीं है।':'Direct department application link is not yet confirmed.'}</p>}<Link to="/eligibility" className="rounded-xl border px-4 py-3 text-sm">{hi?'पात्रता जाँचें':'Check eligibility'}</Link><Link to="/assistant" className="rounded-xl border px-4 py-3 text-sm">{hi?'AI से सहायता लें':'Ask AI for help'}</Link></div>
            <details className="mt-4 text-xs"><summary className="cursor-pointer">{hi?"स्रोत और सत्यापन":"Source and verification"}</summary>{applyUrl ? <a className="underline" href={applyUrl} target="_blank" rel="noopener noreferrer">{t.schemes.officialSource}</a> : <span>Department source pending confirmation</span>}{isNsp && <a className="ml-3 underline" href="https://scholarships.gov.in/otrapplication/" target="_blank" rel="noopener noreferrer">NSP OTR</a>}</details>
            <p className="mt-4 text-xs opacity-80">{hi?'यह वेबसाइट सरकारी आवेदन जमा नहीं करती। ट्रैकर में दर्ज स्थिति स्वयं द्वारा अपडेट की जाती है।':'This website does not submit government applications. Tracker status is self-reported.'}</p>
          </section>
          {hi && /[A-Za-z]{4,}/.test(scheme.officialDescription) && <p role="note" className="rounded-xl border p-3 text-sm">इस योजना का मूल विवरण अंग्रेज़ी में उपलब्ध है। पूर्ण हिंदी अनुवाद अभी उपलब्ध नहीं है। आधिकारिक जानकारी को प्राथमिकता दें।</p>}
          {/* Deterministic Eligibility Breakdown (when signed in) */}
          {eligibility && (
            <section className="rounded-2xl border border-[#E6E1D6] bg-white p-6 dark:border-[#1F2E42] dark:bg-[#111C2B]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-semibold">{t.schemes.eligibilitySummaryTitle}</h3>
                <EligibilityStatusText classification={eligibility.classification} />
              </div>
              <p className="mt-2 text-sm text-[#465362] dark:text-[#A9B4C2]">{eligibility.reason}</p>

              <div className="mt-4 grid gap-4 md:grid-cols-3">
                <div>
                  <p className="text-xs font-semibold text-[#1F6F78] dark:text-[#4BB8C4]">{t.eligibility.satisfied}</p>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#465362] dark:text-[#A9B4C2]">
                    {eligibility.conditionsSatisfied.length === 0 ? (
                      <li>{t.schemes.noneEvaluatedYet}</li>
                    ) : (
                      eligibility.conditionsSatisfied.map((c) => (
                        <li key={c} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1F6F78]" />
                          <span>{tr(c)}</span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#9A712A] dark:text-[#D7B673]">{t.eligibility.missingInfo}</p>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#465362] dark:text-[#A9B4C2]">
                    {eligibility.missingInformation.length === 0 ? (
                      <li>{t.schemes.noMissingDetails}</li>
                    ) : (
                      eligibility.missingInformation.map((c) => (
                        <li key={c} className="flex items-start gap-1.5">
                          <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9A712A]" />
                          <span>{tr(c)}</span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#9E3B3B] dark:text-[#E58A8A]">{t.eligibility.notSatisfied}</p>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#465362] dark:text-[#A9B4C2]">
                    {eligibility.conditionsNotSatisfied.length === 0 ? (
                      <li>{t.schemes.noneLabel}</li>
                    ) : (
                      eligibility.conditionsNotSatisfied.map((c) => (
                        <li key={c} className="flex items-start gap-1.5">
                          <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9E3B3B]" />
                          <span>{tr(c)}</span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </div>
            </section>
          )}

          {/* Benefits, Documents & Procedure */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#E6E1D6] bg-white p-6 dark:border-[#1F2E42] dark:bg-[#111C2B]">
              <h3 className="font-display text-lg font-semibold">{t.schemes.benefits}</h3>
              <ul className="mt-3 space-y-2 text-sm text-[#465362] dark:text-[#A9B4C2]">
                {scheme.benefits.map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#5F7F6E]" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>

              <h3 className="mt-6 font-display text-lg font-semibold">{t.schemes.requiredDocs}</h3>
              <ul className="mt-3 space-y-2 text-sm text-[#465362] dark:text-[#A9B4C2]">
                {scheme.requiredDocuments.map((d) => (
                  <li key={d} className="flex items-start gap-2">
                    <span className="font-mono text-xs text-[#1F6F78] dark:text-[#CBB07A]">•</span>
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-[#E6E1D6] bg-white p-6 dark:border-[#1F2E42] dark:bg-[#111C2B]">
              <h3 className="font-display text-lg font-semibold">{t.schemes.procedure}</h3>
              <ol className="mt-3 space-y-3 text-sm text-[#465362] dark:text-[#A9B4C2]">
                {scheme.applicationProcedure.map((step, i) => (
                  <li key={step} className="flex items-start gap-3">
                    <span className="font-mono text-xs font-semibold text-[#1F6F78] dark:text-[#CBB07A]">
                      0{i + 1}.
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>

              {scheme.faqs.length > 0 && (
                <div className="mt-6 border-t border-[#E6E1D6] pt-5 dark:border-[#1F2E42]">
                  <h4 className="font-display text-sm font-semibold">{t.schemes.faqsHeading}</h4>
                  <div className="mt-3 space-y-3">
                    {scheme.faqs.map((faq) => (
                      <div key={faq.question}>
                        <p className="text-xs font-semibold text-[#0F1D2E] dark:text-[#F4F1EA]">{faq.question}</p>
                        <p className="mt-1 text-xs text-[#465362] dark:text-[#A9B4C2]">{faq.answer}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );

  if (user) {
    return <DashboardLayout title={t.schemes.schemeDetailsTitle}>{Content}</DashboardLayout>;
  }
  return (
    <PublicLayout>
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">{Content}</div>
    </PublicLayout>
  );
}
