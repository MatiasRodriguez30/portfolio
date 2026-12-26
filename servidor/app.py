"""
API del portfolio (www.matidevs.site): informes, imágenes y documentos de cada
proyecto, y un admin al que se entra con un código que manda el bot de Telegram.

Todo se guarda en DATOS_DIR (en el homelab, el disco USB):
  portfolio.db     SQLite con proyectos, archivos y sesiones
  archivos/        imágenes (re-codificadas a WebP, sin metadatos) y documentos
"""
from __future__ import annotations

import hashlib
import hmac
import io
import ipaddress
import json
import os
import secrets
import sqlite3
import threading
import time
import urllib.parse
import urllib.request
import uuid
import zipfile
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path

from fastapi import BackgroundTasks, Body, Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from PIL import Image, ImageOps, UnidentifiedImageError

import analitica
import departamentos_mendoza

# ─── Configuración ────────────────────────────────────────────────────────────

DATOS = Path(os.environ.get("DATOS_DIR", "/datos"))
ARCHIVOS = DATOS / "archivos"
DB = DATOS / "portfolio.db"
TELEGRAM_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_CHAT = os.environ.get("TELEGRAM_CHAT_ID", "")
URL_PUBLICA = os.environ.get("URL_PUBLICA", "https://portfolioapi.matidevs.site")
ORIGENES = [o.strip() for o in os.environ.get(
    "ORIGENES", "https://www.matidevs.site,https://matidevs.site").split(",") if o.strip()]
COOKIE_SEGURA = os.environ.get("COOKIE_SEGURA", "1") == "1"
# Clave compartida con el bot de Telegram (Qué Puedo Cursar) para pedir enlaces de entrada.
CLAVE_INTERNA = os.environ.get("CLAVE_INTERNA", "")
URL_ADMIN = os.environ.get("URL_ADMIN", "https://www.matidevs.site/admin")
ENLACE_MINUTOS = 5

SESION_HORAS = 12
CODIGO_MINUTOS = 10
CODIGO_INTENTOS = 5
MAX_IMAGEN = 10 * 1024 * 1024
MAX_DOCUMENTO = 25 * 1024 * 1024
LADO_MAXIMO = 2000

# Los proyectos son fijos: los mismos que muestra el portfolio.
PROYECTOS = {
    "pala": "P.A.L.A.",
    "seguridad": "Subsistema de Seguridad",
    "quepuedocursar": "Qué Puedo Cursar",
    "takana-pos": "POS Takana",
    "startmed": "StartMed",
}

DOCUMENTOS = {  # extensión -> tipo MIME
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "md": "text/markdown; charset=utf-8",
    "txt": "text/plain; charset=utf-8",
}

# ─── Base de datos ────────────────────────────────────────────────────────────

ESQUEMA = """
CREATE TABLE IF NOT EXISTS proyectos (
  slug TEXT PRIMARY KEY,
  resumen TEXT NOT NULL DEFAULT '',
  secciones TEXT NOT NULL DEFAULT '[]',
  publicado INTEGER NOT NULL DEFAULT 0,
  actualizado REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS archivos (
  id TEXT PRIMARY KEY,
  proyecto TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('imagen', 'documento')),
  nombre TEXT NOT NULL,
  ruta TEXT NOT NULL,
  mime TEXT NOT NULL,
  tamano INTEGER NOT NULL,
  ancho INTEGER,
  alto INTEGER,
  descripcion TEXT NOT NULL DEFAULT '',
  portada INTEGER NOT NULL DEFAULT 0,
  orden INTEGER NOT NULL DEFAULT 0,
  creado REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS archivos_proyecto ON archivos (proyecto, orden);
CREATE TABLE IF NOT EXISTS sesiones (
  hash TEXT PRIMARY KEY,
  vence REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS eventos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creado REAL NOT NULL,
  dia TEXT NOT NULL,
  proyecto TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('informe', 'demo', 'codigo')),
  visitante TEXT NOT NULL,
  pais TEXT,
  region TEXT,
  ciudad TEXT,
  dispositivo TEXT
);
CREATE INDEX IF NOT EXISTS eventos_proyecto ON eventos (proyecto, creado);
CREATE TABLE IF NOT EXISTS visitas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creado REAL NOT NULL,
  dia TEXT NOT NULL,
  ruta TEXT NOT NULL,
  referente TEXT,
  visitante TEXT NOT NULL,
  pais TEXT,
  region TEXT,
  ciudad TEXT,
  dispositivo TEXT
);
CREATE INDEX IF NOT EXISTS visitas_creado ON visitas (creado);
CREATE TABLE IF NOT EXISTS ajustes (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);
"""

_lock_db = threading.Lock()


@contextmanager
def conexion():
    with _lock_db:
        c = sqlite3.connect(DB)
        c.row_factory = sqlite3.Row
        try:
            yield c
            c.commit()
        finally:
            c.close()


def iniciar() -> None:
    ARCHIVOS.mkdir(parents=True, exist_ok=True)
    with conexion() as c:
        c.executescript(ESQUEMA)
        for tabla in ("eventos", "visitas"):
            cols = {r["name"] for r in c.execute(f"PRAGMA table_info({tabla})")}
            for col in ("region", "ciudad"):
                if col not in cols:
                    c.execute(f"ALTER TABLE {tabla} ADD COLUMN {col} TEXT")
        analitica.preparar(c)
        for slug in PROYECTOS:
            c.execute("INSERT OR IGNORE INTO proyectos (slug) VALUES (?)", (slug,))
        # Sal secreta para anonimizar visitantes (se crea una vez y queda en la base).
        c.execute("INSERT OR IGNORE INTO ajustes (clave, valor) VALUES ('sal', ?)", (secrets.token_hex(16),))


