# -*- coding: utf-8 -*-
"""Parst die KML-Datei und erzeugt data/points.json (dedupliziert, kategorisiert)."""
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

NS = {"k": "http://www.opengis.net/kml/2.2"}

KML = Path(r"C:\Users\juerg\.kimi-code\sessions\wm_e4042d31-bd4d-4fca-91d0-dda2cda9ceaf\session_bcc42f75-45cb-437d-a4cf-3cab796b4a1d\attachments\f_5e5b669b-74eb-4c1d-8ab9-6eedc010d4ea-@20260831_Fort Augustus.kml")
OUT = Path(__file__).parent / "data" / "points.json"

# Kategorien: sight (Sehenswuerdigkeit), distillery, nature, food, hotel, practical
CATEGORY = {
    "Dunvegan Castle": "sight",
    "Aberfeldy Watermill Bookshop & Cafe": "food",
    "Falls of Clyde Viewpoint": "nature",
    "Inveraray Castle": "sight",
    "Tobermory": "sight",
    "West Highland Museum": "sight",
    "Falls of Foyers": "nature",
    "Royal Marine Hotel, Brora": "hotel",
    "Eilean na Mòine": "sight",
    "Great Glen Distillery - Scotlands Smallest Craft Distillery": "distillery",
    "Glen Ord": "distillery",
    "The Kelpies": "sight",
    "Parking lot": "practical",
    "Capilla Tapas Restaurant": "food",
    "Oban Seafood Hut.. (Green Shack)": "food",
    "Turus Mara - Staffa and Treshnish Isles Cruise-tours": "sight",
    "Isle of Mull Cheese and Spirit": "food",
    "The Highland Woodturner Gift Shop": "practical",
    "The Badachro Inn": "food",
    "Gairloch Beach (Gaineamh Mhòr)": "nature",
    "Deer Museum": "sight",
    "Loch Torridon Viewpoint": "nature",
    "Shieldaig Pier": "nature",
    "Kishorn Seafood Bar": "food",
    "Black Water Falls": "nature",
    "Loch Glascarnoch Viewpoint": "nature",
    "Loch Droma Viewpoint": "nature",
    "Scenic View Point": "nature",
    "An Teallach viewpoint": "nature",
    "Gruinard Bay View Point": "nature",
    "Inverewe Garden": "sight",
    "Big Sand Beach": "nature",
    "Opinan Beach": "nature",
    "Bealach na Gaoithe Viewpoint": "nature",
    "Sgurr na Stri": "nature",
    "Brodie Castle": "sight",
    "Gearrannan Blackhouse Village": "sight",
    "Springbank": "distillery",
    "Sorcha Bakery": "food",
    "Gorse Cafe at Comrie Croft": "food",
    "Crail Harbour Gallery & Tearoom": "food",
    "St Conan’s Kirk": "sight",
    "Leakey's Bookshop": "sight",
    "Lannan Bakery": "food",
    "EE-USK": "food",
    "Oban Chocolate Company": "food",
    "Camusdarach Beach": "nature",
    "Armadale Ferry Terminal": "practical",
    "Girvan": "sight",
    "Tay Forest Park": "nature",
    "Cairngorm Mountains": "nature",
    "Glen Moray Distillery Ltd": "distillery",
    "Dowans Hotel & Restaurant": "hotel",
    "Neist Point Lighthouse": "sight",
    "The House of Bruar": "practical",
    "Torabhaig Distillery": "distillery",
    "Broadford Village Car Park": "practical",
    "Lochinver": "sight",
    "Crannog at Garrison West": "food",
    "Skye Turntable Ferry | Kylerhea": "sight",
    "Whitebridge Bar & Restaurant": "food",
    "MacGregor's": "food",
    "Benriach Distillery": "distillery",
    "ALDI": "practical",
    "Co-op Food - Pitlochry - West Moulin Road": "practical",
    "Ledaig": "distillery",
    "Crofter's Kitchen Scourie": "food",
    "Cairngorm Mountain Coire Cas Car Park": "practical",
    "Balblair": "distillery",
    "Glen Nevis Restaurant": "food",
    "Skyfall": "sight",
    "Glenlossie": "distillery",
    "Fyrish Monument Jubilee Path Car Park": "practical",
    "Wild Scottish Sauna - Kingsbarns": "food",
    "The Highland Crepe & Coffee Co": "food",
    "Quiraing": "nature",
    "Edradour": "distillery",
    "The Well of Seven Heads": "sight",
    "Glen Affric": "nature",
    "Smoo Cave": "sight",
    "Emily's Byre": "food",
    "Restaurant at Inverlochy Castle": "food",
    "Iain Burnett Highland Chocolatier": "food",
    "Loch Killin viewpoint": "nature",
    "Glencoe Visitor Centre - National Trust for Scotland": "sight",
    "Monster Fish & Chips Co.": "food",
    "Jaggy Thistle Food Stop": "food",
    "Rose Street Retail Park": "practical",
    "Skye Ferry": "practical",
    "Highland Folk Museum": "sight",
    "Dunrobin Castle": "sight",
    "Morayvia": "sight",
    "Ben Nevis Bar": "food",
    "Craigluscar Activities": "practical",
    "Loch Morlich": "nature",
    "Sealife Adventures": "sight",
    "Meall Fuar-mhonaidh": "nature",
    "Glen Affric Rd Parking": "practical",
    "Bunnahabhain Distillery": "distillery",
    "Mallaig Pool & Leisure": "practical",
    "Relish Portree": "food",
    "Lochleven Seafood Café": "food",
    "Pitlochry": "sight",
    "Mortlach": "distillery",
    "The Boathouse Restaurant": "food",
    "Glenfiddich Distillery": "distillery",
    "Falkirk Wheel": "sight",
    "MonkeyFace Combat": "practical",
    "Newburgh seal beach": "nature",
    "Duntulm Castle": "sight",
    "The Oyster Shed": "food",
    "Phipps hall, Station Road, Beauly, IV4 7EH": "practical",
    "Salmon Landings": "nature",
    "Brodie Countryfare": "practical",
    "The Lochside Brasserie": "food",
    "Dalwhinnie": "distillery",
    "The Old Bank Whisky Shop": "practical",
    "Barra Airport": "sight",
    "Benrinnes": "distillery",
    "Balnakeil Beach": "nature",
    "Hafen von Gills Bay": "practical",
    "Uilebheist Distillery & Brewery": "distillery",
    "Gentlemens Country Clothing Hall": "practical",
    "Eden Court Inverness": "sight",
    "Strathspey Railway - Aviemore Station": "sight",
    "Faraid Head": "nature",
    "Tesco Extra": "practical",
    "Kingsbarns Distillery": "distillery",
    "Glencadam": "distillery",
    "Speyside Cooperage Visitor Centre": "sight",
    "Dailuaine": "distillery",
    "Lean To Coffee - Skye Cafe": "food",
    "Forth Bridge": "sight",
    "Tomintoul": "distillery",
    "Fiddlers Highland Restaurant": "food",
    "The Lovat Hotel & Restaurant": "hotel",
    "Gellions Bar": "food",
    "Skyeskyns": "sight",
    "Behind the Radar": "food",
    "Ben Nevis Distillery": "distillery",
    "Jupiter Artland": "sight",
    "Bealach na Ba Viewpoint": "nature",
    "Tomatin": "distillery",
    "Parkplatz Plodda Falls": "practical",
    "Isle of Jura": "nature",
    "Apple Cross Beach": "nature",
    "Waterfall": "nature",
    "East Beach Car Park": "practical",
    "Raigmore Hospital Emergency Department": "practical",
    "Dewar's Aberfeldy Distillery": "distillery",
    "The Old Mill Inn": "food",
    "Highland Wildlife Park": "sight",
    "Corrimoney church": "sight",
    "The Scotch Whisky Experience": "sight",
    "Pulteney": "distillery",
    "Glenmorangie": "distillery",
    "WDC Scottish Dolphin Centre": "sight",
    "The Lock Inn": "food",
    "The Boatshed": "food",
    "Ardmair Beach": "nature",
    "Suidhe Viewpoint": "nature",
    "The Victorian Market": "sight",
    "Cramond Island": "nature",
    "Belford Hospital": "practical",
    "Dolphin View Point": "nature",
    "Landmark Forest Adventure Park": "sight",
    "Rothiemurchus": "nature",
    "Caol Ila": "distillery",
    "Salmon Ladder at Pitlochry Dam": "sight",
    "Scottish Antiques & Arts Centre": "practical",
    "The Dundonnell Hotel": "hotel",
    "Rubha Hunish": "nature",
    "Saint Mary & Saint Finnan Church": "sight",
    "Balmoral Castle": "sight",
    "Otter Hide": "nature",
    "Brennerei Lagavulin": "distillery",
    "Hootananny": "food",
    "Bothy Restaurant & Bar": "food",
}

