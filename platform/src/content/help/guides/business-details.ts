import type { GuideDef } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: GuideDef['text']['en'] = {
  "title": "Business details",
  "summary": "Review how complete your business information is. Some people call this the Business Readiness Passport; in INOK it is the Business details page, not a separate feature.",
  "steps": [
    "Open Business details in the side menu.",
    "Read the completion score and the list of what is missing.",
    "Follow the links to fill the gaps.",
    "Private details such as your address are not shown on your public page."
  ],
  "outcome": "The score rises as you fill in more.",
  "faq": [
    {
      "q": "Is there a separate passport?",
      "a": "No. Business details is the page."
    }
  ]
};

export const guide: GuideDef = {
  slug: "business-details", category: "business", order: 5, tour: false, goTo: "/orgs/{org}/business/360", related: ["business-profile","government-assistance"],
  shots: [
    { id: 'business-details', alt: 'The Business details page with the completion score.', caption: '1. The Business details page lists what is missing.' },
  ],
  text: { en, ms: en, ta: en },
};