# ─── Visitas por proyecto ─────────────────────────────────────────────────────
# Se guarda solo: proyecto, tipo (informe visto, clic a la demo o al código),
# día, país (de Cloudflare), celular/computadora y un hash del visitante que
# cambia cada día. Nada de IPs, cookies ni user agents completos.

TIPOS_EVENTO = ("informe", "demo", "codigo")
PROPIOS = ("matidevs.site", "www.matidevs.site")
BOTS = ("bot", "crawler", "spider", "slurp", "facebookexternalhit", "preview", "headless",
        "lighthouse", "curl", "wget", "python-requests", "httpx", "go-http", "monitor")
REPETIDO_MINUTOS = 30
RUTA_CV = "/cv.pdf"  # eventos.js la manda al hacer clic en "Descargar CV"


def _limpiar_ruta(ruta: str) -> str:
    ruta = (ruta or "/").split("?")[0].split("#")[0].strip() or "/"
    if not ruta.startswith("/"):
        ruta = "/" + ruta
    return ruta[:120]


def _limpiar_referente(referente: str) -> str | None:
    if not referente:
        return None
    host = (urllib.parse.urlparse(referente.strip()).hostname or "").lower()
    if not host or host in PROPIOS:
        return None
    for prefijo in ("www.", "m.", "l."):
        if host.startswith(prefijo):
            host = host[len(prefijo):]
    return host[:120]


def _normalizar_pais(pais: str | None) -> str | None:
    pais = (pais or "").strip().upper()[:2] or None
    if not pais or len(pais) != 2 or not pais.isalpha() or pais in ("XX", "T1"):
        return None
    return pais


def _limpiar_ubicacion(texto: str | None) -> str | None:
    if not texto:
        return None
    limpio = urllib.parse.unquote(texto).strip()
    return limpio[:80] or None


_GEO_CACHE_TTL = 24 * 3600
_GEO_CACHE_FAIL_TTL = 10 * 60
_GEO_CACHE_MAX = 2000
_geo_cache: dict[str, tuple[float, str | None, str | None, str | None]] = {}
_geo_lock = threading.Lock()

_PAISES_ES = {
    "AR": "Argentina", "BO": "Bolivia", "BR": "Brasil", "CA": "Canadá", "CL": "Chile",
    "CO": "Colombia", "CR": "Costa Rica", "DE": "Alemania", "EC": "Ecuador", "ES": "España",
    "FR": "Francia", "GB": "Reino Unido", "IT": "Italia", "MX": "México", "PE": "Perú",
    "PY": "Paraguay", "US": "Estados Unidos", "UY": "Uruguay", "VE": "Venezuela",
}


def _es_ip_publica(ip: str) -> bool:
    try:
        return ipaddress.ip_address(ip.strip()).is_global
    except ValueError:
        return False


def _pedir_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "matidevs-portfolio/1.0"})
    with urllib.request.urlopen(req, timeout=2.5) as r:
        return json.loads(r.read().decode("utf-8", errors="ignore"))


def _localidad_mendoza(ip: str) -> str | None:
    """Localidad según db-ip.com, que distingue los departamentos del Gran Mendoza (ip-api suele decir sólo
    «Mendoza»). None si no coincide en la provincia: con datos móviles a veces la ubica en Buenos Aires."""
    datos = _pedir_json(f"https://api.db-ip.com/v2/free/{urllib.parse.quote(ip)}")
    if datos.get("countryCode") == "AR" and departamentos_mendoza.es_mendoza(datos.get("stateProv")):
        return _limpiar_ubicacion(datos.get("city"))
    return None


def _geolocalizar(ip: str, pais_hdr: str | None, region_hdr: str | None,
                  ciudad_hdr: str | None) -> tuple[str | None, str | None, str | None]:
    """Obtiene (pais, region, ciudad) desde cabeceras de Cloudflare o ip-api.com (con caché en RAM).
    En Mendoza la ciudad es el departamento, que sale de db-ip.com."""
    pais = _normalizar_pais(pais_hdr)
    region = _limpiar_ubicacion(region_hdr)
    ciudad = _limpiar_ubicacion(ciudad_hdr)
    ip = ip.strip()
    if not _es_ip_publica(ip):
        return pais, region, ciudad

    ahora = time.time()
    with _geo_lock:
        cacheado = _geo_cache.get(ip)
        if cacheado and cacheado[0] > ahora:
            _, c_pais, c_region, c_ciudad = cacheado
            return pais or c_pais, c_region or region, c_ciudad or ciudad

    g_pais, g_region, g_ciudad = pais, region, ciudad
    ok = bool(region and ciudad)
    if not ok:
        try:
            datos = _pedir_json(f"http://ip-api.com/json/{urllib.parse.quote(ip)}?fields=status,countryCode,regionName,city&lang=es")
            if datos.get("status") == "success":
                g_pais = pais or _normalizar_pais(datos.get("countryCode"))
                g_region = region or _limpiar_ubicacion(datos.get("regionName"))
                g_ciudad = ciudad or _limpiar_ubicacion(datos.get("city"))
                ok = True
        except (OSError, ValueError):
            pass
    if g_pais in (None, "AR") and departamentos_mendoza.es_mendoza(g_region):
        localidad = None
        try:
            localidad = _localidad_mendoza(ip)
        except (OSError, ValueError):
            ok = False  # se vuelve a intentar en unos minutos
        g_ciudad = departamentos_mendoza.departamento(localidad or g_ciudad)

    with _geo_lock:
        if len(_geo_cache) >= _GEO_CACHE_MAX:
            vencidos = [k for k, v in _geo_cache.items() if v[0] <= ahora]
            for k in vencidos:
                del _geo_cache[k]
            if len(_geo_cache) >= _GEO_CACHE_MAX:
                _geo_cache.clear()
        ttl = _GEO_CACHE_TTL if ok else _GEO_CACHE_FAIL_TTL
        _geo_cache[ip] = (ahora + ttl, g_pais, g_region, g_ciudad)

    return g_pais, g_region, g_ciudad