HIGHLIGHT_CATS = {"sight", "distillery", "nature"}
SHORT_CATS = {"food", "hotel", "practical"}


def slugify(name):
    s = name.lower()
    s = re.sub(r"[^a-z0-9äöüßàèìòù]+", "-", s)
    return s.strip("-")


def parse():
    tree = ET.parse(KML)
    root = tree.getroot()
    seen = set()
    points = []
    unmatched = []
    for pm in root.iter("{http://www.opengis.net/kml/2.2}Placemark"):
        name_el = pm.find("k:name", NS)
        desc_el = pm.find("k:description", NS)
        coord_el = pm.find("k:Point/k:coordinates", NS)
        if name_el is None or coord_el is None:
            continue
        name = (name_el.text or "").strip()
        lon, lat = coord_el.text.strip().split(",")[:2]
        lat, lon = round(float(lat), 6), round(float(lon), 6)
        # Persoenliche Notiz = Beschreibung ohne Google-Maps-URLs
        note = ""
        if desc_el is not None and desc_el.text:
            lines = [l.strip() for l in desc_el.text.splitlines()
                     if l.strip() and "google.com/maps" not in l]
            note = " ".join(lines).strip()
        # Deduplizieren ueber (Name, gerundete Koordinaten auf ~100 m)
        key = (name, round(lat, 3), round(lon, 3))
        if key in seen:
            continue
        seen.add(key)
        if name not in CATEGORY:
            unmatched.append(name)
            continue
        cat = CATEGORY[name]
        points.append({
            "id": slugify(name),
            "name": name,
            "lat": lat,
            "lon": lon,
            "category": cat,
            "textType": "long" if cat in HIGHLIGHT_CATS else "short",
            "note": note,
        })
    return points, unmatched


def main():
    points, unmatched = parse()
    if unmatched:
        print("UNKATEGORISIERT:", file=sys.stderr)
        for u in unmatched:
            print("  -", u, file=sys.stderr)
        sys.exit(1)
    # IDs auf Eindeutigkeit pruefen
    ids = [p["id"] for p in points]
    dupes = {i for i in ids if ids.count(i) > 1}
    if dupes:
        print("DOPPELTE IDS:", dupes, file=sys.stderr)
        sys.exit(1)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(points, ensure_ascii=False, indent=1), encoding="utf-8")
    counts = {}
    for p in points:
        counts[p["category"]] = counts.get(p["category"], 0) + 1
    print(f"{len(points)} Punkte geschrieben nach {OUT}")
    print("Kategorien:", json.dumps(counts, ensure_ascii=False))
    long_count = sum(1 for p in points if p["textType"] == "long")
    print(f"Laange Texte: {long_count}, kurze Texte: {len(points) - long_count}")


if __name__ == "__main__":
    main()
