import { Router } from 'express';
import { localizeScheme } from '../data/schemeTranslations/index.ts';
import { getDb, mutateDb } from '../db/store.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { evaluateAllSchemes, evaluateEligibility } from '../services/eligibilityEngine.ts';
import type { EligibilityResult, UserProfile } from '../types/index.ts';
import { SCHEME_CATEGORIES } from '../types/index.ts';
import { getRequestLanguage } from '../utils/requestLang.ts';

const router = Router();

router.get('/', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const lang = getRequestLanguage(req);
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const classification = typeof req.query.classification === 'string' ? req.query.classification.trim() : '';
  const beneficiary = typeof req.query.beneficiary === 'string' ? req.query.beneficiary.trim().toLowerCase() : '';
  const education = typeof req.query.education === 'string' ? req.query.education.trim() : '';
  const incomeMaxRaw = typeof req.query.incomeMax === 'string' ? Number(req.query.incomeMax) : null;
  const availability = typeof req.query.availability === 'string' ? req.query.availability.trim() : '';
  const eligibilityFilter = typeof req.query.eligibility === 'string' ? req.query.eligibility.trim() : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort.trim() : 'name';
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const pageSize = Math.min(24, Math.max(1, Math.floor(Number(req.query.pageSize) || 9)));

  // Public/citizen discovery only exposes non-Draft, non-Archived schemes
  let schemes = db.schemes.filter(
    (s) => s.verificationStatus !== 'Archived' && s.verificationStatus !== 'Draft'
  );

  if (req.query.verification === 'Verified') schemes = schemes.filter(s => s.verificationStatus === 'Verified');
  if (q) {
    const aliases: Record<string, string[]> = {
      businessman: ['business', 'entrepreneur', 'enterprise', 'msme', 'self-employ'],
      business: ['business', 'entrepreneur', 'enterprise', 'msme', 'self-employ'],
      vyapar: ['business', 'entrepreneur', 'enterprise', 'msme'],
      kisan: ['farmer', 'agriculture', 'kisan'],
      student: ['student', 'scholarship', 'education'],
      naukri: ['employment', 'skill', 'job'],
      'व्यापार': ['business','enterprise','msme'],
      'किसान': ['farmer','agriculture','kisan'],
      'छात्रवृत्ति': ['scholarship','education'],
      'महिला': ['women','woman','girl'],
      'पेंशन': ['pension','senior'],
      'रोजगार': ['employment','skill','job'],
    };
    const terms = aliases[q] || [q];
    schemes = schemes.filter((s) => {
      const loc = localizeScheme(s, lang);
      return terms.some(term => (
        s.name.toLowerCase().includes(term) ||
        loc.name.toLowerCase().includes(term) ||
        s.shortCode.toLowerCase().includes(term) ||
        s.officialDescription.toLowerCase().includes(term) ||
        loc.officialDescription.toLowerCase().includes(term) ||
        s.department.toLowerCase().includes(term) ||
        loc.department.toLowerCase().includes(term) ||
        s.targetBeneficiaries.some((b) => b.toLowerCase().includes(term)) ||
        loc.targetBeneficiaries.some((b) => b.toLowerCase().includes(term)) || s.categories.some(c => c.toLowerCase().includes(term))
      ));
    });
  }

  if (state && state !== 'All') {
    schemes = schemes.filter(
      (s) => s.applicableState === 'All India' || s.applicableState.toLowerCase() === state.toLowerCase()
    );
  }

  if (category && category !== 'All') {
    schemes = schemes.filter((s) => s.categories.includes(category as (typeof SCHEME_CATEGORIES)[number]));
  }

  if (classification && classification !== 'All') {
    schemes = schemes.filter((s) => s.classification === classification);
  }

  if (beneficiary && beneficiary !== 'all') {
    schemes = schemes.filter((s) => {
      const loc = localizeScheme(s, lang);
      return (
        s.targetBeneficiaries.some((b) => b.toLowerCase().includes(beneficiary)) ||
        loc.targetBeneficiaries.some((b) => b.toLowerCase().includes(beneficiary)) ||
        s.categories.some((c) => c.toLowerCase().includes(beneficiary))
      );
    });
  }

  if (education && education !== 'All') {
    schemes = schemes.filter(
      (s) =>
        !s.criteria.requiredEducationLevels ||
        s.criteria.requiredEducationLevels.length === 0 ||
        s.criteria.requiredEducationLevels.includes(education as UserProfile['educationLevel'])
    );
  }

  if (incomeMaxRaw !== null && Number.isFinite(incomeMaxRaw) && incomeMaxRaw > 0) {
    schemes = schemes.filter(
      (s) =>
        s.criteria.maxAnnualIncomeInr === null ||
        s.criteria.maxAnnualIncomeInr === undefined ||
        s.criteria.maxAnnualIncomeInr >= incomeMaxRaw
    );
  }

  if (availability && availability !== 'All') {
    schemes = schemes.filter((s) => s.applicationAvailability === availability);
  }

  const eligibilityMap = new Map<string, EligibilityResult>();
  if (req.authUser) {
    for (const scheme of schemes) {
      eligibilityMap.set(scheme.id, evaluateEligibility(req.authUser.profile, scheme, lang));
    }
  }

  if (eligibilityFilter && eligibilityFilter !== 'All' && req.authUser) {
    schemes = schemes.filter((s) => eligibilityMap.get(s.id)?.classification === eligibilityFilter);
  }

  // Sorting
  schemes.sort((a, b) => {
    if (sort === 'verifiedDate') {
      return b.lastVerifiedDate.localeCompare(a.lastVerifiedDate);
    }
    if (sort === 'eligibility' && req.authUser) {
      const rank = { 'Likely Eligible': 0, 'Potentially Eligible': 1, 'Not Currently Eligible': 2 };
      const ra = rank[eligibilityMap.get(a.id)?.classification || 'Potentially Eligible'];
      const rb = rank[eligibilityMap.get(b.id)?.classification || 'Potentially Eligible'];
      if (ra !== rb) return ra - rb;
    }
    return localizeScheme(a, lang).name.localeCompare(localizeScheme(b, lang).name, lang);
  });

  const total = schemes.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const paged = schemes.slice(start, start + pageSize);

  return res.json({
    items: paged.map((scheme) => ({
      ...localizeScheme(scheme, lang),
      eligibility: eligibilityMap.get(scheme.id) || null,
    })),
    total,
    page: safePage,
    pageSize,
    totalPages,
    categories: SCHEME_CATEGORIES,
  });
});

