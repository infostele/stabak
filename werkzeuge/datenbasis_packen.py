#!/usr/bin/env python3
"""Packt den Ordner "Datenbasis" in eine einzige JSON-Datei für das Stabsportal.

Aufruf:  python3 datenbasis_packen.py <Pfad/zum/Ordner/Datenbasis> <Zieldatei.json> [--oeffentlich]

Die Paketdatei enthält interne Daten (Telefonnummern, Amtsträger, ungeprüfte Einträge).
--oeffentlich erzeugt die Fassung für die öffentliche Seite (Entscheidung WF 18.12.2026):
Mobilfunknummern werden entfernt, sonst bleibt der Inhalt gleich. Daneben entsteht stand.json,
an dem die Arbeitsplätze erkennen, ob eine neuere Fassung vorliegt.
Nur Python-Standardbibliothek.
"""
import csv, json, os, re, sys, datetime

KARTEN = {
    "03_Karten/Grenzen/gemeinden_altenkirchen.geojson": "gemeinden",
    "03_Karten/Grenzen/verbandsgemeinden_altenkirchen.geojson": "vg",
    "03_Karten/Grenzen/kreis_altenkirchen.geojson": "kreis",
    "03_Karten/GEW/pegel_messstellen.geojson": "pegel",
    "03_Karten/GEW/uesg_gesetzlich.geojson": "uesg",
    "03_Karten/VRK/dlm_strassenachse.geojson": "strassen",
    "03_Karten/STAMM/wohnplaetze.geojson": "wohnplaetze",
}


def lies_csv(pfad):
    with open(pfad, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.reader(f, delimiter=";"))
    if not rows:
        return []
    kopf = [k.strip() for k in rows[0]]
    out = []
    for r in rows[1:]:
        if not any(x.strip() for x in r):
            continue
        out.append({k: (r[i].strip() if i < len(r) else "") for i, k in enumerate(kopf) if k})
    return out


def strassen_reduzieren(gj):
    seg = []
    for f in gj.get("features", []):
        bez = (f.get("properties") or {}).get("bez")
        if not bez or not re.match(r"^[BLK]\d", bez):
            continue
        g = f.get("geometry") or {}
        linien = [g["coordinates"]] if g.get("type") == "LineString" else g.get("coordinates", []) if g.get("type") == "MultiLineString" else []
        for l in linien:
            seg.append({"bez": bez, "nam": f["properties"].get("nam") or "", "im_kreis": f["properties"].get("im_kreis"),
                        "c": [[round(y, 5), round(x, 5)] for x, y in l]})
    return {"reduziert": True, "segmente": seg}


def packen(basis):
    d = {"meta": {"quelle": "Paket aus " + os.path.abspath(basis), "gepackt": datetime.datetime.now().isoformat(timespec="seconds"), "dateien": 0},
         "kat": {}, "profile": {}, "geo": {}, "auswertungen": {}, "extra": {}, "luecken": []}
    j = lambda *p: os.path.join(basis, *p)
    for name, key in [("gemeinden.csv", "gemeinden"), ("verbandsgemeinden.csv", "vgs"), ("gemeindeteile.csv", "teile"), ("bevoelkerung_alter_je_gemeinde.csv", "bev")]:
        if os.path.exists(j("00_Stamm", name)):
            d[key] = lies_csv(j("00_Stamm", name)); d["meta"]["dateien"] += 1
    for fn in sorted(os.listdir(j("01_Kategorien"))):
        if not re.match(r"^[A-Z]{2,3}_.*\.csv$", fn):
            continue
        rows = lies_csv(j("01_Kategorien", fn))
        name, k = fn[:-4], fn.split("_")[0]
        if (rows and "kennung" in rows[0]) or (k == "NAB" and "grenznaehe" in name):
            d["kat"].setdefault(k, []).extend({**r, "_datei": name, "kategorie": r.get("kategorie") or k} for r in rows)
        else:
            d["extra"][name] = rows
        d["meta"]["dateien"] += 1
    if os.path.isdir(j("02_Ortsprofile")):
        for fn in os.listdir(j("02_Ortsprofile")):
            m = re.match(r"OP-(\d+)\.md$", fn)
            if m:
                d["profile"][m.group(1)] = open(j("02_Ortsprofile", fn), encoding="utf-8").read()
    if os.path.isdir(j("07_Auswertungen")):
        for fn in os.listdir(j("07_Auswertungen")):
            if fn.endswith(".csv"):
                d["auswertungen"][fn[:-4]] = lies_csv(j("07_Auswertungen", fn))
            elif fn == "Szenario_Grundlagen.json":
                with open(j("07_Auswertungen", fn), encoding="utf-8") as fh:
                    d["szenario"] = json.load(fh)
    if os.path.exists(j("05_Pruefung", "Lueckenliste_Stufe1_gesamt.csv")):
        d["luecken"] = lies_csv(j("05_Pruefung", "Lueckenliste_Stufe1_gesamt.csv"))
    if os.path.exists(j("06_Dienste", "mastr", "netzbetreiber_je_gemeinde.csv")):
        d["extra"]["netzbetreiber"] = lies_csv(j("06_Dienste", "mastr", "netzbetreiber_je_gemeinde.csv"))
    for rel, key in KARTEN.items():
        p = j(*rel.split("/"))
        if os.path.exists(p):
            gj = json.load(open(p, encoding="utf-8"))
            d["geo"][key] = strassen_reduzieren(gj) if key == "strassen" else gj
            d["meta"]["dateien"] += 1
    d["meta"]["eintraege"] = sum(len(v) for v in d["kat"].values())
    return d


MOBIL = re.compile(r"(?:\+49[\s/-]*|0049[\s/-]*|\b0)1[5-7]\d(?:[\s/.-]*\d){6,9}")


def mobil_entfernen(obj, zaehler):
    """Entfernt Mobilfunknummern (015x, 016x, 017x) aus allen Textfeldern."""
    if isinstance(obj, dict):
        return {k: mobil_entfernen(v, zaehler) for k, v in obj.items()}
    if isinstance(obj, list):
        return [mobil_entfernen(v, zaehler) for v in obj]
    if isinstance(obj, str) and MOBIL.search(obj):
        zaehler[0] += len(MOBIL.findall(obj))
        return MOBIL.sub("[Mobilnummer nicht veröffentlicht]", obj)
    return obj


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    oeffentlich = "--oeffentlich" in sys.argv
    if len(args) != 2:
        print(__doc__); sys.exit(1)
    daten = packen(args[0])
    if oeffentlich:
        z = [0]
        for k in ("kat", "extra", "profile", "auswertungen"):
            daten[k] = mobil_entfernen(daten[k], z)
        daten["meta"]["quelle"] = "Veröffentlichte Datenbasis"
        daten["meta"]["hinweis"] = "Mobilnummern entfernt. Enthält ungeprüfte Einträge (Feld pruefstatus beachten)."
        print(f"Öffentliche Fassung: {z[0]} Mobilnummern entfernt")
    with open(args[1], "w", encoding="utf-8") as f:
        json.dump(daten, f, ensure_ascii=False, separators=(",", ":"))
    stand = os.path.join(os.path.dirname(os.path.abspath(args[1])), "stand.json")
    with open(stand, "w", encoding="utf-8") as f:
        json.dump({"gepackt": daten["meta"]["gepackt"], "eintraege": daten["meta"]["eintraege"]}, f)
    print(f"{daten['meta']['eintraege']} Einträge, {daten['meta']['dateien']} Dateien -> {args[1]} ({os.path.getsize(args[1]) // 1024} kB)")
