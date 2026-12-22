import type { GuideDef } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: GuideDef['text']['en'] = {
  "title": "Messages and quotations",
  "summary": "Talk to a business and compare prices.",
  "steps": [
    "Open Messages and choose a conversation.",
    "To ask a price, use Ask for a quote on the business page.",
    "Sellers prepare and send a quotation from the request.",
    "Buyers read the quotation and can use Accept quotation, Decline or Request changes.",
    "Quotations are listed under Quotations."
  ],
  "outcome": "The quotation shows its status in the list.",
  "faq": [
    {
      "q": "Where are my quotations?",
      "a": "Messages, then Quotations."
    }
  ]
};

export const guide: GuideDef = {
  slug: "messages-quotations", category: "trade", order: 4, tour: false, goTo: "/enquiries", related: ["buying-selling"],
  shots: [
    { id: 'messages', alt: 'The Messages page with the conversation list.', caption: '1. Your conversations are listed here.' },
  ],
  text: { en, ms: en, ta: en },
};
