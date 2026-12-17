export type Guide = {
  slug: string;
  title: string;
  description: string;
  category: string;
  summary: string;
  sections: { heading: string; paragraphs: string[] }[];
  faqs: { question: string; answer: string }[];
  sources: { label: string; href: string }[];
};

const commonCta = 'INOK is a business discovery and information platform, not a funding provider or government agency. Check the official source before acting and create an account when you are ready to save opportunities and build your business profile.';

const rows: Omit<Guide, 'sections' | 'faqs' | 'sources'>[] = [
  ['malaysia-government-business-grants','Government Grants for Businesses in Malaysia','A practical guide to finding Malaysian government grants, checking fit and using official application channels.','Government Assistance & Financing','Business grants can help a company invest, improve capability or enter a new market, but each programme has its own provider, conditions and review process.'],
  ['malaysia-sme-grants','SME Grants and Financial Assistance in Malaysia','Understand the main types of Malaysian SME grants and how to prepare before applying.','Government Assistance & Financing','SMEs often need a clear project, current business records and evidence of capability before a grant application can be assessed.'],
  ['malaysia-business-financing','Business Financing Options in Malaysia','Compare practical financing routes for Malaysian businesses without treating every option as a grant.','Government Assistance & Financing','Financing may come from banks, development finance institutions or approved programmes, and repayment, security and eligibility matter.'],
  ['malaysia-startup-support','Government Support for Malaysian Startups','Find the agencies, programmes and preparation steps most relevant to an early-stage Malaysian venture.','Government Assistance & Financing','Startups should separate incorporation, capability building, funding and market access support when planning their next step.'],
  ['malaysia-microenterprise-assistance','Government Assistance for Microenterprises','A clear starting point for microenterprises looking for support, training and practical business assistance.','Government Assistance & Financing','Microenterprises can begin with basic records, a clear use of funds and support programmes designed for capability or formalisation.'],
  ['malaysia-women-entrepreneur-funding','Business Funding for Women Entrepreneurs in Malaysia','How women-led businesses can identify relevant financing and support while checking current programme terms.','Government Assistance & Financing','Community, agency and financial-institution programmes may have different definitions of participation, ownership and business stage.'],
  ['malaysia-indian-entrepreneur-support','Business Support for Malaysian Indian Entrepreneurs','A responsible guide to locating community-relevant support and confirming current eligibility with the provider.','Government Assistance & Financing','Relevant assistance depends on the programme rules, business profile and the agency or organisation administering it.'],
  ['malaysia-state-business-assistance','State Government Business Assistance in Malaysia','How to find local and state-level business assistance in Malaysia and verify where an application is accepted.','Government Assistance & Financing','State programmes may focus on local registration, premises, sectors or economic priorities, so location should be checked early.'],
  ['malaysia-business-directory','Malaysian Business Directory','How a searchable business directory can help Malaysian buyers, sellers and suppliers make better connections.','Business Growth & Networking','A useful directory profile explains what a business offers, where it operates and how a potential partner can start a conversation.'],
  ['find-suppliers-malaysia','How to Find Suppliers in Malaysia','A practical process for finding, comparing and contacting Malaysian suppliers.','Business Growth & Networking','Supplier discovery works best when requirements, quantities, location, quality expectations and response times are clear.'],
  ['find-business-buyers-malaysia','How to Find Buyers and Customers in Malaysia','Ways Malaysian businesses can present their offer and respond to genuine buyer needs.','Business Growth & Networking','A buyer needs a clear offer, credible business information and an easy next step, not just a generic advertisement.'],
  ['promote-small-business-malaysia','How to Promote Your Small Business in Malaysia','Build visibility through a clear profile, useful content and consistent business information.','Business Growth & Networking','Small businesses can improve discoverability by explaining their products, service area, proof of work and preferred contact route.'],
  ['malaysia-business-networking','Business Networking Opportunities in Malaysia','How to turn networking into useful commercial relationships instead of collecting contacts.','Business Growth & Networking','Good networking starts with a specific reason to connect and a follow-up that makes the next conversation easy.'],
  ['grow-sme-malaysia','How to Grow Your SME in Malaysia','A grounded growth checklist covering customers, suppliers, finance, systems and capability.','Business Growth & Networking','Sustainable growth is usually a sequence of measurable improvements rather than one large funding event.'],
  ['malaysia-trade-exhibitions','Trade Exhibitions and Business Events in Malaysia','Prepare for Malaysian trade fairs, exhibitions and business events with a clear commercial objective.','Trade & Commercial Opportunities','An event is most valuable when the business knows which buyers, partners or market information it wants to obtain.'],
  ['malaysia-government-tenders','Government Tenders and Procurement in Malaysia','Understand where to look for Malaysian procurement opportunities and how to check the official tender instructions.','Trade & Commercial Opportunities','Tender notices are formal procurement documents: read scope, eligibility, submission format and closing time exactly as published.'],
  ['india-malaysia-sourcing','Importing Products from India to Malaysia','A practical checklist for exploring India–Malaysia sourcing while confirming trade, customs and product requirements.','Trade & Commercial Opportunities','Sourcing requires supplier due diligence, landed-cost planning and confirmation of the rules that apply to the product.'],
  ['malaysia-export-opportunities','Export Opportunities for Malaysian Businesses','How Malaysian businesses can research markets, buyers and support before exporting.','Trade & Commercial Opportunities','Export planning combines product readiness, target-market research, logistics, documentation and reliable commercial contacts.'],
  ['malaysia-sme-digitalisation','Digitalisation Support for Malaysian SMEs','Find practical digitalisation support and choose improvements that solve a measurable business problem.','Business Development','Digital tools are most useful when they improve a defined process such as sales follow-up, stock control, payments or customer service.'],
  ['malaysia-business-training','Business Training and Development in Malaysia','A guide to choosing relevant entrepreneur, management and workforce development opportunities.','Business Development','Training should connect to a business goal, the learner’s role and a clear way to apply the learning afterwards.'],
].map(([slug,title,description,category,summary]) => ({ slug,title,description,category,summary }));

