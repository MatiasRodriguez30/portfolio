import importlib
import io
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

ORIGEN = {"Origin": "https://www.matidevs.site"}


@pytest.fixture()
def cliente(tmp_path, monkeypatch):
    monkeypatch.setenv("DATOS_DIR", str(tmp_path))
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "x")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "1")
    monkeypatch.setenv("COOKIE_SEGURA", "0")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    app = importlib.reload(importlib.import_module("app"))
    enviados = []
    monkeypatch.setattr(app, "telegram", enviados.append)
    with TestClient(app.app, base_url="https://portfolioapi.test") as c:
        c.app_mod, c.enviados = app, enviados
        yield c


def _entrar(c):
    assert c.post("/api/admin/codigo", headers=ORIGEN).status_code == 204
    codigo = c.enviados[-1].split("<code>")[1].split("</code>")[0]
    r = c.post("/api/admin/entrar", json={"codigo": codigo}, headers=ORIGEN)
    assert r.status_code == 200, r.text


def _png(con_exif=False):
    b = io.BytesIO()
    img = Image.new("RGB", (3000, 1500), "orange")
    kwargs = {}
    if con_exif:
        exif = Image.Exif()
        exif[0x010F] = "CamaraSecreta"
        kwargs["exif"] = exif.tobytes()
        img.save(b, "JPEG", **kwargs)
    else:
        img.save(b, "PNG")
    return b.getvalue()


def test_admin_requiere_sesion(cliente):
    assert cliente.get("/api/admin/sesion").status_code == 401
    assert cliente.put("/api/admin/proyectos/pala", json={}, headers=ORIGEN).status_code == 401


def test_codigo_de_un_solo_uso_y_origen(cliente):
    assert cliente.post("/api/admin/codigo").status_code == 403  # sin Origin
    assert cliente.post("/api/admin/codigo", headers=ORIGEN).status_code == 204
    codigo = cliente.enviados[-1].split("<code>")[1].split("</code>")[0]
    assert cliente.post("/api/admin/entrar", json={"codigo": "000000" if codigo != "000000" else "111111"},
                        headers=ORIGEN).status_code == 401
    assert cliente.post("/api/admin/entrar", json={"codigo": codigo}, headers=ORIGEN).status_code == 200
    cliente.cookies.clear()
    assert cliente.post("/api/admin/entrar", json={"codigo": codigo}, headers=ORIGEN).status_code == 401
    # No se puede pedir otro código enseguida.
    assert cliente.post("/api/admin/codigo", headers=ORIGEN).status_code == 429


def test_codigo_se_quema_tras_intentos(cliente):
    cliente.post("/api/admin/codigo", headers=ORIGEN)
    codigo = cliente.enviados[-1].split("<code>")[1].split("</code>")[0]
    malo = "000000" if codigo != "000000" else "111111"
    for _ in range(5):
        cliente.post("/api/admin/entrar", json={"codigo": malo}, headers=ORIGEN)
    assert cliente.post("/api/admin/entrar", json={"codigo": codigo}, headers=ORIGEN).status_code == 401


