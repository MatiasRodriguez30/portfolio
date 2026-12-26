import importlib
import json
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

    def sin_red(*_, **__):
        raise OSError("las pruebas no salen a internet")
    monkeypatch.setattr(app.urllib.request, "urlopen", sin_red)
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


NAVEGADOR = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36"
CELULAR = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1"


def _evento(c, p, t, ua=NAVEGADOR, ip="181.1.1.1", pais="US"):
    return c.post("/api/evento", content=json.dumps({"p": p, "t": t}),
                  headers={"Content-Type": "text/plain", "User-Agent": ua,
                           "CF-Connecting-IP": ip, "CF-IPCountry": pais})


def test_eventos_por_proyecto(cliente):
    assert _evento(cliente, "pala", "informe").status_code == 204
    _evento(cliente, "pala", "informe")                      # repetido: no cuenta
    _evento(cliente, "pala", "demo")
    _evento(cliente, "pala", "demo", ua=CELULAR, ip="190.2.2.2", pais="AR")
    _evento(cliente, "seguridad", "codigo")
    _evento(cliente, "pala", "demo", ua="Googlebot/2.1")    # bot: no cuenta
    _evento(cliente, "nada", "demo")                         # proyecto inexistente
    _evento(cliente, "pala", "borrar")                       # tipo inválido
    assert cliente.post("/api/evento", content=b"no es json", headers={"User-Agent": NAVEGADOR}).status_code == 204

    assert cliente.get("/api/admin/estadisticas").status_code == 401
    _entrar(cliente)
    todo = cliente.get("/api/admin/estadisticas").json()
    assert todo["ultimos_30"] == {"informe": 1, "demo": 2, "codigo": 1}
    assert todo["personas_30"] == 2
    assert len(todo["por_dia"]) == 30 and todo["por_dia"][-1]["demo"] == 2
    assert todo["recientes"][0]["proyecto"] in ("pala", "seguridad")
    e = todo["proyectos"]
    assert e["pala"]["totales"] == {"informe": 1, "demo": 2, "codigo": 0}
    assert e["pala"]["ultimos_7"]["demo"] == 2
    assert e["pala"]["personas"] == 2
    assert dict(e["pala"]["paises"]) == {"US": 2, "AR": 1}
    assert len(e["pala"]["por_dia"]) == 30 and e["pala"]["personas_30"] >= 1
    s = cliente.get("/api/admin/sesion").json()["proyectos"]
    assert s[0] == {"slug": "pala", "titulo": "P.A.L.A.", "publicado": False, "archivos": 0}
    assert {r["dispositivo"] for r in e["pala"]["recientes"]} == {"celular", "computadora"}
    assert e["seguridad"]["totales"]["codigo"] == 1
    assert e["startmed"]["totales"] == {"informe": 0, "demo": 0, "codigo": 0}
    # No se guardan IPs ni user agents.
    crudo = (Path(cliente.app_mod.DB)).read_bytes()
    assert b"181.1.1.1" not in crudo and b"iPhone" not in crudo


def _visita(c, ruta="/", ref="", ua=NAVEGADOR, ip="181.1.1.1", pais="US"):
    return c.post("/api/visita", content=json.dumps({"ruta": ruta, "ref": ref}),
                  headers={"Content-Type": "text/plain", "User-Agent": ua,
                           "CF-Connecting-IP": ip, "CF-IPCountry": pais})


def test_visitas_al_sitio(cliente):
    assert _visita(cliente, "/", "https://www.bing.com/search?q=matidevs", ip="52.1.1.1", pais="US").status_code == 204
    _visita(cliente, "/", "", ip="52.1.1.1", pais="US")                     # repetida en 30 min: no cuenta
    _visita(cliente, "/proyecto?p=pala", "https://matidevs.site/", ip="52.1.1.1", pais="US")  # otra ruta: sí cuenta
    _visita(cliente, "/", "", ua=CELULAR, ip="190.9.9.9", pais="AR")
    _visita(cliente, "/", "", ua="Googlebot/2.1", ip="66.1.1.1", pais="US") # bot: no cuenta
    _visita(cliente, "/", "", ip="9.9.9.9", pais="T1")                      # Tor -> país None ("?")
    assert cliente.post("/api/visita", content=b"no es json", headers={"User-Agent": NAVEGADOR}).status_code == 204

    _entrar(cliente)
    sitio = cliente.get("/api/admin/estadisticas").json()["sitio"]
    assert sitio["ultimos_30"] == {"visitas": 4, "personas": 3}
    assert sitio["hoy"] == {"visitas": 4, "personas": 3}
    assert sitio["dispositivos"] == {"computadora": 3, "celular": 1}
    assert dict(sitio["paises"]) == {"US": 2, "AR": 1, "?": 1}
    assert dict(sitio["referentes"]) == {"Directo": 3, "bing.com": 1}
    assert dict(sitio["paginas"]) == {"/": 3, "/proyecto": 1}
    assert len(sitio["recientes"]) == 4
    assert sitio["cv"] == {"hoy": 0, "ultimos_30": 0, "totales": 0}


