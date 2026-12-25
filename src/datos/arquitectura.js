// El diagrama de cada sistema. Sale del código y de cómo corre hoy (compose, variables con valor y servicios encendidos), no de cómo se pensó.
// Lugar de cada pieza en un plano de 1160 de ancho: x, y, w, h. Las conexiones salen de un lado y entran por otro: d derecha, i izquierda, a arriba, b abajo.
const A = 0, B = 268, D = 990, ANCHO_A = 196, ANCHO_B = 206, ANCHO_D = 170;
const CASA = { x: 546, w: 380 }, I = 564, J = 750, MEDIO = 158, ENTERO = 344;
const tunel = { id: 'tunel', z: 'casa', x: I, y: 62, w: MEDIO, h: 96, i: 'nube', t: 'Túnel', s: 'Cloudflare', d: 'HTTPS sin abrir puertos' };
const despertador = { id: 'despertador', z: 'casa', x: J, y: 62, w: MEDIO, h: 96, i: 'reloj', t: 'Despertador', s: 'Python', d: 'Lo prende si hace falta' };
const entrada = [{ de: 'tunel.d', a: 'despertador.i' }];

export const arquitectura = {
  'takana-pos': {
    alto: 596, texto: 'Hay una sola puerta. La web, la app y cualquier IA pasan por la misma API, con los permisos de quien entra; nadie más toca la base.',
    zonas: { a: 'Quién lo usa', b: 'Por dónde entra', casa: 'Servidor propio', d: 'Servicio de afuera' },
    piezas: [
      { id: 'pc', z: 'a', x: A, y: 62, w: ANCHO_A, h: 96, i: 'pantalla', t: 'Mostrador', s: 'Navegador', d: 'Lector de códigos y teclado' },
      { id: 'cel', z: 'a', x: A, y: 242, w: ANCHO_A, h: 96, i: 'celular', t: 'Celular', s: 'Android', d: 'Lee códigos con la cámara' },
      { id: 'ia', z: 'a', x: A, y: 422, w: ANCHO_A, h: 96, i: 'chispa', t: 'Cualquier IA', s: 'Cliente MCP', d: 'Probado con siete modelos', aparte: true },
      { id: 'web', z: 'b', x: B, y: 50, w: ANCHO_B, h: 120, i: 'ventana', t: 'Web del POS', s: 'React · PWA · Vercel', d: 'Sin internet guarda las ventas y las manda al volver' },
      { id: 'app', z: 'b', x: B, y: 242, w: ANCHO_B, h: 96, i: 'celular', t: 'App', s: 'Capacitor', d: 'La misma web, empaquetada' },
      { id: 'mcp', z: 'b', x: B, y: 410, w: ANCHO_B, h: 120, i: 'enchufe', t: 'Servidor MCP', s: 'Python · 64 herramientas', d: 'Arranca en sólo lectura y usa un usuario del POS', aparte: true },
      tunel, despertador,
      { id: 'api', z: 'casa', x: I, y: 222, w: ENTERO, h: 136, i: 'motor', t: 'API del POS', s: 'FastAPI · SQLAlchemy', m: ['ventas', 'caja', 'stock', 'compras', 'precios', 'clientes', 'asistente'] },
      { id: 'db', z: 'casa', x: I, y: 428, w: MEDIO, h: 150, i: 'base', t: 'Base y fotos', s: 'SQLite', d: 'En el disco de datos, con copia todas las noches' },
      { id: 'busca', z: 'casa', x: J, y: 428, w: MEDIO, h: 150, i: 'lupa', t: 'Buscador', s: 'ONNX · e5-small', d: 'Entiende el significado. Se apaga y libera la memoria' },
      { id: 'modelo', z: 'd', x: D, y: 214, w: ANCHO_D, h: 152, i: 'chispa', t: 'Modelo de IA', s: 'Google o DeepSeek', d: 'Se elige en Ajustes. Lo que propone lo confirma una persona' },
    ],
    lineas: [
      { de: 'pc.d', a: 'web.i' }, { de: 'cel.d', a: 'app.i' }, { de: 'ia.d', a: 'mcp.i', t: 'MCP', aparte: true },
      { de: 'web.d', a: 'tunel.i', t: 'HTTPS' }, { de: 'app.d', a: 'tunel.i', mx: 510 }, { de: 'mcp.d', a: 'tunel.i', mx: 510, aparte: true },
      ...entrada, { de: 'despertador.b', a: 'api.a', dx2: 93 }, { de: 'api.b', a: 'db.a', dx: -93, t: 'SQL' }, { de: 'api.b', a: 'busca.a', dx: 93, t: 'vectores' }, { de: 'api.d', a: 'modelo.i' },
    ],
  },
  quepuedocursar: {
    alto: 578, texto: 'La app abre aunque no haya conexión, con lo último que vio. Cuando vuelve, la API y el WebSocket la ponen al día junto con el resto del grupo.',
    zonas: { a: 'Quién lo usa', b: 'Por dónde entra', casa: 'Servidor propio', d: 'Servicios de afuera' },
    piezas: [
      { id: 'est', z: 'a', x: A, y: 62, w: ANCHO_A, h: 96, i: 'celular', t: 'Quien cursa', s: 'Navegador o instalada', d: 'Materias, agenda y grupos' },
      { id: 'tg', z: 'a', x: A, y: 240, w: ANCHO_A, h: 96, i: 'voz', t: 'Mi Telegram', s: 'Texto o nota de voz', d: 'Carga la agenda hablando' },
      { id: 'web', z: 'b', x: B, y: 50, w: ANCHO_B, h: 120, i: 'ventana', t: 'App web', s: 'React 19 · PWA · Vercel', d: 'Guarda en el equipo lo último que vio' },
      { id: 'bot', z: 'b', x: B, y: 240, w: ANCHO_B, h: 96, i: 'mensaje', t: 'Bot', s: 'API de Telegram', d: 'La API le pregunta si hay algo nuevo' },
      { ...tunel, w: ENTERO, d: 'HTTPS y WebSocket sin abrir puertos' },
      { id: 'api', z: 'casa', x: I, y: 206, w: ENTERO, h: 164, i: 'motor', t: 'API', s: 'FastAPI · REST y WebSocket', m: ['materias', 'correlativas', 'agenda', 'grupos', 'perfil público'], d: 'A las 21 h manda por correo lo que hay al día siguiente' },
      { id: 'db', z: 'casa', x: I, y: 432, w: MEDIO, h: 128, i: 'base', t: 'Base', s: 'SQLite · WAL', d: 'En el disco de datos, aparte del sistema' },
      { id: 'voz', z: 'casa', x: J, y: 432, w: MEDIO, h: 128, i: 'voz', t: 'Voz a texto', s: 'faster-whisper', d: 'Corre acá: el audio no sale del servidor' },
      { id: 'mail', z: 'd', x: D, y: 62, w: ANCHO_D, h: 96, i: 'correo', t: 'Correo', s: 'Resend', d: 'Avisos y claves nuevas' },
      { id: 'gem', z: 'd', x: D, y: 240, w: ANCHO_D, h: 96, i: 'chispa', t: 'Fechas', s: 'Gemini', d: 'Las saca del texto dictado' },
      { id: 'git', z: 'd', x: D, y: 430, w: ANCHO_D, h: 130, i: 'rama', t: 'GitHub', s: 'Actions', d: 'Prueba cada cambio. El servidor lo publica en un minuto', aparte: true },
    ],
    lineas: [
      { de: 'est.d', a: 'web.i' }, { de: 'tg.d', a: 'bot.i' }, { de: 'web.d', a: 'tunel.i', t: 'HTTPS', b: 'WSS' }, { de: 'bot.d', a: 'api.i' }, { de: 'tunel.b', a: 'api.a' },
      { de: 'api.b', a: 'db.a', dx: -93, t: 'SQL' }, { de: 'api.b', a: 'voz.a', dx: 93, t: 'audio' }, { de: 'api.d', a: 'mail.i', mx: 958 }, { de: 'api.d', a: 'gem.i' }, { de: 'git.i', a: 'casa.d', aparte: true },
    ],
  },
  pala: {
    alto: 662, texto: 'P.A.L.A. no guarda claves. Le delega el ingreso a otro sistema, que corre al lado y le devuelve un token con el rol de cada persona.',
    zonas: { a: 'Quién lo usa', b: 'Por dónde entra', casa: 'Servidor propio', d: 'Servicios de afuera' },
    piezas: [
      { id: 'post', z: 'a', x: A, y: 50, w: ANCHO_A, h: 72, i: 'persona', t: 'Postulante', s: 'Busca y se postula' },
      { id: 'recl', z: 'a', x: A, y: 142, w: ANCHO_A, h: 72, i: 'persona', t: 'Reclutador', s: 'Publica avisos' },
      { id: 'adm', z: 'a', x: A, y: 234, w: ANCHO_A, h: 72, i: 'persona', t: 'Administración', s: 'Controla y configura' },
      { id: 'web', z: 'b', x: B, y: 100, w: ANCHO_B, h: 156, i: 'ventana', t: 'Web', s: 'Next.js 16 · Vercel', d: 'Sus rutas hacen de intermediario: el navegador nunca habla directo con la API' },
      tunel, despertador,
      { id: 'api', z: 'casa', x: I, y: 222, w: ENTERO, h: 136, i: 'motor', t: 'API de P.A.L.A.', s: 'Java 21 · Spring Boot', m: ['avisos', 'postulaciones', 'empresas', 'CV', 'reportes', 'notificaciones'] },
      { id: 'seg', z: 'casa', x: 640, y: 422, w: 268, h: 80, i: 'llave', t: 'Seguridad', s: 'Java 17 · Spring Security', d: 'Guarda las claves y firma el token' },
      { id: 'db', z: 'casa', x: I, y: 564, w: ENTERO, h: 80, i: 'base', t: 'PostgreSQL 17', s: 'Una base para cada sistema', d: 'Copia todas las noches' },
      { id: 'img', z: 'd', x: D, y: 50, w: ANCHO_D, h: 72, i: 'imagen', t: 'Archivos', s: 'Cloudinary' },
      { id: 'gem', z: 'd', x: D, y: 142, w: ANCHO_D, h: 96, i: 'chispa', t: 'CV a medida', s: 'Gemini', d: 'Lo adapta a cada aviso' },
      { id: 'mail', z: 'd', x: D, y: 258, w: ANCHO_D, h: 72, i: 'correo', t: 'Avisos', s: 'Resend' },
      { id: 'fac', z: 'd', x: D, y: 350, w: ANCHO_D, h: 112, i: 'ventana', t: 'Carreras', s: 'Web de la facultad', d: 'Las lee una vez por mes', aparte: true },
      { id: 'gm', z: 'd', x: D, y: 482, w: ANCHO_D, h: 72, i: 'correo', t: 'Códigos', s: 'Gmail' },
    ],
    lineas: [
      { de: 'post.d', a: 'web.i', mx: 232 }, { de: 'recl.d', a: 'web.i', mx: 232 }, { de: 'adm.d', a: 'web.i', mx: 232 }, { de: 'web.d', a: 'tunel.i', t: 'HTTPS' },
      ...entrada, { de: 'despertador.b', a: 'api.a', dx2: 93 }, { de: 'api.b', a: 'db.a', dx: -134, dx2: -134, t: 'SQL' }, { de: 'api.b', a: 'seg.a', dx: 38, t: 'llave del sistema', b: 'token firmado' }, { de: 'seg.b', a: 'db.a', dx2: 38, t: 'SQL' },
      { de: 'api.d', a: 'img.i', mx: 958 }, { de: 'api.d', a: 'gem.i', mx: 958 }, { de: 'api.d', a: 'mail.i', mx: 958 }, { de: 'api.d', a: 'fac.i', mx: 958, aparte: true }, { de: 'seg.d', a: 'gm.i', mx: 958 },
    ],
  },
  startmed: {
    alto: 550, texto: 'Es una sola aplicación que arma las páginas en el servidor. El personal y los pacientes entran por puertas distintas y ninguna de las dos lleva a los datos de la otra.',
    zonas: { a: 'Quién lo usa', casa: 'Servidor propio', d: 'Servicios de afuera' }, casa: { x: 280, w: 624 },
    piezas: [
      { id: 'hosp', z: 'a', x: A, y: 50, w: ANCHO_A, h: 120, i: 'persona', t: 'Equipo del hospital', s: 'Un panel por rol', d: 'Entra con clave y segundo factor' },
      { id: 'pac', z: 'a', x: A, y: 230, w: ANCHO_A, h: 120, i: 'celular', t: 'Paciente', s: 'Portal propio', d: 'Entra con un enlace de un solo uso, sin clave' },
      { ...tunel, x: 298, w: 270 }, { ...despertador, x: 616, w: 270, d: 'Prende la app y la base si estaban apagadas' },
      { id: 'app', z: 'casa', x: 298, y: 222, w: 588, h: 150, i: 'motor', t: 'Aplicación', s: 'Laravel 13 · PHP 8.3 · nginx', m: ['quirófanos', 'autorizaciones', 'materiales', 'hemoderivados', 'anestesia', 'preparación', 'consentimientos', 'portal', 'auditoría'], d: 'Páginas armadas en el servidor con Blade y Tailwind' },
      { id: 'db', z: 'casa', x: 298, y: 436, w: 270, h: 96, i: 'base', t: 'PostgreSQL 17', s: 'Datos, sesiones y cola', d: 'No se publica: sólo la ve la aplicación' },
      { id: 'arch', z: 'casa', x: 616, y: 436, w: 270, h: 96, i: 'carpeta', t: 'Archivos clínicos', s: 'Fuera de la carpeta pública', d: 'Se entregan con enlaces firmados que vencen' },
      { id: 'mail', z: 'd', x: D - 14, y: 166, w: ANCHO_D + 14, h: 96, i: 'correo', t: 'Correo', s: 'Resend', d: 'Enlaces de acceso y avisos' },
      { id: 'gem', z: 'd', x: D - 14, y: 316, w: ANCHO_D + 14, h: 120, i: 'chispa', t: 'Asistente', s: 'Gemini', d: 'No recibe datos de cirugías ni de pacientes' },
    ],
    lineas: [
      { de: 'hosp.d', a: 'tunel.i', t: 'HTTPS' }, { de: 'pac.d', a: 'tunel.i', mx: 238 }, { de: 'tunel.d', a: 'despertador.i' }, { de: 'despertador.b', a: 'app.a', dx2: 159 },
      { de: 'app.b', a: 'db.a', dx: -159, t: 'SQL' }, { de: 'app.b', a: 'arch.a', dx: 159 }, { de: 'app.d', a: 'mail.i', mx: 940 }, { de: 'app.d', a: 'gem.i', mx: 940 },
    ],
  },
  seguridad: {
    alto: 596, texto: 'Cada sistema tiene su propia llave. La manda desde su backend, nunca desde el navegador, y recibe un token con los roles y permisos que esa persona tiene ahí.',
    zonas: { a: 'Quién lo usa', b: 'Por dónde entra', casa: 'Servidor propio', d: 'Servicio de afuera' },
    piezas: [
      { id: 'adm', z: 'a', x: A, y: 62, w: ANCHO_A, h: 96, i: 'persona', t: 'Administración', s: 'Navegador', d: 'Crea sistemas y reparte roles' },
      { id: 'otro', z: 'a', x: A, y: 254, w: ANCHO_A, h: 96, i: 'pantalla', t: 'Otra aplicación', s: 'Sus usuarios', d: 'Se registran sin salir de ella' },
      { id: 'web', z: 'b', x: B, y: 50, w: ANCHO_B, h: 120, i: 'ventana', t: 'Panel', s: 'Next.js 16 · Vercel', d: 'Sistemas, usuarios, roles y permisos' },
      { id: 'back', z: 'b', x: B, y: 254, w: ANCHO_B, h: 96, i: 'motor', t: 'Su backend', s: 'Cualquier lenguaje', d: 'Guarda la llave del sistema' },
      tunel, despertador,
      { id: 'api', z: 'casa', x: I, y: 222, w: ENTERO, h: 160, i: 'llave', t: 'API de identidad', s: 'Java 17 · Spring Security', m: ['registro', 'ingreso', 'códigos', 'sistemas', 'usuarios', 'roles', 'permisos'], d: 'Firma un token que vence' },
      { id: 'db', z: 'casa', x: I, y: 450, w: MEDIO, h: 128, i: 'base', t: 'PostgreSQL 17', s: 'Base propia', d: 'De las claves guarda sólo un hash BCrypt' },
      { id: 'pala', z: 'casa', x: J, y: 450, w: MEDIO, h: 128, i: 'motor', t: 'P.A.L.A.', s: 'Red interna', d: 'El primer sistema que le delega el ingreso' },
      { id: 'mail', z: 'd', x: D, y: 242, w: ANCHO_D, h: 120, i: 'correo', t: 'Correo', s: 'Gmail', d: 'Códigos para verificar la cuenta o cambiar la clave' },
    ],
    lineas: [
      { de: 'adm.d', a: 'web.i' }, { de: 'otro.d', a: 'back.i' }, { de: 'web.d', a: 'tunel.i', t: 'HTTPS' }, { de: 'back.d', a: 'tunel.i', mx: 510, t: 'llave', codo: true }, ...entrada, { de: 'despertador.b', a: 'api.a', dx2: 93 },
      { de: 'api.b', a: 'db.a', dx: -93, t: 'SQL' }, { de: 'pala.a', a: 'api.b', dx2: 93, t: 'llave' }, { de: 'api.d', a: 'mail.i' },
    ],
  },
};
Object.values(arquitectura).forEach((x) => { x.casa ??= CASA; });
