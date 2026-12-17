#!/usr/bin/env python3
"""Generates original illustrated art for the Nintendo Switch 2 pack (public/items/nsw-*.svg).

The art is drawn from simple shapes so it carries no third-party photos or logos. Run:
    python3 scripts/gen-nintendo-art.py
"""
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'public' / 'items'
W = 512


def svg(body: str, defs: str = '') -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {W}" width="{W}" height="{W}">'
        f'<defs>{defs}<filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="#000" flood-opacity=".45"/></filter></defs>'
        f'{body}</svg>'
    )


def grad(id_, a, b, x2=0, y2=1):
    return f'<linearGradient id="{id_}" x1="0" y1="0" x2="{x2}" y2="{y2}"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>'


SCREEN = grad('scr', '#3a6df0', '#0d1636') + grad('scr2', '#ff5f6d', '#2b0a3d') + grad('body', '#3b4049', '#1b1e24')


def joycon(x, y, w, h, color, side, accent):
    r = w * 0.55
    if side == 'l':
        path = f'M{x + w} {y} H{x + r} A{r} {r} 0 0 0 {x} {y + r} V{y + h - r} A{r} {r} 0 0 0 {x + r} {y + h} H{x + w} Z'
        stick = (x + w * 0.5, y + h * 0.28)
        btn = (x + w * 0.5, y + h * 0.62)
    else:
        path = f'M{x} {y} H{x + w - r} A{r} {r} 0 0 1 {x + w} {y + r} V{y + h - r} A{r} {r} 0 0 1 {x + w - r} {y + h} H{x} Z'
        stick = (x + w * 0.5, y + h * 0.62)
        btn = (x + w * 0.5, y + h * 0.28)
    s = f'<path d="{path}" fill="{color}"/>'
    s += f'<circle cx="{stick[0]}" cy="{stick[1]}" r="{w * 0.26}" fill="#121418"/><circle cx="{stick[0]}" cy="{stick[1]}" r="{w * 0.29}" fill="none" stroke="{accent}" stroke-width="4"/>'
    for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0)):
        s += f'<circle cx="{btn[0] + dx * w * 0.2}" cy="{btn[1] + dy * w * 0.2}" r="{w * 0.08}" fill="#0f1114"/>'
    return s


def console(cx=256, cy=262, width=400, body='url(#body)', left='#2a2e35', right='#2a2e35', accent_l='#3fb6ff', accent_r='#ff5a4e', screen='url(#scr)', trim=None):
    h = width * 0.5
    jw = width * 0.14
    sw = width - 2 * jw
    x0 = cx - width / 2
    y0 = cy - h / 2
    s = '<g filter="url(#sh)">'
    s += joycon(x0, y0, jw, h, left, 'l', accent_l)
    s += joycon(x0 + jw + sw, y0, jw, h, right, 'r', accent_r)
    s += f'<rect x="{x0 + jw}" y="{y0}" width="{sw}" height="{h}" fill="{body}"/>'
    if trim:
        s += f'<rect x="{x0 + jw}" y="{y0}" width="{sw}" height="{h}" fill="none" stroke="{trim}" stroke-width="5"/>'
    s += f'<rect x="{x0 + jw + 10}" y="{y0 + 10}" width="{sw - 20}" height="{h - 20}" rx="6" fill="{screen}"/>'
    s += f'<path d="M{x0 + jw + 10} {y0 + 10} h{(sw - 20) * 0.45} l-{(sw - 20) * 0.2} {h - 20} h-{(sw - 20) * 0.25} z" fill="#fff" opacity=".07"/>'
    s += '</g>'
    return s


