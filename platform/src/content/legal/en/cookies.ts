import type { LegalDocument } from '@/lib/legal';

export const cookies: LegalDocument = {
  title: 'Cookie Policy',
  intro:
    'This policy explains the cookies and browser storage used on the INOK website (inok.my) and application (app.inok.my). We use them to sign you in and remember your choices. We do not use advertising or analytics cookies.',
  sections: [
    {
      id: 'cookies',
      title: 'Cookies we use',
      blocks: [
        { p: 'A cookie is a small file that a website saves in your browser. The public website at inok.my does not set cookies. The application sets the following cookies.' },
        {
          table: {
            head: ['Name', 'Purpose', 'Category', 'Duration', 'Provider'],
            rows: [
              ['sb-…-auth-token (may be split into numbered parts)', 'Keeps you signed in', 'Essential', 'Up to 400 days, or until you sign out', 'INOK, using Supabase authentication'],
              ['sb-…-auth-token-code-verifier', 'Protects email confirmation and password recovery', 'Essential', 'Until the step is completed', 'INOK, using Supabase authentication'],
              ['NEXT_LOCALE', 'Remembers your language', 'Functional', 'Until you close your browser', 'INOK'],
              ['inok_org', 'Remembers the organisation you last opened', 'Functional', '90 days', 'INOK'],
              ['inok_sb', 'Remembers whether the side menu is collapsed', 'Functional', 'One year', 'INOK'],
            ],
          },
        },
      ],
    },
    {
      id: 'storage',
      title: 'Browser storage',
      blocks: [
        { p: 'Some display choices are saved in your browser\'s storage. They stay on your device.' },
        {
          table: {
            head: ['Name', 'Purpose', 'Category', 'Duration', 'Provider'],
            rows: [
              ['inok.board.view', 'Remembers how you view your leads', 'Functional', 'Until you clear it', 'INOK'],
              ['inok.deals.details', 'Remembers whether the details panel is open', 'Functional', 'Until you clear it', 'INOK'],
              ['inok-checklist-…', 'Remembers the items you ticked in an article checklist', 'Functional', 'Until you clear it', 'INOK'],
              ['mitra.catalogue.compare.v1', 'Holds the products you are comparing', 'Functional', 'Until you close the tab', 'INOK'],
            ],
          },
        },
      ],
    },
    {
      id: 'third-parties',
      title: 'Third parties',
      blocks: [
        { p: 'There are no advertising networks, marketing pixels or third-party analytics scripts on INOK. Cloudflare delivers our pages and processes technical request information to do so.' },
        { p: 'Videos in business insights are loaded from YouTube\'s privacy-enhanced service only when you choose to play them. YouTube may then store information in your browser under its own policy. Share buttons are ordinary links and send nothing until you select them.' },
      ],
    },
    {
      id: 'choices',
      title: 'Your choices',
      blocks: [
        { p: 'You can delete or block cookies and storage in your browser settings. If you block essential cookies, you will not be able to stay signed in. Because we use no advertising or optional tracking technologies, we do not show a consent banner. If that changes, we will update this policy and ask for your choice where required.' },
      ],
    },
    {
      id: 'contact',
      title: 'Questions',
      blocks: [{ p: 'Questions about this policy may be sent to {contact}.' }],
    },
  ],
};
