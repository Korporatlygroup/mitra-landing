import type { GuideDef } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: GuideDef['text']['en'] = {
  "title": "Buying and selling",
  "summary": "Everything about a deal is in one place.",
  "steps": [
    "Buyers: find a business and send a message, or choose Post a request and describe what you need (up to 5 open requests and 10 a day).",
    "Sellers: open Buyer requests to see requests that match your business and reply.",
    "Keep every conversation under Work, then Messages.",
    "Agreed work appears under My orders, where you can report an issue."
  ],
  "outcome": "Your conversations and orders are listed under Deals.",
  "faq": [
    {
      "q": "Do sellers see every request?",
      "a": "No. Only requests that match your published business."
    }
  ]
};

export const guide: GuideDef = {
  slug: "buying-selling", category: "trade", order: 3, tour: true, goTo: "/deals", related: ["messages-quotations","business-directory"],
  shots: [
    { id: 'requests', alt: 'The My requests page.', caption: '1. Your requests, and the button to post a new one.' },
  ],
  text: { en, ms: en, ta: en },
};