def _ubicacion(f: sqlite3.Row, incluir_pais: bool = False) -> str | None:
    pais = f["pais"]
    region = f["region"]
    ciudad = f["ciudad"]
    if not region and not ciudad:
        return pais
    if region and ciudad:
        loc = region if region.casefold() == ciudad.casefold() else f"{region} - {ciudad}"
    else:
        loc = region or ciudad
    if incluir_pais and pais:
        nombre_pais = _PAISES_ES.get(pais, pais)
        return f"{nombre_pais} · {loc}"
    if pais and pais != "AR":
        return f"{loc} ({pais})"
    return loc


def _dia_argentina() -> str:
    return time.strftime("%Y-%m-%d", time.gmtime(time.time() - 3 * 3600))


def _visitante(c: sqlite3.Connection, dia: str, ip: str, ua: str) -> str:
    sal = c.execute("SELECT valor FROM ajustes WHERE clave = 'sal'").fetchone()["valor"]
    return hashlib.sha256(f"{dia}|{ip}|{ua}|{sal}".encode()).hexdigest()[:32]


def _dispositivo(ua: str) -> str:
    ua = ua.lower()
    return "celular" if any(x in ua for x in ("mobile", "android", "iphone", "ipad")) else "computadora"


def registrar_evento(ip: str, ua: str, pais: str | None, proyecto: str, tipo: str,
                     region: str | None = None, ciudad: str | None = None) -> bool:
    """Guarda el evento; devuelve False si se ignoró (bot, inválido o repetido)."""
    if proyecto not in PROYECTOS or tipo not in TIPOS_EVENTO:
        return False
    if not ua or any(b in ua.lower() for b in BOTS):
        return False
    dia = _dia_argentina()
    ahora = time.time()
    with conexion() as c:
        visitante = _visitante(c, dia, ip, ua)
        repetido = c.execute(
            "SELECT 1 FROM eventos WHERE visitante = ? AND proyecto = ? AND tipo = ? AND creado > ?",
            (visitante, proyecto, tipo, ahora - REPETIDO_MINUTOS * 60)).fetchone()
        if repetido:
            return False
    pais, region, ciudad = _geolocalizar(ip, pais, region, ciudad)
    with conexion() as c:
        c.execute("INSERT INTO eventos (creado, dia, proyecto, tipo, visitante, pais, region, ciudad, dispositivo)"
                  " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                  (ahora, dia, proyecto, tipo, visitante, pais, region, ciudad, _dispositivo(ua)))
    return True


def registrar_visita(ip: str, ua: str, pais: str | None, ruta: str, referente: str = "",
                     region: str | None = None, ciudad: str | None = None, datos: dict | None = None) -> bool:
    """Guarda una visita a una página del sitio; devuelve False si es bot o recarga reciente."""
    if not ua or any(b in ua.lower() for b in BOTS):
        return False
    ruta_limpia = _limpiar_ruta(ruta)
    ref_limpio = _limpiar_referente(referente)
    dia = _dia_argentina()
    ahora = time.time()
    extra = analitica.extras(datos or {}, ua)
    with conexion() as c:
        visitante = _visitante(c, dia, ip, ua)
        repetido = c.execute(
            "SELECT id FROM visitas WHERE visitante = ? AND ruta = ? AND creado > ?",
            (visitante, ruta_limpia, ahora - REPETIDO_MINUTOS * 60)).fetchone()
        if repetido:
            analitica.retomar(c, repetido["id"], extra["vista"])
            return False
    pais, region, ciudad = _geolocalizar(ip, pais, region, ciudad)
    with conexion() as c:
        c.execute(f"INSERT INTO visitas (creado, dia, ruta, referente, visitante, pais, region, ciudad, dispositivo, visto, {', '.join(extra)})"
                  f" VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, {', '.join('?' * len(extra))})",
                  (ahora, dia, ruta_limpia, ref_limpio, visitante, pais, region, ciudad, _dispositivo(ua), ahora if extra["vista"] else None, *extra.values()))
    return True


def registrar_uso(ip: str, ua: str, que: str, datos: dict) -> bool:
    """El tiempo en la página (pulso) o algo que tocó (accion)."""
    if not ua or any(b in ua.lower() for b in BOTS):
        return False
    with conexion() as c:
        dia = _dia_argentina()
        visitante = _visitante(c, dia, ip, ua)
        return analitica.pulso(c, visitante, datos) if que == "pulso" else analitica.accion(c, visitante, dia, datos, PROYECTOS)


def _contar_paises(filas) -> list:
    paises: dict[str, int] = {}
    for f in filas:
        clave = _ubicacion(f, incluir_pais=False) or "?"
        paises[clave] = paises.get(clave, 0) + 1
    return sorted(paises.items(), key=lambda x: -x[1])[:10]


def _contar_campo(filas, campo: str, vacio: str, limite: int = 8) -> list:
    conteo: dict[str, int] = {}
    for f in filas:
        clave = f[campo] or vacio
        conteo[clave] = conteo.get(clave, 0) + 1
    return sorted(conteo.items(), key=lambda x: -x[1])[:limite]


def estadisticas_proyectos() -> dict:
    hoy = time.time()
    dia_hoy = _dia_argentina()
    desde_7, desde_30 = hoy - 7 * 86400, hoy - 30 * 86400
    with conexion() as c:
        filas = c.execute("SELECT * FROM eventos ORDER BY creado DESC").fetchall()
        visitas_filas = c.execute("SELECT * FROM visitas ORDER BY creado DESC").fetchall()
    recientes_30 = [f for f in filas if f["creado"] >= desde_30]
    visitas_30 = [f for f in visitas_filas if f["creado"] >= desde_30]
    visitas_hoy = [f for f in visitas_30 if f["dia"] == dia_hoy]
    dias = [time.strftime("%Y-%m-%d", time.gmtime(hoy - 3 * 3600 - i * 86400)) for i in range(29, -1, -1)]

    def serie(eventos) -> list:
        por_dia = {d: {"dia": d, "informe": 0, "demo": 0, "codigo": 0} for d in dias}
        for f in eventos:
            if f["dia"] in por_dia:
                por_dia[f["dia"]][f["tipo"]] += 1
        return [por_dia[d] for d in dias]
    salida = {
        "ultimos_30": {t: sum(1 for f in recientes_30 if f["tipo"] == t) for t in TIPOS_EVENTO},
        "personas_30": len({(f["visitante"], f["dia"]) for f in recientes_30}),
        "por_dia": serie(recientes_30),
        "paises": _contar_paises(recientes_30),
        "recientes": [{"creado": f["creado"], "proyecto": f["proyecto"], "tipo": f["tipo"],
                       "pais": _ubicacion(f, incluir_pais=True), "region": f["region"], "ciudad": f["ciudad"],
                       "dispositivo": f["dispositivo"]} for f in filas[:25]],
        "sitio": {
            "hoy": {
                "visitas": len(visitas_hoy),
                "personas": len({(f["visitante"], f["dia"]) for f in visitas_hoy}),
            },
            "ultimos_30": {
                "visitas": len(visitas_30),
                "personas": len({(f["visitante"], f["dia"]) for f in visitas_30}),
            },
            "totales": {
                "visitas": len(visitas_filas),
                "personas": len({(f["visitante"], f["dia"]) for f in visitas_filas}),
            },
            "cv": {
                "hoy": sum(1 for f in visitas_hoy if f["ruta"] == RUTA_CV),
                "ultimos_30": sum(1 for f in visitas_30 if f["ruta"] == RUTA_CV),
                "totales": sum(1 for f in visitas_filas if f["ruta"] == RUTA_CV),
            },
            "dispositivos": {
                "computadora": sum(1 for f in visitas_30 if f["dispositivo"] == "computadora"),
                "celular": sum(1 for f in visitas_30 if f["dispositivo"] == "celular"),
            },
            "paises": _contar_paises(visitas_30),
            "referentes": _contar_campo(visitas_30, "referente", "Directo"),
            "paginas": _contar_campo(visitas_30, "ruta", "/"),
            "recientes": [{"creado": f["creado"], "ruta": f["ruta"], "referente": f["referente"],
                           "pais": _ubicacion(f, incluir_pais=True), "region": f["region"], "ciudad": f["ciudad"],
                           "dispositivo": f["dispositivo"]} for f in visitas_filas[:30]],
        },
        "proyectos": {},
    }
    for slug, titulo in PROYECTOS.items():
        propias = [f for f in filas if f["proyecto"] == slug]
        def contar(tipo, desde=0):
            return sum(1 for f in propias if f["tipo"] == tipo and f["creado"] >= desde)
        salida["proyectos"][slug] = {
            "titulo": titulo,
            "totales": {t: contar(t) for t in TIPOS_EVENTO},
            "ultimos_7": {t: contar(t, desde_7) for t in TIPOS_EVENTO},
            "ultimos_30": {t: contar(t, desde_30) for t in TIPOS_EVENTO},
            "personas": len({(f["visitante"], f["dia"]) for f in propias}),
            "personas_30": len({(f["visitante"], f["dia"]) for f in propias if f["creado"] >= desde_30}),
            "por_dia": serie([f for f in propias if f["creado"] >= desde_30]),
            "paises": _contar_paises(propias),
            "recientes": [{"creado": f["creado"], "tipo": f["tipo"],
                           "pais": _ubicacion(f, incluir_pais=True), "region": f["region"], "ciudad": f["ciudad"],
                           "dispositivo": f["dispositivo"]} for f in propias[:15]],
        }
    return salida


# ─── Login por Telegram ───────────────────────────────────────────────────────

class _Codigos:
    """Un código vigente a la vez, en memoria (si se reinicia, se pide otro)."""

    def __init__(self):
        self.lock = threading.Lock()
        self.hash: str | None = None
        self.vence = 0.0
        self.intentos = 0
        self.pedidos: list[float] = []

    def nuevo(self) -> str:
        ahora = time.time()
        with self.lock:
            self.pedidos = [t for t in self.pedidos if ahora - t < 3600]
            if self.pedidos and ahora - self.pedidos[-1] < 60:
                raise HTTPException(429, "Esperá un minuto antes de pedir otro código.")
            if len(self.pedidos) >= 6:
                raise HTTPException(429, "Pediste demasiados códigos. Probá en una hora.")
            codigo = f"{secrets.randbelow(10**6):06d}"
            self.hash = _sha(codigo)
            self.vence = ahora + CODIGO_MINUTOS * 60
            self.intentos = 0
            self.pedidos.append(ahora)
            return codigo

    def validar(self, codigo: str) -> bool:
        with self.lock:
            if not self.hash or time.time() > self.vence:
                return False
            self.intentos += 1
            ok = hmac.compare_digest(self.hash, _sha(codigo.strip()))
            if ok or self.intentos >= CODIGO_INTENTOS:
                self.hash = None  # un solo uso; o quemado por intentos
            return ok


codigos = _Codigos()


class _Enlaces:
    """Enlaces de entrada de un solo uso que genera el bot (en memoria)."""

    def __init__(self):
        self.lock = threading.Lock()
        self.vigentes: dict[str, float] = {}

    def nuevo(self) -> str:
        token = secrets.token_urlsafe(32)
        ahora = time.time()
        with self.lock:
            self.vigentes = {h: v for h, v in self.vigentes.items() if v > ahora}
            if len(self.vigentes) >= 5:  # no acumular enlaces sin usar
                self.vigentes.pop(min(self.vigentes, key=self.vigentes.get))
            self.vigentes[_sha(token)] = ahora + ENLACE_MINUTOS * 60
        return token

    def validar(self, token: str) -> bool:
        with self.lock:
            vence = self.vigentes.pop(_sha(token.strip()), 0)  # un solo uso
        return vence > time.time()


enlaces = _Enlaces()


def _sha(texto: str) -> str:
    return hashlib.sha256(texto.encode()).hexdigest()


def telegram(texto: str) -> None:
    if not TELEGRAM_TOKEN or not TELEGRAM_CHAT:
        raise HTTPException(503, "El bot de Telegram no está configurado.")
    datos = urllib.parse.urlencode({"chat_id": TELEGRAM_CHAT, "text": texto, "parse_mode": "HTML"}).encode()
    try:
        with urllib.request.urlopen(f"https://api.telegram.org/bot{TELEGRAM_TOKEN}/sendMessage", datos, timeout=15) as r:
            r.read()
    except OSError as e:
        raise HTTPException(502, "No se pudo mandar el mensaje por Telegram.") from e


def sesion(request: Request) -> None:
    token = request.cookies.get("pf_sesion", "")
    if token:
        with conexion() as c:
            fila = c.execute("SELECT vence FROM sesiones WHERE hash = ?", (_sha(token),)).fetchone()
        if fila and fila["vence"] > time.time():
            return
    raise HTTPException(401, "Iniciá sesión.")


def mismo_origen(request: Request) -> None:
    """Defensa CSRF extra para escrituras: el Origin tiene que ser el portfolio."""
    origen = request.headers.get("origin")
    if origen not in ORIGENES:
        raise HTTPException(403, "Origen no permitido.")


# ─── Utilidades ───────────────────────────────────────────────────────────────

def _proyecto(slug: str) -> str:
    if slug not in PROYECTOS:
        raise HTTPException(404, "Ese proyecto no existe.")
    return slug


def _archivo_publico(f: sqlite3.Row) -> dict:
    d = {
        "id": f["id"], "tipo": f["tipo"], "nombre": f["nombre"], "url": f"{URL_PUBLICA}/archivos/{f['ruta']}",
        "tamano": f["tamano"], "descripcion": f["descripcion"], "portada": bool(f["portada"]),
    }
    if f["tipo"] == "imagen":
        d.update(ancho=f["ancho"], alto=f["alto"])
    return d


def _detalle(slug: str, solo_publicado: bool) -> dict:
    with conexion() as c:
        p = c.execute("SELECT * FROM proyectos WHERE slug = ?", (slug,)).fetchone()
        archivos = c.execute(
            "SELECT * FROM archivos WHERE proyecto = ? ORDER BY orden, creado", (slug,)).fetchall()
    if solo_publicado and not p["publicado"]:
        raise HTTPException(404, "Este proyecto todavía no tiene informe publicado.")
    por_id = {f["id"]: _archivo_publico(f) for f in archivos}
    secciones = []
    for s in json.loads(p["secciones"]):
        secciones.append({
            "titulo": s.get("titulo", ""), "texto": s.get("texto", ""),
            "imagenes": [por_id[i] for i in s.get("imagenes", []) if i in por_id and por_id[i]["tipo"] == "imagen"],
        })
    return {
        "slug": slug, "titulo": PROYECTOS[slug], "resumen": p["resumen"], "publicado": bool(p["publicado"]),
        "actualizado": p["actualizado"], "secciones": secciones,
        "imagenes": [a for a in por_id.values() if a["tipo"] == "imagen"],
        "documentos": [a for a in por_id.values() if a["tipo"] == "documento"],
    }


def _procesar_imagen(datos: bytes) -> tuple[bytes, int, int]:
    try:
        img = Image.open(io.BytesIO(datos))
        img.verify()
        img = Image.open(io.BytesIO(datos))
        if img.format not in ("JPEG", "PNG", "WEBP", "GIF"):
            raise HTTPException(415, "Formato de imagen no admitido (usá JPG, PNG, WebP o GIF).")
        if img.width * img.height > 50_000_000:
            raise HTTPException(413, "La imagen es demasiado grande.")
        img = ImageOps.exif_transpose(img)
        img.thumbnail((LADO_MAXIMO, LADO_MAXIMO))
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA" if "transparency" in img.info or img.mode in ("LA", "P") else "RGB")
        salida = io.BytesIO()
        img.save(salida, "WEBP", quality=85, method=4)  # sin EXIF ni GPS
        return salida.getvalue(), img.width, img.height
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as e:
        raise HTTPException(415, "El archivo no es una imagen válida.") from e


def _validar_documento(ext: str, datos: bytes) -> None:
    ok = False
    if ext == "pdf":
        ok = datos.startswith(b"%PDF-")
    elif ext in ("docx", "xlsx", "pptx"):
        try:
            with zipfile.ZipFile(io.BytesIO(datos)) as z:
                ok = "[Content_Types].xml" in z.namelist()
        except zipfile.BadZipFile:
            ok = False
    elif ext in ("md", "txt"):
        try:
            datos.decode("utf-8")
            ok = True
        except UnicodeDecodeError:
            ok = False
    if not ok:
        raise HTTPException(415, f"El archivo no parece un .{ext} válido.")


async def _leer(archivo: UploadFile, maximo: int) -> bytes:
    datos = await archivo.read(maximo + 1)
    if len(datos) > maximo:
        raise HTTPException(413, f"El archivo supera los {maximo // (1024 * 1024)} MB.")
    if not datos:
        raise HTTPException(400, "El archivo está vacío.")
    return datos


# ─── App ──────────────────────────────────────────────────────────────────────

@asynccontextmanager
async def _vida(_: FastAPI):
    iniciar()
    yield


app = FastAPI(title="API del portfolio", docs_url=None, redoc_url=None, openapi_url=None, lifespan=_vida)
app.add_middleware(
    CORSMiddleware, allow_origins=ORIGENES, allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Content-Type"], max_age=600,
)


@app.get("/salud")
def salud():
    return {"ok": True}


# Público

@app.get("/api/proyectos")
def listar():
    with conexion() as c:
        pubs = {r["slug"] for r in c.execute("SELECT slug FROM proyectos WHERE publicado = 1")}
        portadas = {r["proyecto"]: r for r in c.execute(
            "SELECT * FROM archivos WHERE portada = 1 AND tipo = 'imagen'")}
    return [
        {"slug": s, "titulo": t, "informe": s in pubs,
         "portada": _archivo_publico(portadas[s]) if s in pubs and s in portadas else None}
        for s, t in PROYECTOS.items()
    ]


@app.get("/api/proyectos/{slug}")
def ver(slug: str):
    d = _detalle(_proyecto(slug), solo_publicado=True)
    d.pop("publicado")
    return d


@app.post("/api/evento", status_code=204)
async def evento(request: Request, bg: BackgroundTasks):
    """Lo manda el portfolio con sendBeacon (texto plano, sin preflight). Siempre 204."""
    cuerpo = await request.body()
    if len(cuerpo) <= 1024:
        try:
            datos = json.loads(cuerpo or b"{}")
            ip = request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "")
            bg.add_task(
                registrar_evento, ip, request.headers.get("user-agent", ""),
                request.headers.get("cf-ipcountry"), str(datos.get("p", "")), str(datos.get("t", "")),
                request.headers.get("cf-region"), request.headers.get("cf-ipcity"),
            )
        except (ValueError, AttributeError):
            pass
    return Response(status_code=204)