function handleEligibilityEvaluate(req: AuthenticatedRequest, res: import('express').Response) {
  const db = getDb();
  const lang = getRequestLanguage(req);
  const activeSchemes = db.schemes.filter(
    (s) => s.verificationStatus !== 'Archived' && s.verificationStatus !== 'Draft'
  );
  const bodyProfile = (req.body && typeof req.body.profile === 'object' ? req.body.profile : null) as
    | Partial<UserProfile>
    | null;
  const profileToEvaluate: Partial<UserProfile> = bodyProfile || req.authUser?.profile || {};
  const age = profileToEvaluate.age;
  if (age != null && (typeof age !== 'number' || !Number.isInteger(age) || age < 1 || age > 120)) {
    return res.status(400).json({ error: 'Invalid age. Enter a whole number between 1 and 120 years.', field: 'age' });
  }
  const schemeId = typeof req.body?.schemeId === 'string' ? req.body.schemeId : null;

  if (schemeId) {
    const scheme = activeSchemes.find((s) => s.id === schemeId);
    if (!scheme) return res.status(404).json({ error: 'Scheme not found.' });
    return res.json({
      result: evaluateEligibility(profileToEvaluate, scheme, lang),
      scheme: localizeScheme(scheme, lang),
    });
  }

  const results = evaluateAllSchemes(profileToEvaluate, activeSchemes, lang);
  return res.json({
    results,
    summary: {
      likelyEligible: results.filter((r) => r.classification === 'Likely Eligible').length,
      potentiallyEligible: results.filter((r) => r.classification === 'Potentially Eligible').length,
      notCurrentlyEligible: results.filter((r) => r.classification === 'Not Currently Eligible').length,
    },
  });
}

router.post('/eligibility/evaluate', requireAuth, handleEligibilityEvaluate);
router.post('/evaluate', requireAuth, handleEligibilityEvaluate);

router.get('/catalog/stats', (_req, res) => {
  const schemes = getDb().schemes.filter(s => !['Draft','Archived'].includes(s.verificationStatus));
  const verified = schemes.filter(s => s.verificationStatus === 'Verified').length;
  return res.json({total:schemes.length, verified, requiresReview:schemes.length-verified,
    central:schemes.filter(s=>s.classification==='Central').length,
    madhyaPradesh:schemes.filter(s=>s.applicableState==='Madhya Pradesh').length});
});

router.get('/:id', async (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const lang = getRequestLanguage(req);
  const scheme = db.schemes.find((s) => s.id === req.params.id);
  if (!scheme || ((scheme.verificationStatus === 'Draft' || scheme.verificationStatus === 'Archived') && req.authUser?.role !== 'admin')) {
    return res.status(404).json({ error: 'Scheme not found.' });
  }

  if (req.authUser) {
    const uid = req.authUser.id;
    await mutateDb((state) => {
      const user = state.users.find((u) => u.id === uid);
      if (user) {
        user.recentlyViewedSchemeIds = [
          scheme.id,
          ...user.recentlyViewedSchemeIds.filter((id) => id !== scheme.id),
        ].slice(0, 8);
      }
    });
  }

  const eligibility = req.authUser ? evaluateEligibility(req.authUser.profile, scheme, lang) : null;
  return res.json({ scheme: localizeScheme(scheme, lang), eligibility });
});

export default router;
