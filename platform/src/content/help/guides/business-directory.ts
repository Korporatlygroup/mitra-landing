import type { GuideDef } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: GuideDef['text']['en'] = {
  "title": "Business directory",
  "summary": "Search businesses that INOK has approved.",
  "steps": [
    "Open Buy on INOK in the side menu (Buy on a phone, Find a business when signed out).",
    "Type what you need, for example uniforms or catering.",
    "Choose a type of business or a state if you want to narrow the list.",
    "Open a business to read its page, send a message or ask for a quote.",
    "If nothing matches, choose Post a request instead."
  ],
  "outcome": "You see a count of businesses found and a card for each.",
  "faq": [
    {
      "q": "Why is a business missing?",
      "a": "Only approved, published businesses appear."
    }
  ]
};

export const guide: GuideDef = {
  slug: "business-directory", category: "trade", order: 1, tour: true, goTo: "/directory", related: ["country-halal-filters","buying-selling"],
  shots: [
    { id: 'directory', alt: 'The business directory search page with search box and filters.', caption: '1. Type what you need. 2. Narrow by type of business or state.' },
  ],
  text: { en, ms: en, ta: en },
};
