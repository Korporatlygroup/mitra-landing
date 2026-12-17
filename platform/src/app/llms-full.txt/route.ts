const body = `# INOK public content guide

INOK helps Malaysian businesses discover suppliers, government assistance, financing, training and business opportunities. Public listings are reviewed platform content; the official provider remains authoritative.

## Directory
The public directory at https://app.inok.my/en/directory supports discovery of Malaysian businesses by category, state and service. Business profiles may include public services, location, products and contact options that the business chose to display.

## Government assistance
Government assistance records may include grants, financing, training, digitalisation and tax or investment incentives. A listing being visible does not mean applications are open or that a business is eligible. Users should check the official provider and the record's availability label.

## Opportunities and news
INOK publishes reviewed business events, tenders, resources and news where the relevant public projection is available. Tenders must be submitted through the official procurement provider; INOK does not receive bids.

## Trust and privacy
INOK does not expose private messages, dashboards, saved items, personalised recommendations or confidential documents to public crawlers. INOK is independent and does not promise government approval.
`;

export function GET() {
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
