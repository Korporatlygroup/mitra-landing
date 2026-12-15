import type { Guide } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: Guide['text']['en'] = {
  "title": "Products and services",
  "summary": "List what you sell so buyers can see it on your page.",
  "steps": [
    "Open Products in the side menu and choose to add a product or service.",
    "Fill in the form and save it as a draft, or send it for review.",
    "INOK staff review it. If changes are requested, edit and send again.",
    "Live products appear on your public page. Archive items you no longer offer."
  ],
  "outcome": "The product shows as live under Products.",
  "faq": [
    {
      "q": "Is the halal status checked?",
      "a": "No. Halal information is declared by the business and INOK does not check it."
    }
  ]
};

export const guide: Guide = {
  slug: "products-services", category: "business", order: 4, tour: true, goTo: "/orgs/{org}/business/products", related: ["business-profile","business-directory"],
  text: { en, ms: en, ta: en },
};