@app.post("/api/visita", status_code=204)
async def visita(request: Request, bg: BackgroundTasks):
    """Lo manda visitas.js con sendBeacon al cargar una página del portfolio. Siempre 204."""
    cuerpo = await request.body()
    if len(cuerpo) <= 1024:
        try:
            datos = json.loads(cuerpo or b"{}")
            ip = request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "")
            bg.add_task(
                registrar_visita, ip, request.headers.get("user-agent", ""),
                request.headers.get("cf-ipcountry"), str(datos.get("ruta", "/")), str(datos.get("ref", "")),
                request.headers.get("cf-region"), request.headers.get("cf-ipcity"), datos,
            )
        except (ValueError, AttributeError):
            pass
    return Response(status_code=204)


@app.post("/api/uso/{que}", status_code=204)
async def uso(que: str, request: Request, bg: BackgroundTasks):
    """Tiempo en la página y lo que se toca, también con sendBeacon. Siempre 204."""
    cuerpo = await request.body()
    if que in ("pulso", "accion") and len(cuerpo) <= 1024:
        try:
            datos = json.loads(cuerpo or b"{}")
            if isinstance(datos, dict):
                ip = request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "")
                bg.add_task(registrar_uso, ip, request.headers.get("user-agent", ""), que, datos)
        except ValueError:
            pass
    return Response(status_code=204)


