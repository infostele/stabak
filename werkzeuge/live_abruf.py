#!/usr/bin/env python3
"""Ruft die amtlichen Live-Daten ab, die Browser nicht direkt laden dürfen (fehlende CORS-Freigabe):
Pegel RLP mit Verlauf und Vorhersage (hochwasser.rlp.de), Pegel NRW an der Sieg, BBK-Warnungen.
Schreibt <Ziel>/aktuell.json. Wird vom GitHub-Workflow vor jeder Veröffentlichung ausgeführt.
Nur öffentliche amtliche Daten, keine internen Daten. Nur Python-Standardbibliothek.

Aufruf: python3 live_abruf.py <Zielordner>
"""
import json, os, sys, urllib.request, datetime

UA = {"User-Agent": "Stabsportal-Abruf/1.0"}
PEGEL_RLP = {"27200500": "Betzdorf (Sieg)", "27250906": "Etzbach (Sieg)", "2721090000": "Niederschelden (Sieg)",
             "27220508": "Alsdorf (Heller)", "27230501": "Fahren (Daade)", "27240301": "Heimborn (Nister)",
             "27160100": "Seelbach (Wied)", "27160053": "Borod (Wied)"}
PEGEL_NRW = {"2721390000100": "Weidenau (Sieg)", "2721770000200": "Niederschelden (Sieg, NRW)", "2725910000100": "Eitorf (Sieg)"}
ARS = {"071320000000": "Landkreis Altenkirchen", "071430000000": "Westerwaldkreis", "071380000000": "Landkreis Neuwied",
       "059700000000": "Kreis Siegen-Wittgenstein", "059660000000": "Kreis Olpe", "053740000000": "Oberbergischer Kreis",
       "053820000000": "Rhein-Sieg-Kreis"}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def pegel_rlp():
    out = []
    try:
        cfg = get("https://hochwasser.rlp.de/api/v1/config").get("measurementsite", {})
    except Exception:
        cfg = {}
    for nr, name in PEGEL_RLP.items():
        r = {"nr": nr, "name": name}
        try:
            W = get(f"https://hochwasser.rlp.de/api/v1/measurement-site/{nr}").get("W") or {}
            reihe = (W.get("measurements") or [])[-96:]
            r.update(w_cm=W.get("yLast"), zeit=W.get("xLast"), meldehoehe=(cfg.get(nr) or {}).get("mh1"),
                     tendenz_1h_cm=(reihe[-1]["y"] - reihe[-5]["y"]) if len(reihe) > 4 else None,
                     reihe=reihe, vorhersage=W.get("predictions") or None)
        except Exception as e:
            r["fehler"] = str(e)[:200]
        out.append(r)
    return out


def pegel_nrw():
    out = []
    for nr, name in PEGEL_NRW.items():
        base = f"https://www.hochwasserportal.nrw/data/internet/stations/100/{nr}"
        r = {"nr": nr, "name": name}
        try:
            data = (get(base + "/S/week.json")[0].get("data") or [])
            if data:
                r.update(w_cm=data[-1][1], zeit=data[-1][0], tendenz_1h_cm=(data[-1][1] - data[-5][1]) if len(data) > 4 else None)
            r["reihe"] = [{"x": a, "y": b} for a, b in data[-96:]]
            try:
                r["informationswerte"] = [x["data"][-1][1] for x in get(base + "/S/alarmlevel.json")
                                          if x["ts_name"].startswith("W.Informationswert_") and x.get("data")]
            except Exception:
                pass
        except Exception as e:
            r["fehler"] = str(e)[:200]
        out.append(r)
    return out


def bbk():
    out = []
    for ars, name in ARS.items():
        try:
            for w in get(f"https://warnung.bund.de/api31/dashboard/{ars}.json"):
                p = w.get("payload", {})
                out.append({"gebiet": name, "titel": p.get("data", {}).get("headline"), "schwere": p.get("data", {}).get("severity"),
                            "quelle": str(p.get("id", "")).split(".")[0], "gesendet": w.get("sent"), "id": w.get("id")})
        except Exception as e:
            out.append({"gebiet": name, "fehler": str(e)[:200]})
    return out


if __name__ == "__main__":
    ziel = sys.argv[1] if len(sys.argv) > 1 else "live"
    os.makedirs(ziel, exist_ok=True)
    res = {"abruf_utc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "hinweis": "Abruf auf dem Build-Server. Werte älter als 30 Minuten gelten in einer Lage als veraltet.",
           "pegel_rlp": pegel_rlp(), "pegel_nrw": pegel_nrw(), "bbk": bbk()}
    with open(os.path.join(ziel, "aktuell.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False)
    fehler = sum(1 for k in ("pegel_rlp", "pegel_nrw", "bbk") for x in res[k] if x.get("fehler"))
    print(f"aktuell.json geschrieben, {fehler} Teilabrufe fehlgeschlagen")
