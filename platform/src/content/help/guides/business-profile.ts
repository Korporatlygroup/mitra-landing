import type { GuideDef } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: GuideDef['text']['en'] = {
  "title": "Business profile",
  "summary": "Set up the page customers see in the directory.",
  "steps": [
    "Open Business profile in the side menu. New businesses start with the quick start: three short steps.",
    "Step 1: business name, type of business, halal declaration where it applies, and whether you are registered.",
    "Step 2: country and state or region.",
    "Step 3: a headline (10 to 120 characters), a description (30 to 2000 characters), at least one service and, if you like, a WhatsApp number. Sending this step sends your public page for review.",
    "To add more later (authorised person, private address, contacts, links, portfolio), reopen Business profile or the full details."
  ],
  "outcome": "Your public page is saved and shows as sent for review.",
  "faq": [
    {
      "q": "What must be filled in to send for review?",
      "a": "State or region, a headline, a description and at least one service. A registration number, documents and products are optional."
    }
  ]
};

export const guide: GuideDef = {
  slug: "business-profile", category: "business", order: 1, tour: true, goTo: "/orgs/{org}/business/listing", related: ["verification","approval","business-details"],
  text: { en, ms: en, ta: en },
};