def test_descargas_del_cv(cliente):
    _visita(cliente, "/cv.pdf", ip="52.1.1.1", pais="US")
    _visita(cliente, "/cv.pdf", ip="52.1.1.1", pais="US")                    # repetida: no cuenta
    _visita(cliente, "/cv.pdf", ua="Googlebot/2.1", ip="66.1.1.1")           # bot: no cuenta
    _visita(cliente, "/", ip="190.9.9.9", pais="AR")
    _entrar(cliente)
    sitio = cliente.get("/api/admin/estadisticas").json()["sitio"]
    assert sitio["cv"] == {"hoy": 1, "ultimos_30": 1, "totales": 1}
    assert dict(sitio["paginas"])["/cv.pdf"] == 1


# ─── Estadísticas ampliadas ──────────────────────────────────────────────────

def _uso(c, que, datos, ua=NAVEGADOR, ip="181.1.1.1"):
    return c.post(f"/api/uso/{que}", content=json.dumps(datos), headers={"Content-Type": "text/plain", "User-Agent": ua, "CF-Connecting-IP": ip})


def _pagina(cli, v, ruta="/", ua=NAVEGADOR, ip="181.1.1.1", pais="AR", **mas):
    return cli.post("/api/visita", content=json.dumps({"ruta": ruta, "ref": "", "v": v, **mas}),
                  headers={"Content-Type": "text/plain", "User-Agent": ua, "CF-Connecting-IP": ip, "CF-IPCountry": pais})


def _analitica(c, **q):
    r = c.get("/api/admin/analitica", params=q)
    assert r.status_code == 200, r.text
    return r.json()


def test_la_base_vieja_se_actualiza_sin_perder_nada(tmp_path, monkeypatch):
    import sqlite3
    import time as t
    base = sqlite3.connect(tmp_path / "portfolio.db")
    base.execute("CREATE TABLE visitas (id INTEGER PRIMARY KEY AUTOINCREMENT, creado REAL NOT NULL, dia TEXT NOT NULL, ruta TEXT NOT NULL, referente TEXT, visitante TEXT NOT NULL, pais TEXT, dispositivo TEXT)")
    dia = t.strftime("%Y-%m-%d", t.gmtime(t.time() - 3 * 3600))
    base.execute("INSERT INTO visitas (creado, dia, ruta, referente, visitante, pais, dispositivo) VALUES (?, ?, '/', 'bing.com', 'abc', 'AR', 'celular')", (t.time() - 60, dia))
    base.commit()
    base.close()
    monkeypatch.setenv("DATOS_DIR", str(tmp_path))
    monkeypatch.setenv("COOKIE_SEGURA", "0")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    app = importlib.reload(importlib.import_module("app"))
    enviados = []
    monkeypatch.setattr(app, "telegram", enviados.append)
    for _ in range(2):  # arrancar dos veces tampoco rompe nada
        with TestClient(app.app, base_url="https://portfolioapi.test") as c:
            c.enviados = enviados
            app.codigos.pedidos.clear()
            _entrar(c)
            a = _analitica(c, dias=7)
            assert a["resumen"]["visitas"]["ahora"] == 1 and a["resumen"]["segundos"]["ahora"] is None
            assert a["origenes"] == [{"nombre": "bing.com", "visitas": 1, "personas": 1, "tipo": "buscador"}]


def test_tiempo_avance_y_secciones(cliente):
    _pagina(cliente, "vista0001", w=1440, l="es-AR", c="cv-linkedin")
    _uso(cliente, "pulso", {"v": "vista0001", "s": 20, "a": 30, "q": ["portada"]})
    _uso(cliente, "pulso", {"v": "vista0001", "s": 65, "a": 80, "q": ["proyectos", "<script>", 7]})
    _uso(cliente, "pulso", {"v": "vista0001", "s": 40, "a": 10})                       # llegó tarde: no achica nada
    _uso(cliente, "pulso", {"v": "vista0001", "s": 9999, "a": 100}, ip="200.5.5.5")    # otra persona no puede tocarla
    for malo in ({"v": "vista0001"}, {"v": "x"}, {"v": "vista0001", "s": "hola"}, {}, [1]):
        assert _uso(cliente, "pulso", malo).status_code == 204
    _entrar(cliente)
    a = _analitica(cliente)
    assert a["paginas"] == [{"ruta": "/", "visitas": 1, "personas": 1, "segundos": 65, "avance": 80}]
    assert {s["nombre"] for s in a["secciones"]} == {"portada", "proyectos"}
    assert (a["navegador"][0]["nombre"], a["sistema"][0]["nombre"], a["pantalla"][0]["nombre"], a["idioma"][0]["nombre"]) == ("Chrome", "Windows", "grande", "es")
    assert a["campanas"][0]["nombre"] == "cv-linkedin" and a["en_vivo"] == {"personas": 1, "paginas": ["/"]}
    assert sum(map(sum, a["horas"])) == 1 and len(a["serie"]) == 30 == len(a["serie_antes"])

    _pagina(cliente, "vista0002")                                                      # recargó: misma visita, el tiempo se suma
    _uso(cliente, "pulso", {"v": "vista0002", "s": 10, "a": 5})
    a = _analitica(cliente)
    assert a["resumen"]["visitas"]["ahora"] == 1 and a["paginas"][0]["segundos"] == 75 and a["paginas"][0]["avance"] == 80


