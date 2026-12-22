import type { GuideDef } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: GuideDef['text']['en'] = {
  "title": "International sourcing",
  "summary": "Find products from India through INOK partners.",
  "steps": [
    "Open Work, then Wholesale sourcing or Products from India.",
    "Browse the catalogue, or start a wholesale request.",
    "Request a price for a product you like, and save or compare products.",
    "Partners: set up your partner profile (an authenticator app is required), wait for approval, then add suppliers and products."
  ],
  "outcome": "Your request appears in the list.",
  "faq": [
    {
      "q": "Who can be a partner?",
      "a": "Partner organisations approved by INOK staff."
    }
  ]
};

export const guide: GuideDef = {
  slug: "international-sourcing", category: "growth", order: 1, tour: false, goTo: "/sourcing", related: ["buying-selling"],
  text: { en, ms: en, ta: en },
};
