import type { LegalDocument } from '@/lib/legal';

export const terms: LegalDocument = {
  title: 'Terms of Service',
  intro:
    'These Terms of Service govern your access to and use of INOK, a digital business platform on which businesses, buyers and suppliers discover one another, manage enquiries and record commercial agreements.',
  sections: [
    {
      id: 'scope',
      title: 'Introduction and scope',
      blocks: [
        { p: 'In these Terms, "INOK", "we" and "us" mean the operator of the INOK website and application (the "Platform"). "You" means anyone who uses the Platform. A "Buyer" looks for goods or services. A "Seller" is a business that lists itself, its products or its services. A "Supplier" offers goods or services through the sourcing tools, including from outside Malaysia. "Content" means anything a user submits.' },
        { p: 'The Platform provides a public business directory and product catalogue, enquiry and messaging tools, quotations and agreement records, supplier sourcing, business verification, business insights and guidance on government assistance programmes.' },
        { p: 'INOK is not a party to contracts between users. We do not sell, deliver or inspect goods or services, and we do not supply financing.' },
      ],
    },
    {
      id: 'acceptance',
      title: 'Acceptance and eligibility',
      blocks: [
        { p: 'By using the Platform, you agree to these Terms and to the policies that apply to the services you use, including the Privacy Notice, the Buyer, Seller and Supplier Policy, the Cookie Policy, the Government Assistance Notice and the Complaints and Community Standards.' },
        { p: 'To hold an account you must be at least 18 years old and able to enter into a binding contract. If you act for a business or other organisation, you confirm that you are authorised to bind it.' },
      ],
    },
    {
      id: 'accounts',
      title: 'Account registration and security',
      blocks: [
        { p: 'You must give accurate and current information and keep it up to date. We may refuse or close an account that is inaccurate, duplicated or misused.' },
        { p: 'Keep your password confidential and use the additional authentication step where offered. You are responsible for activity under your account unless it results from our failure to take reasonable care. Tell us promptly at {contact} if you suspect unauthorised use.' },
      ],
    },
    {
      id: 'profiles',
      title: 'Business profiles and verification',
      blocks: [
        { p: 'A business listing is published after review and remains the Seller\'s responsibility. The Seller chooses whether to show a telephone number or email address publicly. We may decline, hide or remove a listing that breaks these Terms or the law.' },
        { p: 'Verification is a review of information and documents submitted by a business. A verified label means that the evidence was found consistent on the date of review. It does not guarantee quality, solvency, licensing, products or conduct, it is not an endorsement, and it may be withdrawn.' },
      ],
    },
    {
      id: 'buyers',
      title: 'Buyer responsibilities',
      blocks: [
        {
          ul: [
            'Send genuine and accurate enquiries and requests.',
            'Read the price, scope, dates, deposit expectation and cancellation conditions before accepting a quotation.',
            'Pay what you have agreed, by the method you have agreed with the Seller or Supplier.',
            'Use contact details received through the Platform only for the purpose for which they were given.',
          ],
        },
      ],
    },
    {
      id: 'sellers',
      title: 'Seller and supplier responsibilities',
      blocks: [
        {
          ul: [
            'Keep business details, descriptions, images and prices truthful and current.',
            'Hold the licences, registrations and approvals that your goods or services require.',
            'Claim no certification, standard or endorsement that you do not hold.',
            'Show the information the law requires, in the national language where required.',
            'Answer honestly and fulfil what you commit to.',
          ],
        },
        { p: 'Suppliers must also state quotation terms and all additional charges clearly, and remain responsible for the shipping, customs, import or export documentation, product standards and payment arrangements they agree with the Buyer.' },
      ],
    },
    {
      id: 'agreements',
      title: 'Enquiries, quotations and agreements',
      blocks: [
        { p: 'An enquiry or request invites a reply. It is not an order, and neither side is obliged to proceed.' },
        { p: 'A quotation states what a Seller offers and how long the offer is valid. Where work or goods are tied to a date, it also states the service or delivery date, any finish-by date, the deposit expectation and the cancellation conditions. A Buyer may request changes, and only the latest version of a quotation can be accepted. Earlier versions remain on record.' },
        { p: 'Accepting a quotation creates an agreement record containing the accepted terms. Those booking terms cannot be edited on the Platform. A change requires a new quotation and, where appropriate, cancellation of the existing agreement.' },
        { p: 'The Seller records when work starts and when it is delivered, and the Buyer confirms completion. Either side may cancel before work starts. A Buyer may report an issue while work is in progress or awaiting confirmation. Authorised INOK staff can see the report, but INOK does not decide the dispute between the parties.' },
        { p: 'Supplier sourcing tools record requests, quotes, counter-offers, samples and a preferred choice. Recording a preference does not by itself oblige INOK to do anything.' },
        { p: 'An agreement record is not a receipt, invoice, proof of payment or proof of delivery, and it is not a guarantee by INOK.' },
      ],
    },
    {
      id: 'payments',
      title: 'Payments and escrow services',
      blocks: [
        { p: 'INOK does not currently process payments, hold customer funds or operate an escrow service. Buyers and Sellers arrange payment directly between themselves and remain responsible for their commercial commitments.' },
        { p: 'A deposit expectation or cancellation condition in a quotation is a term agreed between the parties. INOK does not collect, hold, return or confirm any deposit or fee.' },
        { p: 'If payment protection is offered through an independent escrow provider in future, that provider will manage escrow transactions under its own terms, fees and dispute procedures, which will be shown to you before you use the service.' },
      ],
    },
    {
      id: 'delivery',
      title: 'Delivery, fulfilment and returns',
      blocks: [
        { p: 'Delivery, installation, returns, refunds, warranties and after-sales service are the responsibility of the Seller or Supplier under its agreement with the Buyer and applicable law. INOK does not ship, store or inspect goods.' },
      ],
    },
    {
      id: 'assistance',
      title: 'Government assistance and business opportunities',
      blocks: [
        { p: 'INOK helps you find programmes and opportunities that may be relevant to your business. It is not a government agency. Programme providers alone decide eligibility and approval. The Government Assistance Notice applies.' },
        { p: 'We do not promise leads, sales, orders, financing, grants, approvals or any other business result.' },
      ],
    },
    {
      id: 'acceptable-use',
      title: 'Acceptable use and prohibited activities',
      blocks: [
        { p: 'You must not:' },
        {
          ul: [
            'offer goods or services that are illegal, counterfeit, stolen or unsafe, or that require a licence you do not hold;',
            'publish misleading or fraudulent offers, false reviews or fictitious businesses;',
            'impersonate any person or organisation, or claim an endorsement that does not exist;',
            'harass, abuse or threaten others, or send unsolicited bulk messages;',
            'collect other users\' information without authority;',
            'introduce malicious software, scrape the Platform, or probe, bypass or overload its security.',
          ],
        },
      ],
    },
    {
      id: 'content',
      title: 'Intellectual property and user content',
      blocks: [
        { p: 'You keep ownership of your Content. You grant INOK a non-exclusive, royalty-free licence to host, copy, display and process it as necessary to operate the Platform, to share it with the users you choose and to show published listings publicly. You confirm that you have the right to submit it. We may remove Content that breaks these Terms or the law.' },
        { p: 'The Platform, its design, the INOK name and logo and our own materials belong to INOK or its licensors and may not be copied or reused without permission. Names and marks of government agencies and other organisations belong to their owners.' },
      ],
    },
    {
      id: 'privacy',
      title: 'Privacy and data protection',
      blocks: [
        { p: 'Our Privacy Notice explains how we handle personal information. When you receive another person\'s information through the Platform, you must handle it lawfully, protect it and use it only for the purpose for which it was provided.' },
      ],
    },
    {
      id: 'liability',
      title: 'Liability, disputes, suspension and termination',
      blocks: [
        { p: 'Listings, quotations and other Content are supplied by users. We do not warrant that they are accurate, lawful or suitable, and we do not promise that the Platform will be uninterrupted or free of errors. External websites linked from the Platform are outside our control.' },
        { p: 'To the extent permitted by law, INOK is not liable for the acts or omissions of users, or for loss arising from a transaction between them. Nothing in these Terms excludes or limits any right or liability that cannot lawfully be excluded or limited, including rights under the Consumer Protection Act 1999.' },
        { p: 'Disputes between users are matters for those users. If you have a dispute with INOK, please write to us first so that we can try to resolve it. This does not affect your right to approach a tribunal, court or regulator.' },
        { p: 'We may restrict, suspend or close an account, remove Content or withdraw verification if you break these Terms or the law, if the law requires it, or to protect users. Where reasonable, we will give our reasons and an opportunity to respond. You may ask us to close your account at any time.' },
      ],
    },
    {
      id: 'law',
      title: 'Governing law, amendments and contact',
      blocks: [
        { p: 'These Terms are governed by the laws of Malaysia, and the courts of Malaysia have jurisdiction, subject to any mandatory rule of law.' },
        { p: 'We may amend these Terms. We will publish the revised version with its revision date, notify account holders of material changes and seek renewed acceptance where required.' },
        { p: 'Questions about these Terms may be sent to {contact}.' },
      ],
    },
  ],
};