def box(x, y, w, h, color='#e60012', label='', sub='', dark='#a3000d'):
    s = f'<g filter="url(#sh)"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{color}"/>'
    s += f'<rect x="{x}" y="{y}" width="{w}" height="{h * 0.16}" rx="10" fill="{dark}"/>'
    s += f'<rect x="{x + 16}" y="{y + h * 0.26}" width="{w - 32}" height="{h * 0.5}" rx="8" fill="#fff" opacity=".12"/>'
    if label:
        s += f'<text x="{x + w / 2}" y="{y + h * 0.88}" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="{h * 0.085:.0f}" fill="#fff" letter-spacing="2">{label}</text>'
    if sub:
        s += f'<text x="{x + w / 2}" y="{y + h * 0.105}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="{h * 0.06:.0f}" fill="#fff" opacity=".85" letter-spacing="3">{sub}</text>'
    return s + '</g>'


def game_case(x, y, w, h, cover, title, rot=0):
    s = f'<g filter="url(#sh)" transform="rotate({rot} {x + w / 2} {y + h / 2})">'
    s += f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="#e60012"/>'
    s += f'<rect x="{x}" y="{y}" width="{w}" height="{h * 0.1}" rx="12" fill="#c4000f"/>'
    s += f'<text x="{x + 14}" y="{y + h * 0.075}" font-family="Arial Black,Arial,sans-serif" font-size="{h * 0.045:.0f}" fill="#fff">GAME</text>'
    s += f'<g transform="translate({x + 8} {y + h * 0.1 + 4})">{cover(w - 16, h * 0.9 - 12)}</g>'
    s += f'<rect x="{x + 8}" y="{y + h * 0.72}" width="{w - 16}" height="{h * 0.17}" fill="#000" opacity=".45"/>'
    lines = title.split('|')
    for i, line in enumerate(lines):
        s += f'<text x="{x + w / 2}" y="{y + h * 0.79 + i * h * 0.06}" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="{h * 0.052:.0f}" fill="#fff">{line}</text>'
    return s + '</g>'


def cover_sky(w, h):
    return (
        f'<rect width="{w}" height="{h}" rx="4" fill="url(#sky)"/>'
        f'<path d="M0 {h * 0.62} L{w * 0.25} {h * 0.38} L{w * 0.42} {h * 0.55} L{w * 0.62} {h * 0.3} L{w} {h * 0.6} V{h} H0Z" fill="#2f5d3a"/>'
        f'<path d="M0 {h * 0.72} L{w * 0.3} {h * 0.55} L{w * 0.55} {h * 0.68} L{w} {h * 0.5} V{h} H0Z" fill="#1f3f28"/>'
        f'<ellipse cx="{w * 0.7}" cy="{h * 0.18}" rx="{w * 0.18}" ry="{h * 0.05}" fill="#d8c27a" opacity=".9"/>'
        f'<path d="M{w * 0.48} {h * 0.62} l{w * 0.03} -{h * 0.22} l{w * 0.03} {h * 0.22} z" fill="#e8e2c8"/>'
    )


def cover_race(w, h):
    s = f'<rect width="{w}" height="{h}" rx="4" fill="#57b6ff"/>'
    s += f'<path d="M0 {h * 0.55} Q{w * 0.5} {h * 0.35} {w} {h * 0.55} V{h} H0Z" fill="#2fbf5b"/>'
    s += f'<path d="M{w * 0.2} {h} Q{w * 0.45} {h * 0.55} {w * 0.95} {h * 0.5} L{w} {h * 0.62} Q{w * 0.55} {h * 0.68} {w * 0.45} {h}Z" fill="#555c66"/>'
    for i in range(6):
        s += f'<rect x="{w * 0.05 + i * 14}" y="{h * 0.12}" width="7" height="7" fill="{"#fff" if i % 2 else "#111"}"/><rect x="{w * 0.05 + i * 14 + 7}" y="{h * 0.12 + 7}" width="7" height="7" fill="{"#111" if i % 2 else "#fff"}"/>'
    s += f'<g transform="translate({w * 0.48} {h * 0.58})"><rect x="-26" y="-12" width="52" height="20" rx="8" fill="#ff3b30"/><circle cx="-16" cy="10" r="8" fill="#111"/><circle cx="16" cy="10" r="8" fill="#111"/><circle cx="0" cy="-16" r="9" fill="#ffd166"/></g>'
    return s


