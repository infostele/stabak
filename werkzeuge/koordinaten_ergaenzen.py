#!/usr/bin/env python3
"""Fehlende Koordinaten in der Datenbasis aus amtlichen Daten ergänzen.

Stufe 1 – Anschrift: Abgleich Straße + Hausnummer + Gemeinde mit den Hauskoordinaten RLP
           (LVermGeo, Open Data, dl-de/by-2-0):
           https://geobasis-rlp.de/data/hk/current/zip/HAUSKOORDINATEN_RP.zip
Stufe 2 – Gebäudefunktion (nur Kitas, Schulen, Feuerwehr ohne Anschrift): Hausumringe RLP mit
           ALKIS-Gebäudefunktion 3065 Kita, 3021/3022 Schule, 3072 Feuerwehr. Zugeordnet wird nur,
           wenn in der Gemeinde genau so viele Gebäudegruppen dieser Funktion liegen wie Einträge
           ohne Koordinate (bei 1:1 eindeutig). Sonst bleibt die Lücke offen.
Nichts wird geschätzt oder erfunden. Jede Koordinate trägt Quelle und Genauigkeit.

Aufruf:
    python3 werkzeuge/koordinaten_ergaenzen.py <Datenbasis> <HAUSKOORDINATEN_RP_hk.csv> [<gebaeude_hu.shp>]
Vorher wird eine Sicherung nach 05_Pruefung/Sicherungen/ geschrieben.
"""
import csv, datetime, glob, math, os, re, shutil, sys
sys.path.insert(0, os.path.dirname(__file__))
from gebaeude_hochwasser import utm32_zu_wgs84

Q_HK = "Hauskoordinaten RLP © GeoBasis-DE / LVermGeo RLP (dl-de/by-2-0), Abgleich über Anschrift"
Q_HU = "Hausumringe RLP © GeoBasis-DE / LVermGeo RLP (dl-de/by-2-0), Gebäudefunktion {f}, einziges passendes Gebäude in der Gemeinde"


def norm_str(s):
    s = (s or "").lower().strip()
    s = s.replace("ß", "ss").replace("ä", "ae").replace("ö", "oe").replace("ü", "ue")
    s = re.sub(r"str\.?$|strasse$", "str", s)
    s = re.sub(r"str\.?\s", "str ", s)
    s = re.sub(r"strasse\b", "str", s)
    s = re.sub(r"[^a-z0-9]", "", s)
    return s


def zerlege(strasse):
    """'Siegener Straße 26a' -> ('siegenerstr', '26', 'a'); Bereiche '2-4' -> erste Nummer."""
    m = re.match(r"^(.*?)[\s,]+(\d+)\s*([a-zA-Z]?)\b", (strasse or "").strip())
    if not m:
        return None
    return norm_str(m.group(1)), m.group(2), m.group(3).lower()


