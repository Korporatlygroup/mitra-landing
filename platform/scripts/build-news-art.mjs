// Builds the original editorial illustrations used when an article has no picture of its own.
// Output: public/news-art/<category>.svg (16:9, 1600x900). Run: node scripts/build-news-art.mjs
// These are original geometric drawings made for INOK; they depict no real person, place or event.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'news-art');
mkdirSync(out, { recursive: true });

const P = { maroon: '#981B40', deep: '#5E0F27', gold: '#F5A623', cream: '#FFF6E6', ink: '#2A1A20', blue: '#2F4FA8', sky: '#BFD0F5', white: '#FFFFFF' };

// Each theme: [background from, background to, accent]
const theme = {
  grants: [P.deep, P.maroon, P.gold], financing: ['#7A4A06', '#C77F0E', P.cream], equipment: ['#1E1A1C', '#43303A', P.gold],
  training: ['#17306E', P.blue, P.gold], trade_fairs: [P.deep, '#B8264F', P.gold], ai_digital: ['#14275E', '#3156C0', P.gold],
  news: ['#1E1A1C', '#3A2A31', P.gold], policy: ['#2B2530', '#52394A', P.gold], export: ['#17306E', '#2F6AA8', P.gold],
  sourcing: ['#17306E', '#3156C0', P.gold], guides: [P.deep, P.maroon, P.gold], stories: [P.deep, '#B8264F', P.gold],
  deadlines: ['#7A4A06', '#C77F0E', P.cream], community: [P.deep, P.maroon, P.gold],
};

