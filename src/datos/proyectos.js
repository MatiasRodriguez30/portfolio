// Los cinco sistemas: qué son y todo lo que hacen. Cada función nombra las capturas que la muestran
// (public/capturas/<slug>/<nombre>.webp), sacadas de los sistemas reales con datos inventados.
export const proyectos = [
  {
    slug: 'takana-pos', nombre: 'POS Takana', tipo: 'Punto de venta', sub: 'El punto de venta de una tienda de mascotas, hecho a medida',
    texto: 'Vende con lector, cámara o teclado, lleva la caja, el stock y las compras, cuenta los estantes a partir de una foto y contesta preguntas sobre el negocio. Anda en la PC del mostrador, en el celular y como app de Android.',
    stack: ['FastAPI', 'SQLAlchemy', 'React', 'Capacitor', 'ONNX Runtime', 'MCP'],
    color: { fondo: '#0d3426', tinta: '#f5f6f3', marca: '#ffcb14', sobre: '#171b18' },
    enlaces: [{ t: 'Conectarlo a una IA', u: '/proyectos/takana-pos/mcp', k: 'doc' }, { t: 'Código del front y la app', u: 'https://github.com/MatiasRodriguez30/PosTakanaOficial', k: 'codigo' }],
    grupos: [
      { t: 'Vender', f: [
        { t: 'Mostrador', d: 'El catálogo con foto y precio de cada tamaño, y el ticket al lado. Se agrega tocando, con el lector o con la cámara.', c: ['vender', 'oscuro-vender', 'movil-vender'] },
        { t: 'Buscador que perdona', d: '«michi castrado» encuentra Michi Real Castrados. Entiende errores de tipeo y también busca por significado.', c: ['vender-busqueda', 'filtros'] },
        { t: 'Cobrar', d: 'Efectivo, tarjeta o transferencia, con descuento en porcentaje o en pesos. Con efectivo calcula el vuelto.', c: ['cobrar', 'vender-cliente'] },
        { t: 'Sin tocar el mouse', d: 'Atajos de teclado para buscar, sumar, dejar una venta en espera y cobrar.', c: ['atajos'] },
        { t: 'Consulta de precios', d: 'Un modo de letra grande para mostrarle el precio al cliente, con el valor por kilo de cada bolsa.', c: ['precios'] },
        { t: 'Ventas', d: 'Se filtran por fecha, medio de pago o vendedor. Desde ahí se reimprime, se manda por WhatsApp o se anula con motivo.', c: ['ventas', 'ventas-anular', 'movil-ventas'] },
      ] },
      { t: 'Stock', f: [
        { t: 'Faltantes', d: 'Cuánto queda de cada tamaño, con el mínimo y la lista de lo que hay que reponer.', c: ['stock-faltantes', 'stock', 'movil-stock', 'oscuro-stock'] },
        { t: 'Contar con una foto', d: 'Se fotografía el estante, la IA propone qué hay y cuánto, y la persona corrige antes de guardar.', c: ['stock-fotos-revision', 'stock-fotos'] },
        { t: '¿Dónde está?', d: 'Dice en qué lugar y en qué parte del estante está un producto, sobre la foto.', c: ['stock-donde-lista', 'stock-lugares'] },
        { t: 'Conteo y movimientos', d: 'Conteo a mano con lector, apertura de bolsas para vender suelto y el historial de cada entrada y salida.', c: ['stock-contar', 'stock-movimientos', 'stock-abrir-bolsa'] },
      ] },
      { t: 'Negocio', f: [
        { t: 'Productos', d: 'Cada producto con sus tamaños, códigos, costo, margen y foto. Avisa a cuáles les falta algo.', c: ['productos', 'producto-ficha', 'movil-productos'] },
        { t: 'Aumento masivo', d: 'Sube o baja toda la lista con redondeo. Primero muestra cada precio antes y después; recién ahí se aplica.', c: ['aumento'] },
        { t: 'Etiquetas', d: 'Planillas en PDF con código de barras, en tres tamaños, y códigos internos para lo que viene sin código.', c: ['etiquetas'] },
        { t: 'Caja', d: 'Apertura, ingresos, retiros y cierre contando billetes: dice si cuadra, sobra o falta. Guarda todos los turnos.', c: ['caja-cierre', 'caja', 'caja-historial', 'movil-caja'] },
        { t: 'Clientes', d: 'Qué lleva cada uno, cada cuánto compra y cuánto gastó, con acceso directo a WhatsApp.', c: ['clientes', 'movil-clientes'] },
        { t: 'Compras y proveedores', d: 'Cargar una factura suma el stock y actualiza los costos.', c: ['compras', 'compras-historial', 'proveedores'] },
        { t: 'Panel', d: 'Facturación, ganancia estimada, horas fuertes, medios de pago y lo más vendido, en 7, 30, 90 días o un año.', c: ['panel-completo', 'panel-90', 'panel', 'oscuro-panel', 'movil-panel'] },
      ] },
      { t: 'Inteligencia y ajustes', f: [
        { t: 'Asistente', d: 'Contesta sobre los datos del negocio y prepara acciones, como crear un producto, que se confirman antes de hacerse.', c: ['asistente', 'asistente-accion', 'asistente-pensando'] },
        { t: 'Módulos', d: 'Lo que no se usa se apaga y desaparece de la pantalla.', c: ['ajustes-modulos', 'ajustes-categorias', 'ajustes-comprobante', 'ajustes-ia', 'login'] },
      ] },
    ],
  },
  {
    slug: 'quepuedocursar', nombre: 'Qué Puedo Cursar', tipo: 'Planificador de cursada', sub: 'Qué materias podés cursar ya, y cuáles te conviene meter primero',
    texto: 'Lee el plan con sus correlativas y dice qué se puede cursar hoy, qué destraba cada materia y cómo sigue el camino hasta el final. Tiene agenda, grupos con ranking y anda sin conexión.',
    stack: ['FastAPI', 'WebSocket', 'SQLite', 'React 19', 'PWA', 'Vitest'],
    color: { fondo: '#111111', tinta: '#f4f0e6', marca: '#ccff00', sobre: '#111111' },
    enlaces: [{ t: 'Abrir la app', u: 'https://app.matidevs.site', k: 'demo' }, { t: 'Backend', u: 'https://github.com/MatiasRodriguez30/QuePuedoCursarBack', k: 'codigo' }, { t: 'Frontend', u: 'https://github.com/MatiasRodriguez30/QuePuedoCursarFront', k: 'codigo' }],
    grupos: [
      { t: 'Planificar', f: [
        { t: 'Hoy', d: 'Cuánto llevás de la carrera y qué podés cursar ya, ordenado por cuántas materias destraba cada una.', c: ['hoy', 'movil-hoy'] },
        { t: 'Mi carrera', d: 'El plan completo por año, con el estado de cada materia y filtros.', c: ['carrera', 'movil-carrera'] },
        { t: 'Mapa', d: 'Las correlativas como un mapa que se recorre, se agranda y se abre en pantalla completa.', c: ['mapa'] },
        { t: 'Una materia', d: 'Al tocarla se marca lo que pide y lo que abre, y se le cambia el estado.', c: ['materia'] },
        { t: 'Camino', d: 'Predice qué se destraba si aprobás lo que estás cursando y arma el itinerario por cuatrimestre.', c: ['camino', 'movil-camino'] },
        { t: 'Agenda', d: 'Parciales, finales, trabajos y feriados, por semana y por mes. Avisa por mail la noche anterior.', c: ['agenda', 'movil-agenda'] },
      ] },
      { t: 'Con otros', f: [
        { t: 'Grupo', d: 'Un grupo privado con código de invitación. Cada uno elige su apodo y si comparte su avance.', c: ['grupo'] },
        { t: 'Ranking', d: 'Quién lleva más materias, entre los que decidieron compartir.', c: ['ranking'] },
        { t: 'Perfil público', d: 'Un link corto para mostrar tu avance, que se prende y se apaga cuando querés.', c: ['perfil-publico', 'compartir'] },
      ] },
      { t: 'Administrar', f: [
        { t: 'Panel de administración', d: 'Materias, correlativas, carreras, período, usuarios y copias de la base.', c: ['admin', 'cuenta', 'ingreso'] },
      ] },
    ],
  },
  {
    slug: 'pala', nombre: 'P.A.L.A.', tipo: 'Plataforma laboral', sub: 'Plataforma de Acceso Laboral para Alumnos',
    texto: 'Junta en un solo lugar a estudiantes que buscan su primer trabajo, reclutadores que publican avisos y la administración que controla todo.',
    equipo: 'En equipo con Gabriel Villalobos, Laureano Rojas y Camila Villareal.',
    stack: ['Java 21', 'Spring Boot', 'JWT', 'PostgreSQL', 'Next.js'],
    color: { fondo: '#7f22fe', tinta: '#ffffff', marca: '#ffffff', sobre: '#5a10c4' },
    enlaces: [{ t: 'Ver la demo', u: 'https://pala.matidevs.site', k: 'demo' }, { t: 'Backend', u: 'https://github.com/MatiasRodriguez30/P.A.L.ABackEnd', k: 'codigo' }, { t: 'Frontend', u: 'https://github.com/MatiasRodriguez30/SistemaP.A.L.Afront', k: 'codigo' }],
    grupos: [
      { t: 'Quien busca', f: [
        { t: 'Avisos', d: 'Se buscan por título o empresa y se filtran por carrera, modalidad, contrato y experiencia.', c: ['avisos', 'aviso-detalle', 'movil-avisos', 'inicio'] },
        { t: 'CV', d: 'Se arma con la experiencia, los estudios y las habilidades del perfil, o se sube uno propio.', c: ['perfil-cv', 'perfil', 'perfil-carreras'] },
        { t: 'Postulaciones', d: 'Cada una con su estado (enviada, citada, aceptada o rechazada) y el link de la entrevista.', c: ['postulaciones', 'movil-postulaciones'] },
        { t: 'Notificaciones', d: 'Avisa cuando te citan, te aceptan o te rechazan.', c: ['notificaciones'] },
      ] },
      { t: 'Quien contrata', f: [
        { t: 'Mis avisos', d: 'Borradores, abiertos y cerrados, con cuántas postulaciones tiene cada uno.', c: ['reclutador-avisos', 'reclutador'] },
        { t: 'Crear un aviso', d: 'En cinco pasos: empresa, información, carreras, clasificación y revisión.', c: ['aviso-nuevo'] },
        { t: 'Postulaciones recibidas', d: 'Se filtran por estado y fecha, y se revisa la presentación y el CV de cada persona.', c: ['reclutador-postulaciones', 'reclutador-revisar'] },
        { t: 'Citar a entrevista', d: 'Fecha, link y mensaje: el postulante lo recibe por correo.', c: ['reclutador-citar'] },
        { t: 'Empresas asociadas', d: 'Un reclutador trabaja para una empresa sólo cuando la administración aprueba la asociación.', c: ['reclutador-empresas'] },
      ] },
      { t: 'Quien administra', f: [
        { t: 'Reportes', d: 'Usuarios, postulantes por carrera y avisos por estado, con historial y salida en PDF.', c: ['admin-reporte', 'admin-tablero', 'admin-reportes'] },
        { t: 'Solicitudes', d: 'Los pedidos de asociación con su historial: se toman, se revisan y se resuelven.', c: ['admin-solicitudes', 'admin-solicitud'] },
        { t: 'Usuarios y empresas', d: 'Restringir accesos y dar de alta o de baja empresas sin perder su historia.', c: ['admin-usuarios', 'admin-empresas'] },
        { t: 'Catálogos', d: 'Carreras, estados y tipos de aviso se cambian desde acá, sin tocar el código.', c: ['admin-tipos-aviso', 'admin-carreras', 'admin-estados', 'admin-conexiones'] },
      ] },
    ],
  },
  {
    slug: 'startmed', nombre: 'StartMed', tipo: 'Gestión de cirugías', sub: 'El circuito de una cirugía programada, de la primera consulta al quirófano',
    texto: 'Reúne la agenda de quirófanos, las autorizaciones, los materiales, la evaluación anestésica y los consentimientos. Cada rol tiene su panel y el paciente, su propio portal.',
    equipo: 'En equipo con Leandro Licata, Gonzalo Tapia, Jonatan Cala y Federico Calafiore, para el Hospital Universitario de la UNCuyo.',
    stack: ['PHP 8.3', 'Laravel 13', 'PostgreSQL', 'Docker'],
    color: { fondo: '#003764', tinta: '#ffffff', marca: '#e0b04f', sobre: '#00213d' },
    enlaces: [{ t: 'Ver la demo', u: 'https://startmed.matidevs.site', k: 'demo' }, { t: 'Repositorio', u: 'https://github.com/LeandroLicata/StartMed', k: 'codigo' }],
    grupos: [
      { t: 'Quirófano', f: [
        { t: 'Tablero', d: 'Las cirugías del día por quirófano y las de la semana, con un semáforo: lista, pendiente o en riesgo.', c: ['tablero', 'cirugias'] },
        { t: 'Agenda', d: 'El mes o la semana de todos los quirófanos, y la de cada cirujano.', c: ['agenda', 'cirujano-agenda'] },
        { t: 'Una cirugía', d: 'En qué está cada requisito: autorización, estudios, anestesia, materiales y consentimiento.', c: ['cirugia', 'cirugia-resumen', 'cirugia-nueva'] },
        { t: 'Preparación y estudios', d: 'Indicaciones de ayuno e higiene con la hora exacta, y los estudios que faltan.', c: ['cirugia-preparacion', 'cirugia-estudios'] },
        { t: 'Materiales', d: 'Presupuesto por proveedor con su estado de aprobación, y los pedidos de sangre al banco.', c: ['cirugia-materiales', 'cirugia-hemoderivados'] },
        { t: 'Autorización y profilaxis', d: 'El trámite ante la obra social paso a paso, y el control de infecciones con su tratamiento.', c: ['cirugia-autorizacion', 'cirugia-profilaxis'] },
      ] },
      { t: 'Equipo médico', f: [
        { t: 'Cirujano', d: 'Sus pacientes de hoy, los próximos y los que llevan implante, más todo su historial.', c: ['cirujano', 'cirujano-historial'] },
        { t: 'Anestesista', d: 'Las evaluaciones pendientes con el cuestionario que contestó el paciente, para dar el apto.', c: ['evaluar', 'anestesista', 'evaluacion', 'cirugia-evaluacion'] },
        { t: 'Pacientes', d: 'La ficha con sus coberturas y la historia de cirugías.', c: ['paciente', 'pacientes'] },
        { t: 'Dirección', d: 'Cuánto se opera, cuánto se suspende y cómo se usa cada quirófano.', c: ['direccion-completa', 'direccion'] },
      ] },
      { t: 'Portal del paciente', f: [
        { t: 'Mi cirugía', d: 'Desde el celular: fecha, equipo, indicaciones y en qué está cada trámite.', c: ['portal-cirugia', 'portal', 'portal-preparacion', 'vista-paciente'] },
        { t: 'Estudios y consentimiento', d: 'Sube los resultados en foto o PDF, contesta el cuestionario y firma el consentimiento.', c: ['portal-consentimiento', 'portal-estudios', 'portal-preanestesica', 'portal-historial', 'portal-perfil'] },
      ] },
      { t: 'Administración', f: [
        { t: 'Consentimientos', d: 'Una plantilla por procedimiento, con versiones: lo ya firmado queda con la que estaba vigente.', c: ['consentimientos', 'consentimiento', 'cuestionario'] },
        { t: 'Auditoría', d: 'Quién cambió qué y cuándo, con el valor anterior y el nuevo.', c: ['auditoria'] },
        { t: 'Usuarios y catálogos', d: 'Personas, roles, precios de materiales y más de veinte catálogos. Ingreso con doble factor.', c: ['admin', 'admin-usuarios', 'admin-personas', 'catalogo', 'precios', 'precios-material', 'doble-factor'] },
      ] },
    ],
  },
  {
    slug: 'seguridad', nombre: 'Seguridad', tipo: 'Identidad y accesos', sub: 'Una sola puerta de entrada para varios sistemas',
    texto: 'Otros sistemas le delegan el registro, el inicio de sesión y la recuperación de la clave. Cada uno tiene su propia llave, sus roles y sus permisos. P.A.L.A. entra por acá.',
    equipo: 'En equipo con Gabriel Villalobos, Laureano Rojas y Camila Villareal.',
    stack: ['Java 17', 'Spring Security', 'BCrypt', 'JWT', 'Next.js'],
    color: { fondo: '#050505', tinta: '#f4f4f4', marca: '#10b981', sobre: '#00150d' }, portadaOscura: true,
    enlaces: [{ t: 'Abrir el panel', u: 'https://seguridad.matidevs.site', k: 'demo' }, { t: 'Backend', u: 'https://github.com/MatiasRodriguez30/SubsistemaSeguridadPALA', k: 'codigo' }, { t: 'Frontend', u: 'https://github.com/MatiasRodriguez30/SubsistemaSeguridadPALAFront', k: 'codigo' }],
    grupos: [
      { t: 'Entrar', f: [
        { t: 'Ingreso y registro', d: 'Con verificación del correo por código y recuperación de la contraseña.', c: ['ingreso'] },
      ] },
      { t: 'Administrar', f: [
        { t: 'Un sistema', d: 'Sus cuentas y qué rol tiene cada una. La llave del sistema viene tapada y se muestra a pedido.', c: ['sistema-dark', 'sistema-light'] },
        { t: 'Roles', d: 'Cada sistema define los suyos y elige cuál se asigna solo al registrarse.', c: ['roles-dark', 'roles-light'] },
        { t: 'Permisos', d: 'Lo que puede hacer cada rol, uno por uno. Se crean, se asignan y se revocan sin tocar el código.', c: ['rol-dark', 'rol-light'] },
      ] },
    ],
  },
];
export const porSlug = Object.fromEntries(proyectos.map((p) => [p.slug, p]));