def cover_party(w, h):
    s = f'<rect width="{w}" height="{h}" rx="4" fill="url(#party)"/>'
    import random
    rnd = random.Random(7)
    for _ in range(26):
        c = rnd.choice(['#ffd166', '#ff5d8f', '#4cc9f0', '#80ed99', '#fff'])
        s += f'<rect x="{rnd.uniform(0, w):.0f}" y="{rnd.uniform(0, h * 0.7):.0f}" width="8" height="12" rx="2" fill="{c}" transform="rotate({rnd.uniform(0, 90):.0f} {w / 2} {h / 2})"/>'
    s += f'<circle cx="{w * 0.5}" cy="{h * 0.45}" r="{w * 0.2}" fill="#ffd166"/><text x="{w * 0.5}" y="{h * 0.5}" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="{w * 0.18:.0f}" fill="#b5179e">★</text>'
    return s


def controller(cx, cy, scale=1.0, body='#22262d', grip='#2c313a', accent='#3fb6ff', trim=None):
    s = f'<g filter="url(#sh)" transform="translate({cx} {cy}) scale({scale})">'
    s += f'<path d="M-150 -40 Q-150 -80 -100 -80 H100 Q150 -80 150 -40 L172 70 Q180 120 136 124 Q110 126 92 92 L70 52 H-70 L-92 92 Q-110 126 -136 124 Q-180 120 -172 70 Z" fill="{body}"/>'
    s += f'<path d="M-172 70 Q-180 120 -136 124 Q-110 126 -92 92 L-80 70 Z" fill="{grip}"/><path d="M172 70 Q180 120 136 124 Q110 126 92 92 L80 70 Z" fill="{grip}"/>'
    if trim:
        s += f'<path d="M-150 -40 Q-150 -80 -100 -80 H100 Q150 -80 150 -40" fill="none" stroke="{trim}" stroke-width="6"/>'
    s += f'<circle cx="-88" cy="-22" r="26" fill="#111"/><circle cx="-88" cy="-22" r="30" fill="none" stroke="{accent}" stroke-width="4"/>'
    s += '<circle cx="44" cy="36" r="24" fill="#111"/><circle cx="44" cy="36" r="28" fill="none" stroke="#ff5a4e" stroke-width="4"/>'
    s += '<path d="M-56 26 h16 v-16 h12 v16 h16 v12 h-16 v16 h-12 v-16 h-16 z" fill="#111"/>'
    for dx, dy, c in ((0, -22, '#3a3f48'), (22, 0, '#3a3f48'), (0, 22, '#3a3f48'), (-22, 0, '#3a3f48')):
        s += f'<circle cx="{92 + dx}" cy="{-22 + dy}" r="11" fill="{c}"/>'
    s += '<rect x="-16" y="-50" width="32" height="9" rx="4" fill="#3a3f48"/>'
    return s + '</g>'


def lite(cx, cy, color, accent='#ffffff', scale=1.0):
    s = f'<g filter="url(#sh)" transform="translate({cx} {cy}) scale({scale})">'
    s += f'<rect x="-190" y="-80" width="380" height="160" rx="70" fill="{color}"/>'
    s += '<rect x="-112" y="-66" width="224" height="132" rx="8" fill="#14171c"/><rect x="-104" y="-58" width="208" height="116" rx="4" fill="url(#scr2)"/>'
    s += f'<circle cx="-150" cy="-26" r="17" fill="#1a1d22"/><path d="M-160 30 h8 v-8 h6 v8 h8 v6 h-8 v8 h-6 v-8 h-8z" fill="#1a1d22"/>'
    for dx, dy in ((0, -14), (14, 0), (0, 14), (-14, 0)):
        s += f'<circle cx="{150 + dx}" cy="{-26 + dy}" r="7" fill="#1a1d22"/>'
    s += '<circle cx="150" cy="30" r="17" fill="#1a1d22"/>'
    return s + '</g>'


