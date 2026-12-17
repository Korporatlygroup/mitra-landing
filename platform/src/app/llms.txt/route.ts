const body = `# INOK

INOK is a Malaysian business platform that helps businesses discover verified suppliers, public business profiles, government assistance, financing and reviewed business opportunities.

## Public sections
- https://app.inok.my/en/directory — Malaysian business directory and suppliers
- https://app.inok.my/en/news — business news and official announcements
- https://app.inok.my/en/business-help — government assistance (account access may be required)
- https://app.inok.my/en/business-help/opportunities — reviewed events, tenders and resources (account access may be required)

INOK is independent and is not a government agency. Official providers decide eligibility, availability and applications.
`;

export function GET() {
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