def test_embudo_acciones_y_recorridos(cliente):
    _pagina(cliente, "persona01a")
    _pagina(cliente, "persona01b", "/proyectos/pala")
    _evento(cliente, "pala", "informe", pais="AR")
    _uso(cliente, "accion", {"t": "video", "p": "pala", "r": "/proyectos/pala"})
    _uso(cliente, "accion", {"t": "video", "p": "pala", "r": "/proyectos/pala"})       # repetida: no cuenta
    _uso(cliente, "accion", {"t": "contacto", "d": "linkedin", "r": "/?x=1"})
    _uso(cliente, "accion", {"t": "borrar-todo"})                                      # no existe
    _uso(cliente, "accion", {"t": "video", "p": "inventado"}, ua="Googlebot/2.1")      # bot
    _pagina(cliente, "persona02a", ua=CELULAR, ip="190.2.2.2", pais="UY")
    _pagina(cliente, "persona02b", "/cv.pdf", ua=CELULAR, ip="190.2.2.2", pais="UY")
    assert cliente.get("/api/admin/analitica").status_code == 401
    assert cliente.get("/api/admin/visitas.csv").status_code == 401 and cliente.get("/api/admin/en-vivo").status_code == 401
    _entrar(cliente)
    a = _analitica(cliente)
    assert [e["personas"] for e in a["embudo"]] == [2, 1, 1, 2]
    r = {k: v["ahora"] for k, v in a["resumen"].items()}
    assert (r["visitas"], r["personas"], r["videos"], r["contactos"], r["cv"], r["proyectos"]) == (3, 2, 1, 1, 1, 1)
    assert next(p for p in a["proyectos"] if p["slug"] == "pala")["ahora"] == {"informe": 1, "demo": 0, "codigo": 0, "video": 1, "video_fin": 0, "captura": 0}
    assert a["contactos"] == [{"nombre": "linkedin", "visitas": 1, "personas": 1}]
    uno = next(x for x in a["recorridos"] if x["dispositivo"] == "computadora")
    assert [p["tipo"] for p in uno["pasos"]] == ["pagina", "pagina", "video", "contacto"] and uno["lugar"] == "AR"
    celular = _analitica(cliente, dispositivo="celular")
    assert celular["resumen"]["visitas"]["ahora"] == 1 and celular["resumen"]["cv"]["ahora"] == 1 and celular["embudo"][1]["personas"] == 0
    pala = _analitica(cliente, proyecto="pala")
    assert pala["resumen"]["personas"]["ahora"] == 1 and pala["resumen"]["contactos"]["ahora"] == 1


def test_compara_con_el_periodo_anterior(cliente):
    import time as t
    _pagina(cliente, "persona01a")
    with cliente.app_mod.conexion() as c:
        for i in range(3):
            c.execute("INSERT INTO visitas (creado, dia, ruta, visitante, dispositivo) VALUES (?, ?, '/', ?, 'celular')", (t.time() - 8 * 86400, t.strftime("%Y-%m-%d", t.gmtime(t.time() - 3 * 3600 - 8 * 86400)), f"v{i}"))
    _entrar(cliente)
    a = _analitica(cliente, dias=7)
    assert a["resumen"]["visitas"] == {"ahora": 1, "antes": 3} and len(a["serie"]) == 7
    assert _analitica(cliente, desde=a["rango"]["antes_desde"], hasta=a["rango"]["antes_hasta"])["resumen"]["visitas"]["ahora"] == 3
    for malo in ({"desde": "ayer"}, {"desde": "2026-12-31", "hasta": "2026-01-01"}, {"desde": "2010-01-01"}):
        assert cliente.get("/api/admin/analitica", params=malo).status_code == 422