const questionSets = [
  ['Who is this information for?','Malaysian entrepreneurs, microenterprises, SMEs and established businesses can use this guide as a starting point. The official provider decides eligibility.'],
  ['Does INOK approve or provide funding?','No. INOK helps businesses discover and organise information. Applications and decisions remain with the relevant official provider.'],
  ['How should I start?','Define the business need, check the official source, prepare current information and keep a record of the next action and closing date.'],
  ['Can I save relevant opportunities?','Registered INOK users can use the application features that are available for their account and profile.'],
  ['What should I verify before applying?','Verify the current status, deadline, eligible applicants, required documents, costs and official submission route directly with the provider.'],
];

export const guides: Guide[] = rows.map((guide) => ({
  ...guide,
  sections: [
    { heading: 'A useful starting point', paragraphs: [guide.summary, commonCta] },
    { heading: 'What to consider', paragraphs: ['Start with the business problem rather than a programme name. Write down the outcome you want, the business activity involved, the location and the evidence you already have. Then compare the opportunity information with the official provider’s current instructions. Requirements, dates and application channels can change.', 'Keep basic records organised: business registration details, ownership information, a short description of the project, relevant quotations or plans and a realistic explanation of how the support would be used. Where a requirement needs agency assessment, treat it as a question to confirm rather than an automatic eligibility result.'] },
    { heading: 'Practical next steps', paragraphs: ['Use INOK to discover related programmes, businesses, events and resources. Open the official source for the current terms, note the responsible agency and decide whether to apply, contact a provider or gather more information first.', 'A complete business profile makes it easier to identify relevant information. Registration does not guarantee funding, customers, approval or a commercial result; it gives you tools to organise discovery and follow-up.'] },
  ],
  faqs: questionSets.map(([question, answer]) => ({ question, answer })),
  sources: [
    { label: 'SME Corp Malaysia', href: 'https://smecorp.gov.my/' },
    { label: 'Malaysia External Trade Development Corporation (MATRADE)', href: 'https://www.matrade.gov.my/' },
    { label: 'Malaysian Investment Development Authority (MIDA)', href: 'https://www.mida.gov.my/' },
  ],
}));

export const guideCategories = [...new Set(guides.map((guide) => guide.category))];
export const guideBySlug = new Map(guides.map((guide) => [guide.slug, guide]));
