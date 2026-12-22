import type { GuideDef } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: GuideDef['text']['en'] = {
  "title": "Country and halal filters",
  "summary": "Narrow the directory by place and halal status.",
  "steps": [
    "Open the directory and use the filters beside or above the results.",
    "Choose a country, then a state if it applies.",
    "Choose a halal option where it applies to the type of business.",
    "Use the reviewed filter to show only businesses with a reviewed check.",
    "Clear the filters to see everything again."
  ],
  "outcome": "The count and the cards change to match the filters.",
  "faq": [
    {
      "q": "Does INOK check halal status?",
      "a": "No. It is declared by each business and shown as self-declared."
    }
  ]
};

export const guide: GuideDef = {
  slug: "country-halal-filters", category: "trade", order: 2, tour: false, goTo: "/directory", related: ["business-directory"],
  shots: [
    { id: 'directory', alt: 'The directory page with its filters.', caption: '1. Search box. 2. Filters for place and halal status.' },
  ],
  text: { en, ms: en, ta: en },
};
