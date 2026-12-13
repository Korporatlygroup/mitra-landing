import type { LegalDocument } from '@/lib/legal';

export const governmentDisclaimer: LegalDocument = {
  title: 'Government Assistance Notice',
  intro:
    'INOK helps businesses discover government assistance programmes and related opportunities. This notice explains what our guidance does and does not do.',
  sections: [
    {
      id: 'independent',
      title: 'INOK is independent',
      blocks: [
        { p: 'INOK is not a government agency. It is not affiliated with, endorsed by or acting for any ministry, agency or programme provider unless this is expressly stated with that organisation\'s authorisation. Agency and programme names are used only to identify them.' },
      ],
    },
    {
      id: 'sources',
      title: 'Sources and accuracy',
      blocks: [
        { p: 'Programme information is drawn from official sources, which are linked from each programme page, and is reviewed before publication. Each page shows when the information was last verified.' },
        { p: 'Eligibility rules, amounts, documents and dates can change without notice. Confirm current requirements and availability with the official source before relying on them. Where we cannot confirm that a programme is open, we do not show it as open.' },
      ],
    },
    {
      id: 'recommendations',
      title: 'Personalised recommendations',
      blocks: [
        { p: 'Recommendations may be personalised using your business profile and the answers you give, compared with published programme criteria. A match or ranking is preliminary guidance. It is not a decision on eligibility and does not guarantee approval or funding. The absence of a match is not a refusal.' },
      ],
    },
    {
      id: 'applications',
      title: 'Applications and fees',
      blocks: [
        { p: 'Applications are subject to the provider\'s official requirements and must be made through its official channel. The programme provider makes the final decision. INOK does not approve grants or financing and does not act for you before an agency.' },
        { p: 'INOK does not charge government application fees and will never offer to secure an approval for payment. Be cautious of anyone who does.' },
      ],
    },
    {
      id: 'corrections',
      title: 'Corrections',
      blocks: [
        { p: 'If you find information that is incorrect or out of date, send the programme name and the official source to {contact}. Your saved programmes, notes and application tracking are not public.' },
      ],
    },
  ],
};