@app.get("/archivos/{ruta}")
def archivo(ruta: str):
    if "/" in ruta or "\\" in ruta or ruta.startswith("."):
        raise HTTPException(404)
    with conexion() as c:
        f = c.execute(
            "SELECT a.*, p.publicado FROM archivos a JOIN proyectos p ON p.slug = a.proyecto WHERE a.ruta = ?",
            (ruta,)).fetchone()
    if not f:
        raise HTTPException(404)
    # Las imágenes se sirven aunque el informe no esté publicado (las usa el admin);
    # sus nombres son aleatorios y no se listan en ningún lado público.
    cabeceras = {
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
        "Cache-Control": "public, max-age=86400",
        "Cross-Origin-Resource-Policy": "cross-origin",
    }
    if f["tipo"] == "documento":
        en_linea = f["mime"] == "application/pdf"
        nombre = urllib.parse.quote(f["nombre"])
        cabeceras["Content-Disposition"] = f"{'inline' if en_linea else 'attachment'}; filename*=UTF-8''{nombre}"
    return FileResponse(ARCHIVOS / f["ruta"], media_type=f["mime"], headers=cabeceras)


# Login

@app.post("/api/admin/codigo", status_code=204, dependencies=[Depends(mismo_origen)])
def pedir_codigo(request: Request):
    codigo = codigos.nuevo()
    pais = request.headers.get("cf-ipcountry", "?")
    telegram(f"🔐 Código para entrar al admin del portfolio: <code>{codigo}</code>\n"
             f"Vence en {CODIGO_MINUTOS} min. Pedido desde {pais}. Si no fuiste vos, ignoralo.")


