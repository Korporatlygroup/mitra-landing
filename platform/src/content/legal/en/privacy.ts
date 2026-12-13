import type { LegalDocument } from '@/lib/legal';

export const privacy: LegalDocument = {
  title: 'Privacy Notice',
  intro:
    'INOK respects your privacy and is committed to protecting your personal information. This Privacy Notice explains how we collect, use, store and disclose personal information when you use our platform and services, and the rights you have under the Personal Data Protection Act 2010 of Malaysia.',
  sections: [
    {
      id: 'scope',
      title: 'Who this notice covers',
      blocks: [
        { p: 'INOK operates the INOK website and application and decides how personal information collected through them is used. This notice covers visitors, buyers, business owners and their staff, business representatives, supplier and partner contacts, and our administrators. Privacy questions may be sent to {contact}.' },
      ],
    },
    {
      id: 'collected',
      title: 'Information we collect',
      blocks: [
        {
          table: {
            head: ['Category', 'What it includes', 'When it is collected'],
            rows: [
              ['Account', 'Name, email address, password (stored only in protected, hashed form), preferred language, and records of the terms and consents you accept', 'When you register or update your account'],
              ['Organisation', 'Membership, role, invitations and requests to join', 'When you create or join an organisation'],
              ['Business registration', 'Business name, type and category, registration details, address, business telephone and email, and the name and contact details of the authorised representative', 'When a business is listed or verified'],
              ['Published content', 'Listings, products, services, prices, images, portfolio entries and reviews', 'When you publish them'],
              ['Uploaded documents', 'Documents supporting business or supplier verification, and attachments to sourcing requests', 'When you upload them'],
              ['Communications and commerce', 'Enquiries, messages, buyer requests, quotations, agreements, order progress, reported issues and sourcing records', 'When you use these features'],
              ['Government assistance', 'Business needs and eligibility answers, saved programmes, notes, application tracking and reminder choices', 'When you choose to use these tools'],
              ['Preferences', 'Notification and news preferences, saved items and marketing choice', 'When you set them'],
              ['Expressions of interest', 'Name, email address, optional telephone number and business name, what you are interested in, your message and your agreement', 'When you send the Express interest form, with or without an account'],
              ['Security and technical', 'Sign-in and administrative records, limits applied to prevent abuse, and the request information, including IP address, processed by our hosting providers', 'Automatically'],
            ],
          },
        },
        { p: 'We do not ask for identity-card images, bank-card numbers or biometric information. Please do not include them in messages, notes or uploads.' },
        { p: 'Most information comes from you. Some comes from colleagues in your organisation, from other users who deal with you, and from the records created as you use the Platform.' },
      ],
    },
    {
      id: 'uses',
      title: 'How we use information',
      blocks: [
        { p: 'We use personal information to:' },
        {
          ul: [
            'create, secure and support your account;',
            'publish the business information you choose to make public and help others find it;',
            'deliver enquiries, messages, quotations, agreements and sourcing requests;',
            'verify businesses and moderate content;',
            'personalise recommendations and government assistance matches using your business profile and answers;',
            'send account, security and transaction notices;',
            'prevent fraud and abuse, handle complaints and meet legal obligations;',
            'answer and follow up an expression of interest you send us;',
            'improve the Platform using aggregated or de-identified information.',
          ],
        },
        { p: 'We do not sell personal information, use advertising-based tracking or exploit your information for unrelated commercial purposes.' },
        { p: 'Providing account information is necessary to hold an account. Optional fields, government assistance tools and marketing are your choice. If you withhold information a feature requires, that feature may not be available.' },
      ],
    },
    {
      id: 'recommendations',
      title: 'Recommendations and assistance matching',
      blocks: [
        { p: 'Recommendations and programme matches are generated from your business profile and the answers you provide, using published programme criteria. They are guidance only and do not determine eligibility or approval. Your answers are not shown in the public directory or sent to programme providers by INOK.' },
      ],
    },
    {
      id: 'visibility',
      title: 'What is public, shared and private',
      blocks: [
        {
          table: {
            head: ['Visibility', 'Information'],
            rows: [
              ['Public', 'Published business listings, products and services, approved reviews, and a telephone number or email address only if the business chooses to show it'],
              ['Shared with the other party', 'Enquiries, messages, requests, quotations, attachments, agreements and order records, visible to the parties involved'],
              ['Shared within your organisation', 'Records that members may access according to their role'],
              ['Private', 'Sign-in email address, password, verification documents, private address and contact details, assistance answers and notes'],
            ],
          },
        },
        { p: 'Authorised INOK staff may access information where their role requires it, for example to verify a business, investigate a report or respond to a privacy request. Administrative accounts require additional authentication and administrative actions are logged.' },
      ],
    },
    {
      id: 'sharing',
      title: 'Service providers and disclosure',
      blocks: [
        { p: 'We use service providers to run the Platform. They process information on our behalf.' },
        {
          table: {
            head: ['Provider', 'Service'],
            rows: [
              ['Supabase', 'Database, sign-in and private file storage'],
              ['Cloudflare', 'Website and application hosting, delivery and protection'],
              ['Resend', 'Delivery of account, invitation and notification emails'],
            ],
          },
        },
        { p: 'We also disclose information where the law requires it, where a competent authority lawfully requests it, or where it is necessary to protect users, investigate fraud or defend legal rights. We do not otherwise disclose your private communications.' },
        { p: 'If you play an embedded video, its provider (YouTube) receives technical information from your browser. See the Cookie Policy.' },
      ],
    },
    {
      id: 'transfers',
      title: 'International transfers',
      blocks: [
        { p: 'Personal information is processed outside Malaysia so that we can provide the service you request. Our database, sign-in and file storage are hosted in Japan. Cloudflare processes requests through its international network, and our email provider may process messages in other countries.' },
        { p: 'When you send a sourcing request to a Supplier outside Malaysia, including in India, the Supplier receives the information in your request and handles it under the laws that apply to it. Share only what the Supplier needs.' },
      ],
    },
    {
      id: 'retention',
      title: 'Retention and deletion',
      blocks: [
        { p: 'We keep personal information only for as long as it is needed for the purpose for which it was collected, including to meet legal, accounting and record-keeping obligations and to resolve disputes.' },
        {
          table: {
            head: ['Information', 'How long it is kept'],
            rows: [
              ['Account and preferences', 'While your account is open. After closure it is deleted or anonymised unless another reason below applies'],
              ['Public listings and products', 'While published. They are removed from public view when withdrawn or when the business closes its account'],
              ['Marketplace supplier and transaction records', 'At least three years where the Consumer Protection (Electronic Trade Transaction) Regulations 2024 require it'],
              ['Agreements, messages and sourcing records', 'As long as needed as a record for the parties and for possible disputes'],
              ['Verification documents and decisions', 'As long as needed to support the verification and answer questions about it'],
              ['Expressions of interest', 'As long as needed to answer and follow up your interest, or until you ask us to delete it'],
              ['Security and audit records', 'As long as needed to protect the Platform and investigate incidents'],
            ],
          },
        },
        { p: 'Closing an account does not remove information that another party needs as a record of its own dealings with you, or that the law requires us to keep. We will tell you what we can and cannot delete.' },
      ],
    },
    {
      id: 'rights',
      title: 'Your rights and account closure',
      blocks: [
        { p: 'Subject to the conditions in the Act, you may:' },
        {
          ul: [
            'request access to your personal information;',
            'ask us to correct information that is inaccurate, incomplete or out of date;',
            'withdraw consent or ask us to limit processing, including direct marketing;',
            'ask us to transfer your information to another organisation where technically feasible;',
            'ask us to close your account and delete information we no longer need.',
          ],
        },
        { p: 'Signed-in users can submit a request under "Your data requests" in My account. Otherwise, email {contact}. We will confirm your identity and respond to access and correction requests within the period the Act requires, which is generally 21 days. If we cannot comply with a request, we will explain why.' },
        { p: 'Marketing is optional, is never pre-selected and can be withdrawn at any time in My account. Essential account and security messages are still sent while your account is open.' },
      ],
    },
    {
      id: 'security',
      title: 'Security',
      blocks: [
        { p: 'We apply measures that include encrypted connections, password requirements, limits on repeated sign-in attempts, additional authentication for administrators, role-based access that separates each organisation\'s records, private storage for verification documents and audit records.' },
        { p: 'No system is completely secure. If a personal data breach occurs, we will notify the Personal Data Protection Commissioner and affected individuals where the law requires.' },
      ],
    },
    {
      id: 'children',
      title: 'Children',
      blocks: [
        { p: 'INOK is a business platform for people aged 18 and over. If you believe a child has provided personal information to us, contact {contact} and we will take appropriate steps to remove it.' },
      ],
    },
    {
      id: 'complaints',
      title: 'Complaints and changes to this notice',
      blocks: [
        { p: 'Send privacy complaints to {contact} or use "Your data requests" in My account. If you are not satisfied with our response, you may complain to the Personal Data Protection Commissioner of Malaysia.' },
        { p: 'We may update this notice. We will publish the revised version with its revision date, notify account holders of material changes and seek consent where required.' },
      ],
    },
  ],
};
