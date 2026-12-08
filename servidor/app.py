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

from fastapi import Body, Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from PIL import Image, ImageOps, UnidentifiedImageError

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
    "agenda-hu": "Agenda prequirúrgica",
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
        for slug in PROYECTOS:
            c.execute("INSERT OR IGNORE INTO proyectos (slug) VALUES (?)", (slug,))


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
    return {"ok": True, "proyectos": [{"slug": s, "titulo": t} for s, t in PROYECTOS.items()]}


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