def membership():
    d = grad('nso', '#e60012', '#7a0010', 1, 1)
    b = '<g filter="url(#sh)" transform="rotate(-8 256 256)"><rect x="96" y="150" width="320" height="200" rx="22" fill="url(#nso)"/>'
    b += '<path d="M300 150 H394 A22 22 0 0 1 416 172 V350 H240 Z" fill="#fff" opacity=".07"/>'
    b += '<text x="122" y="200" font-family="Arial Black,Arial,sans-serif" font-size="30" fill="#fff">ONLINE</text>'
    b += '<text x="122" y="228" font-family="Arial,sans-serif" font-weight="700" font-size="16" fill="#fff" opacity=".8" letter-spacing="3">MEMBERSHIP</text>'
    b += '<text x="122" y="318" font-family="Arial Black,Arial,sans-serif" font-size="56" fill="#fff">12</text><text x="200" y="318" font-family="Arial Black,Arial,sans-serif" font-size="24" fill="#fff">MONTHS</text>'
    b += '<rect x="336" y="290" width="54" height="40" rx="6" fill="#ffd166" opacity=".9"/></g>'
    return svg(b, d)


def voucher():
    d = grad('vch', '#1d2935', '#111820')
    b = '<g filter="url(#sh)" transform="rotate(-10 256 256)"><rect x="70" y="170" width="372" height="172" rx="18" fill="url(#vch)" stroke="#ff4d4d" stroke-width="4"/>'
    b += '<line x1="340" y1="186" x2="340" y2="326" stroke="#ff4d4d" stroke-width="3" stroke-dasharray="8 8"/>'
    b += '<text x="98" y="244" font-family="Arial Black,Arial,sans-serif" font-size="40" fill="#ff4d4d">GAME</text>'
    b += '<text x="98" y="288" font-family="Arial Black,Arial,sans-serif" font-size="34" fill="#fff">VOUCHER</text>'
    b += '<text x="98" y="316" font-family="Arial,sans-serif" font-size="12" fill="#8b98a5" letter-spacing="1">COLLECTIBLE · NO CASH VALUE</text>'
    b += '<text x="390" y="262" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="26" fill="#fff">x1</text></g>'
    return svg(b, d)


def carry_case(color='#2b2f36', zip_color='#e60012'):
    b = '<g filter="url(#sh)">'
    b += f'<rect x="66" y="150" width="380" height="212" rx="70" fill="{color}"/>'
    b += f'<rect x="76" y="160" width="360" height="192" rx="62" fill="none" stroke="{zip_color}" stroke-width="6" stroke-dasharray="3 5"/>'
    b += '<rect x="76" y="160" width="360" height="96" rx="62" fill="#fff" opacity=".05"/>'
    b += f'<rect x="420" y="232" width="34" height="18" rx="6" fill="{zip_color}"/>'
    b += '<rect x="196" y="236" width="120" height="40" rx="20" fill="#000" opacity=".25"/></g>'
    return svg(b)


def hard_case():
    b = '<g filter="url(#sh)"><rect x="70" y="160" width="372" height="192" rx="46" fill="#596270" opacity=".55"/>'
    b += '<rect x="70" y="160" width="372" height="192" rx="46" fill="none" stroke="#c5ced6" stroke-width="6"/>'
    b += '<path d="M110 170 L180 170 L130 342 L92 342 Z" fill="#fff" opacity=".18"/>'
    b += '<rect x="150" y="196" width="212" height="120" rx="8" fill="#000" opacity=".3"/></g>'
    return svg(b)


def wrist_straps():
    b = ''
    for i, (c, x) in enumerate((('#3fb6ff', 170), ('#ff5a4e', 300))):
        b += f'<g filter="url(#sh)" transform="rotate({-12 + i * 24} {x} 256)">'
        b += f'<path d="M{x - 18} 120 Q{x - 60} 60 {x} 52 Q{x + 60} 60 {x + 18} 120" fill="none" stroke="#2b2f36" stroke-width="12" stroke-linecap="round"/>'
        b += f'<rect x="{x - 26}" y="118" width="52" height="270" rx="18" fill="{c}"/>'
        b += f'<rect x="{x - 14}" y="140" width="28" height="226" rx="10" fill="#000" opacity=".18"/>'
        b += f'<rect x="{x - 30}" y="300" width="60" height="28" rx="8" fill="#1f2329"/></g>'
    return svg(b)


