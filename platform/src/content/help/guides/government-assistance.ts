import type { GuideDef } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: GuideDef['text']['en'] = {
  "title": "Government assistance",
  "summary": "Find programmes that may fit your business.",
  "steps": [
    "Open Government assistance in the menu (Business support).",
    "Answer the matching questions about your business.",
    "Read each match. A match is a suggestion, not an approval or an eligibility decision.",
    "Save programmes you want to follow and read their official pages."
  ],
  "outcome": "You see matched programmes and your saved list.",
  "faq": [
    {
      "q": "Does INOK approve applications?",
      "a": "No. INOK only helps you find programmes; apply with the programme owner."
    }
  ]
};

export const guide: GuideDef = {
  slug: "government-assistance", category: "growth", order: 2, tour: false, goTo: "/business-help", related: ["business-details"],
  text: { en, ms: en, ta: en },
};