def main():
    basis, hk_csv = sys.argv[1], sys.argv[2]
    hu_shp = sys.argv[3] if len(sys.argv) > 3 else None
    kat = os.path.join(basis, "01_Kategorien")
    stempel = datetime.datetime.now().strftime("%Y-%m-%d_%H%M")
    sich = os.path.join(basis, "05_Pruefung", "Sicherungen", f"vor_koordinaten_ergaenzen_{stempel}")
    os.makedirs(sich, exist_ok=True)

    # Gemeindenamen -> AGS (Hauskoordinaten haben gmdschl dreistellig im Kreis 07132)
    gem = {r["ags"]: r["name"] for r in csv.DictReader(open(os.path.join(basis, "00_Stamm", "gemeinden.csv"), encoding="utf-8-sig"), delimiter=";")}

    adr = {}
    with open(hk_csv, encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter=";"):
            if r["kreisschl"] != "32" or r["regbezschl"] != "1":
                continue
            ags = "07132" + r["gmdschl"]
            k = (ags, norm_str(r["str"]), r["hnr"], (r["adz"] or "").lower())
            adr[k] = (float(r["ostwert"]), float(r["nordwert"]))
    print("Hauskoordinaten im Kreis:", len(adr))

    hu = {}
    if hu_shp:
        import shapefile
        rd = shapefile.Reader(hu_shp, encoding="utf-8")
        fn = [f[0] for f in rd.fields[1:]]
        i_ags, i_gfk = fn.index("AGS"), fn.index("GFK")
        for i, rec in enumerate(rd.iterRecords()):
            if not rec[i_ags].startswith("07132"):
                continue
            f = (rec[i_gfk] or "").split("_")[-1]
            gruppe = {"3065": "KIT", "3021": "SCH", "3022": "SCH", "3072": "FW"}.get(f)
            if gruppe:
                bb = rd.shape(i).bbox
                hu.setdefault((rec[i_ags][:8], gruppe), []).append(((bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2, f))
        # benachbarte Gebäude (< 80 m) einer Funktion = eine Einrichtung
        for k, pts in hu.items():
            gruppen = []
            for p in pts:
                for g in gruppen:
                    if any(math.hypot(p[0] - q[0], p[1] - q[1]) < 80 for q in g):
                        g.append(p); break
                else:
                    gruppen.append([p])
            hu[k] = gruppen
        print("Gebäudegruppen Kita/Schule/Feuerwehr:", sum(len(v) for v in hu.values()))

    gesamt = {"anschrift": 0, "gebaeude": 0, "offen": 0}
    for pfad in sorted(glob.glob(os.path.join(kat, "*.csv"))):
        with open(pfad, encoding="utf-8-sig") as f:
            rows = list(csv.DictReader(f, delimiter=";"))
        if not rows or "lat" not in rows[0]:
            continue
        felder = list(rows[0].keys())
        kz = os.path.basename(pfad).split("_")[0]
        geaendert = 0
        offen_je_gem = {}
        for r in rows:
            if (r.get("lat") or "").strip():
                continue
            ags = (r.get("ags") or "").strip()
            if not ags.startswith("07132"):
                ags = next((a for a, n in gem.items() if n == (r.get("ortsgemeinde") or "").strip()), "")
            z = zerlege(r.get("strasse"))
            treffer = None
            if z and ags:
                treffer = adr.get((ags, z[0], z[1], z[2])) or adr.get((ags, z[0], z[1], ""))
            if treffer:
                la, lo = utm32_zu_wgs84(*treffer)
                r["lat"], r["lon"] = f"{la:.6f}", f"{lo:.6f}"
                r["koord_quelle"], r["koord_genauigkeit"] = Q_HK, "Hauskoordinate (Gebäude der Anschrift)"
                geaendert += 1; gesamt["anschrift"] += 1
            elif kz in ("KIT", "SCH", "FW") and ags:
                offen_je_gem.setdefault(ags, []).append(r)
        # Stufe 2: eindeutige Zuordnung über Gebäudefunktion
        for ags, liste in offen_je_gem.items():
            mit = [r for r in rows if (r.get("lat") or "").strip() and (r.get("ags") or "") == ags]
            gruppen = hu.get((ags, kz), [])
            # Gruppen, die schon eine Koordinate dieser Kategorie in der Nähe haben, sind vergeben
            frei = []
            for g in gruppen:
                gx = sum(p[0] for p in g) / len(g); gy = sum(p[1] for p in g) / len(g)
                la, lo = utm32_zu_wgs84(gx, gy)
                if not any(abs(float(m["lat"]) - la) < 0.0015 and abs(float(m["lon"]) - lo) < 0.0025 for m in mit):
                    frei.append((la, lo, g[0][2]))
            if len(liste) == 1 and len(frei) == 1:
                r = liste[0]; la, lo, f = frei[0]
                r["lat"], r["lon"] = f"{la:.6f}", f"{lo:.6f}"
                r["koord_quelle"], r["koord_genauigkeit"] = Q_HU.format(f=f), "Gebäudemitte laut Kataster, eindeutig"
                geaendert += 1; gesamt["gebaeude"] += 1
            else:
                gesamt["offen"] += len(liste)
        if geaendert:
            shutil.copy2(pfad, sich)
            with open(pfad, "w", encoding="utf-8-sig", newline="") as f:
                w = csv.DictWriter(f, fieldnames=felder, delimiter=";")
                w.writeheader(); w.writerows(rows)
            print(f"{os.path.basename(pfad)}: {geaendert} Koordinaten ergänzt")
    print("Ergebnis:", gesamt, "Sicherung:", sich)


if __name__ == "__main__":
    main()
