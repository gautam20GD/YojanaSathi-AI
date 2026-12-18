// SmartDuke Technologies, Indian Government Schemes Dataset 2026, CC BY 4.0.
// https://huggingface.co/datasets/smartduketech/indian-government-schemes-2025
// Imported records require independent review.
import fs from 'node:fs';
import path from 'node:path';
import type { GovernmentScheme, SchemeCategory } from '../types/index.ts';
export function loadBulkSchemes(): GovernmentScheme[] {
  const file = path.resolve(process.cwd(), 'backend/data/bulk-schemes.json');
  if (!fs.existsSync(file)) return [];
  let rows: Record<string, unknown>[];
  try { const parsed = JSON.parse(fs.readFileSync(file, 'utf8')); if (!Array.isArray(parsed)) return []; rows = parsed.filter(r => r && typeof r === 'object'); } catch { console.warn('Bulk catalog unavailable; using built-in registry'); return []; }
  const seen = new Set<string>();
  return rows.flatMap((r): GovernmentScheme[] => {
    const get = (k: string) => typeof r[k] === 'string' ? (r[k] as string).trim() : '';
    const slug = get('Scheme Slug'), name = get('Scheme Name');
    if (!name || !/^[a-z0-9][a-z0-9-]*$/i.test(slug) || seen.has(slug)) return [];
    seen.add(slug);
    if (!['Central Government','State / UT Government'].includes(get('Level'))) return [];
    const central = get('Level') === 'Central Government';
    const state = central ? 'All India' : get('State / UT / Ministry');
    const tags = get('Tags / Categories');
    const hay = (name+' '+tags).toLowerCase();
    const categories: SchemeCategory[] = [central ? 'Central Government Schemes' : 'State Government Schemes'];
    const rules: [RegExp, SchemeCategory][] = [[/business|entrepreneur|msme|startup|enterprise|industry|trade/,'Entrepreneurship and Business'],[/farm|agricultur|crop|kisan/,'Farmers and Agriculture'],[/student|scholar|education/,'Education and Scholarships'],[/women|woman|girl/,'Women Empowerment'],[/health|medical|insurance/,'Healthcare and Insurance'],[/employment|skill|training/,'Employment and Skill Development'],[/housing|house/,'Housing'],[/pension|senior/,'Senior Citizens'],[/disab|divyang/,'Disability Assistance'],[/loan|subsid|financial/,'Financial Assistance'],[/rural|village/,'Rural Development']];
    for(const [re,cat] of rules) if(re.test(hay)) categories.push(cat);
    if(categories.length===1) categories.push('Social Welfare');
    const lines = (k:string) => get(k).split(/\n+/).map(s=>s.trim()).filter(Boolean);
    const url = 'https://www.myscheme.gov.in/schemes/'+slug;
    return [{id:slug,name,shortCode:slug,officialDescription:get('Description'),department:get('State / UT / Ministry'),classification:central?'Central':'State',applicableState:state,categories,targetBeneficiaries:tags.split(',').map(s=>s.trim()).filter(Boolean),eligibilityRequirementsSummary:[...lines('Eligibility Criteria'),...lines('Exclusions / Ineligibility')],ageRestrictionsText:'Check official eligibility',incomeRestrictionsText:'Check official eligibility',educationRequirementsText:'Check official eligibility',categoryRestrictionsText:'Check official eligibility',benefits:lines('Benefits'),requiredDocuments:lines('Documents Required'),applicationProcedure:lines('Application Process'),preparationTasks:['Confirm current eligibility and documents on myScheme'],applicationDatesText:'Confirm current dates on official portal',applicationDeadlineIso:null,applicationAvailability:'Check Official Portal',officialApplicationUrl:url,officialSourceUrl:url,lastVerifiedDate:'Not independently verified',verificationStatus:'Needs Review',criteria:{allowedStates:central?[]:[state],allowedResidences:[],specificConditionsNote:'Imported directory entry; eligibility requires manual verification.'},faqs:[]}];
  });
}