def protector():
    d = grad('glass', '#e8f4ff', '#9fc6ff', 1, 1)
    b = '<g filter="url(#sh)" transform="rotate(-8 256 256)">'
    b += '<rect x="86" y="176" width="340" height="190" rx="16" fill="url(#glass)" opacity=".3" stroke="#d7ecff" stroke-width="4"/>'
    b += '<path d="M120 176 L210 176 L150 366 L94 366 Z" fill="#fff" opacity=".35"/><path d="M240 176 L262 176 L202 366 L180 366 Z" fill="#fff" opacity=".25"/>'
    b += '<rect x="66" y="150" width="340" height="190" rx="16" fill="none" stroke="#fff" stroke-width="3" opacity=".5"/></g>'
    b += '<text x="256" y="430" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="22" fill="#9fc6ff" letter-spacing="4">9H GLASS</text>'
    return svg(b, d)


def keychain():
    b = '<g filter="url(#sh)"><circle cx="256" cy="120" r="44" fill="none" stroke="#c5ced6" stroke-width="10"/>'
    b += '<rect x="248" y="160" width="16" height="44" rx="6" fill="#8b98a5"/>'
    b += '<path d="M256 204 l34 70 l76 10 l-56 52 l14 76 l-68 -36 l-68 36 l14 -76 l-56 -52 l76 -10 z" fill="#ffd166" stroke="#c88c19" stroke-width="6"/>'
    b += '<circle cx="232" cy="300" r="9" fill="#1b1e24"/><circle cx="280" cy="300" r="9" fill="#1b1e24"/></g>'
    return svg(b)


def stickers():
    b = '<g filter="url(#sh)" transform="rotate(-6 256 256)"><rect x="96" y="92" width="320" height="330" rx="18" fill="#f4f6f8"/>'
    b += '<circle cx="176" cy="176" r="48" fill="#e60012"/><text x="176" y="194" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="48" fill="#fff">2</text>'
    b += '<path d="M330 128 l16 34 l38 5 l-28 26 l7 38 l-33 -18 l-33 18 l7 -38 l-28 -26 l38 -5z" fill="#ffd166"/>'
    b += '<rect x="132" y="262" width="96" height="96" rx="22" fill="#3fb6ff"/><path d="M296 260 q50 0 50 46 q0 46 -50 46 q-50 0 -50 -46 q0 -46 50 -46z" fill="#80ed99"/>'
    b += '<circle cx="296" cy="306" r="18" fill="#fff"/></g>'
    return svg(b)


def lanyard():
    b = '<g filter="url(#sh)"><path d="M150 70 Q256 20 362 70 L300 300 H212 Z" fill="none" stroke="#e60012" stroke-width="26" stroke-linejoin="round"/>'
    b += '<path d="M150 70 Q256 20 362 70" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="14 10" opacity=".7"/>'
    b += '<rect x="226" y="290" width="60" height="34" rx="8" fill="#8b98a5"/><path d="M240 324 v40 a16 16 0 0 0 32 0 v-40" fill="none" stroke="#c5ced6" stroke-width="10"/>'
    b += '<rect x="186" y="380" width="140" height="80" rx="12" fill="#1f2329" stroke="#3a4a59" stroke-width="3"/>'
    b += '<text x="256" y="430" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="22" fill="#fff" letter-spacing="2">PLAYER</text></g>'
    return svg(b)


