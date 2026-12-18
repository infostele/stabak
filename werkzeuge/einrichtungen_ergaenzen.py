#!/usr/bin/env python3
"""Datenbasis ergänzen (Stand 18.12.2026): Anschriften, Unterkunftskapazitäten, neue Kategorien.

1. Fehlende Anschriften: Einträge mit Koordinate, aber ohne Straße, erhalten die nächste amtliche
   Hauskoordinate derselben Gemeinde, wenn sie höchstens 40 m entfernt ist
   (Hauskoordinaten RLP © GeoBasis-DE / LVermGeo RLP, dl-de/by-2-0). Nur für Gebäude-Einrichtungen,
   nicht für Rettungspunkte im Wald, Versorgungsanlagen oder Freiflächen.
2. Unterkünfte:
   a) Betten bzw. Personen aus dem Beschreibungstext der touristischen Anbieter (DataHub RLP,
      Rheinland-Pfalz Tourismus, Text CC BY-SA 4.0). Höchste genannte Zahl, Anbieterangabe.
   b) Hallen und Gemeindehäuser: Grundfläche des Gebäudes aus den Hausumringen RLP
      (dl-de/by-2-0). Daraus rechnerische Notunterkunfts-Kapazität:
      Grundfläche × 0,7 (Annahme nutzbarer Anteil) ÷ 4,5 m² je Person (Planungswert; der
      Sphere-Mindeststandard liegt bei 3,5 m² überdachter Fläche je Person). Ausdrücklich Annahme.
3. Neue Kategorien aus Overture Maps places (nicht amtlich, gekennzeichnet "ungeprüft"):
   EGH Einrichtungen für Menschen mit Behinderungen (Lebenshilfe, Werkstätten, Wohnheime,
       Förderschulen), nur im Kreis, ohne Dubletten zu PFL/SCH.
   LWB Landwirtschaftliche Betriebe (Kategorie farm, agricultural_service, Namen mit Hof/Landwirtschaft).

Aufruf:
    python3 werkzeuge/einrichtungen_ergaenzen.py <Datenbasis> <HAUSKOORDINATEN_RP_hk.csv> <gebaeude_hu.shp> <overture_places.parquet>
Sicherung vorher nach 05_Pruefung/Sicherungen/. Nichts wird erfunden; jede Ergänzung trägt Quelle und Prüfstatus.
"""
import csv, datetime, json, math, os, re, shutil, sys
sys.path.insert(0, os.path.dirname(__file__))
from gebaeude_hochwasser import utm32_zu_wgs84

HEUTE = datetime.date.today().isoformat()
Q_HK = "Hauskoordinaten RLP © GeoBasis-DE / LVermGeo RLP (dl-de/by-2-0)"
Q_HU = "Hausumringe RLP © GeoBasis-DE / LVermGeo RLP (dl-de/by-2-0)"
OHNE_ANSCHRIFT_SINNVOLL = {"FOR", "VER", "FRE", "AMT", "NOT", "GEW", "VRK", "NAB"}


def wgs84_zu_utm32(lat, lon):
    """Umkehrung von utm32_zu_wgs84 per Newton-Verfahren (Genauigkeit < 1 cm)."""
    e, n = 500000 + (lon - 9) * 111320 * math.cos(math.radians(lat)), lat * 110950
    for _ in range(8):
        la, lo = utm32_zu_wgs84(e, n)
        la1, lo1 = utm32_zu_wgs84(e + 1, n)
        la2, lo2 = utm32_zu_wgs84(e, n + 1)
        a, b, c, d = lo1 - lo, lo2 - lo, la1 - la, la2 - la  # d(lon)/de, d(lon)/dn, d(lat)/de, d(lat)/dn
        det = a * d - b * c
        dl, dp = lon - lo, lat - la
        e += (d * dl - b * dp) / det
        n += (-c * dl + a * dp) / det
    return e, n


def lies(pfad):
    with open(pfad, encoding="utf-8-sig") as f:
        r = csv.DictReader(f, delimiter=";")
        return r.fieldnames, list(r)


def schreibe(pfad, felder, rows):
    with open(pfad, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=felder, delimiter=";", extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)