@app.post("/api/admin/entrar", dependencies=[Depends(mismo_origen)])
def entrar(response: Response, cuerpo: dict = Body(...)):
    codigo, enlace = str(cuerpo.get("codigo") or ""), str(cuerpo.get("enlace") or "")
    if enlace:
        if not enlaces.validar(enlace):
            raise HTTPException(401, "El enlace ya se usó o venció. Pedí otro en Telegram.")
    elif not codigos.validar(codigo):
        raise HTTPException(401, "Código incorrecto o vencido.")
    token = secrets.token_urlsafe(32)
    vence = time.time() + SESION_HORAS * 3600
    with conexion() as c:
        c.execute("DELETE FROM sesiones WHERE vence < ?", (time.time(),))
        c.execute("INSERT INTO sesiones (hash, vence) VALUES (?, ?)", (_sha(token), vence))
    response.set_cookie("pf_sesion", token, max_age=SESION_HORAS * 3600, httponly=True,
                        secure=COOKIE_SEGURA, samesite="strict", path="/")
    try:
        telegram("✅ Entraste al admin del portfolio.")
    except HTTPException:
        pass
    return {"ok": True}


@app.post("/api/admin/salir", status_code=204, dependencies=[Depends(mismo_origen)])
def salir(request: Request, response: Response):
    token = request.cookies.get("pf_sesion", "")
    if token:
        with conexion() as c:
            c.execute("DELETE FROM sesiones WHERE hash = ?", (_sha(token),))
    response.delete_cookie("pf_sesion", path="/", secure=COOKIE_SEGURA, httponly=True, samesite="strict")


