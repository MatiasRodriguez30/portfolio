"""
Estadísticas del sitio: qué guarda de cada visita y cómo lo resume para el admin.

Sigue siendo anónimo: sin cookies, sin IP y sin el user agent completo. El
visitante es un hash que cambia cada día, así que "personas" son personas por
día. Cada página abierta manda un número al azar que vive sólo en la memoria de
esa pestaña y sirve para sumarle el tiempo y hasta dónde bajó.
"""
from __future__ import annotations

import csv
import io
import json
import re
import sqlite3
import time
from datetime import date, timedelta
from statistics import median

COLUMNAS = {"vista": "TEXT", "navegador": "TEXT", "sistema": "TEXT", "pantalla": "TEXT", "idioma": "TEXT", "campana": "TEXT",
            "segundos": "INTEGER", "previo": "INTEGER NOT NULL DEFAULT 0", "avance": "INTEGER", "secciones": "TEXT", "visto": "REAL"}
ACCIONES = ("video", "video-fin", "contacto", "captura", "copiar")
CV = "/cv.pdf"
EN_VIVO_SEGUNDOS = 90
MAX_SEGUNDOS = 3 * 3600
MAX_ACCIONES_DIA = 200
VISTA = re.compile(r"[a-z0-9]{8,24}")
NOMBRE = re.compile(r"[a-z0-9-]{1,30}")
DIAS = ("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
BUSCADORES = ("google.", "bing.", "duckduckgo.", "yahoo.", "ecosia.", "search.brave.", "yandex.", "startpage.")
REDES = ("linkedin.", "lnkd.in", "instagram.", "facebook.", "t.co", "twitter.", "x.com", "whatsapp.", "wa.me", "t.me", "telegram.", "reddit.", "youtube.", "tiktok.", "threads.")
ASISTENTES = ("chatgpt.", "openai.", "claude.ai", "perplexity.", "gemini.google", "copilot.microsoft", "deepseek.")


def preparar(c: sqlite3.Connection) -> None:
    """Sólo agrega: las visitas viejas quedan con los datos nuevos vacíos."""
    hay = {r["name"] for r in c.execute("PRAGMA table_info(visitas)")}
    for nombre, tipo in COLUMNAS.items():
        if nombre not in hay:
            c.execute(f"ALTER TABLE visitas ADD COLUMN {nombre} {tipo}")
    c.executescript("""
CREATE INDEX IF NOT EXISTS visitas_vista ON visitas (vista);
CREATE INDEX IF NOT EXISTS visitas_dia ON visitas (dia);
CREATE TABLE IF NOT EXISTS acciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creado REAL NOT NULL,
  dia TEXT NOT NULL,
  tipo TEXT NOT NULL,
  detalle TEXT,
  proyecto TEXT,
  ruta TEXT,
  visitante TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS acciones_dia ON acciones (dia);
""")


# ─── Lo que llega ─────────────────────────────────────────────────────────────

def navegador(ua: str) -> str:
    for marca, nombre in (("Instagram", "Instagram"), ("FBAN", "Facebook"), ("FBAV", "Facebook"), ("LinkedInApp", "LinkedIn"), ("Edg", "Edge"), ("OPR/", "Opera"),
                          ("SamsungBrowser", "Samsung Internet"), ("Firefox", "Firefox"), ("FxiOS", "Firefox"), ("CriOS", "Chrome"), ("Chrome", "Chrome"), ("Safari", "Safari")):
        if marca in ua:
            return nombre
    return "Otro"


def sistema(ua: str) -> str:
    for marca, nombre in (("Windows", "Windows"), ("Android", "Android"), ("iPhone", "iOS"), ("iPad", "iPadOS"), ("Mac OS X", "macOS"), ("CrOS", "ChromeOS"), ("Linux", "Linux")):
        if marca in ua:
            return nombre
    return "Otro"


def _entero(x, tope: int) -> int | None:
    try:
        return max(0, min(int(x), tope))
    except (TypeError, ValueError, OverflowError):
        return None


def _texto(x, largo: int = 60) -> str | None:
    limpio = re.sub(r"[^\w .:/@+-]", "", str(x or "")).strip()
    return limpio[:largo] or None


def _vista(x) -> str | None:
    return x if isinstance(x, str) and VISTA.fullmatch(x) else None


def extras(datos: dict, ua: str) -> dict:
    """Los datos nuevos de una visita. Lo que no viene o está mal queda vacío."""
    ancho = _entero(datos.get("w"), 20000)
    idioma = str(datos.get("l") or "")[:2].lower()
    return {"vista": _vista(datos.get("v")), "navegador": navegador(ua), "sistema": sistema(ua),
            "pantalla": None if not ancho else "chica" if ancho < 700 else "mediana" if ancho < 1200 else "grande",
            "idioma": idioma if idioma.isalpha() and len(idioma) == 2 else None, "campana": _texto(datos.get("c"))}


def retomar(c: sqlite3.Connection, ident: int, vista: str | None) -> None:
    """La misma página otra vez dentro de la media hora: no es otra visita, pero el tiempo se sigue sumando."""
    if vista:
        c.execute("UPDATE visitas SET vista = ?, previo = COALESCE(segundos, 0) WHERE id = ?", (vista, ident))


def pulso(c: sqlite3.Connection, visitante: str, datos: dict) -> bool:
    """Cuánto lleva abierta (y a la vista) la página y hasta dónde bajó. Sólo puede cambiar una visita propia."""
    vista, segundos, avance = _vista(datos.get("v")), _entero(datos.get("s"), MAX_SEGUNDOS), _entero(datos.get("a"), 100)
    if not vista or segundos is None:
        return False
    f = c.execute("SELECT id, previo, segundos, avance, secciones FROM visitas WHERE vista = ? AND visitante = ?", (vista, visitante)).fetchone()
    if not f:
        return False
    nuevas = datos.get("q") if isinstance(datos.get("q"), list) else []
    secciones = list(dict.fromkeys(json.loads(f["secciones"] or "[]") + [s for s in nuevas if isinstance(s, str) and NOMBRE.fullmatch(s)]))[:25]
    c.execute("UPDATE visitas SET segundos = ?, avance = ?, secciones = ?, visto = ? WHERE id = ?",
              (min(MAX_SEGUNDOS, max(f["segundos"] or 0, f["previo"] + segundos)), max(f["avance"] or 0, avance or 0), json.dumps(secciones), time.time(), f["id"]))
    return True


def accion(c: sqlite3.Connection, visitante: str, dia: str, datos: dict, proyectos) -> bool:
    tipo, proyecto = datos.get("t"), datos.get("p")
    if tipo not in ACCIONES:
        return False
    detalle, ahora = _texto(datos.get("d")), time.time()
    if c.execute("SELECT 1 FROM acciones WHERE visitante = ? AND tipo = ? AND detalle IS ? AND creado > ?", (visitante, tipo, detalle, ahora - 1800)).fetchone():
        return False
    if c.execute("SELECT COUNT(*) n FROM acciones WHERE visitante = ?", (visitante,)).fetchone()["n"] >= MAX_ACCIONES_DIA:
        return False
    c.execute("INSERT INTO acciones (creado, dia, tipo, detalle, proyecto, ruta, visitante) VALUES (?, ?, ?, ?, ?, ?, ?)",
              (ahora, dia, tipo, detalle, proyecto if proyecto in proyectos else None, _texto(str(datos.get("r") or "").split("?")[0], 120), visitante))
    return True


# ─── Lo que se muestra ────────────────────────────────────────────────────────

def rango(hoy: str, dias: int = 30, desde: str | None = None, hasta: str | None = None) -> tuple[str, str, str, str]:
    """(desde, hasta, y el mismo largo justo antes para comparar)."""
    fin = min(date.fromisoformat(hasta), date.fromisoformat(hoy)) if hasta else date.fromisoformat(hoy)
    inicio = date.fromisoformat(desde) if desde else fin - timedelta(days=max(1, min(dias, 730)) - 1)
    if inicio > fin or (fin - inicio).days > 730:
        raise ValueError("El rango no es válido.")
    largo = fin - inicio + timedelta(days=1)
    return inicio.isoformat(), fin.isoformat(), (inicio - largo).isoformat(), (inicio - timedelta(days=1)).isoformat()


def _personas(filas) -> int:
    return len({f["visitante"] for f in filas})  # el hash ya lleva el día adentro


def _mediana(valores) -> int | None:
    v = [x for x in valores if x is not None]
    return round(median(v)) if v else None


def _tipo_origen(host: str | None) -> str:
    if not host:
        return "directo"
    for tipo, marcas in (("asistente", ASISTENTES), ("buscador", BUSCADORES), ("red", REDES)):
        if any(host == m.rstrip(".") or m in host for m in marcas):
            return tipo
    return "otro"


def _ranking(filas, clave, limite: int = 10) -> list[dict]:
    grupos: dict[str, list] = {}
    for f in filas:
        k = clave(f)
        if k:
            grupos.setdefault(k, []).append(f)
    orden = sorted(grupos.items(), key=lambda x: (-len(x[1]), x[0]))[:limite]
    return [{"nombre": k, "visitas": len(v), "personas": _personas(v)} for k, v in orden]


def _resumen(visitas, eventos, acciones) -> dict:
    paginas = [f for f in visitas if f["ruta"] != CV]
    personas = _personas(visitas)
    return {"visitas": len(paginas), "personas": personas, "paginas_por_persona": round(len(paginas) / personas, 1) if personas else 0,
            "segundos": _mediana(f["segundos"] for f in paginas), "avance": _mediana(f["avance"] for f in paginas),
            "proyectos": sum(f["tipo"] == "informe" for f in eventos), "demos": sum(f["tipo"] == "demo" for f in eventos), "codigo": sum(f["tipo"] == "codigo" for f in eventos),
            "videos": sum(f["tipo"] == "video" for f in acciones), "contactos": sum(f["tipo"] == "contacto" for f in acciones), "cv": len(visitas) - len(paginas)}


def _serie(visitas, desde: str, hasta: str) -> list[dict]:
    por_dia: dict[str, list] = {}
    for f in visitas:
        if f["ruta"] != CV:
            por_dia.setdefault(f["dia"], []).append(f)
    d, fin, salida = date.fromisoformat(desde), date.fromisoformat(hasta), []
    while d <= fin:
        filas = por_dia.get(d.isoformat(), [])
        salida.append({"dia": d.isoformat(), "visitas": len(filas), "personas": _personas(filas)})
        d += timedelta(days=1)
    return salida


def en_vivo(c: sqlite3.Connection) -> dict:
    filas = c.execute("SELECT ruta, visitante, visto FROM visitas WHERE visto > ? ORDER BY visto DESC", (time.time() - EN_VIVO_SEGUNDOS,)).fetchall()
    ultima = {}
    for f in filas:
        ultima.setdefault(f["visitante"], f["ruta"])
    return {"personas": len(ultima), "paginas": sorted(ultima.values())}


def _recorridos(visitas, eventos, acciones, ubicacion, titulos: dict, limite: int = 25) -> list[dict]:
    """Qué hizo cada persona, en orden: por dónde entró, qué páginas vio, cuánto se quedó y qué tocó."""
    gente: dict[str, dict] = {}
    for f in visitas:
        g = gente.setdefault(f["visitante"], {"ultimo": 0, "pasos": [], "f": f})
        g["pasos"].append({"creado": f["creado"], "tipo": "cv" if f["ruta"] == CV else "pagina", "texto": f["ruta"], "segundos": f["segundos"], "avance": f["avance"]})
        if f["creado"] < g["f"]["creado"]:
            g["f"] = f
    for f in eventos:
        if f["visitante"] in gente and f["tipo"] != "informe":  # el informe es la misma página que ya figura
            gente[f["visitante"]]["pasos"].append({"creado": f["creado"], "tipo": f["tipo"], "texto": titulos.get(f["proyecto"], f["proyecto"])})
    for f in acciones:
        if f["visitante"] in gente:
            gente[f["visitante"]]["pasos"].append({"creado": f["creado"], "tipo": f["tipo"], "texto": titulos.get(f["proyecto"]) or f["detalle"], "detalle": f["detalle"]})
    salida = []
    for g in gente.values():
        g["pasos"].sort(key=lambda p: p["creado"])
        f = g["f"]
        salida.append({"creado": g["pasos"][0]["creado"], "origen": f["campana"] or f["referente"], "lugar": ubicacion(f), "dispositivo": f["dispositivo"], "navegador": f["navegador"], "sistema": f["sistema"],
                       "segundos": sum(p.get("segundos") or 0 for p in g["pasos"]) or None, "pasos": g["pasos"][:40]})
    return sorted(salida, key=lambda r: -r["creado"])[:limite]


def _traer(c: sqlite3.Connection, desde: str, hasta: str) -> tuple[list, list, list]:
    return tuple(c.execute(f"SELECT * FROM {t} WHERE dia BETWEEN ? AND ? ORDER BY creado", (desde, hasta)).fetchall() for t in ("visitas", "eventos", "acciones"))


def _filtrar(datos, dispositivo: str | None, proyecto: str | None):
    """Los filtros eligen personas, no filas sueltas: así el embudo y los recorridos siguen teniendo sentido."""
    visitas, eventos, acciones = datos
    if dispositivo:
        visitas = [f for f in visitas if f["dispositivo"] == dispositivo]
    if proyecto:
        quienes = {f["visitante"] for f in eventos if f["proyecto"] == proyecto} | {f["visitante"] for f in visitas if f["ruta"].startswith(f"/proyectos/{proyecto}")}
        visitas = [f for f in visitas if f["visitante"] in quienes]
    if dispositivo or proyecto:
        quienes = {f["visitante"] for f in visitas}
        eventos, acciones = ([f for f in filas if f["visitante"] in quienes] for filas in (eventos, acciones))
    return visitas, list(eventos), list(acciones)


def analitica(c: sqlite3.Connection, hoy: str, proyectos: dict, ubicacion, dias: int = 30, desde: str | None = None, hasta: str | None = None,
              dispositivo: str | None = None, proyecto: str | None = None) -> dict:
    d, h, ad, ah = rango(hoy, dias, desde, hasta)
    visitas, eventos, acciones = _filtrar(_traer(c, d, h), dispositivo, proyecto)
    antes = _filtrar(_traer(c, ad, ah), dispositivo, proyecto)
    paginas = [f for f in visitas if f["ruta"] != CV]
    ahora_r, antes_r = _resumen(visitas, eventos, acciones), _resumen(*antes)

    horas = [[0] * 24 for _ in range(7)]
    for f in paginas:
        t = time.gmtime(f["creado"] - 3 * 3600)
        horas[t.tm_wday][t.tm_hour] += 1

    vieron = {f["visitante"] for f in eventos}
    probaron = {f["visitante"] for f in eventos if f["tipo"] != "informe"} | {f["visitante"] for f in acciones if f["tipo"] in ("video", "captura", "copiar")}
    contactaron = {f["visitante"] for f in acciones if f["tipo"] == "contacto"} | {f["visitante"] for f in visitas if f["ruta"] == CV}
    embudo = [{"paso": "Entraron al sitio", "personas": _personas(visitas)}, {"paso": "Abrieron un proyecto", "personas": len(vieron)},
              {"paso": "Vieron el video, una pantalla, la demo o el código", "personas": len(probaron)}, {"paso": "Fueron al contacto o bajaron el CV", "personas": len(contactaron)}]

    por_ruta: dict[str, list] = {}
    for f in paginas:
        por_ruta.setdefault(f["ruta"], []).append(f)
    secciones: dict[str, set] = {}
    for f in paginas:
        for s in json.loads(f["secciones"] or "[]"):
            secciones.setdefault(s, set()).add(f["visitante"])

    def de_proyecto(slug, ev, ac):
        return {**{t: sum(f["proyecto"] == slug and f["tipo"] == t for f in ev) for t in ("informe", "demo", "codigo")},
                "video": sum(f["proyecto"] == slug and f["tipo"] == "video" for f in ac), "video_fin": sum(f["proyecto"] == slug and f["tipo"] == "video-fin" for f in ac),
                "captura": sum(f["proyecto"] == slug and f["tipo"] == "captura" for f in ac)}

    origenes = _ranking(paginas, lambda f: f["referente"] or "Directo", 12)
    for o in origenes:
        o["tipo"] = _tipo_origen(None if o["nombre"] == "Directo" else o["nombre"])
    return {
        "rango": {"desde": d, "hasta": h, "antes_desde": ad, "antes_hasta": ah},
        "resumen": {k: {"ahora": v, "antes": antes_r[k]} for k, v in ahora_r.items()},
        "serie": _serie(visitas, d, h), "serie_antes": _serie(antes[0], ad, ah),
        "horas": horas, "embudo": embudo, "origenes": origenes, "campanas": _ranking(paginas, lambda f: f["campana"]),
        "paginas": [{"ruta": r, "visitas": len(v), "personas": _personas(v), "segundos": _mediana(f["segundos"] for f in v), "avance": _mediana(f["avance"] for f in v)}
                    for r, v in sorted(por_ruta.items(), key=lambda x: (-len(x[1]), x[0]))[:15]],
        "secciones": [{"nombre": s, "personas": len(q)} for s, q in sorted(secciones.items(), key=lambda x: (-len(x[1]), x[0]))[:20]],
        "paises": _ranking(paginas, lambda f: f["pais"] or "Sin dato"), "ciudades": _ranking(paginas, lambda f: ubicacion(f) if f["ciudad"] or f["region"] else None),
        **{k: _ranking(paginas, lambda f, k=k: f[k], 8) for k in ("dispositivo", "navegador", "sistema", "pantalla", "idioma")},
        "proyectos": [{"slug": s, "titulo": t, "ahora": de_proyecto(s, eventos, acciones), "antes": de_proyecto(s, antes[1], antes[2])} for s, t in proyectos.items()],
        "contactos": _ranking([f for f in acciones if f["tipo"] == "contacto"], lambda f: f["detalle"]),
        "recorridos": _recorridos(visitas, eventos, acciones, ubicacion, proyectos), "en_vivo": en_vivo(c),
    }


def _celda(x):
    """Un referente o una campaña los escribe cualquiera: que la planilla no los tome como fórmula."""
    return "'" + x if isinstance(x, str) and x[:1] in "=+-@\t\r" else x


def en_csv(c: sqlite3.Connection, hoy: str, dias: int = 30, desde: str | None = None, hasta: str | None = None) -> str:
    d, h, _, _ = rango(hoy, dias, desde, hasta)
    visitas, eventos, acciones = _traer(c, d, h)
    numeros = {v: i for i, v in enumerate(dict.fromkeys(f["visitante"] for f in (*visitas, *eventos, *acciones)), 1)}
    filas = [(f["creado"], numeros[f["visitante"]], "cv" if f["ruta"] == CV else "visita", f["ruta"], f["referente"], f["campana"], f["pais"], f["region"], f["ciudad"], f["dispositivo"], f["navegador"],
              f["sistema"], f["pantalla"], f["idioma"], f["segundos"], f["avance"]) for f in visitas]
    filas += [(f["creado"], numeros[f["visitante"]], f["tipo"], f["proyecto"], None, None, f["pais"], f["region"], f["ciudad"], f["dispositivo"], *[None] * 6) for f in eventos]
    filas += [(f["creado"], numeros[f["visitante"]], f["tipo"], f["proyecto"] or f["detalle"], *[None] * 12) for f in acciones]
    s = io.StringIO()
    w = csv.writer(s, delimiter=";", lineterminator="\r\n")
    w.writerow(["fecha", "persona_del_dia", "que", "donde", "origen", "campana", "pais", "region", "ciudad", "dispositivo", "navegador", "sistema", "pantalla", "idioma", "segundos", "avance"])
    for f in sorted(filas, key=lambda x: x[0]):
        w.writerow([time.strftime("%Y-%m-%d %H:%M", time.gmtime(f[0] - 3 * 3600)), *(_celda(x) if x is not None else "" for x in f[1:])])
    return "\ufeff" + s.getvalue()
