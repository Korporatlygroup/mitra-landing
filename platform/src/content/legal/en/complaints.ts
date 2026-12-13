import type { LegalDocument } from '@/lib/legal';

export const complaints: LegalDocument = {
  title: 'Complaints and Community Standards',
  intro:
    'These standards apply to everyone who uses INOK. This page also explains how to report a problem and what may happen next.',
  sections: [
    {
      id: 'standards',
      title: 'Community standards',
      blocks: [
        { p: 'The following are not permitted on INOK:' },
        {
          table: {
            head: ['Conduct', 'Examples'],
            rows: [
              ['Fraud and false identity', 'Fictitious businesses, impersonation, requests for security codes'],
              ['Misrepresentation', 'False qualifications, certifications or endorsements'],
              ['Misleading listings', 'Inaccurate descriptions, prices or images, fabricated reviews'],
              ['Abusive communication', 'Threats, harassment or hate speech'],
              ['Spam and data harvesting', 'Unsolicited bulk messages, collecting contact details without authority'],
              ['Intellectual property violations', 'Counterfeit goods, unauthorised use of names, marks or images'],
              ['Commercial misconduct', 'Abusing quotations or agreements, deliberately failing to honour commitments'],
              ['Illegal or unsafe offers', 'Prohibited, stolen or unlicensed goods and services'],
            ],
          },
        },
      ],
    },
    {
      id: 'report',
      title: 'How to report a problem',
      blocks: [
        {
          table: {
            head: ['Matter', 'How to report it'],
            rows: [
              ['A listing, product, review or request', 'Sign in and use the report option on that page'],
              ['A problem with an agreement', 'Open the agreement and choose "Report an issue" while work is in progress or awaiting confirmation'],
              ['A privacy complaint or data request', 'My account, "Your data requests", or email {contact}'],
              ['Fraud, disputes, intellectual property or anything else', 'Email {contact} with the page address, the names involved and what happened'],
            ],
          },
        },
        { p: 'Keep relevant messages and records. Do not send identity-card images or bank details.' },
      ],
    },
    {
      id: 'review',
      title: 'Review and moderation',
      blocks: [
        { p: 'We review reports against the information available on the Platform and may ask those involved for more. While we review a matter, or afterwards, we may hide or remove content, ask for a correction, withdraw verification, or restrict, suspend or close an account.' },
        { p: 'We will tell you the outcome where appropriate. We may not be able to share details of action taken against another user.' },
      ],
    },
    {
      id: 'appeals',
      title: 'Appeals',
      blocks: [
        { p: 'If your content or account has been restricted, you may ask for the decision to be reviewed by writing to {contact} with your reasons and any supporting evidence.' },
      ],
    },
    {
      id: 'disputes',
      title: 'Disputes and escalation',
      blocks: [
        { p: 'INOK does not hold payments between users, cannot order a refund or performance and does not decide commercial disputes. For a payment or delivery dispute, first write to the other party. Depending on the matter, you may also approach the Ministry of Domestic Trade and Cost of Living (KPDN), the Tribunal for Consumer Claims, your bank or the police.' },
        { p: 'We may report suspected fraud, threats, illegal goods or security incidents to the appropriate authorities and respond to their lawful requests.' },
      ],
    },
  ],
};