# Interno (solo el bot, desde el mismo servidor)

@app.post("/api/interno/enlace")
def crear_enlace(request: Request):
    """El bot de Telegram pide un enlace de entrada al admin. No se publica por el
    túnel: se rechaza todo lo que trae cabeceras de Cloudflare y se exige la clave."""
    if request.headers.get("cf-connecting-ip") or request.headers.get("cf-ray"):
        raise HTTPException(404)
    clave = request.headers.get("x-clave-interna", "")
    if not CLAVE_INTERNA or not hmac.compare_digest(clave, CLAVE_INTERNA):
        raise HTTPException(403, "Clave interna incorrecta.")
    return {"url": f"{URL_ADMIN}#enlace={enlaces.nuevo()}", "vence_minutos": ENLACE_MINUTOS}


# Admin

@app.get("/api/admin/sesion", dependencies=[Depends(sesion)])
def ver_sesion():
    with conexion() as c:
        pubs = {r["slug"]: bool(r["publicado"]) for r in c.execute("SELECT slug, publicado FROM proyectos")}
        archivos = {r["proyecto"]: r["n"] for r in c.execute("SELECT proyecto, COUNT(*) AS n FROM archivos GROUP BY proyecto")}
    return {"ok": True, "proyectos": [{"slug": s, "titulo": t, "publicado": pubs.get(s, False), "archivos": archivos.get(s, 0)}
                                      for s, t in PROYECTOS.items()]}


@app.get("/api/admin/estadisticas", dependencies=[Depends(sesion)])
def ver_estadisticas():
    return estadisticas_proyectos()


@app.get("/api/admin/analitica", dependencies=[Depends(sesion)])
def ver_analitica(dias: int = 30, desde: str | None = None, hasta: str | None = None, dispositivo: str | None = None, proyecto: str | None = None):
    try:
        with conexion() as c:
            return analitica.analitica(c, _dia_argentina(), PROYECTOS, lambda f: _ubicacion(f, incluir_pais=True), dias, desde, hasta,
                                       dispositivo or None, proyecto if proyecto in PROYECTOS else None)
    except ValueError:
        raise HTTPException(422, "Las fechas no son válidas.") from None


@app.get("/api/admin/en-vivo", dependencies=[Depends(sesion)])
def ver_en_vivo():
    with conexion() as c:
        return analitica.en_vivo(c)