const rect = (x, y, w, h, fill, r = 0, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extra}/>`;
const circ = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const line = (x1, y1, x2, y2, c, w = 8) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
const awning = (x, y, w, h, a, b, n = 6) => {
  const s = w / n;
  return Array.from({ length: n }, (_, i) => `<path d="M${x + i * s} ${y}h${s}v${h * 0.7}q${-s / 2} ${h * 0.3} ${-s} 0z" fill="${i % 2 ? b : a}"/>`).join('');
};

const motif = {
  grants: (a) => rect(560, 260, 340, 420, P.cream, 18) + line(620, 340, 840, 340, '#D9C7A6') + line(620, 400, 800, 400, '#D9C7A6') + line(620, 460, 780, 460, '#D9C7A6') + circ(780, 590, 56, a) + `<path d="M752 590l20 20 38-42" stroke="${P.deep}" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
    [0, 1, 2, 3].map((i) => `<ellipse cx="1090" cy="${640 - i * 44}" rx="120" ry="34" fill="${i % 2 ? '#E08E0B' : a}"/>`).join('') + rect(970, 520, 240, 24, 'none', 0),
  financing: (a) => [0, 1, 2, 3, 4].map((i) => rect(480 + i * 140, 640 - (120 + i * 70), 96, 120 + i * 70, i === 4 ? P.cream : 'rgba(255,255,255,.55)', 10)).join('') + `<path d="M470 470L690 380L820 440L1130 250" stroke="${a}" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` + circ(1130, 250, 26, a),
  equipment: (a) => {
    const teeth = Array.from({ length: 10 }, (_, i) => `<rect x="-26" y="-190" width="52" height="64" rx="8" fill="${a}" transform="rotate(${i * 36} 0 0)"/>`).join('');
    return `<g transform="translate(720 450)">${teeth}${circ(0, 0, 150, a)}${circ(0, 0, 70, '#2A1A20')}</g><g transform="translate(1050 330)">${Array.from({ length: 8 }, (_, i) => `<rect x="-18" y="-110" width="36" height="46" rx="6" fill="rgba(255,255,255,.7)" transform="rotate(${i * 45})"/>`).join('')}${circ(0, 0, 86, 'rgba(255,255,255,.7)')}${circ(0, 0, 38, '#2A1A20')}</g>`;
  },
  training: (a) => rect(430, 250, 560, 340, P.cream, 16) + line(500, 330, 800, 330, '#C9B88F', 12) + line(500, 390, 900, 390, '#C9B88F', 12) + line(500, 450, 740, 450, '#C9B88F', 12) + rect(690, 590, 20, 90, P.cream) + rect(620, 670, 160, 18, P.cream, 9) +
    `<path d="M1010 440l150-70 150 70-150 70z" fill="${a}"/><path d="M1070 480v80q90 50 180 0v-80l-90 42z" fill="#E08E0B"/>` + line(1310, 440, 1310, 540, a, 8) + circ(1310, 548, 14, a),
  trade_fairs: (a) => [0, 1, 2].map((i) => { const x = 380 + i * 330; return rect(x, 430, 280, 200, 'rgba(255,255,255,.18)', 8) + awning(x - 10, 330, 300, 120, i === 1 ? a : P.cream, i === 1 ? P.cream : a) + rect(x + 100, 500, 80, 130, 'rgba(0,0,0,.25)', 6); }).join('') + rect(330, 640, 940, 14, 'rgba(255,255,255,.4)', 7),
  ai_digital: (a) => rect(560, 270, 320, 320, P.cream, 28) + rect(630, 340, 180, 180, P.blue, 16) + `<text x="720" y="455" font-family="Arial,sans-serif" font-size="84" font-weight="700" fill="${a}" text-anchor="middle">AI</text>` +
    [0, 1, 2, 3].map((i) => line(600 + i * 70, 270, 600 + i * 70, 210, a, 10) + line(600 + i * 70, 590, 600 + i * 70, 650, a, 10) + line(560, 310 + i * 70, 500, 310 + i * 70, a, 10) + line(880, 310 + i * 70, 940, 310 + i * 70, a, 10)).join('') +
    line(940, 380, 1120, 380, 'rgba(255,255,255,.6)', 8) + circ(1130, 380, 18, a) + line(940, 520, 1060, 520, 'rgba(255,255,255,.6)', 8) + circ(1070, 520, 18, a),
  news: (a) => rect(470, 240, 660, 440, P.cream, 14) + rect(520, 290, 560, 70, a, 8) + [0, 1].map((c) => rect(520 + c * 290, 400, 270, 150, '#E7D9B8', 8)).join('') + [0, 1, 2].map((i) => line(520, 590 + i * 28, 1080 - i * 90, 590 + i * 28, '#C9B88F', 10)).join(''),
  policy: (a) => `<path d="M440 330L800 190L1160 330z" fill="${a}"/>` + [0, 1, 2, 3].map((i) => rect(500 + i * 160, 360, 70, 240, P.cream, 8)).join('') + rect(440, 600, 720, 40, P.cream, 8) + rect(400, 650, 800, 34, '#E7D9B8', 8) + circ(800, 285, 26, P.deep),
  export: (a) => circ(520, 430, 170, 'rgba(255,255,255,.2)') + `<path d="M350 430h340M520 260v340M390 330q130 60 260 0M390 530q130-60 260 0" stroke="${P.cream}" stroke-width="8" fill="none"/>` + circ(520, 430, 170, 'none', `stroke="${P.cream}" stroke-width="8"`) +
    [0, 1, 2].map((i) => rect(800 + i * 150, 500, 130, 100, [a, P.cream, '#E08E0B'][i], 8)).join('') + [0, 1].map((i) => rect(870 + i * 150, 390, 130, 100, [P.cream, a][i], 8)).join('') + `<path d="M760 640h520l-60 70H820z" fill="${P.cream}"/>`,
  sourcing: (a) => [[480, 420, 190], [690, 420, 190], [585, 250, 190]].map(([x, y, s], i) => rect(x, y, s, s * 0.9, i === 2 ? a : P.cream, 12) + rect(x + s * 0.4, y, s * 0.2, s * 0.9, 'rgba(0,0,0,.15)')).join('') + circ(1000, 400, 120, 'rgba(255,255,255,.2)', `stroke="${P.cream}" stroke-width="16"`) + line(1090, 490, 1200, 600, P.cream, 22) + `<path d="M950 400l36 36 70-80" stroke="${a}" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  guides: (a) => `<path d="M800 270q-170-60-330 0v380q160-60 330 0z" fill="${P.cream}"/><path d="M800 270q170-60 330 0v380q-160-60-330 0z" fill="#E7D9B8"/>` + line(800, 270, 800, 650, '#B8A57C', 6) + [0, 1, 2].map((i) => line(520, 350 + i * 60, 740, 350 + i * 60, '#C9B88F', 10) + line(860, 350 + i * 60, 1080, 350 + i * 60, '#C9B88F', 10)).join('') + circ(1150, 250, 70, a) + `<path d="M1150 195l22 70-22 20-22-20z" fill="${P.deep}"/>`,
  stories: (a) => rect(470, 380, 660, 300, P.cream, 10) + awning(450, 270, 700, 170, a, P.cream, 8) + rect(520, 470, 220, 130, 'rgba(94,15,39,.35)', 8) + rect(820, 470, 120, 210, P.deep, 8) + rect(980, 470, 100, 130, 'rgba(94,15,39,.35)', 8) + circ(900, 580, 8, a) + rect(540, 215, 520, 50, 'none', 0) +
    `<text x="800" y="255" font-family="Arial,sans-serif" font-size="46" font-weight="800" fill="${P.cream}" text-anchor="middle" letter-spacing="10">INOK</text>`,
  deadlines: (a) => rect(480, 250, 520, 440, P.cream, 22) + rect(480, 250, 520, 110, a === P.cream ? P.deep : P.deep, 22) + rect(480, 320, 520, 40, P.deep) + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => rect(530 + (i % 4) * 110, 400 + Math.floor(i / 4) * 90, 70, 56, i === 6 ? P.gold : '#E7D9B8', 10)).join('') +
    circ(1050, 580, 120, P.deep, `stroke="${P.cream}" stroke-width="12"`) + line(1050, 580, 1050, 500, P.cream, 12) + line(1050, 580, 1110, 610, P.gold, 12) + rect(560, 215, 16, 70, P.gold, 8) + rect(900, 215, 16, 70, P.gold, 8),
  community: (a) => [[560, 0.9], [800, 1.15], [1040, 0.9]].map(([x, s], i) => circ(x, 380 - 20 * s, 62 * s, i === 1 ? a : P.cream) + `<path d="M${x - 120 * s} ${640}q0-${190 * s} ${120 * s}-${190 * s}t${120 * s} ${190 * s}z" fill="${i === 1 ? a : P.cream}" opacity="${i === 1 ? 1 : 0.9}"/>`).join('') + `<path d="M520 700h560" stroke="rgba(255,255,255,.3)" stroke-width="8" stroke-linecap="round"/>`,
};

for (const [cat, [from, to, accent]] of Object.entries(theme)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900" role="img" aria-hidden="true" focusable="false">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
<rect width="1600" height="900" fill="url(#g)"/>
<circle cx="1420" cy="760" r="320" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="60"/>
<circle cx="140" cy="120" r="200" fill="rgba(255,255,255,.05)"/>
${motif[cat](accent)}
</svg>
`;
  writeFileSync(join(out, `${cat}.svg`), svg);
}
console.log('wrote', Object.keys(theme).length, 'illustrations to', out);

writeFileSync(
  join(out, 'credits.json'),
  JSON.stringify(
    {
      note: 'Original editorial illustrations created for INOK (geometric drawings; no photographs, no real people, places or events). No third-party images are used here, so no licence or attribution is owed. Licensed stock photos, if added later, must be listed in "photos" with source URL, photographer and licence.',
      licence: 'Copyright INOK. Original work.',
      generator: 'scripts/build-news-art.mjs',
      illustrations: Object.keys(theme).map((c) => ({ file: `${c}.svg`, category: c, width: 1600, height: 900, alt: '', decorative: true })),
      photos: [],
    },
    null,
    2,
  ) + '\n',
);