def mystery():
    d = grad('mys', '#a855f7', '#4c1d95', 1, 1)
    b = '<g filter="url(#sh)"><path d="M116 200 L256 150 L396 200 L396 360 L256 410 L116 360 Z" fill="url(#mys)"/>'
    b += '<path d="M116 200 L256 250 L396 200 L256 150 Z" fill="#c084fc"/><path d="M256 250 V410" stroke="#2e1065" stroke-width="4"/>'
    b += '<path d="M236 162 L276 176 L276 236 L256 243 L236 236 Z" fill="#ffd166" opacity=".9"/>'
    b += '<text x="196" y="360" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="96" fill="#fff" opacity=".9">?</text></g>'
    return svg(b, d)


def write(name, content):
    (OUT / f'{name}.svg').write_text(content)


PARTY = grad('party', '#7b2ff7', '#f107a3', 1, 1)
SKY = grad('sky', '#8fd3ff', '#f6e7b0')

ART = {
    'nsw-console': svg(console(), SCREEN),
    'nsw-bundle': svg(box(150, 70, 230, 250, label='BUNDLE', sub='SWITCH 2') + console(cy=330, width=380), SCREEN),
    'nsw-mk-bundle': svg(box(160, 60, 220, 240, label='RACE ED.', sub='BUNDLE') + game_case(64, 150, 120, 190, cover_race, 'KART|WORLD', -10) + console(cx=290, cy=340, width=330), SCREEN),
    'nsw-special': svg(console(body='url(#gold)', left='#1b1e24', right='#1b1e24', accent_l='#f5b83d', accent_r='#f5b83d', trim='#f5b83d') + '<text x="256" y="420" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="22" fill="#f5b83d" letter-spacing="6">SPECIAL EDITION</text>', SCREEN + grad('gold', '#f9d98b', '#a8741a')),
    'nsw-oled-myth': svg(console(width=400, left='#f2f4f6', right='#f2f4f6', accent_l='#c5ced6', accent_r='#c5ced6', body='#16181c', screen='url(#scr2)') + '<rect x="196" y="380" width="120" height="44" rx="10" fill="#f2f4f6" filter="url(#sh)"/>', SCREEN),
    'nsw-oled-epic': svg(console(width=390, left='#3fb6ff', right='#ff5a4e', accent_l='#1b6fb8', accent_r='#b8322a', body='#16181c', screen='url(#scr2)'), SCREEN),
    'nsw-lite-bundle': svg(box(150, 60, 220, 230, color='#14b8a6', dark='#0f766e', label='LITE', sub='BUNDLE') + lite(256, 340, '#2dd4bf', scale=0.95), SCREEN),
    'nsw-lite': svg(lite(256, 256, '#ff7a6b'), SCREEN),
    'nsw-game-bundle': svg(game_case(70, 120, 150, 230, cover_sky, 'ADVENTURE', -12) + game_case(292, 120, 150, 230, cover_party, 'PARTY', 12) + game_case(180, 100, 152, 236, cover_race, 'RACING'), SKY + PARTY),
    'nsw-pro-2': svg(controller(256, 250, 1.15, body='#1b1e24', grip='#25292f', trim='#5ef0ff', accent='#5ef0ff'), ''),
    'nsw-pro': svg(controller(256, 250, 1.1, body='#2a2e35', grip='#3a3f48'), ''),
    'nsw-zelda': svg(game_case(156, 70, 200, 330, cover_sky, 'TEARS OF THE|KINGDOM'), SKY),
    'nsw-mk-world': svg(game_case(156, 70, 200, 330, cover_race, 'KART|WORLD'), ''),
    'nsw-jamboree': svg(game_case(156, 70, 200, 330, cover_party, 'PARTY|JAMBOREE'), PARTY),
    'nsw-case-carry': carry_case(),
    'nsw-voucher': voucher(),
    'nsw-nso': membership(),
    'nsw-wrist': wrist_straps(),
    'nsw-protector': protector(),
    'nsw-case': hard_case(),
    'nsw-keychain': keychain(),
    'nsw-stickers': stickers(),
    'nsw-lanyard': lanyard(),
    'nsw-mystery': mystery(),
}

if __name__ == '__main__':
    for name, content in ART.items():
        write(name, content)
    print(f'wrote {len(ART)} files to {OUT}')
