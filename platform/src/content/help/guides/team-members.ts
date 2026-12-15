import type { Guide } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: Guide['text']['en'] = {
  "title": "Team and member management",
  "summary": "Invite people and give them a role.",
  "steps": [
    "Open Team & members in the side menu.",
    "Select Invite member and enter their e-mail and choose a role: owner, manager, staff or viewer.",
    "They open the invitation, sign in or sign up, and accept.",
    "Change a role or remove a member from the same page; members can leave.",
    "Use the organisation switcher if you belong to several."
  ],
  "outcome": "The person appears in the member list.",
  "faq": [
    {
      "q": "What can a viewer do?",
      "a": "Look only; they cannot edit."
    }
  ]
};

export const guide: Guide = {
  slug: "team-members", category: "business", order: 6, tour: true, goTo: "/orgs/{org}/members", related: ["account-settings"],
  shots: [
    { id: 'members', alt: 'The Team and members page.', caption: '1. The member list and the invite button.' },
  ],
  text: { en, ms: en, ta: en },
};
