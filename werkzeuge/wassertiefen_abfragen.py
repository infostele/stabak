#!/usr/bin/env python3
"""Fragt amtliche Wassertiefen an Einrichtungen der Datenbasis ab (Hochwasser und Sturzflut, RLP).

Quelle: Wasserwirtschaftsverwaltung RLP, Geodienste (geodienste-wasser.rlp-umwelt.de), WMS GetFeatureInfo:
  HWGK:HQ10_akt_Land_utm32, HWGK:HQ100_akt_Land_utm32, HWGK:HQext_akt_Land_utm32   (Überflutungstiefen, cm)
  Sturzflut:Visdom_SRI07_1h_WaterDepth, _SRI10_1h_, _SRI10_4h_                      (Wassertiefe_in_cm)
Je Einrichtung werden der Punkt und vier Punkte im Abstand von ABSTAND_M abgefragt (Gebäude selbst sind
in den Rastern meist ohne Wert); gespeichert wird der größte Wert = Wassertiefe am Gebäude.

Aufruf: python3 wassertiefen_abfragen.py /pfad/Datenbasis   (Laufzeit je nach Anzahl 10–30 Minuten)
Ergebnis: 07_Auswertungen/Wassertiefen_Einrichtungen.csv
Nur Python-Standardbibliothek. Fragt höflich (etwa 3 Anfragen je Sekunde).
"""
import csv, json, math, os, sys, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

DIENST = "https://geodienste-wasser.rlp-umwelt.de/geoserver/ows"
EBENEN = [("hq10_cm", "HWGK:HQ10_akt_Land_utm32"), ("hq100_cm", "HWGK:HQ100_akt_Land_utm32"), ("hqextrem_cm", "HWGK:HQext_akt_Land_utm32"),
          ("sri7_1h_cm", "Sturzflut:Visdom_SRI07_1h_WaterDepth"), ("sri10_1h_cm", "Sturzflut:Visdom_SRI10_1h_WaterDepth"), ("sri10_4h_cm", "Sturzflut:Visdom_SRI10_4h_WaterDepth")]
KATEGORIEN = {"KRH", "PFL", "KIT", "SCH", "FW", "HIO", "POL", "BEH", "ANL", "UNT", "VER", "RIS", "TNK", "GES"}
ABSTAND_M = 12
PAUSE_S = 0.2
PARALLEL = 3  # gleichzeitige Anfragen; Dienst nicht überlasten


def abfrage(lat, lon):
    d = 1.5 / 111320  # 3 x 3 Pixel um den Punkt, etwa 1 m je Pixel
    dl = d / math.cos(math.radians(lat))
    q = {"service": "WMS", "version": "1.1.1", "request": "GetFeatureInfo", "layers": ",".join(e for _, e in EBENEN),
         "query_layers": ",".join(e for _, e in EBENEN), "styles": "", "srs": "EPSG:4326",
         "bbox": f"{lon - dl},{lat - d},{lon + dl},{lat + d}", "width": 3, "height": 3, "x": 1, "y": 1,
         "info_format": "application/json", "feature_count": 10}
    with urllib.request.urlopen(DIENST + "?" + urllib.parse.urlencode(q), timeout=40) as r:
        fs = json.load(r)["features"]
    werte = []
    for f in fs:
        p = f.get("properties") or {}
        v = p.get("GRAY_INDEX", p.get("Wassertiefe_in_cm"))
        werte.append(None if v is None or v < 0 or v >= 32767 else round(v))
    return werte


def main(basis):
    k = lambda *p: os.path.join(basis, *p)
    punkte = {}
    for fn in sorted(os.listdir(k("01_Kategorien"))):
        kat = fn.split("_")[0]
        if kat not in KATEGORIEN or not fn.endswith(".csv"):
            continue
        with open(k("01_Kategorien", fn), encoding="utf-8-sig") as f:
            for r in csv.DictReader(f, delimiter=";"):
                if r.get("kennung") and r.get("lat") and r.get("lon"):
                    if kat == "GES" and "apothek" not in (r.get("unterkategorie", "") + r.get("name", "")).lower() and "dialyse" not in (r.get("name", "") + r.get("unterkategorie", "")).lower():
                        continue  # bei Gesundheit nur Apotheken und Dialyse
                    punkte[r["kennung"]] = {"kennung": r["kennung"], "kategorie": kat, "unterkategorie": r.get("unterkategorie", ""), "name": r.get("name", ""),
                                            "ortsgemeinde": r.get("ortsgemeinde", ""), "lat": float(r["lat"].replace(",", ".")), "lon": float(r["lon"].replace(",", "."))}
    hq = k("07_Auswertungen", "Einrichtungen_in_Hochwassergefahrenflaechen.csv")
    if os.path.exists(hq):
        with open(hq, encoding="utf-8-sig") as f:
            for r in csv.DictReader(f, delimiter=";"):
                if r.get("kennung") and r.get("lat") and r["kennung"] not in punkte:
                    try:
                        punkte[r["kennung"]] = {"kennung": r["kennung"], "kategorie": r["kategorie"], "unterkategorie": r.get("unterkategorie", ""), "name": r.get("name", ""),
                                                "ortsgemeinde": r.get("ortsgemeinde", ""), "lat": float(r["lat"]), "lon": float(r["lon"])}
                    except ValueError:
                        pass
    print(f"{len(punkte)} Einrichtungen, je 5 Abfragen")
    ziel = k("07_Auswertungen", "Wassertiefen_Einrichtungen.csv")
    felder = ["kennung", "kategorie", "unterkategorie", "name", "ortsgemeinde", "lat", "lon"] + [n for n, _ in EBENEN] + ["abfrage_utc", "quelle"]
    jetzt = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    def eine(p):
        mx = [None] * len(EBENEN)
        dlat = ABSTAND_M / 111320
        dlon = dlat / math.cos(math.radians(p["lat"]))
        for la, lo in [(p["lat"], p["lon"]), (p["lat"] + dlat, p["lon"]), (p["lat"] - dlat, p["lon"]), (p["lat"], p["lon"] + dlon), (p["lat"], p["lon"] - dlon)]:
            w = [None] * len(EBENEN)
            for versuch in range(3):
                try:
                    w = abfrage(la, lo)
                    break
                except Exception:  # noqa
                    time.sleep(2 + versuch * 3)
            for j, v in enumerate(w[:len(EBENEN)]):
                if v is not None and (mx[j] is None or v > mx[j]):
                    mx[j] = v
            time.sleep(PAUSE_S)
        return {**p, **{n: ("" if v is None else v) for (n, _), v in zip(EBENEN, mx)}, "abfrage_utc": jetzt,
                "quelle": "Wasserwirtschaftsverwaltung RLP, Hochwasser- und Sturzflutgefahrenkarten (WMS GetFeatureInfo), Höchstwert am Gebäude"}

    rows = []
    with ThreadPoolExecutor(PARALLEL) as ex:
        for i, r in enumerate(ex.map(eine, punkte.values())):
            rows.append(r)
            if (i + 1) % 100 == 0:
                print(f"  {i + 1} von {len(punkte)}", flush=True)
                schreiben(ziel, felder, rows)
    schreiben(ziel, felder, rows)
    print(f"Geschrieben: {ziel}")


def schreiben(ziel, felder, rows):
    tmp = ziel + ".tmp"
    with open(tmp, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=felder, delimiter=";")
        w.writeheader()
        w.writerows(rows)
    os.replace(tmp, ziel)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
