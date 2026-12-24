"""El admin en tu máquina, con una base temporal llena de visitas inventadas. No toca la API real.

    python herramientas/admin_local.py        (y en otra terminal: API=http://localhost:8096 node herramientas/servir.mjs)

Muestra un enlace de entrada de un solo uso.
"""
import json
import os
import random
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

PUERTO, SITIO = 8096, os.environ.get("SITIO", "http://localhost:4321")
clave = "solo-para-esta-prueba-local-000000"
os.environ.update(DATOS_DIR=tempfile.mkdtemp(prefix="portfolio-"), ORIGENES=SITIO, URL_ADMIN=f"{SITIO}/admin", COOKIE_SEGURA="0", CLAVE_INTERNA=clave, TELEGRAM_BOT_TOKEN="", TELEGRAM_CHAT_ID="")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "servidor"))
import app  # noqa: E402
import uvicorn  # noqa: E402

app.telegram = lambda texto: None
app.iniciar()
azar = random.Random(7)
LUGARES = [("AR", "Mendoza", "Mendoza")] * 5 + [("AR", "Mendoza", "Godoy Cruz")] * 2 + [("AR", "Buenos Aires", "La Plata"), ("AR", "Córdoba", "Córdoba"), ("CL", "Santiago", "Santiago"), ("ES", "Madrid", "Madrid"), ("US", "Virginia", "Ashburn"), ("UY", "Montevideo", "Montevideo")]
ORIGEN = [None] * 6 + ["linkedin.com"] * 5 + ["google.com"] * 3 + ["github.com"] * 2 + ["chatgpt.com", "bing.com", "instagram.com"]
with app.conexion() as c:
    for dias_atras in range(75):
        for persona in range(azar.choice([0, 1, 2, 2, 3, 4, 6, 9]) if dias_atras < 40 else azar.choice([0, 0, 1, 2, 3, 4])):
            base = time.time() - dias_atras * 86400 - azar.uniform(0, 80000) * (0.2 if azar.random() < .4 else 1)
            dia = time.strftime("%Y-%m-%d", time.gmtime(base - 3 * 3600))
            quien, (pais, region, ciudad), celular = f"{dias_atras}-{persona}", azar.choice(LUGARES), azar.random() < .45
            nuevo = dias_atras < 45
            tec = ("Chrome" if azar.random() < .7 else "Safari", "Android" if celular else azar.choice(["Windows", "Windows", "macOS", "Linux"]), "chica" if celular else azar.choice(["mediana", "grande", "grande"]), azar.choice(["es", "es", "es", "en"])) if nuevo else (None,) * 4
            rutas = ["/"] + azar.sample([f"/proyectos/{s}" for s in app.PROYECTOS] + ["/proyectos/takana-pos/mcp"], azar.choice([0, 0, 1, 1, 2, 3])) + (["/cv.pdf"] if azar.random() < .12 else [])
            origen, camp = azar.choice(ORIGEN), "linkedin" if azar.random() < .1 else None
            for i, ruta in enumerate(rutas):
                t = base + i * 70
                seg = azar.randint(5, 260) if nuevo and ruta != "/cv.pdf" else None
                c.execute("INSERT INTO visitas (creado, dia, ruta, referente, visitante, pais, region, ciudad, dispositivo, navegador, sistema, pantalla, idioma, campana, segundos, avance, secciones) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                          (t, dia, ruta, origen if i == 0 else None, quien, pais, region, ciudad, "celular" if celular else "computadora", *tec, camp, seg, azar.randint(15, 100) if seg else None,
                           json.dumps(azar.sample(["portada", "proyectos", "numeros", "infra", "sobre-mi", "contacto"], azar.randint(1, 5))) if seg and ruta == "/" else None))
                slug = ruta.removeprefix("/proyectos/")
                if slug in app.PROYECTOS:
                    for tipo in ["informe"] + [x for x in ("demo", "codigo") if azar.random() < .3]:
                        c.execute("INSERT INTO eventos (creado, dia, proyecto, tipo, visitante, pais, region, ciudad, dispositivo) VALUES (?,?,?,?,?,?,?,?,?)", (t + 20, dia, slug, tipo, quien, pais, region, ciudad, "celular" if celular else "computadora"))
                    if nuevo and azar.random() < .5:
                        for tipo in ("video", "video-fin")[: azar.choice([1, 2])]:
                            c.execute("INSERT INTO acciones (creado, dia, tipo, detalle, proyecto, ruta, visitante) VALUES (?,?,?,?,?,?,?)", (t + 30, dia, tipo, slug, slug, ruta, quien))
            if nuevo and azar.random() < .15:
                c.execute("INSERT INTO acciones (creado, dia, tipo, detalle, ruta, visitante) VALUES (?,?,?,?,?,?)", (base + 400, dia, "contacto", azar.choice(["mail", "linkedin", "linkedin", "github"]), "/", quien))
    c.execute("UPDATE visitas SET visto = ? WHERE id IN (SELECT id FROM visitas ORDER BY creado DESC LIMIT 2)", (time.time() + 600,))


def entrada():
    time.sleep(2)
    r = urllib.request.Request(f"http://127.0.0.1:{PUERTO}/api/interno/enlace", method="POST", data=b"", headers={"X-Clave-Interna": clave})
    print("Entrá por acá:", json.load(urllib.request.urlopen(r)), flush=True)


threading.Thread(target=entrada, daemon=True).start()
uvicorn.run(app.app, host="127.0.0.1", port=PUERTO, log_level="warning")
