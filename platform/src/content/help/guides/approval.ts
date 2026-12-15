import type { Guide } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: Guide['text']['en'] = {
  "title": "Business approval",
  "summary": "INOK staff review your public page before it appears in the directory.",
  "steps": [
    "Complete your public page and select Send for review.",
    "Wait for the review. You are notified, and you can keep working meanwhile.",
    "If changes are requested, read the note, edit the page and send it again.",
    "When approved, the page is published and appears in the directory and search.",
    "Later you can edit a published page, pause or unpublish it, and republish, under Listing."
  ],
  "outcome": "The status reads approved and published, and the business is found in the directory.",
  "faq": [
    {
      "q": "What do the statuses mean?",
      "a": "Editing, sent for review, approved, changes requested or not accepted. Only approved and published pages are public."
    }
  ]
};

export const guide: Guide = {
  slug: "approval", category: "business", order: 3, tour: false, goTo: "/orgs/{org}/business/listings", related: ["business-profile","verification","troubleshooting"],
  text: { en, ms: en, ta: en },
};