def test_informe_completo(cliente):
    _entrar(cliente)
    r = cliente.post("/api/admin/proyectos/pala/archivos", headers=ORIGEN,
                     files={"archivo": ("foto.jpg", _png(con_exif=True), "image/jpeg")}, data={"descripcion": "Inicio"})
    assert r.status_code == 201, r.text
    img = r.json()
    assert img["tipo"] == "imagen" and img["ancho"] == 2000 and img["alto"] == 1000
    # Re-codificada a WebP y sin EXIF.
    servida = cliente.get(img["url"].replace("https://portfolioapi.matidevs.site", ""))
    assert servida.headers["content-type"] == "image/webp"
    assert b"CamaraSecreta" not in servida.content

    pdf = b"%PDF-1.4\n%prueba\n"
    r = cliente.post("/api/admin/proyectos/pala/archivos", headers=ORIGEN,
                     files={"archivo": ("Documentación final.pdf", pdf, "application/pdf")})
    assert r.status_code == 201
    doc = r.json()

    # Sin publicar no se ve.
    assert cliente.get("/api/proyectos/pala").status_code == 404
    r = cliente.put("/api/admin/proyectos/pala", headers=ORIGEN, json={
        "resumen": "Resumen", "publicado": True,
        "secciones": [{"titulo": "Arquitectura", "texto": "Texto", "imagenes": [img["id"], "inventado"]}]})
    assert r.status_code == 200
    cliente.patch(f"/api/admin/archivos/{img['id']}", headers=ORIGEN, json={"portada": True})

    publico = cliente.get("/api/proyectos/pala").json()
    assert publico["secciones"][0]["imagenes"][0]["id"] == img["id"]
    assert len(publico["secciones"][0]["imagenes"]) == 1
    assert publico["documentos"][0]["nombre"] == "Documentación final.pdf"
    lista = {p["slug"]: p for p in cliente.get("/api/proyectos").json()}
    assert lista["pala"]["informe"] and lista["pala"]["portada"]["id"] == img["id"]
    assert not lista["seguridad"]["informe"]

    d = cliente.get(doc["url"].replace("https://portfolioapi.matidevs.site", ""))
    assert d.headers["x-content-type-options"] == "nosniff"
    assert "sandbox" in d.headers["content-security-policy"]

    assert cliente.delete(f"/api/admin/archivos/{img['id']}", headers=ORIGEN).status_code == 204
    assert cliente.get("/api/proyectos/pala").json()["secciones"][0]["imagenes"] == []


def test_rechaza_archivos_falsos(cliente):
    _entrar(cliente)
    falso = cliente.post("/api/admin/proyectos/pala/archivos", headers=ORIGEN,
                         files={"archivo": ("x.pdf", b"<html><script>alert(1)</script>", "application/pdf")})
    assert falso.status_code == 415
    html = cliente.post("/api/admin/proyectos/pala/archivos", headers=ORIGEN,
                        files={"archivo": ("x.html", b"<html>", "text/html")})
    assert html.status_code == 415
    img_falsa = cliente.post("/api/admin/proyectos/pala/archivos", headers=ORIGEN,
                             files={"archivo": ("x.png", b"no soy png", "image/png")})
    assert img_falsa.status_code == 415
    assert cliente.post("/api/admin/proyectos/nada/archivos", headers=ORIGEN,
                        files={"archivo": ("x.txt", b"hola", "text/plain")}).status_code == 404


def test_enlace_de_entrada_del_bot(cliente, monkeypatch):
    monkeypatch.setattr(cliente.app_mod, "CLAVE_INTERNA", "secreta")
    # Sin clave, con clave mala o pasando por Cloudflare: no.
    assert cliente.post("/api/interno/enlace").status_code == 403
    assert cliente.post("/api/interno/enlace", headers={"X-Clave-Interna": "mala"}).status_code == 403
    assert cliente.post("/api/interno/enlace", headers={"X-Clave-Interna": "secreta",
                                                        "CF-Connecting-IP": "1.2.3.4"}).status_code == 404
    r = cliente.post("/api/interno/enlace", headers={"X-Clave-Interna": "secreta"})
    assert r.status_code == 200
    url = r.json()["url"]
    assert url.startswith("https://www.matidevs.site/admin#enlace=")
    token = url.split("#enlace=")[1]
    assert cliente.post("/api/admin/entrar", json={"enlace": "otro"}, headers=ORIGEN).status_code == 401
    assert cliente.post("/api/admin/entrar", json={"enlace": token}, headers=ORIGEN).status_code == 200
    assert cliente.get("/api/admin/sesion").status_code == 200
    cliente.cookies.clear()
    # Un solo uso.
    assert cliente.post("/api/admin/entrar", json={"enlace": token}, headers=ORIGEN).status_code == 401


def test_enlace_deshabilitado_sin_clave(cliente):
    assert cliente.post("/api/interno/enlace", headers={"X-Clave-Interna": ""}).status_code == 403


def test_enlace_vencido(cliente, monkeypatch):
    monkeypatch.setattr(cliente.app_mod, "CLAVE_INTERNA", "secreta")
    token = cliente.post("/api/interno/enlace", headers={"X-Clave-Interna": "secreta"}).json()["url"].split("=", 1)[1]
    reloj = cliente.app_mod.time.time() + 6 * 60
    monkeypatch.setattr(cliente.app_mod.time, "time", lambda: reloj)
    assert cliente.post("/api/admin/entrar", json={"enlace": token}, headers=ORIGEN).status_code == 401