@app.get("/api/admin/visitas.csv", dependencies=[Depends(sesion)])
def bajar_visitas(dias: int = 30, desde: str | None = None, hasta: str | None = None):
    try:
        with conexion() as c:
            texto = analitica.en_csv(c, _dia_argentina(), dias, desde, hasta)
    except ValueError:
        raise HTTPException(422, "Las fechas no son válidas.") from None
    return Response(texto, media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="visitas-{_dia_argentina()}.csv"', "Cache-Control": "no-store"})


@app.get("/api/admin/proyectos/{slug}", dependencies=[Depends(sesion)])
def ver_admin(slug: str):
    return _detalle(_proyecto(slug), solo_publicado=False)


@app.put("/api/admin/proyectos/{slug}", dependencies=[Depends(sesion), Depends(mismo_origen)])
def guardar(slug: str, cuerpo: dict = Body(...)):
    _proyecto(slug)
    resumen = str(cuerpo.get("resumen", ""))[:5000]
    publicado = bool(cuerpo.get("publicado", False))
    secciones_in = cuerpo.get("secciones", [])
    if not isinstance(secciones_in, list) or len(secciones_in) > 40:
        raise HTTPException(422, "Secciones inválidas.")
    with conexion() as c:
        ids = {r["id"] for r in c.execute("SELECT id FROM archivos WHERE proyecto = ? AND tipo = 'imagen'", (slug,))}
        secciones = []
        for s in secciones_in:
            if not isinstance(s, dict):
                raise HTTPException(422, "Secciones inválidas.")
            imagenes = [i for i in s.get("imagenes", []) if isinstance(i, str) and i in ids][:20]
            secciones.append({"titulo": str(s.get("titulo", ""))[:200], "texto": str(s.get("texto", ""))[:20000],
                              "imagenes": imagenes})
        c.execute("UPDATE proyectos SET resumen = ?, secciones = ?, publicado = ?, actualizado = ? WHERE slug = ?",
                  (resumen, json.dumps(secciones, ensure_ascii=False), int(publicado), time.time(), slug))
    return _detalle(slug, solo_publicado=False)


@app.post("/api/admin/proyectos/{slug}/archivos", status_code=201,
          dependencies=[Depends(sesion), Depends(mismo_origen)])
async def subir(slug: str, archivo: UploadFile = File(...), descripcion: str = Form("")):
    _proyecto(slug)
    nombre = Path(archivo.filename or "archivo").name[:150]
    ext = nombre.rsplit(".", 1)[-1].lower() if "." in nombre else ""
    ident = uuid.uuid4().hex
    ancho = alto = None
    if ext in ("jpg", "jpeg", "png", "webp", "gif"):
        datos, ancho, alto = _procesar_imagen(await _leer(archivo, MAX_IMAGEN))
        tipo, mime, ruta = "imagen", "image/webp", f"{ident}.webp"
        nombre = nombre.rsplit(".", 1)[0] + ".webp"
    elif ext in DOCUMENTOS:
        datos = await _leer(archivo, MAX_DOCUMENTO)
        _validar_documento(ext, datos)
        tipo, mime, ruta = "documento", DOCUMENTOS[ext], f"{ident}.{ext}"
    else:
        raise HTTPException(415, "Tipo de archivo no admitido. Imágenes: JPG, PNG, WebP, GIF. "
                                 "Documentos: PDF, DOCX, XLSX, PPTX, MD, TXT.")
    (ARCHIVOS / ruta).write_bytes(datos)
    with conexion() as c:
        orden = c.execute("SELECT COALESCE(MAX(orden), 0) + 1 FROM archivos WHERE proyecto = ?", (slug,)).fetchone()[0]
        c.execute(
            "INSERT INTO archivos (id, proyecto, tipo, nombre, ruta, mime, tamano, ancho, alto, descripcion, orden, creado)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (ident, slug, tipo, nombre, ruta, mime, len(datos), ancho, alto, descripcion[:300], orden, time.time()))
        f = c.execute("SELECT * FROM archivos WHERE id = ?", (ident,)).fetchone()
    return _archivo_publico(f)


@app.patch("/api/admin/archivos/{ident}", dependencies=[Depends(sesion), Depends(mismo_origen)])
def editar_archivo(ident: str, cuerpo: dict = Body(...)):
    with conexion() as c:
        f = c.execute("SELECT * FROM archivos WHERE id = ?", (ident,)).fetchone()
        if not f:
            raise HTTPException(404, "No existe ese archivo.")
        if "descripcion" in cuerpo:
            c.execute("UPDATE archivos SET descripcion = ? WHERE id = ?", (str(cuerpo["descripcion"])[:300], ident))
        if cuerpo.get("portada") and f["tipo"] == "imagen":
            c.execute("UPDATE archivos SET portada = 0 WHERE proyecto = ?", (f["proyecto"],))
            c.execute("UPDATE archivos SET portada = 1 WHERE id = ?", (ident,))
        elif cuerpo.get("portada") is False:
            c.execute("UPDATE archivos SET portada = 0 WHERE id = ?", (ident,))
        f = c.execute("SELECT * FROM archivos WHERE id = ?", (ident,)).fetchone()
    return _archivo_publico(f)


@app.delete("/api/admin/archivos/{ident}", status_code=204, dependencies=[Depends(sesion), Depends(mismo_origen)])
def borrar_archivo(ident: str):
    with conexion() as c:
        f = c.execute("SELECT * FROM archivos WHERE id = ?", (ident,)).fetchone()
        if not f:
            raise HTTPException(404, "No existe ese archivo.")
        c.execute("DELETE FROM archivos WHERE id = ?", (ident,))
        # Sacarla también de las secciones que la usaban.
        p = c.execute("SELECT secciones FROM proyectos WHERE slug = ?", (f["proyecto"],)).fetchone()
        secciones = json.loads(p["secciones"])
        for s in secciones:
            s["imagenes"] = [i for i in s.get("imagenes", []) if i != ident]
        c.execute("UPDATE proyectos SET secciones = ? WHERE slug = ?",
                  (json.dumps(secciones, ensure_ascii=False), f["proyecto"]))
    (ARCHIVOS / f["ruta"]).unlink(missing_ok=True)


@app.exception_handler(HTTPException)
def _error(_: Request, e: HTTPException):
    return JSONResponse({"error": e.detail or "Error"}, status_code=e.status_code, headers=e.headers)
