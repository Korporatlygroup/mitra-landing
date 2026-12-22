import type { GuideDef } from '../types';

// Malay and Tamil reuse the English text until the machine drafts are written and reviewed.
const en: GuideDef['text']['en'] = {
  "title": "Document upload and business verification",
  "summary": "Optional checks that add a reviewed badge to your page. They never block publishing.",
  "steps": [
    "Open Verification in the side menu (members with permission only).",
    "Choose the item to check and the type of document. Accepted files: PDF, JPG or PNG, up to 10 MB each.",
    "Select Upload. Each file gets an automatic security scan.",
    "If a PDF is restricted or password-protected it is refused: open it, choose Print, then Save as PDF, and upload that copy.",
    "You can send the item for review while a scan is still pending. Staff cannot approve it until every document has a clean scan.",
    "Watch the status on the Verification page. If INOK asks for more information, add it and send again."
  ],
  "outcome": "Documents show \"Scanned, safe to use\" and the item moves to under review, then approved or needs more information.",
  "faq": [
    {
      "q": "I get a message that virus checking is not set up.",
      "a": "Files cannot be uploaded and checked until virus checking is switched on, and an item cannot be approved until its documents are checked. Your public page can still be published without verification."
    },
    {
      "q": "Is this required to appear in the directory?",
      "a": "No. Only your public page review is required."
    }
  ]
};

export const guide: GuideDef = {
  slug: "verification", category: "business", order: 2, tour: false, goTo: "/orgs/{org}/business/verification", related: ["approval","troubleshooting"],
  shots: [
    { id: 'verification', alt: 'The Verification page with the document upload field.', caption: '1. The page title. 2. Choose a PDF, JPG or PNG file up to 10 MB to upload.' },
  ],
  text: { en, ms: en, ta: en },
};
