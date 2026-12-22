import type { GuideDef } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: GuideDef['text']['en'] = {
  "title": "Business approval",
  "summary": "INOK staff review your public page before it appears in the directory.",
  "steps": [
    "Complete your public page and select Send for review.",
    "Wait for the review. You are notified. While the page is in review you cannot change it; select Withdraw from review if you need to edit. You can keep working on other parts of INOK meanwhile.",
    "If changes are requested, read the note, edit the page and send it again.",
    "When approved, the page is published and appears in the directory and search.",
    "Later you can edit a published page, pause or unpublish it, and republish, under Manage listings."
  ],
  "outcome": "The status reads approved and published, and the business is found in the directory.",
  "faq": [
    {
      "q": "What do the statuses mean?",
      "a": "Draft, In review, Approved, Changes requested or Not accepted. Only approved and published pages are public."
    }
  ]
};

export const guide: GuideDef = {
  slug: "approval", category: "business", order: 3, tour: false, goTo: "/orgs/{org}/business/listings", related: ["business-profile","verification","troubleshooting"],
  text: { en, ms: en, ta: en },
};
