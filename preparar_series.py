#!/usr/bin/env python3
"""
Gera dados/serie.json a partir das bases do Visão Arapiraca (City Growth Spy):
  scripts/gee-arapiraca.json  (Dynamic World + Sentinel-2, por bairro e ano)
  scripts/gee-clima.json      (Landsat 8/9, por bairro e ano)

- Junta pelo nome do bairro de dados/bairros.json (espaços normalizados).
- Área urbanizada: guarda a série bruta e a suavizada por regressão isotônica
  (PAVA, não decrescente) em 2016–2025, como no projeto original. 2026 é parcial.
- Valida: suavizado(2025) − suavizado(2016) == exp_nova_area_ha_2016_2025 (≤ 0,05 ha).
"""
import json
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ANOS = list(range(2016, 2027))
CONSOLIDADOS = list(range(2016, 2026))


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def pava(y):
    blocos = [[v, 1] for v in y]
    i = 0
    while i < len(blocos) - 1:
        if blocos[i][0] > blocos[i + 1][0]:
            a, b = blocos[i], blocos[i + 1]
            blocos[i] = [(a[0] * a[1] + b[0] * b[1]) / (a[1] + b[1]), a[1] + b[1]]
            del blocos[i + 1]
            i = max(i - 1, 0)
        else:
            i += 1
    out = []
    for v, n in blocos:
        out += [v] * n
    return out


def main():
    gee = json.loads((RAIZ / "scripts/gee-arapiraca.json").read_text())
    cli = json.loads((RAIZ / "scripts/gee-clima.json").read_text())
    bairros = json.loads((RAIZ / "dados/bairros.json").read_text())
    ess = {norm(f["properties"]["bairro"]): f["properties"]
           for f in bairros["features"] if f["properties"]["tipo_unidade"] == "Bairro"}

    out = {"anos": ANOS, "anoParcial": 2026, "bairros": {}, "municipal": [],
           "fonte": "Visão Arapiraca (City Growth Spy) — Google Earth Engine: Dynamic World V1, "
                    "Sentinel-2 SR Harmonized, Landsat 8/9 C2 L2",
           "referenciaRural": cli["referenciaRural"]}
    erros = []
    for b in gee["bairros"]:
        nome = norm(b["nome"])
        if nome not in ess:
            erros.append(f"sem correspondência: {b['nome']!r}")
            continue
        s, c = gee["series"][b["id"]], cli["series"].get(b["id"], {})
        bruto = [s[str(a)]["urbanoHa"] for a in CONSOLIDADOS]
        suave = pava(bruto)
        reg = {}
        for k, a in enumerate(ANOS):
            g, t = s[str(a)], c.get(str(a), {})
            reg[a] = {
                "urbBruto": round(g["urbanoHa"], 2),
                "urb": round(suave[k], 2) if a in CONSOLIDADOS else round(g["urbanoHa"], 2),
                "built": round(g["built"], 4),
                "ndvi": g["ndvi"],
                "lst": t.get("lst"), "lstMax": t.get("lstMax"),
                "hotspotPct": t.get("hotspotPct"), "hotspotHa": t.get("hotspotHa"),
            }
        nova = suave[-1] - suave[0]
        ref = ess[nome]["exp_nova_area_ha_2016_2025"]
        if abs(nova - ref) > 0.05:
            erros.append(f"{nome}: nova área {nova:.2f} ≠ Essencial {ref}")
        out["bairros"][nome] = {"areaHa": b["areaHa"], "centroide": b["centroide"], "serie": reg}

    for m in cli["municipal"]:
        out["municipal"].append({k: m[k] for k in ("ano", "lst", "p90Urbano", "hotspotPct", "urbanoPct", "ndvi")})

    if erros:
        raise SystemExit("\n".join(erros))
    (RAIZ / "dados/serie.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print(f"OK: {len(out['bairros'])} bairros; validação contra o Essencial aprovada.")


if __name__ == "__main__":
    main()
