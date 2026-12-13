import type { LegalDocument } from '@/lib/legal';

export const marketplacePolicy: LegalDocument = {
  title: 'Buyer, Seller and Supplier Policy',
  intro:
    'This policy sets out the standards INOK expects of Buyers, Sellers and Suppliers, and the role INOK performs. It forms part of the Terms of Service.',
  sections: [
    {
      id: 'role',
      title: 'The role of INOK',
      blocks: [
        { p: 'INOK is a platform for business discovery, communication, sourcing and commercial agreements. Contracts for goods and services are made directly between the Buyer and the Seller or Supplier. INOK does not currently hold customer funds, operate escrow or guarantee any transaction.' },
      ],
    },
    {
      id: 'sellers',
      title: 'Seller obligations',
      blocks: [
        {
          ul: [
            'Give accurate business information, including your registered business name and registration details where you are registered.',
            'Keep contact details current and reply to enquiries within a reasonable time.',
            'Offer only genuine goods and services that you are entitled to sell, and hold the licences and certifications they require.',
            'Show the full price, including delivery, taxes and other charges, when you quote.',
            'State dates, deposit expectations and cancellation conditions honestly. To change accepted terms, agree a new quotation.',
            'Tell the Buyer promptly if you cannot meet a commitment.',
          ],
        },
      ],
    },
    {
      id: 'buyers',
      title: 'Buyer obligations',
      blocks: [
        {
          ul: [
            'Send genuine and accurate enquiries and requests, and communicate respectfully.',
            'Accept a quotation only when you intend to proceed, after reading its terms.',
            'Pay as agreed with the Seller or Supplier.',
            'Report problems honestly, with an accurate reason and description.',
            'Do not use business contact details for unrelated marketing.',
          ],
        },
      ],
    },
    {
      id: 'suppliers',
      title: 'Supplier and partner obligations',
      blocks: [
        { p: 'In addition to the Seller obligations, international Suppliers and partners must state clearly:' },
        {
          ul: [
            'price, currency, validity, minimum order quantity and lead time;',
            'shipping method, delivery responsibility and when risk passes;',
            'freight, insurance, duties, taxes, sample costs and bank charges;',
            'accepted payment methods; and',
            'the import, export, product safety and labelling requirements that apply.',
          ],
        },
      ],
    },
    {
      id: 'disclosure',
      title: 'Information required for online trade',
      blocks: [
        { p: 'Sellers to whom the Consumer Protection (Electronic Trade Transaction) Regulations 2024 apply must disclose the required information, including in the national language. It includes:' },
        {
          ul: [
            'the supplier or company name, website address, email address and telephone number;',
            'the address where the trade or advertising is conducted;',
            'the main features of the goods or services;',
            'the full price, including delivery, taxes and other costs;',
            'the payment methods, terms of sale and estimated delivery time; and',
            'any applicable health or safety declaration.',
          ],
        },
      ],
    },
    {
      id: 'operator',
      title: 'What INOK does',
      blocks: [
        {
          ul: [
            'Reviews listings, products and supplier records before publication.',
            'Provides ways to report content and to make complaints.',
            'Moderates reports and reviews, and may hide or remove content or restrict accounts.',
            'Keeps marketplace records as the law requires.',
            'Records agreements and makes a reported issue visible to the parties and authorised staff.',
          ],
        },
        { p: 'INOK cannot compel a Seller or Supplier to refund, deliver or perform, and does not decide disputes between users.' },
      ],
    },
    {
      id: 'enforcement',
      title: 'Enforcement',
      blocks: [
        { p: 'A breach may lead to a warning, a request for correction, removal of content, withdrawal of verification, suspension or closure of an account, or a report to the authorities. Fraud, counterfeit or illegal goods and false identity may lead to immediate suspension. Questions may be sent to {contact}.' },
      ],
    },
  ],
};