def luecke_weg(r, feld):
    r["luecken"] = "; ".join(x for x in (r.get("luecken") or "").split("; ") if x and x.strip() != feld)


def main():
    basis, hk_csv, hu_shp, overture = sys.argv[1:5]
    kat = os.path.join(basis, "01_Kategorien")
    sich = os.path.join(basis, "05_Pruefung", "Sicherungen", "vor_einrichtungen_ergaenzen_" + datetime.datetime.now().strftime("%Y-%m-%d_%H%M"))
    os.makedirs(sich, exist_ok=True)
    for fn in os.listdir(kat):
        if fn.endswith(".csv"):
            shutil.copy2(os.path.join(kat, fn), sich)
    print("Sicherung:", sich)

    gemeinden = {r["ags"]: r for r in lies(os.path.join(basis, "00_Stamm", "gemeinden.csv"))[1]}

    # ---------- Hauskoordinaten (Gitter 100 m)
    gitter = {}
    with open(hk_csv, encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter=";"):
            if r["kreisschl"] != "32" or r["regbezschl"] != "1":
                continue
            e, n = float(r["ostwert"]), float(r["nordwert"])
            gitter.setdefault((int(e // 100), int(n // 100)), []).append((e, n, "07132" + r["gmdschl"], r["str"], r["hnr"] + (r["adz"] or ""), r["gmd"], r["ott"]))
    print("Hauskoordinaten im Kreis:", sum(len(v) for v in gitter.values()))

    def naechste_adresse(lat, lon, ags, max_m=40):
        e, n = wgs84_zu_utm32(lat, lon)
        best = None
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for a in gitter.get((int(e // 100) + dx, int(n // 100) + dy), []):
                    if ags and a[2] != ags:
                        continue
                    d = math.hypot(a[0] - e, a[1] - n)
                    if d <= max_m and (best is None or d < best[0]):
                        best = (d, a)
        return best

    # ---------- 1. Anschriften
    stat = {}
    for fn in sorted(os.listdir(kat)):
        k = fn.split("_")[0]
        if not fn.endswith(".csv") or k in OHNE_ANSCHRIFT_SINNVOLL:
            continue
        felder, rows = lies(os.path.join(kat, fn))
        if not felder or "strasse" not in felder or "lat" not in felder:
            continue
        n = 0
        for r in rows:
            if (r.get("strasse") or "").strip() or not r.get("lat"):
                continue
            treffer = naechste_adresse(float(r["lat"]), float(r["lon"]), r.get("ags") or None)
            if not treffer:
                continue
            d, a = treffer
            r["strasse"] = f"{a[3]} {a[4]}"
            if not r.get("ort"):
                r["ort"] = a[6] or a[5]
            if not r.get("plz"):
                r["plz"] = ""  # Hauskoordinaten enthalten keine Postleitzahl
            hinweis = f"Anschrift = nächste amtliche Hauskoordinate ({round(d)} m von der Koordinate), {Q_HK}, ergänzt {HEUTE}, ungeprüft."
            r["bemerkung"] = ((r.get("bemerkung") or "") + " " + hinweis).strip()
            luecke_weg(r, "strasse")
            n += 1
        if n:
            schreibe(os.path.join(kat, fn), felder, rows)
            stat[fn] = n
    print("Anschriften ergänzt:", stat)

    # ---------- 2a. Betten aus DataHub-Beschreibungen
    raw = open(os.path.join(basis, "04_Quellen_Rohdaten", "UNT_unterkuenfte-datahub_2026-12-09.js.txt"), encoding="utf-8").read()
    try:
        raw = raw.encode("cp1252", errors="ignore").decode("utf-8", errors="ignore")
    except Exception:
        pass
    dh = json.loads(re.search(r"var neu = (\[.*?\]);\n", raw, re.S).group(1))
    muster = re.compile(r"(?:bis zu |für |max(?:imal)?\.? )?(\d{1,3})\s*(?:Gäste|Gästebetten|Betten|Schlafplätze|Personen|Pers\.)", re.I)

    def zahl(text):
        z = [int(m.group(1)) for m in muster.finditer(text or "") if 0 < int(m.group(1)) <= 400]
        return max(z) if z else None

    felder, unt = lies(os.path.join(kat, "UNT_unterkuenfte.csv"))
    for neu in ("betten", "betten_quelle", "grundflaeche_m2"):
        if neu not in felder:
            felder.append(neu)
    def nn(s):
        return re.sub(r"[^a-z0-9]", "", (s or "").lower())
    nb = ng = 0
    for r in unt:
        if "DataHub" in (r.get("quelle_stelle") or "") or "datahub" in (r.get("quelle_url") or "").lower():
            kand = [x for x in dh if nn(x["name"]) == nn(r["name"]) or (x.get("lat") and r.get("lat") and abs(float(x["lat"]) - float(r["lat"])) < 0.0003 and abs(float(x["lng"]) - float(r["lon"])) < 0.0004)]
            for x in kand:
                z = zahl(x.get("description"))
                if z:
                    r["betten"] = str(z)
                    r["betten_quelle"] = "Anbieterbeschreibung DataHub RLP / Rheinland-Pfalz Tourismus (Text CC BY-SA 4.0), höchste genannte Gäste-/Bettenzahl, ungeprüft"
                    if not r.get("personenkapazitaet"):
                        r["personenkapazitaet"] = str(z)
                        r["kapazitaet_rechenweg"] = "Gäste laut Anbieterbeschreibung (touristische Belegung, nicht Notunterkunft)"
                        luecke_weg(r, "personenkapazitaet")
                    nb += 1
                    break

    # ---------- 2b. Grundflächen aus Hausumringen (Hallen, Gemeindehäuser, Schwimmbäder nur Fläche)
    import shapefile
    from shapely.geometry import Point, shape
    from shapely.strtree import STRtree
    ziele = [r for r in unt if r.get("lat") and re.search(r"halle|gemeindehaus|bürgerhaus|kirche|schwimmbad|herberge", (r.get("unterkategorie") or "") + " " + (r.get("name") or ""), re.I)]
    pts = {id(r): Point(*wgs84_zu_utm32(float(r["lat"]), float(r["lon"]))) for r in ziele}
    rd = shapefile.Reader(hu_shp, encoding="utf-8")
    namen = [f[0] for f in rd.fields[1:]]
    i_ags, i_gfk = namen.index("AGS"), namen.index("GFK")
    if pts:
        minx = min(p.x for p in pts.values()) - 200; maxx = max(p.x for p in pts.values()) + 200
        miny = min(p.y for p in pts.values()) - 200; maxy = max(p.y for p in pts.values()) + 200
    geoms, infos = [], []
    for i, sr in enumerate(rd.iterShapeRecords()):
        rec = sr.record
        if not rec[i_ags].startswith("07132"):
            continue
        bx = sr.shape.bbox
        if bx[2] < minx or bx[0] > maxx or bx[3] < miny or bx[1] > maxy:
            continue
        g = shape(sr.shape.__geo_interface__)
        geoms.append(g); infos.append(rec[i_gfk])
    baum = STRtree(geoms)
    funktionen = json.load(open(os.path.join(os.path.dirname(__file__), "alkis_gebaeudefunktion.json"), encoding="utf-8"))
    for r in ziele:
        p = pts[id(r)]
        idx = baum.query(p.buffer(25))
        best = None
        for j in idx:
            d = geoms[j].distance(p)
            if d <= 25 and (best is None or d < best[0] or (d == best[0] and geoms[j].area > geoms[best[1]].area)):
                best = (d, j)
        if best is None:
            continue
        flaeche = round(geoms[best[1]].area)
        if flaeche < 60:
            continue
        gfk = (infos[best[1]] or "").split("_")[-1]
        r["grundflaeche_m2"] = str(flaeche)
        art = (r.get("unterkategorie") or "").lower()
        notiz = f"Grundfläche {flaeche} m² aus {Q_HU} (Gebäude {round(best[0])} m von der Koordinate, Funktion {funktionen.get(gfk, gfk)}), ergänzt {HEUTE}."
        geeignet = re.search(r"halle|bürgerhaus|gemeindehaus|dorfgemeinschaftshaus|herberge", art + " " + r["name"].lower()) and not re.search(r"schwimmbad|hallenbad|stadion|sportpark|festplatz|sportplatz|rasensport|skate|arena|chorgruppe|kirche\b|pfarrkirche|dom\b|camping|hotel", art + " " + r["name"].lower())
        if r["name"].lower().startswith(("ev. kirche", "evangelische kirche ")):
            geeignet = False
        if geeignet and not r.get("personenkapazitaet"):
            kap = int(flaeche * 0.7 / 4.5)
            r["personenkapazitaet"] = str(kap)
            r["kapazitaet_rechenweg"] = f"rechnerisch: {flaeche} m² Grundfläche × 0,7 nutzbar ÷ 4,5 m² je Person = {kap} (Annahme, Begehung erforderlich; eine Etage angenommen)"
            luecke_weg(r, "personenkapazitaet")
        if not r.get("nutzflaeche_m2"):
            luecke_weg(r, "nutzflaeche_m2")
        r["bemerkung"] = ((r.get("bemerkung") or "") + " " + notiz).strip()
        ng += 1
    schreibe(os.path.join(kat, "UNT_unterkuenfte.csv"), felder, unt)
    print(f"Unterkünfte: Betten aus Beschreibung {nb}, Grundfläche {ng}")

    # ---------- 3. Neue Kategorien aus Overture
    import pyarrow.parquet as pq
    from shapely import wkb
    kreis = shape(json.load(open(os.path.join(basis, "03_Karten", "Grenzen", "kreis_altenkirchen.geojson"), encoding="utf-8"))["features"][0]["geometry"])
    gem_geo = [(f["properties"], shape(f["geometry"])) for f in json.load(open(os.path.join(basis, "03_Karten", "Grenzen", "gemeinden_altenkirchen.geojson"), encoding="utf-8"))["features"]]

    def gemeinde_von(lon, lat):
        p = Point(lon, lat)
        for props, g in gem_geo:
            if g.contains(p):
                ags = "07132" + str(props.get("gmdesch", ""))[3:] if props.get("gmdesch") else props.get("ags", "")
                return gemeinden.get(ags) or {"ags": ags, "name": props.get("gemeinde", ""), "verbandsgemeinde": ""}
        return None

    _, pfl = lies(os.path.join(kat, "PFL_pflege_betreuung.csv"))
    _, sch = lies(os.path.join(kat, "SCH_schulen.csv"))
    vorhanden = [(nn(r["name"]), float(r["lat"]), float(r["lon"])) for r in pfl + sch if r.get("lat")]

    def dublette(name, lat, lon):
        return any((n[:12] == nn(name)[:12]) or (abs(la - lat) < 0.0008 and abs(lo - lon) < 0.0012 and (set(nn(name)) & set(n))) for n, la, lo in vorhanden if abs(la - lat) < 0.01)

    egh_re = re.compile(r"lebenshilfe|behindert|westerwald-werkst|werkst[aä]tten? (für|der lebenshilfe)|heilp[aä]dagog|f[oö]rderschul|eingliederung|inklusionsbetrieb|wohnheim f[uü]r|tagesf[oö]rderst", re.I)
    egh_nein = re.compile(r"marketing|büro|tischler|uhren|kreativ|studier|student|tanz|lauf|caf[eé]|mediale|ergotherap|dipl|heilpädagogin|lotsen", re.I)
    lwb_re = re.compile(r"landwirtschaft|bauernhof|\bhof\b|hof [A-ZÄÖÜ]|milchvieh|viehhaltung|agrar|lohnunternehm|schäferei|geflügel|hofladen|reiterhof|pferdehof", re.I)
    t = pq.read_table(overture).to_pylist()
    kopf = ["kennung", "kategorie", "unterkategorie", "name", "traeger_betreiber", "strasse", "plz", "ort", "ortsteil", "ags", "ortsgemeinde", "verbandsgemeinde", "lat", "lon", "koord_quelle", "koord_genauigkeit", "telefon", "telefon_24h", "funktions_email", "internet", "zustaendige_stabsfunktion", "quelle_stelle", "quelle_url", "quelle_stand", "abrufdatum", "pruefstatus", "sicherheitsgrad", "zweitquelle_url", "luecken", "bemerkung"]
    neu = {"EGH": [], "LWB": []}
    for r in t:
        name = ((r.get("names") or {}).get("primary") or "").strip()
        if not name or (r.get("confidence") or 0) < 0.5 or (r.get("operating_status") or "open") != "open":
            continue
        cat = r.get("basic_category") or ""
        if egh_re.search(name) and not egh_nein.search(name):
            k = "EGH"
        elif cat in ("farm", "agricultural_service") or (lwb_re.search(name) and cat in ("farm", "agricultural_service", "", "specialty_store", "food_and_beverage_store", "equestrian_facility", "horse_riding")):
            k = "LWB"
        else:
            continue
        if k == "LWB" and re.search(r"oberfl|group|versuchsfeld", name, re.I):
            continue
        g = wkb.loads(r["geometry"]) if isinstance(r["geometry"], (bytes, bytearray)) else None
        if g is None or not kreis.contains(g):
            continue
        lat, lon = g.y, g.x
        if k == "EGH" and dublette(name, lat, lon):
            continue
        gm = gemeinde_von(lon, lat) or {}
        adr = (r.get("addresses") or [{}])[0] or {}
        tel = next((p for p in (r.get("phones") or []) if not re.match(r"^\+?49\s?1[5-7]|^01[5-7]", p.replace(" ", ""))), "")
        unterk = {"EGH": "Einrichtung für Menschen mit Behinderungen (laut Name)", "LWB": "Landwirtschaftlicher Betrieb (laut Quelle)"}[k]
        if k == "LWB" and re.search(r"lohnunternehm|landmaschin|agrarhandel|agrar forst|forstservice", name, re.I):
            unterk = "Agrardienstleister / Landtechnik (Gerät möglich)"
        elif k == "LWB" and re.search(r"forst", name, re.I):
            unterk = "Forstbetrieb"
        elif k == "LWB" and re.search(r"pferd|reit|alpaka", name, re.I):
            unterk = "Tierhaltung (Pferde, Alpakas)"
        strasse = adr.get("freeform") or ""
        if "+" in strasse:
            strasse = ""
        neu[k].append({
            "kategorie": k, "unterkategorie": unterk, "name": name, "strasse": strasse, "plz": adr.get("postcode") or "",
            "ort": adr.get("locality") or "", "ags": gm.get("ags", ""), "ortsgemeinde": gm.get("name", ""), "verbandsgemeinde": gm.get("verbandsgemeinde", ""),
            "lat": f"{lat:.6f}", "lon": f"{lon:.6f}", "koord_quelle": "Overture Maps places", "koord_genauigkeit": "Adresse laut Quelle",
            "telefon": tel, "funktions_email": "", "internet": (r.get("websites") or [""])[0],
            "zustaendige_stabsfunktion": "Soziales und Jugend" if k == "EGH" else "Veterinäramt",
            "quelle_stelle": "Overture Maps Foundation, places 2026-12-16.0 (nicht amtlich)", "quelle_url": "https://overturemaps.org/", "quelle_stand": "2026-12-16", "abrufdatum": HEUTE,
            "pruefstatus": "ungeprüft", "sicherheitsgrad": "unsicher", "zweitquelle_url": "overture:" + r["id"],
            "luecken": "Plätze/Bewohner; Leitung; 24-h-Erreichbarkeit" if k == "EGH" else "Tierbestand; Ansprechpartner; Gerät",
            "bemerkung": f"Offene Sammelquelle, nicht amtlich und nicht vor Ort geprüft. Kategorie laut Quelle: {cat or '–'}. Gemeinde aus Koordinate und amtlicher Grenze. Mobilnummern nicht übernommen."})
    for k, rows in neu.items():
        rows.sort(key=lambda x: (x["ags"], x["name"]))
        zaehl = {}
        for x in rows:
            zaehl[x["ags"]] = zaehl.get(x["ags"], 0) + 1
            x["kennung"] = f"{k}-{x['ags'] or '07132000'}-{zaehl[x['ags']]:03d}"
        fn = {"EGH": "EGH_einrichtungen_behinderung.csv", "LWB": "LWB_landwirtschaft.csv"}[k]
        schreibe(os.path.join(kat, fn), kopf, rows)
        print(k, len(rows), "->", fn)


if __name__ == "__main__":
    main()
