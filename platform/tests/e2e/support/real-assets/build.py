"""Builds the TEST-ONLY picture set for the real-image profile walkthrough (e155-profile-real.spec.ts).

Run:  python -I build.py <platform/public/opportunity-photos> <output folder>

Reads the licensed Unsplash photographs already in the repository (credits in that folder's credits.json), crops covers, gallery
photos and portrait avatars from them, draws simple generated wordmark logos (no copied brands), and writes manifest.json plus
CREDITS.md next to the pictures. Nothing here is imported by the product and the output folder is outside the repository, so none of
it can reach production seed data.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
credits = {p['key']: p for p in json.loads((src / 'credits.json').read_text(encoding='utf-8'))['photos']}
used: set[str] = set()


def photo(key: str) -> Image.Image:
    used.add(key)
    return Image.open(src / f'{key}-1440.webp').convert('RGB')


def crop_box(im: Image.Image, cx: float, cy: float, w: float, h: float) -> Image.Image:
    # centre and size are given on the 960 px wide version of the photograph
    k = im.width / 960
    l, t = max(0, cx * k - w * k / 2), max(0, cy * k - h * k / 2)
    r, b = min(im.width, l + w * k), min(im.height, t + h * k)
    return im.crop((int(l), int(t), int(r), int(b)))


def wide(key: str, cy: float = 0.5, ratio: float = 3.0) -> Image.Image:
    im = photo(key)
    h = int(im.width / ratio)
    top = int((im.height - h) * cy)
    return im.crop((0, top, im.width, top + h))


def landscape(key: str, cx: float = 0.5, cy: float = 0.5, ratio: float = 4 / 3) -> Image.Image:
    im = photo(key)
    w = int(min(im.width, im.height * ratio))
    h = int(w / ratio)
    left, top = int((im.width - w) * cx), int((im.height - h) * cy)
    return im.crop((left, top, left + w, top + h))


def avatar(key: str, cx: float, cy: float, size: float) -> Image.Image:
    return crop_box(photo(key), cx, cy, size, size).resize((512, 512), Image.LANCZOS)


def logo(text: str, bg: tuple, fg: tuple, accent: tuple, shape: str) -> Image.Image:
    s = 512
    im = Image.new('RGB', (s, s), bg)
    d = ImageDraw.Draw(im)
    big = ImageFont.truetype(r'C:\Windows\Fonts\georgiab.ttf', 190 if len(text) <= 2 else 150)
    small = ImageFont.truetype(r'C:\Windows\Fonts\arialbd.ttf', 40)
    if shape == 'ring':
        d.ellipse((46, 46, s - 46, s - 46), outline=accent, width=14)
    elif shape == 'bar':
        d.rectangle((0, s - 96, s, s), fill=accent)
    elif shape == 'corner':
        d.polygon([(0, 0), (190, 0), (0, 190)], fill=accent)
    elif shape == 'dot':
        d.ellipse((s - 170, 52, s - 70, 152), fill=accent)
    w = d.textlength(text, font=big)
    d.text(((s - w) / 2, 150), text, font=big, fill=fg)
    return im


def save(im: Image.Image, name: str, q: int = 88) -> str:
    im.save(out / name, 'JPEG', quality=q) if name.endswith('.jpg') else im.save(out / name)
    return name


# Sample businesses. Names are invented for local testing only and must never be used in product data.
B = [
    dict(slug='agro', name='Kebun Segar Agro', category='crop-farming', state='Selangor', district='Kuala Langat', logo=('KS', (22, 101, 52), (255, 255, 255), (234, 179, 8), 'bar'),
         cover=('agriculture-1', 0.35), gallery=[('agriculture-2', 0.5, 0.4), ('food-2', 0.5, 0.5), ('agriculture-1', 0.2, 0.7)],
         headline='Greenhouse vegetables and herbs, grown near Banting and delivered fresh',
         description='We grow salad leaves, chillies and culinary herbs in climate-controlled greenhouses in Kuala Langat. Restaurants, caterers and grocers can order weekly boxes or one-off bulk quantities, and we agree volumes and prices in advance.',
         services=[('Weekly vegetable box', 'Mixed seasonal vegetables packed on the day of harvest.'), ('Culinary herbs', 'Basil, mint, coriander and curry leaf in bulk or trays.'), ('Greenhouse consultancy', 'Site visits for small farms planning a first greenhouse.')],
         work=[('Herb supply for a hotel kitchen', 'Weekly herb deliveries for a 120-room hotel.', '2026-09'), ('Community farm training day', 'Half-day workshop on drip irrigation.', '2026-06')],
         links=dict(website='https://example.com/kebun-segar', facebook='https://www.facebook.com/kebunsegar'), hours='Mon-Sat 7am-5pm', phone='+60 3 5550 2001',
         owner=('Hafiz Rahman', 'agriculture-2', 650, 125, 260)),
    dict(slug='solar', name='Suria Cahaya Solar', category='tech-digital', state='Pulau Pinang', district='Seberang Perai Tengah', logo=('SC', (30, 58, 95), (255, 255, 255), (250, 204, 21), 'ring'),
         cover=('energy-1', 0.12), gallery=[('energy-2', 0.5, 0.35), ('energy-1', 0.6, 0.5)],
         headline='Rooftop solar for shops, workshops and small factories',
         description='We design and install rooftop solar systems for small businesses in Penang and Kedah. Each quote includes a roof survey, system sizing from your electricity bills, installation by our own crew and monitoring set-up.',
         services=[('Rooftop solar installation', 'Design, supply and installation for commercial roofs.'), ('Roof and bill survey', 'Free survey and a sizing report before you decide.')],
         work=[('Workshop rooftop system', '24 kW system on a metal-roof workshop.', '2026-08')],
         links=dict(website='https://example.com/suria-cahaya'), hours='Mon-Fri 9am-6pm', phone='+60 4 555 0188',
         owner=('Jason Lim', 'manufacturing-1', 600, 240, 280)),
    dict(slug='garment', name='Lestari Garmen', category='garment-manufacturing', state='Johor', district='Johor Bahru', logo=('LG', (136, 19, 55), (255, 255, 255), (253, 224, 71), 'corner'),
         cover=('manufacturing-2', 0.45), gallery=[('manufacturing-2', 0.2, 0.6), ('manufacturing-2', 0.8, 0.4)],
         headline='Uniforms and team wear, cut and sewn in Johor Bahru',
         description='A family-run garment workshop making school, corporate and sports uniforms in small and medium runs. We handle pattern making, sampling and finishing, and quote lead times honestly before work starts.',
         services=[('Corporate uniforms', 'Shirts, polos and aprons with embroidery or print.'), ('School and club wear', 'Batch orders from 50 pieces.')],
         work=[('Cafe chain apron set', '300 aprons with embroidered logo.', '2026-10')],
         links=dict(facebook='https://www.facebook.com/lestarigarmen'), hours='Mon-Sat 8am-5pm', phone='+60 7 555 0142',
         owner=('Amir Hakim', 'food-1', 375, 95, 190)),
    dict(slug='catering', name='Dapur Selera Katering', category='catering', state='W.P. Kuala Lumpur', district='Cheras', logo=('DS', (124, 45, 18), (255, 247, 237), (251, 146, 60), 'dot'),
         cover=('food-1', 0.5), gallery=[('food-2', 0.5, 0.5), ('food-1', 0.3, 0.6), ('women-1', 0.5, 0.5)],
         headline='Satay, nasi and kuih for offices, weddings and open houses',
         description='We cook for offices, weddings and community events from our kitchen in Cheras. Menus are priced per head, tasting sessions are available, and we cater for halal-only and vegetarian guest lists on request.',
         services=[('Event buffet', 'Rice, three mains, sides and dessert for 50 to 500 guests.'), ('Satay station', 'Live grill with sauces and compressed rice.')],
         work=[('Company open house', 'Buffet and satay station for 220 guests.', '2026-07')],
         links=dict(website='https://example.com/dapur-selera', facebook='https://www.facebook.com/dapurselera'), hours='Daily 8am-8pm', phone='+60 3 555 0133',
         owner=('Siti Zainab', 'women-1', 277, 235, 150)),
    dict(slug='haulage', name='Pelabuhan Cepat Logistik', category='transport-logistics', state='Selangor', district='Klang', logo=('PC', (12, 74, 110), (255, 255, 255), (56, 189, 248), 'bar'),
         cover=('trade-1', 0.55), gallery=[('trade-2', 0.5, 0.45), ('trade-1', 0.7, 0.6)],
         headline='Port clearance and container haulage from Klang',
         description='Customs documentation, container haulage and warehousing for small importers and exporters. We quote per container including port charges, and give you a single contact who answers during working hours.',
         services=[('Container haulage', 'Port Klang to Klang Valley and northern region.'), ('Customs documentation', 'Forms, permits and clearance support.')],
         work=[('Furniture exporter, 6 containers', 'Monthly consolidation and port delivery.', '2026-09')],
         links={}, hours='Mon-Fri 8.30am-5.30pm', phone='+60 3 555 0177',
         owner=('Priya Menon', 'women-2', 712, 200, 230)),
    dict(slug='studio', name='Kod Ringkas Studio', category='software-apps', state='W.P. Kuala Lumpur', district='Bangsar', logo=('KR', (24, 24, 27), (250, 250, 250), (167, 139, 250), 'ring'),
         cover=('tech-2', 0.4), gallery=[('tech-1', 0.5, 0.4), ('youth-2', 0.5, 0.5)],
         headline='Websites, booking systems and small business apps',
         description='A small software studio building websites, booking and stock systems for shops and service businesses. We start with a fixed-price discovery week, ship a first version within eight weeks and train your staff.',
         services=[('Business website', 'Fast mobile-first site in Malay and English.'), ('Booking and stock app', 'Simple system tailored to your workflow.')],
         work=[('Dental clinic booking app', 'Online booking with SMS reminders.', '2026-05')],
         links=dict(website='https://example.com/kod-ringkas'), hours='Mon-Fri 10am-6pm', phone='+60 3 555 0166',
         owner=('Maya Lee', 'youth-2', 445, 218, 170)),
]

manifest = []
for b in B:
    t, bg, fg, ac, sh = b['logo']
    entry = dict(slug=b['slug'], name=b['name'], category=b['category'], state=b['state'], district=b['district'], headline=b['headline'], description=b['description'],
                 services=[dict(name=n, description=d) for n, d in b['services']], portfolio=[dict(title=n, description=d, project_date=m + '-01') for n, d, m in b['work']],
                 links=b['links'], hours=b['hours'], phone=b['phone'])
    entry['logo'] = save(logo(t, bg, fg, ac, sh), f"{b['slug']}-logo.png")
    key, cy = b['cover']
    entry['cover'] = save(wide(key, cy), f"{b['slug']}-cover.jpg")
    entry['gallery'] = [save(landscape(k, cx, cyy), f"{b['slug']}-g{i + 1}.jpg") for i, (k, cx, cyy) in enumerate(b['gallery'])]
    who, ak, ax, ay, asz = b['owner']
    entry['ownerName'] = who
    entry['avatar'] = save(avatar(ak, ax, ay, asz), f"{b['slug']}-avatar.jpg")
    manifest.append(entry)
(out / 'manifest.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding='utf-8')

lines = ['# Test pictures: credits and licence', '',
         'TEST DATA ONLY for local screenshots. Photographs come from the Unsplash photographs already stored in the repository',
         '(platform/public/opportunity-photos, credits in credits.json there), licensed under the Unsplash License (https://unsplash.com/license).',
         'They are cropped and resized here; the people and places shown are not the sample businesses named in the seed data.',
         'Logos are plain generated lettermarks (no real brand). Business names are invented for testing and must never be published.', '', '| File key | Photographer | Source |', '|---|---|---|']
for k in sorted(used):
    p = credits[k]
    lines.append(f"| {k} | {p['photographer']} | {p['source']} |")
(out / 'CREDITS.md').write_text('\n'.join(lines) + '\n', encoding='utf-8')
print(len(manifest), 'businesses;', len(used), 'photographs')