def test_csv_sin_formulas_ni_datos_personales(cliente):
    _pagina(cliente, "persona01a", c="=HYPERLINK(1)")
    _pagina(cliente, "persona01b", "/proyectos/pala", c="-campana")
    _uso(cliente, "accion", {"t": "contacto", "d": "mail"})
    _entrar(cliente)
    r = cliente.get("/api/admin/visitas.csv?dias=7")
    lineas = r.content.decode("utf-8-sig").splitlines()
    assert r.headers["content-type"].startswith("text/csv") and len(lineas) == 4
    assert ";'-campana;" in lineas[2] and "=" not in r.text and "181.1.1.1" not in r.text
    crudo = Path(cliente.app_mod.DB).read_bytes()
    assert b"181.1.1.1" not in crudo and b"AppleWebKit" not in crudo


# ─── Ubicación ───────────────────────────────────────────────────────────────

IP = "8.8.8.8"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130"


def _servicios(c, monkeypatch, dbip, ciudad="Mendoza", region="Mendoza"):
    """Respuestas falsas de los dos servicios; si dbip es una excepción, no responde. Devuelve a quiénes se les preguntó."""
    pedidos = []

    def urlopen(req, timeout=None):
        es_dbip = "db-ip.com" in req.full_url
        pedidos.append("db-ip" if es_dbip else "ip-api")
        if es_dbip and isinstance(dbip, Exception):
            raise dbip
        datos = {"countryCode": "AR", "stateProv": dbip[0], "city": dbip[1]} if es_dbip else {
            "status": "success", "countryCode": "AR", "regionName": region, "city": ciudad}
        return io.BytesIO(json.dumps(datos).encode())
    monkeypatch.setattr(c.app_mod.urllib.request, "urlopen", urlopen)
    return pedidos


@pytest.mark.parametrize("localidad, esperado", [
    ("Villa Nueva", "Guaymallén"), ("Los Corralitos", "Guaymallén"), ("Godoy Cruz", "Godoy Cruz"), ("Maipu", "Maipú"),
    ("El Challao", "Las Heras"), ("Mendoza (Quinta Sección)", "Capital"), ("Mendoza", "Mendoza"),
    ("San José", "San José"),  # existe en dos departamentos: no se adivina
])
def test_en_mendoza_se_guarda_el_departamento(cliente, monkeypatch, localidad, esperado):
    _servicios(cliente, monkeypatch, ("Mendoza", localidad))
    assert cliente.app_mod._geolocalizar(IP, "AR", None, None) == ("AR", "Mendoza", esperado)


def test_db_ip_no_responde_o_dice_otra_provincia(cliente, monkeypatch):
    geo, cache = cliente.app_mod._geolocalizar, cliente.app_mod._geo_cache
    _servicios(cliente, monkeypatch, ("Buenos Aires F.D.", "Buenos Aires (Palermo)"))
    assert geo(IP, "AR", None, None) == ("AR", "Mendoza", "Mendoza")
    cache.clear()
    _servicios(cliente, monkeypatch, OSError("sin red"), ciudad="El Challao")
    assert geo(IP, "AR", None, None) == ("AR", "Mendoza", "Las Heras")


def test_fuera_de_mendoza_no_se_consulta_db_ip(cliente, monkeypatch):
    pedidos = _servicios(cliente, monkeypatch, ("Mendoza", "Villa Nueva"), ciudad="Rosario", region="Santa Fe")
    assert cliente.app_mod._geolocalizar(IP, "AR", None, None) == ("AR", "Santa Fe", "Rosario")
    assert pedidos == ["ip-api"]


def test_ubicacion_con_cabeceras_y_cache(cliente, monkeypatch):
    pedidos = _servicios(cliente, monkeypatch, ("Mendoza", "Villa Nueva"))
    for _ in range(2):
        assert cliente.app_mod._geolocalizar(IP, "AR", "Mendoza", "Mendoza") == ("AR", "Mendoza", "Guaymallén")
    assert pedidos == ["db-ip"]
    assert cliente.app_mod._geolocalizar("192.168.1.5", "AR", None, None) == ("AR", None, None)
    assert pedidos == ["db-ip"]


def test_el_tablero_muestra_el_departamento(cliente, monkeypatch):
    _servicios(cliente, monkeypatch, ("Mendoza", "Villa Nueva"))
    r = cliente.post("/api/visita", content=json.dumps({"ruta": "/"}), headers={"cf-connecting-ip": IP, "cf-ipcountry": "AR", "user-agent": UA})
    assert r.status_code == 204
    _entrar(cliente)
    datos = cliente.get("/api/admin/analitica").json()
    assert "Argentina · Mendoza - Guaymallén" in json.dumps(datos["ciudades"], ensure_ascii=False)
