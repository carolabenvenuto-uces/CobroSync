/**
 * CobroSync · servidor en Google Apps Script (etapa 2, prueba piloto)
 *
 * Qué hace:
 * - Publica la aplicación como "aplicación web" dentro del dominio de la empresa.
 * - Guarda los datos en esta misma planilla de Google (una pestaña por tipo de dato).
 * - Guarda los PDF y fotos de cada factura en una carpeta del Drive de la empresa.
 * - Reconoce a cada persona por su cuenta de la empresa y le da su rol
 *   (pestaña "Usuarios"): Gerencia, Cobranzas o Sucursal.
 * - Manda los avisos por mail (día 8 y día 22 sin documentación) y un resumen semanal
 *   a cada gerente de sucursal.
 *
 * Cómo se instala: ver google/LEEME.md.
 *
 * Seguridad:
 * - La aplicación se ejecuta con la cuenta del sector (la dueña de esta planilla), así las
 *   sucursales no necesitan acceso a la planilla ni a la carpeta de Drive.
 * - Solo entra gente del dominio de la empresa que figure en la pestaña "Usuarios".
 * - Una sucursal solo recibe y solo puede modificar sus propias facturas.
 * - Gerencia solo consulta: no puede modificar nada.
 */

// ── Pestañas de la planilla ──────────────────────────────────────────────────

var HOJAS = {
  config: { nombre: 'Config', columnas: ['clave', 'valor', 'para qué sirve'] },
  usuarios: { nombre: 'Usuarios', columnas: ['email', 'nombre', 'rol', 'sucursal'] },
  sucursales: { nombre: 'Sucursales', columnas: ['nombre', 'puntosVenta', 'gerente', 'correoGerente'] },
  aseguradoras: {
    nombre: 'Aseguradoras',
    columnas: ['id', 'nombre', 'razonSocial', 'cuit', 'email', 'emailReclamos', 'plazoPagoDias', 'recibeFce', 'canal', 'portalUrl', 'toleranciaReclamo', 'pausada', 'siniestrosPorMail', 'siniestrosPorPlataforma', 'usuarioPlataforma', 'clavePlataforma', 'otrasPlataformas', 'presentaSucursal', 'nombresBanco', 'largoSiniestro', 'mailSiniestros', 'pesoMaximoMb', 'nombreAcceso', 'otrosAccesos', 'viaPorOrden'],
  },
  comprobantes: {
    nombre: 'Comprobantes',
    columnas: [
      'id', 'ref', 'tipo', 'fecha', 'sucursal', 'puntoVenta', 'numero', 'aseguradoraId', 'siniestro', 'patente',
      'total', 'fechaDrive', 'subidoPor', 'fechaPresentacion', 'vencimiento', 'fechaCobro', 'estado',
      'ncReferencia', 'ncInformada', 'observaciones',
      // Estas columnas guardan listas en formato JSON (no editarlas a mano)
      'compromiso', 'reclamos', 'documentos', 'eventos', 'anulacionInformada',
      'acreditado', 'importeCobrado', 'percepciones', 'actualizado',
      // Columnas agregadas después (siempre al final, para no correr las que ya tienen datos)
      'fechaAprobacion', 'pedidos', 'atendiendo', 'reenviar',
      // Monto aprobado de la orden (lo carga Cobranzas, por siniestro, en la primera factura)
      'montoOrden',
      // Si lo anulado con nota de crédito se vuelve a facturar (JSON)
      'refacturacion',
      // Otra plataforma de la compañía donde se presenta (por ejemplo, Allianz por Utrace)
      'presentarEn',
      // El pago en el banco que la cubre (Ingresos) y su fecha, mientras faltan las retenciones
      'ingresoId', 'fechaPago',
      // En pausa por un problema que resuelve Cobranzas (JSON: motivo, comentario, fecha, autor)
      'pausa',
      // Las que van por mail y plataforma: qué paso ya se hizo (JSON: { mail, plataforma } con su fecha)
      'pasos',
      // Compañías que van por mail o por plataforma según la orden (La Caja: mail o CLAIMS): la elegida en Revisar
      'viaElegida',
      // Cobrada con un eCheq: la fecha de pago del cheque (desde ese día se puede depositar)
      'fechaAcreditacion',
      // Caso de nota de crédito (en la NC): factura que la motivó, refacturación, resolución y diferencia
      'ncFacturaOriginal',
      'ncRefactura',
      'ncResolucion',
      'ncDiferencia',
    ],
  },
  lecturas: { nombre: 'Lecturas', columnas: ['email', 'ids', 'actualizado'] },
  // PDF de facturas que todavía no están cargadas (se factura hoy, el ERP se carga mañana)
  espera: {
    nombre: 'EnEspera',
    columnas: ['id', 'sucursal', 'puntoVenta', 'numero', 'tipo', 'siniestro', 'archivo', 'url', 'subidoPor', 'fecha', 'nombreOriginal', 'asociado'],
  },
  cobros: {
    nombre: 'CobrosPrevistos',
    columnas: ['id', 'comprobanteId', 'aseguradoraId', 'fechaIngreso', 'monto', 'estado'],
  },
  // Pagos de las compañías en los bancos (de los extractos del BBVA y del Galicia)
  ingresos: {
    nombre: 'Ingresos',
    columnas: ['id', 'clave', 'banco', 'fecha', 'importe', 'aseguradoraId', 'texto', 'cuit', 'referencia', 'concepto', 'facturas', 'retenciones', 'descartado', 'cargadoPor', 'cargadoEl', 'notas', 'retencionesDetalle', 'fechaAcreditacion', 'conciliadoEl'],
  },
};

var COLUMNAS_JSON = ['compromiso', 'reclamos', 'documentos', 'eventos', 'anulacionInformada', 'pedidos', 'atendiendo', 'refacturacion', 'facturas', 'pausa', 'pasos'];
var COLUMNAS_NUMERO = ['puntoVenta', 'numero', 'total', 'plazoPagoDias', 'monto'];
var COLUMNAS_NUMERO_OPCIONAL = ['acreditado', 'importeCobrado', 'percepciones', 'montoOrden', 'ncDiferencia']; // vacío = sin dato
// Los plazos de la documentación (común y MiPyME) están en la pestaña Config y se cambian
// desde Ajustes en la aplicación: ver plazos_().
var RECLAMOS_SIN_RESPUESTA = 3; // con 3 reclamos sin respuesta, Cobranzas pide apoyo a Gerencia

var CONFIG_INICIAL = [
  ['dominio', 'svaauto.com.ar', 'Solo entran cuentas de este dominio'],
  ['carpetaDriveId', '', 'Id de la carpeta de la unidad compartida donde se guardan los documentos'],
  ['correosGerencia', '', 'Correos de Gerencia General para los avisos críticos, separados por coma'],
  ['correoSoporte', '', 'Correo de la desarrolladora: recibe los reportes de problemas técnicos que se mandan desde Soporte técnico'],
  ['nombreSoporte', '', 'Nombre de quien da soporte a la plataforma; se muestra en la ventana de Soporte técnico'],
  ['avisosPorMail', 'NO', 'SI para mandar los mails de los viernes (resumen a cada sucursal y pendientes a Gerencia General)'],
  ['avisosHora', '17', 'Desde qué hora salen los mails de los viernes (por ejemplo 17)'],
  ['plazoDocumentacion', '10', 'Días que tiene la sucursal para subir la documentación de una factura común'],
  ['plazoDocumentacionMipyme', '5', 'Ídem para una factura MiPyME (factura de crédito electrónica)'],
  ['diasCritica', '21', 'Desde estos días sin documentación, la factura común es crítica (se avisa a Gerencia)'],
  ['diasCriticaMipyme', '12', 'Ídem para una factura MiPyME'],
  ['montoMinimoMipyme', '5549862', 'Monto mínimo de la factura de crédito MiPyME (total). Se actualiza una vez por año'],
  ['puntosVentaMipyme', '', 'Puntos de venta que se usan solo para MiPyME, separados por coma (opcional)'],
  ['diasRespuestaReclamo', '7', 'Días que se espera la respuesta de la compañía a un reclamo. Después: volver a reclamar; con 3, apoyo de Gerencia'],
  ['textoAvisoApoyo', '', 'Notificación a Gerencia cuando una compañía no responde 3 reclamos (vacío = texto original). Se cambia en Ajustes'],
  ['textoAvisoCritica', '', 'Notificación a Gerencia por facturas críticas (vacío = texto original). Se cambia en Ajustes'],
  ['urlAplicacion', '', 'Link de la aplicación publicada, para incluirlo en los mails'],
  ['planillaControlId', '', 'Id de la planilla de control de Cobranzas: CobroSync le agrega las filas del Excel de Quiter y completa Diario'],
  ['pestanaQuiter', 'Quiter', 'Pestaña de la planilla de control donde se pega el Excel de Quiter'],
  ['pestanaDiario', 'Diario', 'Pestaña de la planilla de control con Drive (I), Presentación (K), Cobro (N) y Anula (P)'],
];

// ── Aplicación web ──────────────────────────────────────────────────────────

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('CobroSync')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Lo primero que pide la aplicación: quién es la persona y qué datos puede ver. */
/**
 * Ingreso rápido. Leer las ~9.000 filas de Comprobantes es lo que más tarda (8 a 20 segundos), así
 * que se guarda una "foto" comprimida de todas las facturas en la memoria de Apps Script (CacheService,
 * hasta 6 horas) y en cada ingreso solo se leen las filas que cambiaron desde esa foto (columna
 * "actualizado"). Lo demás (usuario, compañías, sucursales, ajustes) se lee como siempre, que es poco.
 * La foto se rehace cada hora (con la lectura de la planilla), cuando no está o si cambiaron muchas filas.
 * Una fila borrada o editada a mano en la planilla de datos se ve en la próxima foto (como mucho, una hora).
 */
var CACHE_INGRESO_ = 'ingreso-v1';
var PARTE_CACHE_ = 90000; // caracteres por parte (el máximo de CacheService es 100 KB por valor)
var MAX_CAMBIOS_ = 80; // más filas cambiadas que esto: conviene rehacer la foto

/** Lee solo las facturas de su sucursal (la sucursal "Sucursal + compañías" lee todas, pero cambia solo las suyas). */
function soloSuSucursal_(usuario) {
  return usuario.rol === 'sucursal' && !usuario.veCompanias;
}

function alcanceIngreso_(usuario) {
  return soloSuSucursal_(usuario) ? 'suc-' + slugPlanilla_(usuario.sucursal) : 'todas';
}

/** Arma la foto de las facturas (de una sucursal, o todas) y la guarda en partes. */
function armarFoto_(alcance, comprobantes, ahora) {
  var b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(comprobantes), 'application/json', 'c.json')).getBytes());
  var partes = {};
  var n = Math.ceil(b64.length / PARTE_CACHE_);
  for (var i = 0; i < n; i++) partes[CACHE_INGRESO_ + ':' + alcance + ':' + i] = b64.slice(i * PARTE_CACHE_, (i + 1) * PARTE_CACHE_);
  partes[CACHE_INGRESO_ + ':' + alcance] = JSON.stringify({ ahora: ahora, partes: n });
  try { CacheService.getScriptCache().putAll(partes, 21600); } catch (e) { console.warn('No se pudo guardar la foto: ' + e); }
  return { ahora: ahora, b64: b64 };
}

function leerFoto_(alcance) {
  var cache = CacheService.getScriptCache();
  var meta = cache.get(CACHE_INGRESO_ + ':' + alcance);
  if (!meta) return null;
  meta = JSON.parse(meta);
  var claves = [];
  for (var i = 0; i < meta.partes; i++) claves.push(CACHE_INGRESO_ + ':' + alcance + ':' + i);
  var partes = cache.getAll(claves);
  var b64 = '';
  for (var j = 0; j < claves.length; j++) {
    if (!partes[claves[j]]) return null; // se perdió una parte: hay que rehacerla
    b64 += partes[claves[j]];
  }
  return { ahora: meta.ahora, b64: b64 };
}

function fotoDeSucursalDesdeTodas_(alcance, sucursal) {
  var todas = leerFoto_('todas');
  if (!todas) return null;
  try {
    var texto = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(todas.b64), 'application/x-gzip', 't.gz')).getDataAsString('UTF-8');
    var propias = JSON.parse(texto).filter(function (c) { return mismaSucursal_(c.sucursal, sucursal); });
    return armarFoto_(alcance, propias, todas.ahora);
  } catch (e) {
    console.warn('No se pudo armar la foto de la sucursal: ' + e);
    return null;
  }
}

/** Rehace la foto de todas las facturas (la usan Cobranzas y Gerencia). La llama la lectura de cada hora. */
function prepararIngreso() {
  var ahora = ahora_();
  return armarFoto_('todas', leerHoja_(HOJAS.comprobantes), ahora).ahora;
}

/** Las filas de Comprobantes cambiadas después de "desde" (null si son demasiadas). */
function filasCambiadas_(hoja, desde, maximo) {
  if (hoja.getLastRow() < 2) return [];
  var col = HOJAS.comprobantes.columnas.indexOf('actualizado') + 1;
  var marcas = hoja.getRange(2, col, hoja.getLastRow() - 1, 1).getValues();
  var filas = [];
  for (var i = 0; i < marcas.length; i++) {
    var m = marcas[i][0] instanceof Date ? marcas[i][0].toISOString() : String(marcas[i][0]);
    if (m > desde) filas.push(i + 2);
  }
  if (maximo && filas.length > maximo) return null;
  return filas.map(function (f) { return leerFila_(hoja, f); });
}

/**
 * Lo que necesita la pantalla al entrar, rápido: la foto comprimida de las facturas, lo que cambió
 * desde la foto, y el resto de los datos (también comprimido). La pantalla junta las dos cosas.
 */
function obtenerDatosRapidos() {
  try {
    return obtenerDatosRapidos_();
  } catch (e) {
    if (String(e.message).indexOf(MARCA_ACCESO) === 0) throw e;
    console.error('obtenerDatosRapidos: ' + (e && e.stack ? e.stack : e));
    throw new Error(MARCA_ACCESO + JSON.stringify({ motivo: 'falla', contacto: contactoAlta_() }));
  }
}

function obtenerDatosRapidos_() {
  var t0 = Date.now();
  var usuario = usuarioActual_();
  var alcance = alcanceIngreso_(usuario);
  var hoja = hoja_(HOJAS.comprobantes);
  var foto = leerFoto_(alcance);
  // Una sucursal que todavía no tiene su foto la arma con la de todas (mucho más rápido que leer la planilla)
  if (!foto && alcance !== 'todas') foto = fotoDeSucursalDesdeTodas_(alcance, usuario.sucursal);
  var hasta = ahora_(); // lo que cambie desde acá lo trae la consulta de cada minuto
  var cambios = foto ? filasCambiadas_(hoja, foto.ahora, MAX_CAMBIOS_) : null;
  var origen = 'foto';
  if (!foto || cambios === null) {
    // Sin foto (o vieja): se lee todo y se guarda para el próximo
    var ahora = ahora_();
    var todas = leerHoja_(HOJAS.comprobantes);
    if (soloSuSucursal_(usuario)) todas = todas.filter(function (c) { return mismaSucursal_(c.sucursal, usuario.sucursal); });
    foto = armarFoto_(alcance, todas, ahora);
    hasta = ahora;
    cambios = [];
    origen = 'leída';
  }
  if (soloSuSucursal_(usuario)) cambios = cambios.filter(function (c) { return mismaSucursal_(c.sucursal, usuario.sucursal); });
  var t1 = Date.now();
  var resto = obtenerDatosSinControl_(usuario, true);
  resto.cambios = cambios;
  resto.ahora = hasta;
  var restoB64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(resto), 'application/json', 'r.json')).getBytes());
  console.log('Ingreso rápido: facturas (' + origen + ', ' + cambios.length + ' cambiadas) en ' + (t1 - t0) + ' ms, resto en ' + (Date.now() - t1) + ' ms; ' +
    Math.round(foto.b64.length / 1024) + ' KB + ' + Math.round(restoB64.length / 1024) + ' KB');
  return { facturas: foto.b64, resto: restoB64 };
}

/**
 * Lo mismo que obtenerDatos, pero comprimido (gzip en base64): con miles de facturas viaja mucho más
 * rápido como un solo texto chico que como un objeto grande. La pantalla lo descomprime.
 * En Ejecuciones de Apps Script queda cuánto tardó y cuánto pesó.
 */
function obtenerDatosComprimidos() {
  var t0 = Date.now();
  var datos = obtenerDatos();
  var t1 = Date.now();
  var texto = JSON.stringify(datos);
  var gz = Utilities.gzip(Utilities.newBlob(texto, 'application/json', 'datos.json'));
  var b64 = Utilities.base64Encode(gz.getBytes());
  console.log('Ingreso: datos en ' + (t1 - t0) + ' ms (usuario ' + TIEMPOS_.usuario + ' ms, comprobantes ' + TIEMPOS_.comprobantes + ' ms), comprimidos en ' + (Date.now() - t1) + ' ms; ' +
    (datos.datos.comprobantes || []).length + ' comprobantes, ' + Math.round(texto.length / 1024) + ' KB → ' + Math.round(b64.length / 1024) + ' KB');
  return b64;
}

function obtenerDatos() {
  try {
    return obtenerDatosSinControl_();
  } catch (e) {
    // Lo técnico no se le muestra a la persona: queda en el registro de ejecuciones de Apps Script
    if (String(e.message).indexOf(MARCA_ACCESO) === 0) throw e;
    console.error('obtenerDatos: ' + (e && e.stack ? e.stack : e));
    throw new Error(MARCA_ACCESO + JSON.stringify({ motivo: 'falla', contacto: contactoAlta_() }));
  }
}

/**
 * Errores de ingreso con lo que la pantalla necesita para explicarlo (motivo, cuenta y a quién pedir el
 * alta). La pantalla los reconoce por esta marca y nunca muestra el texto técnico.
 */
var MARCA_ACCESO = 'CobroSync-acceso:';
function errorAcceso_(motivo, email) {
  return new Error(MARCA_ACCESO + JSON.stringify({ motivo: motivo, email: email || '', dominio: String(config_('dominio') || ''), contacto: contactoAlta_() }));
}
/** A quién se le pide el alta: el correo de soporte de Ajustes (la administradora). */
function contactoAlta_() {
  try { return String(config_('correoSoporte') || ''); } catch (e) { return ''; }
}

var TIEMPOS_ = {};
/** Las compañías; el usuario y la contraseña de la plataforma solo le llegan a Cobranzas. */
function aseguradorasPara_(usuario) {
  var lista = leerHoja_(HOJAS.aseguradoras);
  if (usuario.rol === 'auditoria') return lista;
  return lista.map(function (a) { delete a.usuarioPlataforma; delete a.clavePlataforma; delete a.otrosAccesos; return a; });
}

/**
 * Usuario y contraseña de la plataforma de una compañía (las cuentas que comparte el sector). Se cargan
 * desde Presentar; los puede cambiar cualquiera de Cobranzas (no solo la administradora).
 */
function guardarAccesoPlataforma(id, usuarioPlataforma, clavePlataforma) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas puede cargar el acceso a la plataforma.');
  return conBloqueo_(function () {
    var hoja = hoja_(HOJAS.aseguradoras);
    agregarColumnasNuevas_(hoja, HOJAS.aseguradoras);
    var fila = buscarFila_(hoja, id);
    if (!fila) throw new Error('No encuentro la compañía.');
    var a = filaAObjeto_(HOJAS.aseguradoras, hoja.getRange(fila, 1, 1, HOJAS.aseguradoras.columnas.length).getValues()[0]);
    a.usuarioPlataforma = String(usuarioPlataforma || '').trim();
    a.clavePlataforma = String(clavePlataforma || '');
    escribirFila_(hoja, HOJAS.aseguradoras, fila, a);
    return { usuarioPlataforma: a.usuarioPlataforma, clavePlataforma: a.clavePlataforma };
  });
}

/**
 * Varios accesos de una compañía (por ejemplo, uno para cargar las facturas y otro para consultar las
 * retenciones), cada uno con su nombre. El primero queda en usuarioPlataforma/clavePlataforma (como
 * antes); los demás, en otrosAccesos (JSON). Solo Cobranzas.
 */
function guardarAccesos(id, lista) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas puede cargar el acceso a la plataforma.');
  var limpios = (lista || []).slice(0, 10).map(function (x) {
    return { nombre: String(x.nombre || '').trim().slice(0, 40), usuario: String(x.usuario || '').trim(), clave: String(x.clave || '') };
  }).filter(function (x) { return x.usuario || x.clave; });
  return conBloqueo_(function () {
    var hoja = hoja_(HOJAS.aseguradoras);
    agregarColumnasNuevas_(hoja, HOJAS.aseguradoras);
    var fila = buscarFila_(hoja, id);
    if (!fila) throw new Error('No encuentro la compañía.');
    var a = filaAObjeto_(HOJAS.aseguradoras, hoja.getRange(fila, 1, 1, HOJAS.aseguradoras.columnas.length).getValues()[0]);
    var primero = limpios[0] || { nombre: '', usuario: '', clave: '' };
    a.usuarioPlataforma = primero.usuario;
    a.clavePlataforma = primero.clave;
    a.nombreAcceso = primero.nombre;
    a.otrosAccesos = limpios.length > 1 ? JSON.stringify(limpios.slice(1)) : '';
    escribirFila_(hoja, HOJAS.aseguradoras, fila, a);
    return { usuarioPlataforma: a.usuarioPlataforma, clavePlataforma: a.clavePlataforma, nombreAcceso: a.nombreAcceso, otrosAccesos: a.otrosAccesos };
  });
}

/**
 * Mails para presentar y para reclamos, y enlaces a la plataforma de una compañía: los cambia cualquiera
 * de Cobranzas desde Presentar (el resto de la ficha, solo la administradora en Ajustes).
 */
function guardarContactosCompania(id, campos) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas cambia los contactos de una compañía.');
  return conBloqueo_(function () {
    var hoja = hoja_(HOJAS.aseguradoras);
    agregarColumnasNuevas_(hoja, HOJAS.aseguradoras);
    var fila = buscarFila_(hoja, id);
    if (!fila) throw new Error('No encuentro la compañía.');
    var a = filaAObjeto_(HOJAS.aseguradoras, hoja.getRange(fila, 1, 1, HOJAS.aseguradoras.columnas.length).getValues()[0]);
    ['email', 'emailReclamos', 'portalUrl', 'mailSiniestros'].forEach(function (k) {
      if (campos && k in campos) a[k] = String(campos[k] || '').trim();
    });
    escribirFila_(hoja, HOJAS.aseguradoras, fila, a);
    return { email: a.email || '', emailReclamos: a.emailReclamos || '', portalUrl: a.portalUrl || '', mailSiniestros: a.mailSiniestros || '' };
  });
}

function obtenerDatosSinControl_(usuarioYa, sinComprobantes) {
  var t = Date.now();
  var usuario = usuarioYa || usuarioActual_();
  TIEMPOS_.usuario = Date.now() - t;
  t = Date.now();
  var comprobantes = sinComprobantes ? [] : leerHoja_(HOJAS.comprobantes);
  TIEMPOS_.comprobantes = Date.now() - t;
  if (soloSuSucursal_(usuario)) {
    comprobantes = comprobantes.filter(function (c) { return mismaSucursal_(c.sucursal, usuario.sucursal); });
  }
  var sucursales = leerHoja_(HOJAS.sucursales).map(function (s) {
    var pvs = String(s.puntosVenta || '').split(/[^0-9]+/).filter(String).map(Number);
    return { nombre: s.nombre, puntoVenta: pvs[0] || 0, puntosVenta: pvs, gerente: s.gerente, personas: [] };
  });
  return {
    usuario: usuario,
    ahora: ahora_(),
    leidas: leidasDe_(usuario.email),
    datos: {
      aseguradoras: aseguradorasPara_(usuario),
      comprobantes: comprobantes,
      enEspera: usuario.rol === 'gerencia' ? [] : leerEspera_().filter(function (e) {
        return !e.asociado && (usuario.rol !== 'sucursal' || mismaSucursal_(e.sucursal, usuario.sucursal));
      }),
      cobrosPrevistos: soloSuSucursal_(usuario) ? [] : leerHoja_(HOJAS.cobros),
      meta: {
        fechaCorte: hoy_(),
        sucursales: sucursales,
        plazos: plazos_(),
        textos: { apoyo: String(config_('textoAvisoApoyo') || ''), critica: String(config_('textoAvisoCritica') || '') },
        avisos: usuario.rol === 'auditoria' ? { porMail: config_('avisosPorMail') === 'SI', hora: Number(config_('avisosHora')) || 17, correosGerencia: String(config_('correosGerencia') || ''), correoSoporte: String(config_('correoSoporte') || ''), nombreSoporte: String(config_('nombreSoporte') || '') } : undefined,
        plantillaPresentacion: usuario.rol === 'auditoria' ? { asunto: String(config_('mailPresentacionAsunto') || ''), texto: String(config_('mailPresentacionTexto') || '') } : undefined,
        plantillaSiniestro: usuario.rol === 'auditoria' ? { asunto: String(config_('mailSiniestroAsunto') || ''), texto: String(config_('mailSiniestroTexto') || '') } : undefined,
        plantillaReclamo: usuario.rol === 'auditoria' ? { asunto: String(config_('mailReclamoAsunto') || ''), inicio: String(config_('mailReclamoInicio') || ''), cierre: String(config_('mailReclamoCierre') || ''), cc: String(config_('mailReclamoCc') || '') } : undefined,
        informe: usuario.administradora ? { activo: config_('informeActivo') === 'SI', correos: String(config_('informeCorreos') || ''), hora: Number(config_('informeHora')) || 17, asunto: String(config_('informeAsunto') || ''), texto: String(config_('informeTexto') || ''), cobradoAnioAnterior: Number(config_('cobradoAnioAnterior')) || 0 } : undefined,
        // A quién le llegan los avisos de Soporte técnico (solo el nombre; el correo no se muestra)
        soporte: { nombre: String(config_('nombreSoporte') || '') },
        planilla: usuario.rol === 'auditoria' ? { conectada: !!config_('planillaControlId'), ultimaLectura: PropertiesService.getScriptProperties().getProperty('ultimaLecturaPlanilla') || '' } : undefined,
        ultimaCargaQuiter: usuario.rol === 'auditoria' ? PropertiesService.getScriptProperties().getProperty('ultimaCargaQuiter') || '' : undefined,
        conCompanias: usuario.rol === 'auditoria' ? sucursalesConCompanias_() : undefined,
      },
    },
  };
}

/**
 * Guarda los cambios hechos en la aplicación, uno por uno, sobre lo que hay guardado en ese momento.
 * Así, si dos personas trabajan en la misma factura a la vez, no se pisan: por ejemplo, la sucursal
 * sube la orden mientras Cobranzas escribe una observación, y quedan las dos cosas.
 *
 * Cada cambio es { id, campos?, documentos?, evento?, nuevo? }:
 * - campos: datos de la factura que cambian (estado, fechas, observaciones, reclamos…)
 * - documentos: solo los documentos que cambiaron (se reemplazan por tipo: factura u orden)
 * - evento: un mensaje nuevo para la conversación (se agrega, nunca reemplaza)
 * - nuevo: una factura nueva completa (por ejemplo, desde el ERP). Solo Cobranzas.
 */
// siniestro: lo informa la sucursal al subir la orden (antes no se conoce)
var CAMPOS_SUCURSAL = ['fechaDrive', 'subidoPor', 'compromiso', 'ncInformada', 'estado', 'anulacionInformada', 'siniestro', 'patente', 'refacturacion', 'fechaPresentacion', 'vencimiento'];

function aplicarCambios(cambios) {
  esperaPorUrl_ = null;
  presentanSucursal_ = null; // se lee de nuevo en cada llamada
  var usuario = usuarioActual_();
  if (usuario.rol === 'gerencia') throw new Error('Gerencia solo puede consultar.');
  return conBloqueo_(function () {
    var hoja = hoja_(HOJAS.comprobantes);
    agregarColumnasNuevas_(hoja, HOJAS.comprobantes);
    var tocadas = {};
    var errores = [];
    // Cambios ya aplicados (por su identificador): si la página reintenta un envío que sí había
    // llegado, no se repite (ni el mensaje ni el documento, que pisaría lo que hizo otra persona)
    var cache = CacheService.getScriptCache();
    var claves = cambios.filter(function (op) { return op.opId; }).map(function (op) { return 'op-' + op.opId; });
    var yaAplicados = claves.length ? cache.getAll(claves) : {};
    var aplicados = {};
    cambios.forEach(function (op) {
      if (op.opId && (yaAplicados['op-' + op.opId] || aplicados['op-' + op.opId])) {
        var ya = buscarFila_(hoja, op.id);
        if (ya) tocadas[op.id] = ya;
        return;
      }
      // Cada cambio se aplica por separado: si uno no se puede guardar, los demás sí
      try {
        aplicarUno_(hoja, usuario, op, tocadas);
        if (op.opId) aplicados['op-' + op.opId] = '1';
      } catch (e) {
        if (op.opId) aplicados['op-' + op.opId] = '1';
        errores.push({ id: op.id, mensaje: e.message });
        var f = buscarFila_(hoja, op.id);
        if (f) tocadas[op.id] = f; // se devuelve como está guardada, para que la pantalla vuelva atrás
      }
    });
    if (Object.keys(aplicados).length) {
      try { cache.putAll(aplicados, 21600); } catch (e) { console.warn('No se pudieron anotar los cambios aplicados: ' + e); }
    }
    var actualizadas = Object.keys(tocadas).map(function (id) { return leerFila_(hoja, tocadas[id]); });
    return { comprobantes: actualizadas, ahora: ahora_(), errores: errores };
  });
}

/**
 * Pedidos de Cobranzas a la sucursal. Cobranzas los crea y los cierra; la sucursal solo puede
 * responder los que están abiertos (no borrarlos ni inventarlos). El servidor firma cada respuesta.
 */
function combinarPedidos_(actuales, nuevos, usuario) {
  if (usuario.rol === 'auditoria') {
    return nuevos.map(function (p) {
      var antes = actuales.filter(function (x) { return x.id === p.id; })[0];
      if (!antes) p.autor = usuario.nombre;
      if (p.cerrado && !(antes && antes.cerrado)) p.cerrado = { fecha: hoy_(), autor: usuario.nombre };
      return p;
    });
  }
  return actuales.map(function (p) {
    var nuevo = nuevos.filter(function (x) { return x.id === p.id; })[0];
    if (!p.cerrado && !p.respuesta && nuevo && nuevo.respuesta && nuevo.respuesta.texto) {
      p.respuesta = { fecha: hoy_(), autor: usuario.nombre, texto: String(nuevo.respuesta.texto).slice(0, 2000) };
    }
    return p;
  });
}

function aplicarUno_(hoja, usuario, op, tocadas) {
      var fila = buscarFila_(hoja, op.id);
      if (op.nuevo) {
        if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas puede cargar facturas nuevas.');
        if (fila) return; // ya estaba
        escribirFila_(hoja, HOJAS.comprobantes, null, op.nuevo);
        tocadas[op.id] = hoja.getLastRow();
        return;
      }
      if (!fila) throw new Error('La factura no existe.');
      var c = leerFila_(hoja, fila);
      if (usuario.rol === 'sucursal' && !mismaSucursal_(c.sucursal, usuario.sucursal)) throw new Error('Esta factura es de otra sucursal.');

      if (op.campos) {
        // La presentación la marca la sucursal solo en las compañías que presenta ella (RDA), y una sola vez
        var presentaElla = usuario.rol === 'sucursal' && laPresentaLaSucursal_(c.aseguradoraId) && !c.fechaPresentacion && c.estado !== 'anulada' && c.estado !== 'cobrada';
        Object.keys(op.campos).forEach(function (k) {
          if (k === 'id' || k === 'documentos' || k === 'eventos') return;
          if (k === 'pedidos') { c.pedidos = combinarPedidos_(c.pedidos || [], op.campos.pedidos || [], usuario); return; }
          if (k === 'atendiendo' && usuario.rol !== 'auditoria') return;
          if (usuario.rol === 'sucursal') {
            // La sucursal solo cambia lo suyo; importes, presentación y cobro quedan como estaban
            if (CAMPOS_SUCURSAL.indexOf(k) < 0) return;
            if ((k === 'fechaPresentacion' || k === 'vencimiento') && !presentaElla) return;
            if (k === 'estado' && !(op.campos.estado === 'en_gestion' && c.estado === 'pendiente_drive') && !(op.campos.estado === 'presentada' && presentaElla)) return;
          }
          if (k === 'siniestro') { c.siniestro = limpiarSiniestro_(op.campos.siniestro); return; }
          // La respuesta de si se refactura la firma el servidor (quién y cuándo)
          if (k === 'refacturacion' && op.campos[k]) {
            var r = op.campos[k];
            c[k] = { decision: r.decision === 'no' ? 'no' : 'si', importe: Number(r.importe) > 0 ? Number(r.importe) : null, motivo: String(r.motivo || '').slice(0, 300), fecha: hoy_(), autor: usuario.nombre };
            return;
          }
          c[k] = op.campos[k];
        });
      }
      if (op.documentos) {
        var docs = c.documentos || [];
        var cambiadosPorOtro = [];
        var propios = [];
        op.documentos.forEach(function (d) {
          var i = docs.map(function (x) { return x.tipo; }).indexOf(d.tipo);
          // Si el documento ya no está como se veía en pantalla (otra persona lo aprobó, observó o
          // cambió), no se pisa
          var antes = d.antes;
          delete d.antes;
          if (antes !== undefined && (i >= 0 ? docs[i].estado : 'faltante') !== antes) { cambiadosPorOtro.push(d.tipo); return; }
          // La sucursal sube para revisar: aprobar u observar es de Cobranzas. Sí puede quitar lo que
          // subió por error mientras Cobranzas no lo revisó (vuelve a "falta")
          var quita = d.estado === 'faltante' && i >= 0 && docs[i].estado === 'en_revision';
          if (usuario.rol === 'sucursal' && d.estado !== 'en_revision' && !quita && !(i >= 0 && docs[i].estado === d.estado)) return;
          // Un archivo nuevo para revisar queda firmado por quien lo sube (lo firma el servidor)
          // (un archivo nuevo es otro enlace; si solo cambió el nombre, por ejemplo al corregir el siniestro,
          // sigue siendo de quien lo subió: antes quedaba a nombre de quien corregía el dato)
          var nuevo = d.estado === 'en_revision' && (i < 0 || docs[i].estado !== 'en_revision' || docs[i].url !== d.url);
          if (!nuevo && d.estado === 'en_revision' && i >= 0 && docs[i].url === d.url && docs[i].subidoPor) d.subidoPor = docs[i].subidoPor;
          // Salvo el PDF que la sucursal había subido en espera y une Cobranzas: queda de quien lo subió
          // (si no, quedaba a nombre de quien lo unía y esa persona después no lo podía aprobar)
          var deEspera = usuario.rol === 'auditoria' && d.origen === 'varios-automatico' && d.subidoPor && esperaDe_(d.url, d.subidoPor);
          if (nuevo && !deEspera) d.subidoPor = usuario.nombre;
          // Lo que escaneó una persona de Cobranzas lo aprueba otra: así se controla dos veces (salvo la administradora)
          if (usuario.rol === 'auditoria' && !usuario.administradora && d.estado === 'ok' && i >= 0 && docs[i].estado === 'en_revision' && docs[i].subidoPor === usuario.nombre) {
            propios.push(d.tipo);
            return;
          }
          if (i >= 0) docs[i] = d; else docs.push(d);
        });
        c.documentos = docs;
        // Fecha de la documentación completa (la que va a la columna Drive de la planilla):
        // el día en que Cobranzas aprueba lo último. Si después se observa algo, se vacía.
        var aprobada = c.tipo === 'FC' && docs.length > 0 && docs.every(function (x) { return x.estado === 'ok'; });
        if (!aprobada) c.fechaAprobacion = null;
        else if (!c.fechaAprobacion) c.fechaAprobacion = hoy_();
      }
      if (op.evento) {
        // El servidor firma el mensaje: nadie puede escribir en nombre de otro
        var evento = { fecha: hoy_(), autor: usuario.nombre, area: usuario.rol, tipo: op.evento.tipo, texto: String(op.evento.texto) };
        // Lo escribió una persona en la conversación (a la sucursal le avisa)
        if (op.evento.escrito) evento.escrito = true;
        // Nota interna de Cobranzas: no le llega a la sucursal
        if (op.evento.interno && usuario.rol === 'auditoria') evento.interno = true;
        (c.eventos = c.eventos || []).push(evento);
      }
      escribirFila_(hoja, HOJAS.comprobantes, fila, c);
      tocadas[op.id] = fila;
      if (propios && propios.length) {
        throw new Error('No se aprobó: ' + (propios.length > 1 ? 'esos documentos los subiste vos' : 'ese documento lo subiste vos') + '. Lo aprueba otra persona de Cobranzas.');
      }
      if (cambiadosPorOtro && cambiadosPorOtro.length) {
        throw new Error('No se guardó: ' + (cambiadosPorOtro.length > 1 ? 'los documentos ya habían cambiado' : 'el documento ya había cambiado') + ' (otra persona lo revisó o lo cambió). Se muestra como está ahora.');
      }
}

/** ¿Ese PDF lo subió esa persona en espera? (la pestaña EnEspera guarda quién y el enlace) */
var esperaPorUrl_ = null;
function esperaDe_(url, subidoPor) {
  if (!url) return false;
  if (!esperaPorUrl_) {
    esperaPorUrl_ = {};
    leerEspera_().forEach(function (e) { if (e.url) esperaPorUrl_[e.url] = e.subidoPor; });
  }
  return esperaPorUrl_[url] === subidoPor;
}

/**
 * Reparación (corre sola cada hora, sin repetir cambios): los PDF unidos desde "en espera" que quedaron a
 * nombre de la persona de Cobranzas que los unió vuelven a quien los subió. Y si esa persona ya había
 * aprobado la documentación completa (el servidor lo había ignorado, porque creía que lo había subido
 * ella), queda aprobada con esa fecha. Devuelve cuántas facturas arregló.
 */
function repararQuienSubio_() {
  var espera = {};
  leerEspera_().forEach(function (e) { if (e.url && e.subidoPor) espera[e.url] = e.subidoPor; });
  var cobranzas = {};
  usuarios_().forEach(function (u) { if (/^(admin|desarroll|audit|cobran)/i.test(String(u.rol))) cobranzas[u.nombre] = true; });
  // El último que subió cada documento según la conversación (para los que quedaron a nombre de quien
  // corrigió el siniestro): solo si esa última subida fue de la sucursal
  var subioSegunConversacion = function (c, tipo) {
    var palabra = tipo === 'orden' ? /orden/i : /factura/i;
    var subidas = (c.eventos || []).filter(function (e) { return e && e.tipo === 'subida' && palabra.test(e.texto || '') && !/^Cobranzas pas/.test(e.texto || ''); });
    var ultima = subidas[subidas.length - 1];
    return ultima && ultima.area === 'sucursal' ? ultima.autor : null;
  };
  var arregladas = 0;
  conBloqueo_(function () {
    var hoja = hoja_(HOJAS.comprobantes);
    leerHoja_(HOJAS.comprobantes).forEach(function (c, i) {
      var docs = c.documentos || [];
      var cambio = false;
      docs.forEach(function (d) {
        if (!d || d.estado !== 'en_revision' || !d.url || !cobranzas[d.subidoPor]) return;
        var deVerdad = espera[d.url] || subioSegunConversacion(c, d.tipo);
        if (deVerdad && deVerdad !== d.subidoPor) { d.subidoPor = deVerdad; cambio = true; }
      });
      if (!cambio) return;
      // La aprobación completa que se había ignorado: la última, de Cobranzas, posterior a la subida
      var aprobacion = (c.eventos || []).filter(function (e) {
        return e && e.area === 'auditoria' && /^Documentación revisada y aprobada/.test(e.texto || '');
      }).pop();
      var subida = docs.reduce(function (m, d) { return d && d.fecha && d.fecha > m ? d.fecha : m; }, '');
      if (aprobacion && String(aprobacion.fecha) >= subida && docs.every(function (d) { return d.estado === 'ok' || (d.estado === 'en_revision' && d.subidoPor !== aprobacion.autor); })) {
        docs.forEach(function (d) { if (d.estado === 'en_revision') { d.estado = 'ok'; delete d.motivo; } });
        if (c.tipo === 'FC' && !c.fechaAprobacion) c.fechaAprobacion = aprobacion.fecha;
      }
      c.documentos = docs;
      escribirFila_(hoja, HOJAS.comprobantes, i + 2, c);
      arregladas++;
    });
  });
  if (arregladas) console.log('Reparadas ' + arregladas + ' facturas (quién subió el PDF en espera)');
  return arregladas;
}

/** Lo que cambió desde la última consulta (la aplicación pregunta cada minuto). */
function obtenerCambios(desde) {
  var usuario = usuarioActual_();
  var hoja = hoja_(HOJAS.comprobantes);
  var ahora = ahora_();
  // la misma comparación que el ingreso (también si la planilla guardó la marca como fecha)
  var lista = filasCambiadas_(hoja, String(desde));
  if (soloSuSucursal_(usuario)) lista = lista.filter(function (c) { return mismaSucursal_(c.sucursal, usuario.sucursal); });
  // Los eliminados por error después de la última consulta: la pantalla los saca
  var eliminados = leerJson_(PropertiesService.getScriptProperties().getProperty('eliminados'), [])
    .filter(function (x) { return String(x.en) > String(desde); })
    .map(function (x) { return x.id; });
  var reservas = usuario.rol === 'auditoria' ? reservasVigentes_() : {};
  return { comprobantes: lista, ahora: ahora, eliminados: eliminados, reservas: reservas };
}

/** Las notificaciones leídas se guardan en la cuenta: valen en cualquier computadora o celular. */
function marcarLeidas(ids) {
  var email = usuarioActual_().email;
  return conBloqueo_(function () {
    var hoja = hoja_(HOJAS.lecturas);
    var fila = buscarFila_(hoja, email);
    var actuales = fila ? JSON.parse(hoja.getRange(fila, 2).getValues()[0][0] || '[]') : [];
    var todas = actuales.concat(ids.filter(function (id) { return actuales.indexOf(id) < 0; })).slice(-1500);
    var valores = [[email, JSON.stringify(todas), ahora_()]];
    if (fila) hoja.getRange(fila, 1, 1, 3).setValues(valores);
    else hoja.appendRow(valores[0]);
    return true;
  });
}

function leidasDe_(email) {
  var hoja = SpreadsheetApp.getActive().getSheetByName(HOJAS.lecturas.nombre);
  if (!hoja) return [];
  var fila = buscarFila_(hoja, email);
  return fila ? JSON.parse(hoja.getRange(fila, 2).getValues()[0][0] || '[]') : [];
}

/**
 * Por qué un comprobante NO se puede eliminar como "cargado por error": ya tiene movimiento en CobroSync.
 * (la misma regla está en src/domain/eliminar.ts, para la pantalla)
 */
function conMovimiento_(c) {
  if (c.fechaPresentacion) return 'ya está presentada';
  if (c.estado === 'cobrada' || c.estado === 'anulada' || c.estado === 'presentada') return 'está ' + c.estado;
  if ((c.documentos || []).some(function (d) { return d.url || d.archivo || (d.adjuntos || []).length; })) return 'tiene PDF subidos';
  if ((c.pedidos || []).length || (c.reclamos || []).length || c.compromiso || c.pausa) return 'tiene pedidos, reclamos o está en pausa';
  if (c.tipo === 'NC' && c.ncInformada === true) return 'está vinculada a una factura';
  if ((c.eventos || []).some(function (e) { return e.autor !== 'Sistema'; })) return 'tiene movimientos en la conversación';
  return null;
}

/**
 * Comprobantes cargados por error desde Quiter (por ejemplo, de otra empresa que usa Quiter). Solo los que
 * no tienen ningún movimiento.
 * - En Comprobantes (la hoja de datos de CobroSync) se borra la fila: ahí el orden no importa, y una fila
 *   vacía correría las cuentas de las funciones que recorren la hoja por posición.
 * - En la pestaña Quiter de la planilla de control NO se borra: se VACÍA la fila, así no se corre nada de
 *   los días que están debajo.
 * Lo eliminado queda copiado en la pestaña "Eliminados", por si hay que recuperarlo. Solo Cobranzas.
 */
function eliminarCargadosPorError(ids, motivo) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas puede eliminar comprobantes.');
  motivo = String(motivo || '').trim();
  if (!motivo) throw new Error('Falta el motivo.');
  ids = (ids || []).slice(0, 100);
  if (!ids.length) throw new Error('No hay comprobantes elegidos.');
  var resultado = conBloqueo_(function () {
    var hoja = hoja_(HOJAS.comprobantes);
    var aVaciar = ids.map(function (id) {
      var f = buscarFila_(hoja, id);
      if (!f) throw new Error('No se encontró uno de los comprobantes (¿ya se eliminó?).');
      var c = leerFila_(hoja, f);
      var porque = conMovimiento_(c);
      if (porque) throw new Error(c.puntoVenta + '-' + c.numero + ' no se puede eliminar: ' + porque + '.');
      return { fila: f, c: c };
    });
    var libro = SpreadsheetApp.getActive();
    var registro = libro.getSheetByName('Eliminados') || libro.insertSheet('Eliminados');
    if (registro.getLastRow() === 0) registro.appendRow(['Fecha', 'Quién', 'Motivo', 'Id', 'Referencia', 'Comprobante', 'Datos (para recuperarlo)']);
    var ahora = ahora_();
    aVaciar.forEach(function (x) {
      registro.appendRow([ahora, usuario.nombre, motivo, x.c.id, String(x.c.ref || ''), x.c.tipo + ' ' + x.c.puntoVenta + '-' + x.c.numero, JSON.stringify(x.c)]);
    });
    // de abajo hacia arriba, para que no se corran las que faltan borrar
    aVaciar.map(function (x) { return x.fila; }).sort(function (a, b) { return b - a; }).forEach(function (f) { hoja.deleteRow(f); });
    // Para que las pantallas abiertas (de Melina, por ejemplo) también los saquen en la consulta de cada minuto
    var props = PropertiesService.getScriptProperties();
    var lista = leerJson_(props.getProperty('eliminados'), []);
    aVaciar.forEach(function (x) { lista.push({ id: x.c.id, en: ahora }); });
    props.setProperty('eliminados', JSON.stringify(lista.slice(-300)));
    return aVaciar.map(function (x) { return x.c; });
  }, 90000);
  // La foto del ingreso se rehace (si no, volverían a aparecer al entrar)
  try { prepararIngreso(); } catch (e) { console.warn('Foto: ' + e); }
  var cache = CacheService.getScriptCache();
  resultado.forEach(function (c) { try { cache.remove(CACHE_INGRESO_ + ':suc-' + slugPlanilla_(c.sucursal)); } catch (e) { /* nada */ } });
  // En la planilla de control: se vacían las filas de la pestaña Quiter con esas referencias
  var planilla = { configurada: false, filas: [] };
  var libroControl = planillaDeControl_();
  if (libroControl) {
    planilla.configurada = true;
    try {
      var quiter = libroControl.getSheetByName(config_('pestanaQuiter') || 'Quiter');
      var refs = {};
      resultado.forEach(function (c) { if (c.ref) refs[refTexto_(c.ref)] = true; });
      if (quiter && quiter.getLastRow() > 0) {
        quiter.getRange(1, 1, quiter.getLastRow(), 1).getValues().forEach(function (f, i) {
          if (refs[refTexto_(f[0])]) {
            quiter.getRange(i + 1, 1, 1, quiter.getLastColumn()).clearContent();
            planilla.filas.push(i + 1);
          }
        });
      }
    } catch (e) {
      planilla.error = explicarErrorPlanilla_(e);
    }
  }
  return { eliminados: resultado.map(function (c) { return c.id; }), planilla: planilla };
}

/**
 * Si una factura cobrada lo está solo por la planilla de control: no tiene un pago de Ingresos ni un
 * cobro registrado en CobroSync (desde un pago o desde el legajo).
 */
function cobroDeLaPlanilla_(c) {
  if (c.ingresoId) return false;
  return !(c.eventos || []).some(function (e) { return /^Cobro registrado el/.test(String(e.texto || '')); });
}

/**
 * Deshace una presentación marcada por error: la factura vuelve a Presentar como estaba.
 * También se borra la fecha de presentación de la pestaña Diario de la planilla de control (si es la
 * misma fecha y no es una fórmula): si no, la actualización de cada hora la volvería a marcar presentada.
 * El mail que ya salió no se puede recuperar. Solo Cobranzas.
 */
function deshacerPresentacion(id, motivo) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas puede deshacer una presentación.');
  var c = conBloqueo_(function () {
    var hoja = hoja_(HOJAS.comprobantes);
    var f = buscarFila_(hoja, id);
    if (!f) throw new Error('No se encontró la factura.');
    var x = leerFila_(hoja, f);
    if (!x.fechaPresentacion) throw new Error('La factura no está presentada.');
    if (x.estado === 'cobrada' || x.estado === 'anulada') throw new Error('La factura está ' + x.estado + ': no se puede deshacer la presentación.');
    x._fechaDeshecha = x.fechaPresentacion;
    x.fechaPresentacion = null;
    x.vencimiento = null;
    x.estado = 'en_gestion';
    x.pasos = null;
    x.atendiendo = null;
    var nota = String(motivo || '').trim();
    (x.eventos = x.eventos || []).push({ fecha: hoy_(), autor: usuario.nombre, area: usuario.rol, tipo: 'mensaje', interno: true, texto: 'Se deshizo la presentación del ' + String(x._fechaDeshecha).split('-').reverse().join('/') + ': vuelve a Presentar' + (nota ? '. ' + nota : '') });
    escribirFila_(hoja, HOJAS.comprobantes, f, x);
    return x;
  }, 30000);
  var fecha = c._fechaDeshecha;
  delete c._fechaDeshecha;
  var planilla = { configurada: false, borrada: false };
  var libro = planillaDeControl_();
  if (libro && c.ref) {
    planilla.configurada = true;
    try {
      var diario = libro.getSheetByName(config_('pestanaDiario') || 'Diario');
      if (diario && diario.getLastRow() > 0) {
        var refs = diario.getRange(1, COLUMNAS_DIARIO.ref, diario.getLastRow(), 1).getValues();
        var ref = refTexto_(c.ref);
        for (var i = 0; i < refs.length; i++) {
          if (refTexto_(refs[i][0]) !== ref) continue;
          var celda = diario.getRange(i + 1, COLUMNAS_DIARIO.presentacion);
          if (!celda.getFormula() && fechaDeCelda_(celda.getValue()) === fecha) {
            celda.clearContent();
            planilla.borrada = true;
          }
        }
      }
    } catch (e) {
      planilla.error = explicarErrorPlanilla_(e);
    }
  }
  try { prepararIngreso(); } catch (e) { console.warn('Foto: ' + e); }
  try { CacheService.getScriptCache().remove(CACHE_INGRESO_ + ':suc-' + slugPlanilla_(c.sucursal)); } catch (e) { /* nada */ }
  return { comprobantes: [c], planilla: planilla };
}

/** Agrega facturas nuevas (por ejemplo, desde la exportación del ERP). Solo Cobranzas. */
function agregarComprobantes(lista) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas puede cargar facturas nuevas.');
  return conBloqueo_(function () {
    var hoja = hoja_(HOJAS.comprobantes);
    var existentes = {};
    leerHoja_(HOJAS.comprobantes).forEach(function (c) { existentes[c.id] = true; existentes['ref:' + c.ref] = true; });
    var nuevas = 0;
    lista.forEach(function (c) {
      if (existentes[c.id] || existentes['ref:' + c.ref]) return;
      escribirFila_(hoja, HOJAS.comprobantes, null, c);
      existentes[c.id] = true;
      if (c.ref) existentes['ref:' + c.ref] = true;
      nuevas++;
    });
    return nuevas;
  });
}

/**
 * Pasa la planilla de control a CobroSync. Se puede repetir durante la prueba (cuando se usa
 * la planilla en paralelo):
 * - las facturas nuevas (por referencia) se agregan;
 * - en las que ya están, solo se completa lo que la planilla tenga más avanzado:
 *   fecha de presentación, vencimiento y cobro. Nunca se borra ni se vuelve atrás nada,
 *   y no se tocan documentos, conversación ni reclamos.
 * Solo Cobranzas.
 */
function sincronizarDesdePlanilla(lista) {
  var usuario = exigirAdministradora_();
  return sincronizarLista_(lista, usuario.nombre);
}

function sincronizarLista_(lista, autor) {
  return conBloqueo_(function () {
    var hoja = hoja_(HOJAS.comprobantes);
    var actuales = leerHoja_(HOJAS.comprobantes);
    var filaPorRef = {};
    // Se busca por referencia; las que no tienen, por su id (tipo, punto de venta y número): así no se duplican al repetir la carga
    actuales.forEach(function (c, i) { filaPorRef[c.ref ? 'ref:' + c.ref : 'id:' + c.id] = { c: c, fila: i + 2 }; });
    var resultado = { nuevas: 0, actualizadas: 0, omitidas: 0 };
    // Solo las sucursales cargadas en la pestaña Sucursales (las del piloto); el resto sigue en la planilla
    var delPiloto = leerHoja_(HOJAS.sucursales).map(function (s) { return s.nombre; });
    lista.forEach(function (p) {
      if (delPiloto.length && !delPiloto.some(function (n) { return mismaSucursal_(n, p.sucursal); })) {
        resultado.omitidas++;
        return;
      }
      var ref = String(p.ref || '');
      var clave = ref ? 'ref:' + ref : 'id:' + p.id;
      var existente = filaPorRef[clave];
      if (!existente) {
        if (!(p.reclamos || []).length) {
          var rp = reclamoDePlanilla_(p.observaciones);
          if (rp) p.reclamos = [rp];
        }
        escribirFila_(hoja, HOJAS.comprobantes, null, p);
        filaPorRef[clave] = { c: p, fila: hoja.getLastRow() };
        resultado.nuevas++;
        return;
      }
      var c = existente.c;
      var cambio = false;
      // El siniestro que Google Sheets había convertido en fecha vuelve a ser el de la planilla de control
      if (c._siniestroDanado && p.siniestro) {
        c.siniestro = p.siniestro;
        cambio = true;
      }
      // El siniestro anotado en la planilla, si CobroSync todavía no lo tiene
      if (!c.siniestro && p.siniestro) {
        c.siniestro = p.siniestro;
        cambio = true;
      }
      if (!c.fechaPresentacion && p.fechaPresentacion) {
        c.fechaPresentacion = p.fechaPresentacion;
        c.vencimiento = p.vencimiento;
        if (c.estado !== 'cobrada' && c.estado !== 'anulada') c.estado = 'presentada';
        cambio = true;
      }
      if (!c.fechaAprobacion && p.fechaAprobacion && (c.documentos || []).every(function (d) { return d.estado === 'ok'; })) {
        c.fechaAprobacion = p.fechaAprobacion;
        cambio = true;
      }
      // La documentación llegó al Drive de siempre y se anotó en la planilla (mientras se usan las dos):
      // lo que faltaba en CobroSync queda aprobado, sin tocar lo que se subió o se observó en la plataforma
      var docsPlanilla = (p.documentos || []).length > 0 && (p.documentos || []).every(function (d) { return d.estado === 'ok'; });
      if (c.tipo === 'FC' && docsPlanilla && (c.documentos || []).some(function (d) { return d.estado === 'faltante'; })) {
        c.documentos = (c.documentos || []).map(function (d) { return d.estado === 'faltante' ? { tipo: d.tipo, estado: 'ok' } : d; });
        if (!c.fechaDrive && p.fechaDrive) c.fechaDrive = p.fechaDrive;
        if (!c.fechaAprobacion && c.documentos.every(function (d) { return d.estado === 'ok'; })) c.fechaAprobacion = p.fechaAprobacion || p.fechaDrive || hoy_();
        if (c.estado === 'pendiente_drive') c.estado = 'en_gestion';
        cambio = true;
      }
      if (c.estado !== 'cobrada' && p.estado === 'cobrada') {
        c.estado = 'cobrada';
        c.fechaCobro = p.fechaCobro;
        (c.eventos = c.eventos || []).push({ fecha: hoy_(), autor: autor, area: 'auditoria', tipo: 'mensaje', texto: 'Cobrada según la planilla de control' + (p.fechaCobro ? ' (' + String(p.fechaCobro).split('-').reverse().join('/') + ')' : '') });
        cambio = true;
      } else if (c.estado === 'cobrada' && p.estado !== 'cobrada' && cobroDeLaPlanilla_(c)) {
        // Se borró la fecha de cobro en la planilla y el cobro había salido de ahí (no de un pago ni del
        // legajo de CobroSync): vuelve a figurar sin cobrar. Lo cobrado en CobroSync no se toca, aunque la
        // planilla todavía no lo tenga (se completa sola con la actualización).
        c.estado = c.fechaPresentacion ? 'presentada' : c.fechaAprobacion || c.fechaDrive ? 'en_gestion' : c.estado;
        if (c.estado === 'cobrada') c.estado = 'en_gestion';
        c.fechaCobro = null;
        c.importeCobrado = null;
        (c.eventos = c.eventos || []).push({ fecha: hoy_(), autor: autor, area: 'auditoria', tipo: 'mensaje', texto: 'Se borró la fecha de cobro en la planilla de control: vuelve a figurar sin cobrar' });
        cambio = true;
      }
      if (c.estado !== 'anulada' && p.estado === 'anulada') {
        c.estado = 'anulada';
        cambio = true;
      }
      // Los reclamos anotados en Observaciones ("Reclamado 05/08"): se suma el último si es más nuevo que
      // los que tiene CobroSync (mientras se usan la planilla y CobroSync en paralelo)
      var reclamo = reclamoDePlanilla_(p.observaciones);
      var ultimoReclamo = (c.reclamos || []).reduce(function (m, x) { return x.fecha > m ? x.fecha : m; }, '');
      if (reclamo && reclamo.fecha > ultimoReclamo) {
        c.reclamos = (c.reclamos || []).concat([reclamo]);
        cambio = true;
      }
      if (cambio) {
        (c.eventos = c.eventos || []).push({ fecha: hoy_(), autor: autor, area: 'auditoria', tipo: 'mensaje', texto: 'Actualizado desde la planilla de control' });
        escribirFila_(hoja, HOJAS.comprobantes, existente.fila, c);
        resultado.actualizadas++;
      }
    });
    // Las NC con la referencia de la factura que anulan (columna Q): se vinculan como lo hace Cobranzas
    lista.forEach(function (p) {
      if (p.tipo !== 'NC' || !p._refAnulada) return;
      var nc = filaPorRef[p.ref ? 'ref:' + p.ref : 'id:' + p.id];
      var fa = filaPorRef['ref:' + p._refAnulada];
      if (!nc || !fa || nc.c.ncReferencia || fa.c.tipo !== 'FC') return;
      var f = fa.c;
      var importe = Math.abs(Number(nc.c.total) || 0);
      var saldo = (Number(f.total) || 0) - (Number(f.acreditado) || 0);
      var total = f.estado === 'anulada' || importe >= saldo * 0.98;
      nc.c.ncReferencia = f.id;
      nc.c.ncInformada = true;
      (nc.c.eventos = nc.c.eventos || []).push({ fecha: hoy_(), autor: autor, area: 'auditoria', tipo: 'nota_credito', texto: 'Vinculada con ' + f.tipo + ' ' + f.puntoVenta + '-' + f.numero + ' (de la planilla de control)' });
      escribirFila_(hoja, HOJAS.comprobantes, nc.fila, nc.c);
      if (f.estado !== 'anulada' && f.estado !== 'cobrada') {
        if (total) f.estado = 'anulada';
        else f.acreditado = (Number(f.acreditado) || 0) + importe;
        f.anulacionInformada = null;
        (f.eventos = f.eventos || []).push({ fecha: hoy_(), autor: autor, area: 'auditoria', tipo: 'nota_credito', texto: (total ? 'Anulada con la nota de crédito ' : 'Nota de crédito parcial ') + nc.c.puntoVenta + '-' + nc.c.numero + ' (de la planilla de control)' });
        escribirFila_(hoja, HOJAS.comprobantes, fa.fila, f);
      }
      resultado.actualizadas++;
    });
    return resultado;
  });
}

/**
 * Reclamos anotados a mano en Observaciones de la planilla de control: "RECLAMADO 03/07. RECLAMADO 05/08",
 * "Reclamado 14/09", "recl. 9/9/26". Se toma la última fecha como un solo reclamo (con todas las fechas en la
 * nota), así la factura no figura como "sin reclamar" y, si ya pasó el plazo, queda para volver a reclamar.
 * "Reclamado a <sucursal>" no cuenta: es un pedido a la sucursal, no un reclamo a la compañía.
 * Las fechas sin año son del último año que no quede en el futuro.
 */
function reclamoDePlanilla_(observaciones) {
  var texto = String(observaciones || '');
  if (!/recl/i.test(texto)) return null;
  var hoy = hoy_();
  var anio = Number(hoy.slice(0, 4));
  var fechas = [];
  var re = /recl(?:amad[oa]s?|amo|\.)(?!\s+a\s)[^\d]{0,20}?(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?/gi;
  var m;
  while ((m = re.exec(texto)) !== null) {
    var d = Number(m[1]), mes = Number(m[2]);
    if (!d || d > 31 || !mes || mes > 12) continue;
    var a = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : anio;
    var f = a + '-' + ('0' + mes).slice(-2) + '-' + ('0' + d).slice(-2);
    if (!m[3] && f > hoy) f = (a - 1) + f.slice(4);
    fechas.push(f);
  }
  if (!fechas.length) return null;
  fechas.sort();
  var ultima = fechas[fechas.length - 1];
  return {
    fecha: ultima, medio: 'mail', autor: 'Planilla de control',
    nota: (fechas.length > 1 ? 'Reclamos anotados en la planilla: ' : 'Reclamo anotado en la planilla: ') +
      fechas.map(function (x) { return x.slice(8, 10) + '/' + x.slice(5, 7) + '/' + x.slice(2, 4); }).join(', '),
    respuesta: null,
  };
}

/**
 * Agrega las compañías que todavía no estén en la pestaña "Aseguradoras" (al pasar la planilla
 * de control a CobroSync). No cambia las que ya están cargadas. Solo Cobranzas.
 */
/**
 * Compañías: alta de las nuevas y, con completarExistentes, datos de las que ya están.
 * Con exacto (desde la pantalla Compañías), lo que se manda se guarda tal cual, también vacío:
 * así se puede borrar un mail o reactivar una compañía pausada.
 */
function guardarAseguradoras(lista, completarExistentes, exacto) {
  var usuario = exigirAdministradora_();
  return conBloqueo_(function () {
    var hoja = hoja_(HOJAS.aseguradoras);
    agregarColumnasNuevas_(hoja, HOJAS.aseguradoras);
    var existentes = indexar_(leerHoja_(HOJAS.aseguradoras), 'id');
    var nuevas = 0;
    lista.forEach(function (a) {
      a = Object.assign({}, a);
      if ('pausada' in a) a.pausada = a.pausada ? 'SI' : '';
      if ('presentaSucursal' in a) a.presentaSucursal = a.presentaSucursal ? 'SI' : '';
      var actual = existentes[a.id];
      if (!actual) {
        if (!String(a.id || '').trim() || !String(a.nombre || '').trim()) throw new Error('A la compañía nueva le falta el nombre.');
        escribirFila_(hoja, HOJAS.aseguradoras, null, a);
        nuevas++;
        return;
      }
      actual.pausada = actual.pausada ? 'SI' : '';
      actual.presentaSucursal = actual.presentaSucursal ? 'SI' : '';
      if (exacto) {
        Object.keys(a).forEach(function (k) { if (k !== 'id' && HOJAS.aseguradoras.columnas.indexOf(k) >= 0) actual[k] = a[k] === null || a[k] === undefined ? '' : a[k]; });
        escribirFila_(hoja, HOJAS.aseguradoras, buscarFila_(hoja, a.id), actual);
        return;
      }
      // Con la pestaña CP o Info. Compañías: completa razón social, CUIT, plazo y correos
      if (completarExistentes) {
        ['razonSocial', 'cuit', 'email', 'emailReclamos', 'plazoPagoDias'].forEach(function (k) { if (a[k]) actual[k] = a[k]; });
        // Cómo presenta y cuánta tolerancia tiene: se cambian desde la pantalla Compañías (también vacíos)
        ['canal', 'portalUrl', 'toleranciaReclamo', 'siniestrosPorMail', 'siniestrosPorPlataforma', 'otrasPlataformas', 'largoSiniestro', 'mailSiniestros', 'pesoMaximoMb', 'viaPorOrden'].forEach(function (k) { if (k in a) actual[k] = a[k] === null || a[k] === undefined ? '' : a[k]; });
        escribirFila_(hoja, HOJAS.aseguradoras, buscarFila_(hoja, a.id), actual);
      }
    });
    return nuevas;
  });
}

/**
 * Guarda un PDF o una foto en Drive: carpeta de la sucursal → mes → factura.
 * Devuelve el nombre y el link del archivo.
 */
/** Más de 5 MB no entra en el mail a la compañía (Gmail: 25 MB por mail con todo). La pantalla ya avisa. */
var MAXIMO_PDF_MB_ = 5;
function exigirPesoPdf_(nombre, base64) {
  var bytes = Math.floor(String(base64 || '').length * 3 / 4);
  if (bytes > MAXIMO_PDF_MB_ * 1024 * 1024) {
    throw new Error('"' + nombre + '" pesa ' + (bytes / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB (el máximo es ' + MAXIMO_PDF_MB_ + ' MB): así no entra en el mail a la compañía. Escanealo de nuevo en blanco y negro y a 200 ppp, o comprimilo antes de subirlo.');
  }
}

function subirArchivo(comprobanteId, tipoDocumento, nombre, mime, base64, siniestro) {
  exigirPesoPdf_(nombre, base64);
  var usuario = usuarioActual_();
  if (usuario.rol === 'gerencia') throw new Error('Gerencia solo puede consultar.');
  // Solo la fila de esta factura (leer toda la hoja tardaba segundos por cada PDF)
  var hojaC = SpreadsheetApp.getActive().getSheetByName(HOJAS.comprobantes.nombre);
  var filaC = buscarFila_(hojaC, comprobanteId);
  var c = filaC ? leerFila_(hojaC, filaC) : null;
  if (!c) throw new Error('La factura no existe.');
  if (usuario.rol === 'sucursal' && !mismaSucursal_(c.sucursal, usuario.sucursal)) throw new Error('Esta factura es de otra sucursal.');

  // Solo PDF (las compañías no aceptan otros formatos) y con el número de esta factura en el nombre
  if (mime !== 'application/pdf' && !/\.pdf$/i.test(nombre)) throw new Error('Solo se aceptan PDF.');
  if (!nombreTieneFactura_(nombre, c.puntoVenta, c.numero)) {
    throw new Error('El nombre del archivo tiene que tener el número de la factura (' + c.puntoVenta + '-' + c.numero + ').');
  }
  var carpeta = carpetaDeComprobante_(c);
  var extension = (nombre.match(/\.[a-z0-9]+$/i) || [''])[0];
  // El archivo queda en Drive con el nombre que le puso la sucursal
  var archivo = carpeta.createFile(Utilities.newBlob(Utilities.base64Decode(base64), mime, nombreDeArchivo_(nombre, tipoDocumento + '_' + hoy_() + extension)));
  archivo.setDescription('Subido por ' + usuario.email + ' (' + nombre + ')');
  compartirEnLaEmpresa_(archivo);
  // Todos los PDF de la factura con el siniestro en el nombre (aunque se haya escrito en uno solo):
  // así, buscando el siniestro en Drive, aparecen todos sus documentos
  var sin = limpiarSiniestro_(siniestro || c.siniestro || '');
  if (sin) { try { nombresConSiniestro_(carpeta, sin); } catch (e) { console.warn('Drive: ' + e); } }
  return { archivo: archivo.getName(), url: archivo.getUrl() };
}

/** Agrega " siniestro X" al nombre de los archivos de la carpeta de una factura que no lo tienen. */
function nombresConSiniestro_(carpeta, siniestro) {
  var digitos = String(siniestro).replace(/\D/g, '');
  if (!digitos) return;
  var archivos = carpeta.getFiles();
  while (archivos.hasNext()) {
    var a = archivos.next();
    var nombre = a.getName();
    if (nombre.replace(/\D/g, '').indexOf(digitos) >= 0) continue;
    var ext = (nombre.match(/\.[a-z0-9]+$/i) || [''])[0];
    a.setName(nombre.slice(0, nombre.length - ext.length) + ' siniestro ' + siniestro + ext);
  }
}

/** La carpeta de Drive de cada factura: sucursal / mes / "FC 35-5743". */
function carpetaDeComprobante_(c) {
  return carpetaPorRuta_([c.sucursal, String(c.fecha).slice(0, 7), c.tipo + ' ' + c.puntoVenta + '-' + c.numero]);
}

/**
 * Una carpeta dentro de la de CobroSync (se crea si no está). Las carpetas ya encontradas se recuerdan
 * 6 horas: buscarlas por nombre, nivel por nivel, era lo más lento de cada subida.
 */
function carpetaPorRuta_(partes) {
  var cache = CacheService.getScriptCache();
  var clave = 'carpeta:' + config_('carpetaDriveId') + ':' + partes.join('/');
  var id = cache.get(clave);
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* la borraron o la movieron: se busca de nuevo */ }
  }
  var carpeta = DriveApp.getFolderById(config_('carpetaDriveId'));
  partes.forEach(function (p) { carpeta = subcarpeta_(carpeta, p); });
  try { cache.put(clave, carpeta.getId(), 21600); } catch (e) { /* sin cache, igual funciona */ }
  return carpeta;
}

/**
 * Los PDF en espera que ya se unieron con su factura pasan de la carpeta "En espera" a la de la
 * factura (el link no cambia). También los que se unieron antes de que existiera esto.
 */
function moverEsperaAsociada_() {
  var porId = {};
  leerHoja_(HOJAS.comprobantes).forEach(function (c) { porId[c.id] = c; });
  var movidos = 0;
  leerEspera_().forEach(function (e) {
    if (!e.asociado || !porId[e.asociado]) return;
    var id = (String(e.url || '').match(/[-\w]{25,}/) || [])[0];
    if (!id) return;
    try {
      var archivo = DriveApp.getFileById(id);
      var padres = archivo.getParents();
      if (!padres.hasNext() || padres.next().getName() !== 'En espera') return;
      var destino = carpetaDeComprobante_(porId[e.asociado]);
      archivo.moveTo(destino);
      var sin = limpiarSiniestro_(porId[e.asociado].siniestro || e.siniestro || '');
      if (sin) nombresConSiniestro_(destino, sin);
      movidos++;
    } catch (err) {
      console.warn('No se pudo mover ' + e.archivo + ': ' + err);
    }
  });
  return movidos;
}

/**
 * Cada documento queda visible para cualquier cuenta de la empresa que tenga el link: así la sucursal
 * y Gerencia lo abren desde CobroSync sin tener acceso a la unidad compartida (no ven la carpeta,
 * solo el archivo que abren). Si la unidad no permite compartir así, el archivo se guarda igual y
 * lo pueden abrir solo quienes tienen acceso a la unidad.
 */
function compartirEnLaEmpresa_(archivo) {
  try {
    archivo.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    console.warn('No se pudo compartir ' + archivo.getName() + ' con la empresa: ' + e);
  }
}

// ── PDF en espera: facturas de hoy que todavía no están en el ERP ──────────────────

/**
 * La sucursal escanea el mismo día que factura, pero la factura recién se carga con el Excel del
 * ERP del día siguiente. Mientras tanto el PDF queda "en espera", con el número de la factura y el
 * siniestro; al cargar el ERP, la aplicación lo une al legajo nuevo (marcarEsperaAsociada).
 * El punto de venta tiene que ser de la sucursal: así un número mal tipeado de otra sucursal no entra.
 */
function subirEnEspera(puntoVenta, numero, tipo, siniestro, nombre, mime, base64) {
  exigirPesoPdf_(nombre, base64);
  var usuario = usuarioActual_();
  if (usuario.rol !== 'sucursal' && !usuario.sucursalPropia) throw new Error('Solo las sucursales suben documentos de facturas de hoy.');
  var deQuien = usuario.rol === 'sucursal' ? usuario.sucursal : usuario.sucursalPropia;
  if (mime !== 'application/pdf' && !/\.pdf$/i.test(nombre)) throw new Error('Solo se aceptan PDF.');
  puntoVenta = Number(puntoVenta);
  numero = Number(numero);
  var suc = leerHoja_(HOJAS.sucursales).filter(function (s) { return mismaSucursal_(s.nombre, deQuien); })[0];
  var pvs = suc ? String(suc.puntosVenta || '').split(/[^0-9]+/).filter(String).map(Number) : [];
  if (pvs.indexOf(puntoVenta) < 0) throw new Error('El punto de venta ' + puntoVenta + ' no es de la sucursal.');
  // Solo las columnas de punto de venta y número (leer toda la hoja tardaba segundos por cada PDF)
  var hojaC = SpreadsheetApp.getActive().getSheetByName(HOJAS.comprobantes.nombre);
  // (una NC se busca entre las NC: puede tener el mismo número que una factura)
  var colTipo = HOJAS.comprobantes.columnas.indexOf('tipo');
  var colPv = HOJAS.comprobantes.columnas.indexOf('puntoVenta');
  var colNum = HOJAS.comprobantes.columnas.indexOf('numero');
  var tipoBuscado = tipo === 'nc' ? 'NC' : 'FC';
  var yaEsta = hojaC.getLastRow() >= 2 && hojaC.getRange(2, colTipo + 1, hojaC.getLastRow() - 1, colNum - colTipo + 1).getValues()
    .some(function (f) { return String(f[0]) === tipoBuscado && Number(f[colPv - colTipo]) === puntoVenta && Number(f[colNum - colTipo]) === numero; });
  if (yaEsta) throw new Error((tipo === 'nc' ? 'La nota de crédito ' : 'La factura ') + puntoVenta + '-' + numero + ' ya está cargada: el PDF se sube desde su legajo.');
  var carpeta = carpetaPorRuta_([deQuien, 'En espera']);
  var extension = (nombre.match(/\.[a-z0-9]+$/i) || [''])[0];
  var archivo = carpeta.createFile(Utilities.newBlob(Utilities.base64Decode(base64), mime, nombreDeArchivo_(nombre, puntoVenta + '-' + numero + ' ' + tipo + '_' + hoy_() + extension)));
  archivo.setDescription('Subido por ' + usuario.email + ' antes de cargar la factura (' + nombre + ')');
  compartirEnLaEmpresa_(archivo);
  var e = {
    id: 'esp-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000),
    sucursal: deQuien, puntoVenta: puntoVenta, numero: numero, tipo: tipo, siniestro: limpiarSiniestro_(siniestro),
    archivo: archivo.getName(), url: archivo.getUrl(), subidoPor: usuario.nombre || usuario.email, fecha: hoy_(), nombreOriginal: nombre, asociado: '',
  };
  conBloqueo_(function () { escribirFila_(hojaEspera_(), HOJAS.espera, null, e); });
  return e;
}

/** Al cargar el ERP: los PDF en espera que ya se unieron a su factura. Solo Cobranzas. */
function marcarEsperaAsociada(pares) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas carga el Excel de Quiter.');
  return conBloqueo_(function () {
    var hoja = hojaEspera_();
    var n = 0;
    (pares || []).forEach(function (p) {
      var fila = buscarFila_(hoja, p.id);
      if (!fila) return;
      hoja.getRange(fila, HOJAS.espera.columnas.indexOf('asociado') + 1).setValue(p.comprobanteId);
      n++;
    });
    // Y los archivos pasan a la carpeta de su factura
    try { moverEsperaAsociada_(); } catch (e) { console.warn('Drive: ' + e); }
    return n;
  });
}

/** Quitar un PDF en espera (por ejemplo, un número mal tipeado). Cobranzas o la misma sucursal. */
function descartarEspera(id) {
  var usuario = usuarioActual_();
  if (usuario.rol === 'gerencia') throw new Error('Gerencia solo puede consultar.');
  return conBloqueo_(function () {
    var hoja = hojaEspera_();
    var fila = buscarFila_(hoja, id);
    if (!fila) return false;
    var e = filaAObjeto_(HOJAS.espera, hoja.getRange(fila, 1, 1, HOJAS.espera.columnas.length).getValues()[0]);
    if (usuario.rol === 'sucursal' && !mismaSucursal_(e.sucursal, usuario.sucursal)) throw new Error('Es de otra sucursal.');
    hoja.deleteRow(fila);
    return true;
  });
}

/**
 * Cobranzas corrige el número de un PDF en espera mal tipeado por la sucursal (21-29046 → 21-20946).
 * El punto de venta tiene que ser de la misma sucursal. En el Drive se renombra el archivo; si la
 * factura ya está cargada, la aplicación lo une enseguida (y marcarEsperaAsociada lo mueve a su carpeta).
 */
function corregirEspera(id, puntoVenta, numero) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas corrige el número de un PDF en espera.');
  puntoVenta = Number(puntoVenta);
  numero = Number(numero);
  if (!(puntoVenta > 0) || !(numero > 0)) throw new Error('Escribí el número completo, por ejemplo 21-20946.');
  return conBloqueo_(function () {
    var hoja = hojaEspera_();
    var fila = buscarFila_(hoja, id);
    if (!fila) throw new Error('Ese PDF ya no está en espera.');
    var cols = HOJAS.espera.columnas;
    var e = filaAObjeto_(HOJAS.espera, hoja.getRange(fila, 1, 1, cols.length).getValues()[0]);
    if (e.asociado) throw new Error('Ese PDF ya se unió a su factura.');
    var suc = leerHoja_(HOJAS.sucursales).filter(function (s) { return mismaSucursal_(s.nombre, e.sucursal); })[0];
    var pvs = suc ? String(suc.puntosVenta || '').split(/[^0-9]+/).filter(String).map(Number) : [];
    if (pvs.indexOf(puntoVenta) < 0) throw new Error('El punto de venta ' + puntoVenta + ' no es de ' + e.sucursal + '.');
    var antes = Number(e.puntoVenta) + '-' + Number(e.numero);
    var ahora = puntoVenta + '-' + numero;
    var idArchivo = (String(e.url || '').match(/[-\w]{25,}/) || [])[0];
    if (idArchivo) {
      try {
        var archivo = DriveApp.getFileById(idArchivo);
        var nuevo = conOtroNumero_(archivo.getName(), e.puntoVenta, e.numero, puntoVenta, numero);
        archivo.setName(nuevo);
        e.archivo = nuevo;
      } catch (err) {
        console.warn('No se pudo renombrar ' + e.archivo + ': ' + err);
      }
    }
    e.puntoVenta = puntoVenta;
    e.numero = numero;
    escribirFila_(hoja, HOJAS.espera, fila, e);
    return { id: e.id, puntoVenta: puntoVenta, numero: numero, archivo: e.archivo, antes: antes };
  });
}

/** El nombre de un archivo con el número de otra factura: "21-29046 OR.pdf" → "21-20946 OR.pdf". */
function conOtroNumero_(nombre, pvViejo, numViejo, pv, num) {
  var patron = new RegExp('0*' + Number(pvViejo) + '[-\\s._/]+0*' + Number(numViejo) + '(?!\\d)');
  var ahora = Number(pv) + '-' + Number(num);
  return patron.test(nombre) ? nombre.replace(patron, ahora) : ahora + ' ' + nombre;
}

/**
 * Cobranzas pasa un documento a la factura que corresponde (la sucursal tipeó mal el número y se
 * asignó a otra): en el Drive, los archivos van a la carpeta de la otra factura, con su número en el
 * nombre. Los documentos de cada factura los cambia la aplicación (aplicarCambios). Devuelve los nombres nuevos.
 */
function moverArchivosDeDocumento(origenId, destinoId, urls) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas pasa documentos de una factura a otra.');
  var hoja = SpreadsheetApp.getActive().getSheetByName(HOJAS.comprobantes.nombre);
  var filaO = buscarFila_(hoja, origenId);
  var filaD = buscarFila_(hoja, destinoId);
  if (!filaO || !filaD) throw new Error('No se encontró la factura.');
  var origen = leerFila_(hoja, filaO);
  var destino = leerFila_(hoja, filaD);
  var carpeta = carpetaDeComprobante_(destino);
  return (urls || []).map(function (url) {
    var id = (String(url || '').match(/[-\w]{25,}/) || [])[0];
    if (!id) return { url: url, archivo: '' };
    try {
      var archivo = DriveApp.getFileById(id);
      archivo.moveTo(carpeta);
      var nombre = conOtroNumero_(archivo.getName(), origen.puntoVenta, origen.numero, destino.puntoVenta, destino.numero);
      archivo.setName(nombre);
      return { url: url, archivo: nombre };
    } catch (err) {
      console.warn('No se pudo mover ' + url + ': ' + err);
      return { url: url, archivo: '' };
    }
  });
}

/** El nombre de un archivo con el siniestro corregido (la misma regla que src/domain/revision.ts). */
function conOtroSiniestro_(nombre, viejo, nuevo) {
  var ext = (String(nombre).match(/\.[a-z0-9]+$/i) || [''])[0];
  var base = String(nombre).slice(0, String(nombre).length - ext.length);
  viejo = String(viejo || '').trim();
  nuevo = String(nuevo || '').trim();
  if (viejo && base.indexOf(viejo) >= 0) base = base.split(viejo).join(nuevo);
  else if (/ siniestro .*$/i.test(base)) base = base.replace(/ siniestro .*$/i, nuevo ? ' siniestro ' + nuevo : '');
  else if (nuevo) base = base + ' siniestro ' + nuevo;
  return base.replace(/\s{2,}/g, ' ').trim() + ext;
}

/**
 * Cobranzas corrigió el siniestro de una factura: los PDF de la factura cambian el siniestro en el
 * nombre, en el Drive. Devuelve los nombres nuevos (la aplicación los guarda en los documentos).
 */
function renombrarPorSiniestro(comprobanteId, viejo, nuevo) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas corrige el siniestro.');
  var hoja = SpreadsheetApp.getActive().getSheetByName(HOJAS.comprobantes.nombre);
  var fila = buscarFila_(hoja, comprobanteId);
  if (!fila) throw new Error('No se encontró la factura.');
  var c = leerFila_(hoja, fila);
  var urls = [];
  (c.documentos || []).forEach(function (d) {
    [d.url].concat((d.adjuntos || []).map(function (a) { return a.url; })).forEach(function (u) { if (u && urls.indexOf(u) < 0) urls.push(u); });
  });
  return urls.map(function (url) {
    var id = (String(url).match(/[-\w]{25,}/) || [])[0];
    if (!id) return { url: url, archivo: '' };
    try {
      var archivo = DriveApp.getFileById(id);
      var nombre = conOtroSiniestro_(archivo.getName(), viejo, nuevo);
      if (nombre !== archivo.getName()) archivo.setName(nombre);
      return { url: url, archivo: nombre };
    } catch (err) {
      console.warn('No se pudo renombrar ' + url + ': ' + err);
      return { url: url, archivo: '' };
    }
  });
}

/**
 * Revisar: Cobranzas toma la factura antes de mostrarla. Con el bloqueo, si dos personas llegan a la
 * vez, solo una la toma; la otra pasa a la siguiente. Devuelve quién la tiene si es de otra persona.
 */
function tomarFactura(id, minutos) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas revisa la documentación.');
  return conBloqueo_(function () {
    var hoja = SpreadsheetApp.getActive().getSheetByName(HOJAS.comprobantes.nombre);
    var fila = buscarFila_(hoja, id);
    if (!fila) throw new Error('No se encontró la factura.');
    var c = leerFila_(hoja, fila);
    var a = c.atendiendo;
    if (a && a.por && a.por !== usuario.nombre && new Date(a.hasta) > new Date()) return { tomada: false, por: a.por };
    c.atendiendo = { por: usuario.nombre, hasta: new Date(Date.now() + (Number(minutos) || 15) * 60000).toISOString() };
    escribirFila_(hoja, HOJAS.comprobantes, fila, c);
    return { tomada: true, atendiendo: c.atendiendo };
  });
}

/**
 * Presentar: Cobranzas tilda facturas y quedan a su nombre en el momento. Si otra persona ya tiene
 * alguna, esa no se le da y se le dice quién la tiene. `soltar`: las que se destildan (solo las propias).
 * Las reservas NO van en la planilla: van en las propiedades del script, con su propio bloqueo (el del
 * documento). Así son rápidas y no esperan a la actualización de cada hora, que tiene el otro bloqueo
 * por varios minutos (por eso "CobroSync ocupado" no dejaba tildar).
 */
function tomarFacturas(ids, minutos, soltar) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas presenta.');
  var lock = LockService.getDocumentLock() || LockService.getUserLock();
  if (!lock.tryLock(10000)) throw new Error('No se pudo reservar en este momento. Probá de nuevo.');
  try {
    var props = PropertiesService.getScriptProperties();
    var ahora = Date.now();
    var hasta = new Date(ahora + (Number(minutos) || 20) * 60000).toISOString();
    var tomadas = {}, deOtra = {}, nuevas = {}, borrar = [];
    var todas = props.getProperties();
    (ids || []).slice(0, 300).forEach(function (id) {
      var r = leerJson_(todas[PREFIJO_RESERVA_ + id], null);
      if (r && r.por && r.por !== usuario.nombre && Date.parse(r.hasta) > ahora) { deOtra[id] = r; return; }
      tomadas[id] = { por: usuario.nombre, hasta: hasta };
      nuevas[PREFIJO_RESERVA_ + id] = JSON.stringify(tomadas[id]);
    });
    (soltar || []).slice(0, 300).forEach(function (id) {
      var r = leerJson_(todas[PREFIJO_RESERVA_ + id], null);
      if (r && r.por === usuario.nombre) borrar.push(PREFIJO_RESERVA_ + id);
    });
    // las vencidas se limpian de paso
    Object.keys(todas).forEach(function (k) {
      if (k.indexOf(PREFIJO_RESERVA_) !== 0 || nuevas[k]) return;
      var r = leerJson_(todas[k], null);
      if (!r || Date.parse(r.hasta) <= ahora) borrar.push(k);
    });
    if (Object.keys(nuevas).length) props.setProperties(nuevas);
    borrar.forEach(function (k) { props.deleteProperty(k); });
    return { tomadas: tomadas, deOtra: deOtra };
  } finally {
    lock.releaseLock();
  }
}

var PREFIJO_RESERVA_ = 'reserva:';

/** Las reservas vigentes de Presentar (de todos): van con cada consulta de cambios. */
function reservasVigentes_() {
  var todas = PropertiesService.getScriptProperties().getProperties();
  var ahora = Date.now();
  var r = {};
  Object.keys(todas).forEach(function (k) {
    if (k.indexOf(PREFIJO_RESERVA_) !== 0) return;
    var x = leerJson_(todas[k], null);
    if (x && Date.parse(x.hasta) > ahora) r[k.slice(PREFIJO_RESERVA_.length)] = x;
  });
  return r;
}

/**
 * El nombre que tendría que tener un PDF según los datos del legajo: el número de la factura y su
 * siniestro (con el formato "21-20834 104-4-137055 OR"). Si el nombre ya los tiene, no cambia.
 * `conNumero` en falso: el archivo lo comparten varias facturas del siniestro (no se le cambia el número).
 */
function nombreSegunLegajo_(nombre, c, conNumero) {
  var ext = (String(nombre).match(/\.[a-z0-9]+$/i) || [''])[0];
  var base = String(nombre).slice(0, String(nombre).length - ext.length).trim();
  var numero = Number(c.puntoVenta) + '-' + Number(c.numero);
  if (conNumero && !nombreTieneFactura_(base, c.puntoVenta, c.numero)) {
    var m = base.match(/^0*\d{1,5}\s*[-._\s]\s*0*\d{1,8}(?!\d)/);
    base = m ? numero + base.slice(m[0].length) : numero + ' ' + base;
  }
  var sin = limpiarSiniestro_(c.siniestro || '');
  var digitos = sin.replace(/\D/g, '');
  if (digitos && base.replace(/\D/g, '').indexOf(digitos) < 0) {
    if (/ siniestro .*$/i.test(base)) {
      base = base.replace(/ siniestro .*$/i, ' siniestro ' + sin);
    } else {
      // "21-20834 104-4-13705 OR": lo que está entre el número y la marca del final es el siniestro
      var partes = base.match(/^(\S+)\s+(.+?)\s+((?:F\.?\s?C\.?\s+)?(?:O\.?\s?R\.?|F\.?\s?C\.?|N\.?\s?C\.?))$/i);
      if (partes && nombreTieneFactura_(partes[1], c.puntoVenta, c.numero)) base = partes[1] + ' ' + sin + ' ' + partes[3];
      else base = base + ' siniestro ' + sin;
    }
  }
  return base.replace(/\s{2,}/g, ' ') + ext;
}

/**
 * Administradora: los PDF que ya estaban subidos, con el número y el siniestro del legajo (por ejemplo,
 * los que se corrigieron antes de que CobroSync cambiara el nombre solo). Por tandas de 4 minutos:
 * `desde` es por dónde seguir. Con `aplicar` en falso, solo cuenta y muestra ejemplos.
 */
function nombresDePdfSegunLegajo(desde, aplicar) {
  var u = usuarioActual_();
  if (!u.administradora) throw new Error('Esto lo hace solo la administradora.');
  var inicio = Date.now();
  var porUrl = {};
  leerHoja_(HOJAS.comprobantes).forEach(function (c) {
    if (c.estado === 'anulada') return;
    (c.documentos || []).forEach(function (d) {
      [d.url].concat((d.adjuntos || []).map(function (a) { return a.url; })).forEach(function (url) {
        if (!url || !/[-\w]{25,}/.test(url)) return;
        (porUrl[url] = porUrl[url] || []).push(c);
      });
    });
  });
  var urls = Object.keys(porUrl).sort();
  var i = Number(desde) || 0;
  var cambios = [];
  for (; i < urls.length && Date.now() - inicio < 240000; i++) {
    var url = urls[i];
    var facturas = porUrl[url].filter(function (c, k, l) { return l.map(function (x) { return x.id; }).indexOf(c.id) === k; });
    var c = facturas[0];
    // Compartido por varias facturas del siniestro: el número no se toca; el siniestro, si es el mismo en todas
    var compartido = facturas.length > 1;
    if (compartido && facturas.some(function (x) { return limpiarSiniestro_(x.siniestro || '') !== limpiarSiniestro_(c.siniestro || ''); })) continue;
    try {
      var archivo = DriveApp.getFileById(url.match(/[-\w]{25,}/)[0]);
      var viejo = archivo.getName();
      var nuevo = nombreSegunLegajo_(viejo, c, !compartido);
      if (nuevo === viejo) continue;
      if (aplicar) archivo.setName(nuevo);
      cambios.push({ url: url, antes: viejo, despues: nuevo, ids: facturas.map(function (x) { return x.id; }) });
    } catch (err) {
      console.warn('No se pudo revisar ' + url + ': ' + err);
    }
  }
  // Y el nombre que muestra CobroSync en cada documento
  if (aplicar && cambios.length) {
    var nombres = {};
    var ids = {};
    cambios.forEach(function (x) { nombres[x.url] = x.despues; x.ids.forEach(function (id) { ids[id] = true; }); });
    conBloqueo_(function () {
      var hoja = SpreadsheetApp.getActive().getSheetByName(HOJAS.comprobantes.nombre);
      Object.keys(ids).forEach(function (id) {
        var fila = buscarFila_(hoja, id);
        if (!fila) return;
        var c = leerFila_(hoja, fila);
        c.documentos = (c.documentos || []).map(function (d) {
          if (d.url && nombres[d.url]) d.archivo = nombres[d.url];
          if (d.adjuntos) d.adjuntos = d.adjuntos.map(function (a) { if (a.url && nombres[a.url]) a.archivo = nombres[a.url]; return a; });
          return d;
        });
        escribirFila_(hoja, HOJAS.comprobantes, fila, c);
      });
    });
  }
  return {
    siguiente: i, total: urls.length, cambios: cambios.length,
    ejemplos: cambios.slice(0, 15).map(function (x) { return { antes: x.antes, despues: x.despues }; }),
  };
}

/** La pestaña EnEspera se crea sola si una planilla de una versión anterior no la tiene. */
function hojaEspera_() {
  var libro = SpreadsheetApp.getActive();
  var hoja = libro.getSheetByName(HOJAS.espera.nombre);
  if (!hoja) {
    hoja = libro.insertSheet(HOJAS.espera.nombre);
    hoja.getRange(1, 1, hoja.getMaxRows(), HOJAS.espera.columnas.length).setNumberFormat('@');
    hoja.getRange(1, 1, 1, HOJAS.espera.columnas.length).setValues([HOJAS.espera.columnas]).setFontWeight('bold');
    hoja.setFrozenRows(1);
  }
  return hoja;
}

function leerEspera_() {
  var hoja = hojaEspera_();
  if (hoja.getLastRow() < 2) return [];
  return hoja.getRange(2, 1, hoja.getLastRow() - 1, HOJAS.espera.columnas.length).getValues()
    .filter(function (f) { return String(f[0]) !== ''; })
    .map(function (f) { return filaAObjeto_(HOJAS.espera, f); });
}

// ── Avisos por mail ─────────────────────────────────────────────────────────

/**
 * Todos los días a las 8 (sin mails): marca en cada factura cuándo pasó el plazo de la sucursal y
 * cuándo pasó a crítica. Con eso, la sucursal y Gerencia lo ven en sus notificaciones de CobroSync.
 * Los mails salen solo los viernes (resumenSemanal), con lo que quedó pendiente.
 */
function avisosDiarios() {
  presentanSucursal_ = null; // se lee de nuevo en cada llamada
  var hoy = hoy_();
  var p = plazos_();
  var sinFce = companiasSinFce_();
  var sucursales = indexar_(leerHoja_(HOJAS.sucursales), 'nombre');
  conBloqueo_(function () {
    var hoja = hoja_(HOJAS.comprobantes);
    leerHoja_(HOJAS.comprobantes).forEach(function (c, i) {
      if (!esperaALaSucursal_(c) || compromisoVigente_(c, hoy)) return;
      var eventos = c.eventos || [];
      var yaAvisado = function (marca) { return eventos.some(function (e) { return e.area === 'sistema' && e.texto.indexOf(marca) >= 0; }); };
      var dias = diasEntre_(c.fecha, hoy);
      var plazo = plazoDe_(c, p, sinFce);
      var critica = criticaDe_(c, p, sinFce);
      var cambio = false;
      if (dias > plazo && !yaAvisado('se avisó a') && !yaAvisado('resumen del lunes') && !yaAvisado('resumen del viernes')) {
        var suc = sucursales[c.sucursal] || buscarSucursal_(sucursales, c.sucursal);
        eventos.push({ fecha: hoy, autor: 'CobroSync', area: 'sistema', tipo: 'aviso', texto: 'Pasaron ' + plazo + ' días ' + (laPresentaLaSucursal_(c.aseguradoraId) ? 'sin presentar' : 'sin legajo completo') + (esMipyme_(c, p, sinFce) ? ' (factura MiPyME)' : '') + ': se incluye en el resumen del viernes para ' + ((suc && suc.gerente) || 'el gerente de la sucursal') });
        cambio = true;
      }
      if (dias > critica && !yaAvisado('gerencia general')) {
        eventos.push({ fecha: hoy, autor: 'CobroSync', area: 'sistema', tipo: 'aviso', texto: 'Más de ' + critica + ' días ' + (laPresentaLaSucursal_(c.aseguradoraId) ? 'sin presentar' : 'sin legajo completo') + ': se avisó a la gerencia general' });
        cambio = true;
      }
      if (cambio) {
        c.eventos = eventos;
        escribirFila_(hoja, HOJAS.comprobantes, i + 2, c);
      }
    });
  });
}

/** La sucursal avisó para cuándo lo sube y esa fecha todavía no pasó: no se la reclama. */
function compromisoVigente_(c, hoy) {
  return !!(c.compromiso && c.compromiso.fecha && String(c.compromiso.fecha) >= hoy);
}

/**
 * Cada viernes desde la hora de Ajustes (17 si no se cambió): el resumen de la semana para el gerente de cada sucursal y, para Gerencia
 * General, un solo mail con lo que quedó pendiente y necesita su intervención. Durante la semana,
 * Gerencia lo ve en las notificaciones de CobroSync. Lo dispara la lectura de cada hora.
 */
function resumenSemanalSiCorresponde_() {
  var ahora = new Date();
  var dia = Utilities.formatDate(ahora, 'America/Argentina/Buenos_Aires', 'u'); // 5 = viernes
  var hora = Number(Utilities.formatDate(ahora, 'America/Argentina/Buenos_Aires', 'H'));
  if (dia !== '5' || hora < (Number(config_('avisosHora')) || 17)) return;
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('resumenEnviado') === hoy_()) return;
  props.setProperty('resumenEnviado', hoy_());
  enviarResumenSemanal_();
}

/** El disparador viejo de los lunes llama acá: solo manda si es viernes (y una vez). */
function resumenSemanal() {
  resumenSemanalSiCorresponde_();
}

function enviarResumenSemanal_() {
  presentanSucursal_ = null; // se lee de nuevo en cada llamada
  if (config_('avisosPorMail') !== 'SI') return;
  var hoy = hoy_();
  var comprobantes = leerHoja_(HOJAS.comprobantes);
  pendientesParaGerencia_(comprobantes, hoy);
  var pesos = function (n) { return '$ ' + n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var p = plazos_();
  var sinFce = companiasSinFce_();
  leerHoja_(HOJAS.sucursales).forEach(function (s) {
    if (!s.correoGerente) return;
    // Solo lo que pasó el plazo (sin las que tienen una fecha comprometida que todavía no llegó)
    var atrasadas = comprobantes
      .filter(function (c) { return mismaSucursal_(c.sucursal, s.nombre) && esperaALaSucursal_(c) && !compromisoVigente_(c, hoy) && diasEntre_(c.fecha, hoy) > plazoDe_(c, p, sinFce); })
      .sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
    // Pedidos de Cobranzas sin responder (errores de factura, refacturar) y notas de crédito sin avisar
    var pedidos = [];
    comprobantes.forEach(function (c) {
      if (!mismaSucursal_(c.sucursal, s.nombre)) return;
      var numero = c.tipo + ' E ' + c.puntoVenta + '-' + c.numero;
      (c.pedidos || []).forEach(function (x) { if (!x.cerrado && !x.respuesta) pedidos.push(numero + ' · ' + x.detalle + ' (desde el ' + String(x.fecha).split('-').reverse().join('/') + ')'); });
      if (c.tipo === 'NC' && c.ncInformada === false) pedidos.push(numero + ' · nota de crédito sin avisar: falta confirmar el motivo');
    });
    if (!atrasadas.length && !pedidos.length) return; // si no hay nada pendiente, no sale ningún mail
    var partes = [];
    if (atrasadas.length) {
      var criticas = atrasadas.filter(function (c) { return diasEntre_(c.fecha, hoy) > criticaDe_(c, p, sinFce); }).length;
      var importe = atrasadas.reduce(function (t, c) { return t + Number(c.total || 0); }, 0);
      var lineas = atrasadas.slice(0, 40).map(function (c) {
        return c.tipo + ' E ' + c.puntoVenta + '-' + c.numero + ' · ' + diasEntre_(c.fecha, hoy) + ' días' +
          (esMipyme_(c, p, sinFce) ? ' · MiPyME' : '') + (c.siniestro ? ' · siniestro ' + c.siniestro : '');
      });
      if (atrasadas.length > 40) lineas.push('y ' + (atrasadas.length - 40) + ' más (están todas en CobroSync)');
      partes.push('Estas facturas pasaron el plazo para la documentación (' + p.comun + ' días; ' + p.mipyme + ' si es MiPyME)' + (criticas ? '. ' + criticas + ' ya son críticas' : '') +
        '. Importe retenido: ' + pesos(importe) + '. Se solicita revisar con el equipo que se suban esta semana:\n\n- ' + lineas.join('\n- '));
    }
    if (pedidos.length) partes.push('Pedidos de Cobranzas sin responder:\n\n- ' + pedidos.slice(0, 40).join('\n- '));
    var asunto = atrasadas.length
      ? 'CobroSync · Resumen semanal de ' + s.nombre + ': ' + atrasadas.length + (atrasadas.length === 1 ? ' factura' : ' facturas') + ' sin documentación'
      : 'CobroSync · Resumen semanal de ' + s.nombre + ': ' + pedidos.length + (pedidos.length === 1 ? ' pedido' : ' pedidos') + ' de Cobranzas';
    enviar_(s.correoGerente, asunto, partes.join('\n\n'));
  });
}

/** Lo que sigue sin resolver al viernes: compañías que no responden 3 reclamos y documentación crítica. */
function pendientesParaGerencia_(comprobantes, hoy) {
  var gerencia = String(config_('correosGerencia')).split(',').map(function (x) { return x.trim(); }).filter(String);
  if (!gerencia.length) return;
  var companias = indexar_(leerHoja_(HOJAS.aseguradoras), 'id');
  var p = plazos_();
  var sinFce = companiasSinFce_();
  var criticas = {};
  var sinRespuesta = {};
  var sumar = function (mapa, clave, c) {
    var g = mapa[clave] = mapa[clave] || { cantidad: 0, importe: 0 };
    g.cantidad++;
    g.importe += Number(c.total || 0);
  };
  comprobantes.forEach(function (c) {
    if (esperaALaSucursal_(c) && diasEntre_(c.fecha, hoy) > criticaDe_(c, p, sinFce)) sumar(criticas, c.sucursal, c);
    var vencida = c.tipo === 'FC' && c.estado === 'presentada' && c.vencimiento && String(c.vencimiento) < hoy;
    // 3 reclamos y pasó la espera del último sin respuesta
    var fechas = (c.reclamos || []).map(function (r) { return String(r.fecha || ''); }).filter(String).sort();
    var esperaCumplida = !fechas.length || diasEntre_(fechas[fechas.length - 1], hoy) >= p.respuestaReclamo;
    // Solo cuentan los reclamos sin respuesta después de la última respuesta de la compañía
    var lista = c.reclamos || [];
    var desde = 0;
    for (var k = 0; k < lista.length; k++) if (lista[k] && lista[k].respuesta) desde = k + 1;
    if (vencida && !c.reenviar && !c.pausa && lista.length - desde >= RECLAMOS_SIN_RESPUESTA && esperaCumplida) sumar(sinRespuesta, (companias[c.aseguradoraId] || {}).nombre || c.aseguradoraId, c);
  });
  var pesos = function (n) { return '$ ' + n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var facturas = function (n) { return n + (n === 1 ? ' factura' : ' facturas'); };
  var lista = function (mapa) {
    return Object.keys(mapa).sort(function (a, b) { return mapa[b].importe - mapa[a].importe; })
      .map(function (n) { return '- ' + n + ': ' + facturas(mapa[n].cantidad) + ' (' + pesos(mapa[n].importe) + ')'; }).join('\n');
  };
  var partes = [];
  if (Object.keys(sinRespuesta).length) {
    partes.push('Cobranzas solicita su apoyo: las siguientes compañías no respondieron 3 reclamos de facturas vencidas.\n' + lista(sinRespuesta));
  }
  if (Object.keys(criticas).length) {
    partes.push('Facturas críticas: llevan más de ' + p.criticaComun + ' días sin documentación (' + p.criticaMipyme + ' si es MiPyME). Se solicita su intervención para que cada sucursal complete la documentación esta semana.\n' + lista(criticas));
  }
  if (!partes.length) return;
  gerencia.forEach(function (correo) {
    enviar_(correo, 'CobroSync · Pendientes de la semana que requieren su apoyo', 'Pendientes sin resolver al ' + hoy.split('-').reverse().join('/') + ':\n\n' + partes.join('\n\n'));
  });
}

// ── Plazos (común y MiPyME) y Ajustes ────────────────────────────────────────

function plazos_() {
  var n = function (clave, porDefecto) { var v = Number(String(config_(clave)).replace(/[^0-9]/g, '')); return v > 0 ? v : porDefecto; };
  return {
    comun: n('plazoDocumentacion', 10),
    mipyme: n('plazoDocumentacionMipyme', 5),
    criticaComun: n('diasCritica', 21),
    criticaMipyme: n('diasCriticaMipyme', 12),
    montoMinimoMipyme: n('montoMinimoMipyme', 5549862),
    puntosVentaMipyme: String(config_('puntosVentaMipyme') || '').split(/[^0-9]+/).filter(String).map(Number),
    respuestaReclamo: n('diasRespuestaReclamo', 7),
  };
}


/** Compañías marcadas con recibeFce = NO (las demás son grandes empresas y reciben FCE). */
function companiasSinFce_() {
  var o = {};
  leerHoja_(HOJAS.aseguradoras).forEach(function (a) { if (/^(no|false)$/i.test(String(a.recibeFce || ''))) o[a.id] = true; });
  return o;
}

/** Igual que en la aplicación (src/domain/plazos.ts): la regla del régimen de factura de crédito MiPyME. */
function esMipyme_(c, p, sinFce) {
  if (c.tipo !== 'FC') return false;
  if (p.puntosVentaMipyme.indexOf(Number(c.puntoVenta)) >= 0) return true;
  return !sinFce[c.aseguradoraId] && Number(c.total || 0) >= p.montoMinimoMipyme;
}
function plazoDe_(c, p, sinFce) { return esMipyme_(c, p, sinFce) ? p.mipyme : p.comun; }
function criticaDe_(c, p, sinFce) { return esMipyme_(c, p, sinFce) ? p.criticaMipyme : p.criticaComun; }

/**
 * Los PDF de una factura, sin repetir: si la factura y la orden vienen en el mismo archivo (FC OR),
 * va una sola vez, con el nombre que tiene en el Drive.
 */
function archivosDeComprobante_(c, tipos) {
  var vistos = {};
  var blobs = [];
  var faltan = 0;
  (c.documentos || []).forEach(function (d) {
    if (!d || d.estado === 'faltante') return;
    if (tipos && tipos.indexOf(d.tipo) < 0) return;
    var enlaces = (d.adjuntos && d.adjuntos.length) ? d.adjuntos : (d.url ? [{ url: d.url, archivo: d.archivo }] : []);
    if (!enlaces.length) { faltan++; return; }
    enlaces.forEach(function (a) {
      var m = String(a.url || '').match(/[-\w]{25,}/);
      if (!m) { faltan++; return; }
      var clave = String(a.archivo || '').trim().toLowerCase();
      if (vistos[m[0]] || (clave && vistos['n:' + clave])) return;
      vistos[m[0]] = true;
      if (clave) vistos['n:' + clave] = true;
      try {
        var archivo = DriveApp.getFileById(m[0]);
        var b = archivo.getBlob();
        var nombre = archivo.getName() || (c.puntoVenta + '-' + c.numero + '.pdf');
        b.setName(/\.pdf$/i.test(nombre) ? nombre : nombre + '.pdf');
        blobs.push(b);
      } catch (e) { faltan++; }
    });
  });
  return { blobs: blobs, faltan: faltan };
}

/**
 * Presentar: los PDF de las facturas elegidas. Si es uno solo, el PDF; si son varios, un .zip.
 * Cada archivo va una sola vez (FC OR no se repite). Solo Cobranzas.
 */
/**
 * Presentar → descargar: primero la lista de PDF (sin el contenido, rápido) y después se baja cada uno
 * por separado (bajarDocumento). Así la pantalla no se traba con muchas facturas.
 */
function listarDocumentosParaBajar(ids) {
  if (usuarioActual_().rol !== 'auditoria') throw new Error('Solo Cobranzas puede descargar los documentos.');
  var hoja = hoja_(HOJAS.comprobantes);
  var archivos = [];
  var faltan = 0;
  (ids || []).slice(0, 200).forEach(function (id) {
    var fila = buscarFila_(hoja, id);
    if (!fila) return;
    var c = leerFila_(hoja, fila);
    var vistos = {};
    (c.documentos || []).forEach(function (d) {
      if (!d || d.estado === 'faltante') return;
      var enlaces = (d.adjuntos && d.adjuntos.length) ? d.adjuntos : (d.url ? [{ url: d.url, archivo: d.archivo }] : []);
      if (!enlaces.length) { faltan++; return; }
      enlaces.forEach(function (a) {
        var m = String(a.url || '').match(/[-\w]{25,}/);
        if (!m) { faltan++; return; }
        // el mismo archivo subido dos veces (mismo nombre) va una sola vez
        var clave = String(a.archivo || '').trim().toLowerCase();
        if (vistos[m[0]] || (clave && vistos['n:' + clave])) return;
        vistos[m[0]] = true;
        if (clave) vistos['n:' + clave] = true;
        // Sin abrir cada archivo en Drive (es lo lento): el nombre definitivo llega con el PDF
        var base = String(a.archivo || '').trim() || (Number(c.puntoVenta) + '-' + Number(c.numero));
        if (!/\.pdf$/i.test(base)) base += '.pdf';
        archivos.push({ id: m[0], nombre: base, comprobante: id, juntos: Number(c.puntoVenta) + '-' + Number(c.numero) + ' FC OR.pdf' });
      });
    });
  });
  if (!archivos.length) throw new Error('Las facturas elegidas no tienen documentos para descargar.');
  return { archivos: archivos, faltan: faltan };
}

/** Un PDF de la lista de arriba (solo Cobranzas). */
function bajarDocumento(id) {
  if (usuarioActual_().rol !== 'auditoria') throw new Error('Solo Cobranzas puede descargar los documentos.');
  var archivo = DriveApp.getFileById(String(id));
  return { nombre: archivo.getName(), base64: Utilities.base64Encode(archivo.getBlob().getBytes()) };
}

function descargarDocumentos(ids, nombre) {
  if (usuarioActual_().rol !== 'auditoria') throw new Error('Solo Cobranzas puede descargar los documentos.');
  var hoja = hoja_(HOJAS.comprobantes);
  var blobs = [];
  var faltan = 0;
  var nombres = {};
  (ids || []).slice(0, 200).forEach(function (id) {
    var fila = buscarFila_(hoja, id);
    if (!fila) return;
    var c = leerFila_(hoja, fila);
    var r = archivosDeComprobante_(c);
    faltan += r.faltan;
    r.blobs.forEach(function (b) {
      b.comprobante_ = { id: id, juntos: Number(c.puntoVenta) + '-' + Number(c.numero) + ' FC OR.pdf' };
      // dos archivos con el mismo nombre se pisarían en Descargas
      var n = b.getName();
      var k = 2;
      while (nombres[n]) n = b.getName().replace(/(\.pdf)?$/i, ' (' + (k++) + ').pdf');
      nombres[n] = true;
      b.setName(n);
      blobs.push(b);
    });
  });
  if (!blobs.length) throw new Error('Las facturas elegidas no tienen documentos para descargar.');
  // Cada PDF por separado (sin .zip): se presentan subiéndolos de a uno a la plataforma
  return {
    // comprobante y juntos: para unir la factura y la orden en un solo PDF (lo hace la pantalla)
    archivos: blobs.map(function (b) { return { nombre: b.getName(), base64: Utilities.base64Encode(b.getBytes()), comprobante: b.comprobante_.id, juntos: b.comprobante_.juntos }; }),
    cantidad: blobs.length,
    faltan: faltan,
  };
}

var ASUNTO_PRESENTACION_ = 'Factura {factura} · Siniestro {siniestro} · Patente {patente} · {compania}';
var TEXTO_PRESENTACION_ = 'Buenos días:\n\n{envio} la siguiente factura, con la orden de reparación o repuestos firmada por el cliente:\n\nFactura: {factura}\nSiniestro: {siniestro}\nPatente: {patente}\nImporte: {importe}\n\nQuedamos a disposición por cualquier consulta.\nSaludos,\nCobranzas Seguros';

/**
 * El mail de presentación de una factura (uno por factura), con el asunto y el texto de Ajustes.
 * Un dato vacío saca su parte del asunto y su renglón del texto (igual que src/domain/mailPresentacion.ts).
 */
function mailDePresentacion_(c, compania) {
  return armarMailCompania_(c, compania, String(config_('mailPresentacionAsunto') || '').trim() || ASUNTO_PRESENTACION_, String(config_('mailPresentacionTexto') || '').trim() || TEXTO_PRESENTACION_, true);
}

var ASUNTO_SINIESTRO_ = 'Siniestro {siniestro} no habilitado en {plataforma}';
var TEXTO_SINIESTRO_ = 'Buenos días,\n\nLes escribimos porque el siniestro {siniestro} no figura habilitado en la plataforma {plataforma}, por lo que no podemos cargar la factura que adjuntamos.\n\nPor favor, informarnos cómo proceder.\n\nSaludos,\nCobranzas Seguros';

/** El siniestro para el mail: si la compañía tiene un largo cargado, los últimos dígitos (como src/domain/canal.ts). */
function siniestroCorto_(compania, siniestro) {
  var s = String(siniestro || '').trim();
  var largo = Number(compania && compania.largoSiniestro) || 0;
  if (!largo) return s;
  var d = s.replace(/\D/g, '');
  return d.length > largo ? d.slice(-largo) : d;
}

/** El mail que avisa que el siniestro no está habilitado en la plataforma (asunto y texto de Ajustes → Correos). */
function mailDeSiniestro_(c, compania, plataforma) {
  var c2 = {}; for (var k in c) c2[k] = c[k];
  c2.siniestro = siniestroCorto_(compania, c.siniestro);
  c2._plataforma = String(plataforma || '').trim();
  // Si quedó guardado el texto de antes (sin la plataforma), va el nuevo
  var viejos = ['Siniestro {siniestro} no habilitado en la plataforma', 'Buenos días,\n\nMe comunico por la falta del siniestro {siniestro} en su plataforma. Por favor, informarnos cómo proceder.\n\nSaludos,\nCobranzas Seguros'];
  var asunto = String(config_('mailSiniestroAsunto') || '').trim();
  var texto = String(config_('mailSiniestroTexto') || '').trim();
  return armarMailCompania_(c2, compania, (asunto && asunto !== viejos[0] ? asunto : '') || ASUNTO_SINIESTRO_, (texto && texto !== viejos[1] ? texto : '') || TEXTO_SINIESTRO_, false);
}

function armarMailCompania_(c, compania, plantillaAsunto, plantillaTexto, esPresentacion) {
  var valores = {
    '{factura}': c.tipo + ' E ' + Number(c.puntoVenta) + '-' + Number(c.numero),
    '{siniestro}': c.siniestro || '',
    '{patente}': c.patente || '',
    '{importe}': pesosInforme_(Number(c.total) || 0),
    '{compania}': compania ? (compania.razonSocial || compania.nombre || '') : '',
    '{envio}': c.reenviar ? 'Se reenvía la documentación de' : 'Se envía para su liquidación',
    '{plataforma}': c._plataforma || '',
  };
  var claves = Object.keys(valores);
  var vacio = function (t) { return claves.some(function (k) { return !valores[k] && t.indexOf(k) >= 0; }); };
  var poner = function (t) { return claves.reduce(function (r, k) { return r.split(k).join(valores[k]); }, t); };
  var asunto = plantillaAsunto.split(' · ').filter(function (x) { return !vacio(x); }).map(poner).join(' · ');
  var texto = plantillaTexto.split('\n').filter(function (x) { return !vacio(x); }).map(poner).join('\n');
  return { asunto: (esPresentacion && c.reenviar ? 'Reenvío de documentación · ' : '') + asunto, texto: texto };
}

/**
 * El siniestro no está habilitado en la plataforma de la compañía (por ejemplo, Zurich en Grant): un mail
 * por factura a quien lo habilita (Compañías → "Si el siniestro no está habilitado, avisar a"), y la
 * factura queda en pausa hasta que lo habiliten. Al reanudarla vuelve a Presentar.
 */
/**
 * Reclamo de pago por mail: un solo mail con la tabla de las facturas vencidas (lo arma la pantalla,
 * con el texto de Correos) a los contactos de reclamos, y el reclamo queda registrado en cada factura.
 */
/** Para revisar el Excel del reclamo antes de mandarlo: el mismo archivo que va adjunto. */
function verExcelReclamo(excel) {
  if (usuarioActual_().rol !== 'auditoria') throw new Error('Solo Cobranzas reclama.');
  if (!excel || !excel.filas || !excel.filas.length) throw new Error('No hay facturas elegidas.');
  var blob = xlsx_([{ nombre: 'Facturas', filas: excel.filas.slice(0, 501), enteros: [9] }], String(excel.nombre || 'Reclamo').replace(/[\\\/:*?"<>|]/g, ' ').slice(0, 80) + '.xlsx');
  return { nombre: blob.getName(), b64: Utilities.base64Encode(blob.getBytes()) };
}

function enviarReclamo(ids, mail, extra) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas reclama.');
  mail = mail || {};
  var limpiar = function (t) { return String(t || '').split(/[\s,;]+/).filter(function (m) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m); }); };
  var para = limpiar(mail.para), cc = limpiar(mail.cc);
  if (!para.length) throw new Error('Falta a quién mandarlo.');
  if (!String(mail.asunto || '').trim() || !String(mail.html || '').trim()) throw new Error('Falta el asunto o el texto.');
  ids = (ids || []).slice(0, 200);
  if (!ids.length) throw new Error('No hay facturas elegidas.');
  extra = extra || {};
  // El Excel para que la compañía comente cada factura (lo arma la pantalla) y el PDF de cada factura con su orden
  var adjuntos = [];
  if (extra.excel && extra.excel.filas && extra.excel.filas.length) {
    var nombreExcel = String(extra.excel.nombre || 'Reclamo').replace(/[\\\/:*?"<>|]/g, ' ').slice(0, 80) + '.xlsx';
    adjuntos.push(xlsx_([{ nombre: 'Facturas', filas: extra.excel.filas.slice(0, 501), enteros: [9] }], nombreExcel));
  }
  (extra.adjuntos || []).slice(0, 100).forEach(function (x) {
    adjuntos.push(Utilities.newBlob(Utilities.base64Decode(String(x.base64 || '')), 'application/pdf', String(x.nombre || 'factura.pdf')));
  });
  var peso = adjuntos.reduce(function (t, b) { return t + b.getBytes().length; }, 0);
  if (peso > 22 * 1024 * 1024) throw new Error('Los adjuntos pasan lo que acepta un mail.');
  var registrar = extra.registrar !== false;
  return conBloqueo_(function () {
    var hoja = hoja_(HOJAS.comprobantes);
    var filas = ids.map(function (id) { var f = buscarFila_(hoja, id); if (!f) throw new Error('No se encontró una de las facturas.'); return f; });
    var envio = { to: para.join(','), subject: String(mail.asunto).trim(), body: String(mail.texto || ''), htmlBody: String(mail.html), name: 'Cobranzas Seguros' };
    if (cc.length) envio.cc = cc.join(',');
    if (adjuntos.length) envio.attachments = adjuntos;
    MailApp.sendEmail(envio);
    // Los mails que siguen (solo con más PDF) no vuelven a registrar el reclamo
    if (!registrar) return { para: para.join(', '), comprobantes: [] };
    var hoy = hoy_();
    var actualizadas = filas.map(function (f) {
      var c = leerFila_(hoja, f);
      c.reclamos = (c.reclamos || []).concat([{ fecha: hoy, medio: 'mail', autor: usuario.nombre, nota: 'Enviado desde CobroSync' }]);
      (c.eventos = c.eventos || []).push({ fecha: hoy, autor: usuario.nombre, area: usuario.rol, tipo: 'reclamo', texto: 'Reclamo ' + c.reclamos.length + ' por mail, desde CobroSync (a ' + para.join(', ') + (cc.length ? '; copia a ' + cc.join(', ') : '') + ')' });
      escribirFila_(hoja, HOJAS.comprobantes, f, c);
      return c;
    });
    return { para: para.join(', '), comprobantes: actualizadas };
  });
}

function avisarSiniestroNoHabilitado(ids, plataforma, imagenes, textos) {
  plataforma = String(plataforma || '').trim();
  if (!plataforma) throw new Error('Falta el nombre de la plataforma.');
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas presenta.');
  var cias = indexar_(leerHoja_(HOJAS.aseguradoras), 'id');
  var hoja = hoja_(HOJAS.comprobantes);
  var resultados = [];
  var actualizadas = [];
  (ids || []).slice(0, 50).forEach(function (id) {
    var fila = buscarFila_(hoja, id);
    if (!fila) { resultados.push({ id: id, ok: false, error: 'No se encontró la factura.' }); return; }
    var c = leerFila_(hoja, fila);
    var compania = cias[c.aseguradoraId];
    var otras = String((compania && compania.otrasPlataformas) || '').split(/\s*,\s*/);
    var destino = c.presentarEn && otras.indexOf(c.presentarEn) >= 0 && cias[c.presentarEn] ? cias[c.presentarEn] : compania;
    var para = String((destino && destino.mailSiniestros) || '').split(/[\s,;]+/).filter(function (m) { return /@/.test(m); }).join(',');
    if (!para) { resultados.push({ id: id, ok: false, error: 'Falta a quién avisar (Compañías → si el siniestro no está habilitado).' }); return; }
    if (!c.siniestro) { resultados.push({ id: id, ok: false, error: 'La factura no tiene siniestro.' }); return; }
    // Va con la factura adjunta (solo la factura, sin la orden)
    var pdf = archivosDeComprobante_(c, ['factura']);
    if (!pdf.blobs.length) { resultados.push({ id: id, ok: false, error: 'No tiene el PDF de la factura para adjuntar.' }); return; }
    // Las imágenes que se sumaron (por ejemplo, la captura del error en la plataforma)
    var extra = ((imagenes && imagenes[id]) || []).slice(0, 5).map(function (x) {
      return Utilities.newBlob(Utilities.base64Decode(String(x.base64 || '')), String(x.tipo || 'image/png'), String(x.nombre || 'captura.png'));
    });
    var adjuntos = pdf.blobs.concat(extra);
    var peso = adjuntos.reduce(function (t, b) { return t + b.getBytes().length; }, 0);
    if (peso > 20 * 1024 * 1024) { resultados.push({ id: id, ok: false, error: 'Los adjuntos pesan más de 20 MB.' }); return; }
    var m = conTextoEditado_(mailDeSiniestro_(c, compania, plataforma), textos, id);
    try {
      MailApp.sendEmail({ to: para, subject: m.asunto, body: m.texto, attachments: adjuntos, name: 'Cobranzas Seguros' });
    } catch (e) {
      resultados.push({ id: id, ok: false, error: 'No salió el mail: ' + e.message });
      return;
    }
    conBloqueo_(function () {
      var f = buscarFila_(hoja, id);
      var actual = leerFila_(hoja, f);
      var hoy = hoy_();
      var aviso = 'Se pidió por mail a ' + para.split(',').join(', ') + ' que lo habiliten en ' + plataforma + ' (con la factura adjunta' + (extra.length ? ' y ' + (extra.length === 1 ? 'una imagen' : extra.length + ' imágenes') : '') + ').';
      actual.pausa = { motivo: 'Siniestro inhabilitado', comentario: aviso, fecha: hoy, autor: usuario.nombre };
      (actual.eventos = actual.eventos || []).push({ fecha: hoy, autor: usuario.nombre, area: usuario.rol, tipo: 'mensaje', interno: true, texto: 'En pausa: siniestro ' + siniestroCorto_(compania, c.siniestro) + ' no habilitado en ' + plataforma + '. ' + aviso });
      escribirFila_(hoja, HOJAS.comprobantes, f, actual);
      actualizadas.push(actual);
    });
    resultados.push({ id: id, ok: true, para: para });
  });
  return { resultados: resultados, comprobantes: actualizadas };
}

/**
 * Presentar por mail: un mail por factura desde la cuenta de CobroSync, a los mails de presentación de
 * la compañía (o de la otra plataforma elegida), con sus PDF adjuntos. La que sale queda presentada
 * con esa fecha. Devuelve cómo le fue a cada una y las facturas como quedaron.
 */
/** El mail de una factura con lo que se editó a mano antes de enviarlo (si se editó). */
function conTextoEditado_(m, textos, id) {
  var t = textos && textos[id];
  if (!t) return m;
  var asunto = String(t.asunto || '').trim(), texto = String(t.texto || '').trim();
  return { asunto: asunto || m.asunto, texto: texto || m.texto };
}

function presentarPorMail(ids, fecha, dosPasos, achicados, textos) {
  var usuario = usuarioActual_();
  if (usuario.rol !== 'auditoria') throw new Error('Solo Cobranzas presenta.');
  fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) ? String(fecha) : hoy_();
  var cias = indexar_(leerHoja_(HOJAS.aseguradoras), 'id');
  var hoja = hoja_(HOJAS.comprobantes);
  var resultados = [];
  var actualizadas = [];
  (ids || []).slice(0, 50).forEach(function (id) {
    var fila = buscarFila_(hoja, id);
    if (!fila) { resultados.push({ id: id, ok: false, error: 'No se encontró la factura.' }); return; }
    var c = leerFila_(hoja, fila);
    var compania = cias[c.aseguradoraId];
    var otras = String((compania && compania.otrasPlataformas) || '').split(/\s*,\s*/);
    var destino = c.presentarEn && otras.indexOf(c.presentarEn) >= 0 && cias[c.presentarEn] ? cias[c.presentarEn] : compania;
    var para = String((destino && destino.email) || '').split(/[\s,;]+/).filter(function (m) { return /@/.test(m); }).join(',');
    if (!para) { resultados.push({ id: id, ok: false, error: 'La compañía no tiene mails para presentar (Compañías).' }); return; }
    // Los PDF ya achicados en el navegador (cuando los de Drive pasan los 20 MB); los de Drive quedan como están
    var propios = achicados && achicados[id];
    var r = propios && propios.length
      ? { blobs: propios.map(function (x) { return Utilities.newBlob(Utilities.base64Decode(x.base64), 'application/pdf', String(x.nombre || 'documento.pdf')); }) }
      : archivosDeComprobante_(c);
    if (!r.blobs.length) { resultados.push({ id: id, ok: false, error: 'No tiene PDF para adjuntar.' }); return; }
    var peso = r.blobs.reduce(function (t, b) { return t + b.getBytes().length; }, 0);
    if (peso > 20 * 1024 * 1024) { resultados.push({ id: id, ok: false, pesado: true, error: propios ? 'Aun achicados, los PDF pesan más de 20 MB: hay que mandarla a mano.' : 'Los PDF pesan más de 20 MB.' }); return; }
    var m = conTextoEditado_(mailDePresentacion_(c, compania), textos, id);
    try {
      MailApp.sendEmail({ to: para, subject: m.asunto, body: m.texto, attachments: r.blobs, name: 'Cobranzas Seguros' });
    } catch (e) {
      resultados.push({ id: id, ok: false, error: 'No salió el mail: ' + e.message });
      return;
    }
    conBloqueo_(function () {
      var f = buscarFila_(hoja, id);
      var actual = leerFila_(hoja, f);
      var reenvio = !!actual.reenviar;
      var hacia = ' a ' + ((compania && compania.nombre) || 'la compañía') + (destino !== compania ? ' por ' + destino.nombre : '');
      var detalle = ' por mail, desde CobroSync (a ' + para.split(',').join(', ') + ', con ' + r.blobs.length + ' PDF)';
      // Mail y plataforma: el mail es el primer paso; queda en Presentar hasta que se marque la plataforma
      if (dosPasos && !(actual.pasos && actual.pasos.plataforma)) {
        actual.pasos = { mail: fecha };
        actual.atendiendo = null;
        (actual.eventos = actual.eventos || []).push({ fecha: hoy_(), autor: usuario.nombre, area: usuario.rol, tipo: 'aviso', interno: true, texto: 'Enviada' + hacia + detalle + '. Falta subirla a la plataforma.' });
        escribirFila_(hoja, HOJAS.comprobantes, f, actual);
        actualizadas.push(actual);
        return;
      }
      actual.pasos = null;
      actual.fechaPresentacion = fecha;
      actual.vencimiento = sumarDias_(fecha, Number((compania && compania.plazoPagoDias) || 30));
      actual.estado = 'presentada';
      actual.reenviar = null;
      actual.atendiendo = null;
      (actual.eventos = actual.eventos || []).push({
        fecha: hoy_(), autor: usuario.nombre, area: usuario.rol, tipo: 'presentacion',
        texto: (reenvio ? 'Documentación reenviada' : 'Presentado') + hacia + (dosPasos ? ' por mail y plataforma (el mail' + detalle.replace(' por mail', '') + ')' : detalle),
      });
      escribirFila_(hoja, HOJAS.comprobantes, f, actual);
      actualizadas.push(actual);
    });
    resultados.push({ id: id, ok: true, para: para });
  });
  return { resultados: resultados, comprobantes: actualizadas };
}

// ── Ingresos a los bancos ────────────────────────────────────────────────────

/** La pestaña Ingresos (se crea sola la primera vez). */
function hojaIngresos_() {
  var libro = SpreadsheetApp.getActive();
  var hoja = libro.getSheetByName(HOJAS.ingresos.nombre);
  if (!hoja) {
    hoja = libro.insertSheet(HOJAS.ingresos.nombre);
    hoja.getRange(1, 1, hoja.getMaxRows(), HOJAS.ingresos.columnas.length).setNumberFormat('@');
    hoja.getRange(1, 1, 1, HOJAS.ingresos.columnas.length).setValues([HOJAS.ingresos.columnas]).setFontWeight('bold');
    hoja.setFrozenRows(1);
  }
  agregarColumnasNuevas_(hoja, HOJAS.ingresos);
  return hoja;
}

function ingresoDeFila_(o) {
  o.importe = Number(o.importe) || 0;
  o.retenciones = o.retenciones === null || o.retenciones === '' || o.retenciones === undefined ? null : Number(o.retenciones);
  o.descartado = o.descartado === true || /^(si|true)$/i.test(String(o.descartado || ''));
  // Las retenciones por impuesto (Ganancias, IIBB, SUSS, IVA, otras); el total va en "retenciones"
  var det = o.retencionesDetalle;
  if (typeof det === 'string') { try { det = det ? JSON.parse(det) : null; } catch (e) { det = null; } }
  o.retencionesDetalle = det && typeof det === 'object' && !Array.isArray(det) ? det : null;
  o.facturas = Array.isArray(o.facturas) ? o.facturas : [];
  ['aseguradoraId', 'texto', 'cuit', 'referencia', 'concepto', 'notas', 'fechaAcreditacion', 'conciliadoEl'].forEach(function (k) { if (o[k] === null || o[k] === undefined) o[k] = ''; });
  return o;
}

function exigirCobranzas_() {
  var u = usuarioActual_();
  if (u.rol !== 'auditoria') throw new Error('Los ingresos los ve solo Cobranzas.');
  return u;
}

function obtenerIngresos() {
  exigirCobranzas_();
  return leerIngresos_();
}

function leerIngresos_() {
  hojaIngresos_();
  return leerHoja_(HOJAS.ingresos).map(ingresoDeFila_);
}

/**
 * Los ingresos se guardan con su propia espera (no la general): así no quedan esperando mientras corre la
 * actualización de cada hora, que tiene ocupada la general varios minutos.
 */
function conBloqueoIngresos_(fn) {
  var lock = LockService.getDocumentLock() || LockService.getUserLock();
  if (!lock.tryLock(20000)) throw new Error('CobroSync está guardando otro cambio de ingresos. Probá de nuevo en unos segundos.');
  try { return fn(); } finally { lock.releaseLock(); }
}

/**
 * Desde qué fecha se usan los ingresos: los movimientos anteriores ya se concilian aparte (en Quiter),
 * así que no se cargan ni se muestran. Vacío = todos.
 */
function inicioIngresos_() {
  var v = String(PropertiesService.getScriptProperties().getProperty('ingresosDesde') || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
}

/** Los ingresos y desde qué fecha se usan. */
function obtenerIngresosConInicio() {
  exigirCobranzas_();
  limpiarEcheqsViejos_();
  var desde = inicioIngresos_();
  return { desde: desde, ingresos: leerIngresos_().filter(function (i) { return !desde || i.banco === 'Esperado' || String(i.fecha) >= desde; }) };
}

/**
 * Pago esperado: las retenciones llegaron antes que el pago al banco. Se cargan las facturas y las
 * retenciones ya, y cuando entra el pago (al subir el extracto, o con "Unir") se completa con el banco.
 */
function crearPagoEsperado(aseguradoraId) {
  var u = exigirCobranzas_();
  return conBloqueoIngresos_(function () {
    var hoja = hojaIngresos_();
    var o = {
      id: 'ing-' + Utilities.getUuid().slice(0, 8), clave: 'esperado|' + Utilities.getUuid().slice(0, 8), banco: 'Esperado', fecha: hoy_(), importe: 0,
      aseguradoraId: String(aseguradoraId || ''), texto: '', cuit: '', referencia: '', concepto: 'Pago esperado', facturas: [], retenciones: '', retencionesDetalle: '',
      descartado: '', cargadoPor: u.nombre || u.email, cargadoEl: hoy_(), notas: '', fechaAcreditacion: '',
    };
    hoja.appendRow(HOJAS.ingresos.columnas.map(function (k) { var v = o[k]; return k === 'facturas' ? '[]' : v === null || v === undefined ? '' : v; }));
    return ingresoDeFila_(o);
  });
}

/** Los datos del banco que pasan de un movimiento a un pago esperado (lo demás del esperado se queda). */
var CAMPOS_BANCO_ = ['clave', 'banco', 'fecha', 'importe', 'texto', 'cuit', 'referencia', 'concepto', 'fechaAcreditacion'];

function filaDeIngreso_(o) {
  return HOJAS.ingresos.columnas.map(function (k) {
    var v = o[k];
    if (k === 'facturas') return JSON.stringify(v || []);
    if (k === 'retencionesDetalle') return v ? JSON.stringify(v) : '';
    if (k === 'descartado') return v ? 'SI' : '';
    return v === null || v === undefined ? '' : v;
  });
}

/** Une un pago del banco ya cargado con un pago esperado: el esperado toma los datos del banco y el otro se borra. */
function unirConEsperado(ingresoId, esperadoId) {
  exigirCobranzas_();
  return conBloqueoIngresos_(function () {
    var hoja = hojaIngresos_();
    var fBanco = buscarFila_(hoja, ingresoId);
    var fEsp = buscarFila_(hoja, esperadoId);
    if (!fBanco || !fEsp) throw new Error('No encuentro alguno de los dos pagos.');
    var leer = function (f) { return ingresoDeFila_(filaAObjeto_(HOJAS.ingresos, hoja.getRange(f, 1, 1, HOJAS.ingresos.columnas.length).getValues()[0])); };
    var banco = leer(fBanco), esp = leer(fEsp);
    if (esp.banco !== 'Esperado') throw new Error('Ese pago no es un pago esperado.');
    if (banco.banco === 'Esperado') throw new Error('Elegí el pago que entró al banco.');
    CAMPOS_BANCO_.forEach(function (k) { esp[k] = banco[k]; });
    if (!esp.aseguradoraId) esp.aseguradoraId = banco.aseguradoraId;
    esp.facturas = esp.facturas.concat(banco.facturas.filter(function (id) { return esp.facturas.indexOf(id) < 0; }));
    if (esp.retenciones === null && banco.retenciones !== null) { esp.retenciones = banco.retenciones; esp.retencionesDetalle = banco.retencionesDetalle; }
    esp.notas = [esp.notas, banco.notas].filter(String).join(' · ');
    hoja.getRange(fEsp, 1, 1, HOJAS.ingresos.columnas.length).setValues([filaDeIngreso_(esp)]);
    hoja.deleteRow(fBanco);
    return { unido: esp, ingresos: leerIngresos_().filter(function (i) { var d = inicioIngresos_(); return !d || i.banco === 'Esperado' || String(i.fecha) >= d; }) };
  });
}

/**
 * Los eCheqs que se cargaron con la versión anterior (con la fecha de pago como fecha y sin la de recepción):
 * si todavía no se usaron (sin facturas, retenciones ni nota), se borran. Al volver a subir el Excel de
 * aceptados se cargan bien, solo los recibidos desde la fecha de inicio.
 */
function limpiarEcheqsViejos_() {
  var hoja = hojaIngresos_();
  if (hoja.getLastRow() < 2) return 0;
  var cols = HOJAS.ingresos.columnas;
  var c = function (k) { return cols.indexOf(k); };
  var datos = hoja.getRange(2, 1, hoja.getLastRow() - 1, cols.length).getValues();
  var borrar = [];
  datos.forEach(function (f, i) {
    if (String(f[c('banco')]) !== 'eCheq' || String(f[c('fechaAcreditacion')] || '')) return;
    var facturas = String(f[c('facturas')] || '');
    if ((facturas && facturas !== '[]') || String(f[c('retenciones')]) !== '' || String(f[c('notas')] || '') || String(f[c('descartado')] || '')) return;
    borrar.push(i + 2);
  });
  if (!borrar.length) return 0;
  return conBloqueoIngresos_(function () {
    // De abajo hacia arriba, para que no se corran las filas
    for (var j = borrar.length - 1; j >= 0; j--) hoja.deleteRow(borrar[j]);
    return borrar.length;
  });
}

/** Fija desde qué fecha se usan los ingresos (Cobranzas). */
function fijarInicioIngresos(fecha) {
  exigirCobranzas_();
  fecha = String(fecha || '');
  if (fecha && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('La fecha no es válida.');
  if (fecha) PropertiesService.getScriptProperties().setProperty('ingresosDesde', fecha);
  else PropertiesService.getScriptProperties().deleteProperty('ingresosDesde');
  return obtenerIngresosConInicio();
}

/** Guarda los movimientos de un extracto; los que ya estaban (misma clave) no se repiten. */
function guardarIngresos(lista) {
  var u = exigirCobranzas_();
  var desde = inicioIngresos_();
  return conBloqueoIngresos_(function () {
    var hoja = hojaIngresos_();
    var claves = {};
    if (hoja.getLastRow() >= 2) {
      var col = HOJAS.ingresos.columnas.indexOf('clave') + 1;
      hoja.getRange(2, col, hoja.getLastRow() - 1, 1).getValues().forEach(function (f) { claves[String(f[0])] = true; });
    }
    var filas = [];
    var repetidos = 0;
    var anteriores = 0;
    var unidos = 0;
    // Los pagos esperados, leídos ahora (no lo que tenía la pantalla de quien sube el extracto): el importe
    // de un esperado es lo que tiene que ingresar (facturas menos retenciones)
    var esperadosLibres = leerIngresos_().filter(function (i) { return i.banco === 'Esperado' && !i.descartado && i.aseguradoraId && Number(i.importe) > 0; });
    var nuevosDetalle = [];
    (lista || []).forEach(function (m) {
      var clave = String(m.clave || '');
      if (!m.unirA && m.aseguradoraId && m.banco !== 'eCheq' && clave && !claves[clave] && !(desde && String(m.fecha || '') < desde)) {
        var cand = esperadosLibres.filter(function (e) { return e.aseguradoraId === m.aseguradoraId && Math.abs(Number(e.importe) - Number(m.importe)) <= 100; })[0];
        if (cand) m.unirA = cand.id;
      }
      if (m.unirA) esperadosLibres = esperadosLibres.filter(function (e) { return e.id !== String(m.unirA); });
      // Entró un pago que se esperaba: el esperado toma los datos del banco (y conserva facturas y retenciones)
      if (m.unirA && clave && !claves[clave]) {
        var fEsp = buscarFila_(hoja, String(m.unirA));
        if (fEsp) {
          var esp = ingresoDeFila_(filaAObjeto_(HOJAS.ingresos, hoja.getRange(fEsp, 1, 1, HOJAS.ingresos.columnas.length).getValues()[0]));
          if (esp.banco === 'Esperado') {
            CAMPOS_BANCO_.forEach(function (k) { esp[k] = k === 'importe' ? Number(m.importe) || 0 : m[k] === undefined || m[k] === null ? '' : m[k]; });
            if (!esp.aseguradoraId) esp.aseguradoraId = m.aseguradoraId || '';
            hoja.getRange(fEsp, 1, 1, HOJAS.ingresos.columnas.length).setValues([filaDeIngreso_(esp)]);
            claves[clave] = true;
            unidos++;
            nuevosDetalle.push({ aseguradoraId: esp.aseguradoraId, importe: Number(m.importe) || 0, unido: true });
            return;
          }
        }
      }
      // Un eCheq ya cargado: se corrigen sus fechas (la de recepción y la de acreditación)
      if (clave && claves[clave] && m.banco === 'eCheq') { actualizarFechasEcheq_(hoja, clave, m); repetidos++; return; }
      if (desde && String(m.fecha || '') < desde) { anteriores++; return; }
      if (!clave || claves[clave]) { repetidos++; return; }
      claves[clave] = true;
      if (m.aprender && m.aseguradoraId && m.texto) aprenderNombreBanco_(m.aseguradoraId, m.texto);
      var o = {
        id: 'ing-' + Utilities.getUuid().slice(0, 8), clave: clave, banco: m.banco, fecha: m.fecha, importe: Number(m.importe) || 0,
        fechaAcreditacion: m.fechaAcreditacion || '',
        aseguradoraId: m.aseguradoraId || '', texto: m.texto || '', cuit: m.cuit || '', referencia: m.referencia || '', concepto: m.concepto || '',
        facturas: [], retenciones: '', retencionesDetalle: '', descartado: '', cargadoPor: u.nombre || u.email, cargadoEl: hoy_(), notas: '',
      };
      filas.push(HOJAS.ingresos.columnas.map(function (k) { var v = o[k]; return k === 'facturas' ? JSON.stringify(v) : v === null || v === undefined ? '' : v; }));
    });
    if (filas.length) hoja.getRange(hoja.getLastRow() + 1, 1, filas.length, HOJAS.ingresos.columnas.length).setValues(filas);
    filas.forEach(function (f) { nuevosDetalle.push({ aseguradoraId: String(f[HOJAS.ingresos.columnas.indexOf('aseguradoraId')] || ''), importe: Number(f[HOJAS.ingresos.columnas.indexOf('importe')]) || 0 }); });
    return { nuevos: filas.length, repetidos: repetidos, anteriores: anteriores, unidos: unidos, nuevosDetalle: nuevosDetalle, desde: desde, ingresos: leerIngresos_().filter(function (i) { return !desde || i.banco === 'Esperado' || String(i.fecha) >= desde; }) };
  });
}

/** Corrige la fecha y la fecha de acreditación de un eCheq ya cargado (se cargaban con la de pago). */
function actualizarFechasEcheq_(hoja, clave, m) {
  var cols = HOJAS.ingresos.columnas;
  var cClave = cols.indexOf('clave'), cFecha = cols.indexOf('fecha'), cAcred = cols.indexOf('fechaAcreditacion');
  var datos = hoja.getRange(2, 1, Math.max(0, hoja.getLastRow() - 1), cols.length).getValues();
  for (var i = 0; i < datos.length; i++) {
    if (String(datos[i][cClave]) !== clave) continue;
    if (m.fecha && String(datos[i][cFecha]) !== m.fecha) hoja.getRange(i + 2, cFecha + 1).setValue(m.fecha);
    if (m.fechaAcreditacion && String(datos[i][cAcred]) !== m.fechaAcreditacion) hoja.getRange(i + 2, cAcred + 1).setValue(m.fechaAcreditacion);
    return;
  }
}

/**
 * Cambia un ingreso: la compañía (y aprende cómo figura en el banco), las facturas que paga,
 * las retenciones, una nota o lo descarta (no es de una compañía).
 */
function cambiarIngreso(id, cambios) {
  exigirCobranzas_();
  return conBloqueoIngresos_(function () {
    var hoja = hojaIngresos_();
    var fila = buscarFila_(hoja, id);
    if (!fila) throw new Error('No encuentro ese ingreso.');
    var o = ingresoDeFila_(filaAObjeto_(HOJAS.ingresos, hoja.getRange(fila, 1, 1, HOJAS.ingresos.columnas.length).getValues()[0]));
    var c = cambios || {};
    if ('aseguradoraId' in c) {
      o.aseguradoraId = String(c.aseguradoraId || '');
      if (o.aseguradoraId && c.aprender && o.texto) aprenderNombreBanco_(o.aseguradoraId, o.texto);
    }
    if ('facturas' in c) o.facturas = (c.facturas || []).map(String);
    if ('retenciones' in c) o.retenciones = c.retenciones === null || c.retenciones === undefined || c.retenciones === '' ? null : Number(c.retenciones);
    if ('retencionesDetalle' in c) o.retencionesDetalle = c.retencionesDetalle && typeof c.retencionesDetalle === 'object' ? c.retencionesDetalle : null;
    if ('notas' in c) o.notas = String(c.notas || '');
    if ('conciliadoEl' in c) o.conciliadoEl = c.conciliadoEl ? String(c.conciliadoEl) : '';
    // Pago esperado: su importe es lo que tiene que ingresar (lo calcula la pantalla con las facturas y las retenciones)
    if ('importe' in c && o.banco === 'Esperado') o.importe = Math.round((Number(c.importe) || 0) * 100) / 100;
    if ('descartado' in c) o.descartado = !!c.descartado;
    var valores = HOJAS.ingresos.columnas.map(function (k) {
      var v = o[k];
      if (k === 'facturas') return JSON.stringify(v || []);
      if (k === 'retencionesDetalle') return v ? JSON.stringify(v) : '';
      if (k === 'descartado') return v ? 'SI' : '';
      return v === null || v === undefined ? '' : v;
    });
    hoja.getRange(fila, 1, 1, valores.length).setValues([valores]);
    return o;
  });
}

/** Cómo figura la compañía en el banco (por ejemplo "FEDERACION PATRO"): la próxima vez se reconoce sola. */
function aprenderNombreBanco_(aseguradoraId, texto) {
  var hoja = hoja_(HOJAS.aseguradoras);
  agregarColumnasNuevas_(hoja, HOJAS.aseguradoras);
  var fila = buscarFila_(hoja, aseguradoraId);
  if (!fila) return;
  var a = filaAObjeto_(HOJAS.aseguradoras, hoja.getRange(fila, 1, 1, HOJAS.aseguradoras.columnas.length).getValues()[0]);
  var lista = String(a.nombresBanco || '').split(/[,;\n]+/).map(function (x) { return x.trim(); }).filter(String);
  var t = String(texto).replace(/[,;]/g, ' ').trim().toUpperCase();
  if (lista.some(function (x) { return x.toUpperCase() === t; })) return;
  lista.push(t);
  a.nombresBanco = lista.join(', ');
  escribirFila_(hoja, HOJAS.aseguradoras, fila, a);
}

// ── Informe semanal del sector (PDF) ─────────────────────────────────────────

/** Los números del informe: año en curso y el mes actual, por semana (1–7, 8–14, 15–21, 22 a fin de mes). */
function datosInformeSemanal_(hoy) {
  hoy = hoy || hoy_();
  var anio = Number(hoy.slice(0, 4));
  var mes = Number(hoy.slice(5, 7));
  var delAnio = function (f) { return String(f || '').slice(0, 4) === String(anio); };
  var delMes = function (f) { return delAnio(f) && Number(String(f).slice(5, 7)) === mes; };
  var semana = function (f) { return Math.min(4, Math.ceil(Number(String(f).slice(8, 10)) / 7)) - 1; };
  // El importe original: una NC parcial no cambia lo que vale la factura
  var saldo = function (c) { return c.estado === 'anulada' || c.estado === 'cobrada' ? 0 : Number(c.total); };
  var d = { anio: anio, mes: mes, hoy: hoy, facturado: 0, notasCredito: 0, cobrado: 0, alDia: 0, vencido: 0, sinPresentar: 0, cobradoAnioAnterior: numeroConfig_(config_('cobradoAnioAnterior')), porVencimiento: [0, 0, 0, 0], vencidoAnterior: 0, faltaDocumentacion: 0, enPausa: 0, enCobranzas: 0, informado: [0, 0, 0, 0] };
  leerHoja_(HOJAS.comprobantes).forEach(function (c) {
    if (c.tipo === 'NC') { if (delAnio(c.fecha)) d.notasCredito += Number(c.total); return; }
    if (c.tipo !== 'FC') return;
    if (delAnio(c.fecha)) {
      // Como la planilla de control: cada factura suma por su total en su estado (las notas de crédito,
      // también las parciales, ya restan en su propia línea)
      d.facturado += Number(c.total);
      if (c.estado === 'cobrada') d.cobrado += Number(c.total);
      var s = c.estado === 'anulada' || c.estado === 'cobrada' ? 0 : Number(c.total);
      if (s) {
        if (c.estado === 'presentada') { if (c.vencimiento && c.vencimiento < hoy) d.vencido += s; else d.alDia += s; }
        else {
          d.sinPresentar += s;
          // Por qué no se presentó: en pausa (un problema), le falta a la sucursal o lo tiene Cobranzas (revisar / presentar)
          if (c.pausa) d.enPausa += s;
          else if (esperaALaSucursal_(c)) d.faltaDocumentacion += s;
          else d.enCobranzas += s;
        }
      }
    }
    // Proyección (presentado y sin cobrar, de cualquier año): lo que vence este mes, por semana,
    // y aparte lo que ya venció antes del mes y se viene arrastrando
    if (c.estado === 'presentada' && saldo(c)) {
      if (delMes(c.vencimiento)) d.porVencimiento[semana(c.vencimiento)] += saldo(c);
      else if (c.vencimiento && String(c.vencimiento) < hoy.slice(0, 8) + '01') d.vencidoAnterior += saldo(c);
    }
  });
  leerHoja_(HOJAS.cobros).forEach(function (cp) {
    if (cp.estado === 'informado' && delMes(cp.fechaIngreso)) d.informado[semana(cp.fechaIngreso)] += Number(cp.monto) || 0;
  });
  // Lo que entró de verdad a los bancos (Ingresos): por semana del mes, y lo pagado que espera retenciones
  d.ingresosMes = [0, 0, 0, 0];
  d.ingresosAnio = 0;
  d.faltaRetenciones = 0;
  d.hayIngresos = false;
  if (SpreadsheetApp.getActive().getSheetByName(HOJAS.ingresos.nombre)) {
    var estadoDe = {};
    leerHoja_(HOJAS.comprobantes).forEach(function (c) { estadoDe[c.id] = c.estado; });
    leerHoja_(HOJAS.ingresos).map(ingresoDeFila_).forEach(function (i) {
      if (i.descartado || !i.aseguradoraId) return;
      d.hayIngresos = true;
      if (delAnio(i.fecha)) d.ingresosAnio += i.importe;
      if (delMes(i.fecha)) d.ingresosMes[semana(i.fecha)] += i.importe;
      if (i.facturas.length && i.facturas.some(function (id) { return estadoDe[id] && estadoDe[id] !== 'cobrada'; })) d.faltaRetenciones += i.importe;
    });
  }
  return d;
}

/** Un importe de Config: "1037018962", "1037018962.5" o "1.037.018.962,50". */
function numeroConfig_(v) {
  var t = String(v || '').trim();
  if (/,/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  return Number(t) || 0;
}

function pesosInforme_(n) {
  var signo = n < 0 ? '-' : '';
  var partes = Math.abs(n).toFixed(2).split('.');
  return signo + '$ ' + partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + partes[1];
}

var MESES_ = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** El informe en HTML (se convierte a PDF): las mismas tablas que el mail de los viernes, en violeta. */
function htmlInformeSemanal_(d) {
  // Los colores de CobroSync: lila de la marca en los títulos, lila muy claro en encabezados y totales
  var violeta = '#5b4fc7', medio = '#5b4fc7', claro = '#eceaf9';
  var celda = 'border:1px solid #cfcaee;padding:7px 12px;';
  var num = celda + 'text-align:right;white-space:nowrap;';
  // Fondo con bgcolor (el PDF de Google pierde el fondo puesto con CSS) y texto oscuro: se lee siempre
  var titulo = function (t, cols) { return '<tr><td colspan="' + cols + '" bgcolor="' + medio + '" style="' + celda + 'background-color:' + medio + ';color:#ffffff;font-size:14px;font-weight:bold;text-align:center;">' + t + '</td></tr>'; };
  var fila = function (t, v) { return '<tr><td style="' + celda + '">' + t + '</td><td style="' + num + '">' + pesosInforme_(v) + '</td></tr>'; };
  // Fila de total de un cuadro: con el fondo claro, para que se vea que suma lo de arriba
  var filaTotal = function (t, v) { return '<tr><td bgcolor="' + claro + '" style="' + celda + 'background-color:' + claro + ';font-weight:bold;">' + t + '</td><td bgcolor="' + claro + '" style="' + num + 'background-color:' + claro + ';font-weight:bold;">' + pesosInforme_(v) + '</td></tr>'; };
  var tabla = function (filas) { return '<table style="border-collapse:collapse;width:100%;font-size:13px;">' + filas + '</table>'; };
  var nota = function (t) { return '<p style="color:#555;font-size:11px;margin:4px 0 0;">' + t + '</p>'; };
  // Dos cuadros lado a lado, cada uno con la mitad del ancho de la hoja
  var lado = function (a, b) { return '<table style="border-collapse:collapse;width:100%;margin:0 0 20px;"><tr><td style="width:50%;vertical-align:top;padding:0 10px 0 0;">' + a + '</td><td style="width:50%;vertical-align:top;padding:0 0 0 10px;">' + b + '</td></tr></table>'; };
  var nombreMes = MESES_[d.mes - 1];
  var ultimo = new Date(Date.UTC(d.anio, d.mes, 0)).getUTCDate();
  var semanas = ['1 al 7', '8 al 14', '15 al 21', '22 al ' + ultimo];
  var pendiente = d.alDia + d.vencido;
  // Proyección: lo vencido de meses anteriores (se arrastra) y lo que vence en el mes, por semana
  var delMesTotal = d.porVencimiento.reduce(function (a, b) { return a + b; }, 0);
  var cab = function (t, sub) { return '<td bgcolor="' + claro + '" style="' + celda + 'background-color:' + claro + ';text-align:center;font-weight:bold;">' + t + (sub ? '<br><span style="font-weight:normal;color:#444;font-size:12px;">' + sub + '</span>' : '') + '</td>'; };
  // Más abajo, separada de los otros cuadros
  var proyeccion = '<table style="border-collapse:collapse;width:100%;font-size:13px;margin-top:26px;">' +
    titulo('Proyección de cobro según vencimiento de facturas (' + nombreMes + ')', 7) +
    '<tr>' + cab('Vencido de meses anteriores', 'se viene arrastrando') + semanas.map(function (x, i) { return cab('Semana ' + (i + 1), x); }).join('') + cab('Vence en ' + nombreMes) + cab('Total a cobrar') + '</tr>' +
    '<tr><td style="' + num + '">' + pesosInforme_(d.vencidoAnterior) + '</td>' + d.porVencimiento.map(function (v) { return '<td style="' + num + '">' + pesosInforme_(v) + '</td>'; }).join('') +
    '<td style="' + num + 'font-weight:bold;">' + pesosInforme_(delMesTotal) + '</td><td style="' + num + 'font-weight:bold;">' + pesosInforme_(d.vencidoAnterior + delMesTotal) + '</td></tr>' +
    '</table>' + nota('Facturas presentadas y sin cobrar, de cualquier año.');
  var fecha = d.hoy.split('-').reverse().join('/');
  // Hoja horizontal: tres filas de cuadros (general y bancos · los dos pendientes · proyección)
  return '<html><head><style>@page { size: A4 landscape; margin: 1.2cm; }</style></head>' +
    '<body style="font-family:Arial,Helvetica,sans-serif;color:#1f1d3a;font-size:13px;">' +
    '<h1 style="font-size:22px;color:' + violeta + ';margin:0;">Informe semanal del sector Seguros</h1>' +
    '<p style="margin:2px 0 18px;color:#666;font-size:13px;">Grupo SVA · al ' + fecha + ' · CobroSync</p>' +
    lado(
      tabla(
        titulo('Informe general año ' + d.anio, 2) +
        fila('Total facturado', d.facturado) +
        fila('Total notas de crédito', d.notasCredito) +
        fila('Total cobrado', d.cobrado)
      ) + nota('Las facturas anuladas con nota de crédito no suman en cobrado, pendiente ni sin presentar.'),
      tabla(
        titulo('Ingreso TOTAL a los bancos (' + d.anio + ')', 2) +
        fila('Cobrado de facturas ' + d.anio, d.cobrado) +
        (d.cobradoAnioAnterior ? fila('Cobrado de facturas ' + (d.anio - 1), d.cobradoAnioAnterior) : '') +
        filaTotal('Total', d.cobrado + d.cobradoAnioAnterior)
      )
    ) +
    lado(
      tabla(
        titulo('Pendiente de cobro (presentado)', 2) +
        fila('Al día', d.alDia) +
        fila('Vencido', d.vencido) +
        filaTotal('Total', pendiente)
      ),
      tabla(
        titulo('Sin presentar', 2) +
        fila('Falta documentación de la sucursal', d.faltaDocumentacion) +
        fila('En Cobranzas (revisión y para presentar)', d.enCobranzas) +
        fila('En pausa (a resolver con la compañía)', d.enPausa) +
        filaTotal('Total', d.sinPresentar)
      )
    ) +
    // Los ingresos según los extractos y la previsión informada por las compañías no van (por ahora)
    proyeccion +
    '</body></html>';
}

function pdfInformeSemanal_() {
  var d = datosInformeSemanal_();
  var blob = Utilities.newBlob(htmlInformeSemanal_(d), 'text/html', 'informe.html').getAs('application/pdf');
  blob.setName('Informe semanal Seguros ' + d.hoy + '.pdf');
  return blob;
}

/**
 * Lo pendiente de cada sucursal: facturas sin documentación (o sin presentar, si la presenta la sucursal)
 * y rechazos o pedidos de Cobranzas sin responder. Va junto con el informe de los viernes.
 */
function datosPendientesSucursales_(hoy) {
  hoy = hoy || hoy_();
  presentanSucursal_ = null;
  var p = plazos_();
  var sinFce = companiasSinFce_();
  var cias = indexar_(leerHoja_(HOJAS.aseguradoras), 'id');
  var NOMBRE = { factura: 'factura', orden: 'orden firmada' };
  var porSucursal = {};
  leerHoja_(HOJAS.comprobantes).forEach(function (c) {
    if (c.tipo !== 'FC' || c.estado === 'anulada' || c.estado === 'cobrada' || (c.anulacionInformada && !c.anulacionInformada.parcial)) return;
    var docs = c.documentos || [];
    var doc = function (t) { return docs.filter(function (d) { return d && d.tipo === t; })[0] || { tipo: t, estado: 'faltante' }; };
    var rda = laPresentaLaSucursal_(c.aseguradoraId);
    var observados = rda ? [] : ['factura', 'orden'].map(doc).filter(function (d) { return d.estado === 'observado'; });
    var pedidos = (c.pedidos || []).filter(function (x) { return x && !x.cerrado && !x.respuesta; });
    var motivo = '';
    var tipo = '';
    if (observados.length || pedidos.length) {
      tipo = 'rechazo';
      motivo = observados.map(function (d) { return NOMBRE[d.tipo] + ' observada' + (d.motivo ? ' (' + String(d.motivo).toLowerCase() + ')' : ''); })
        .concat(pedidos.map(function (x) { return 'pedido sin responder' + (x.detalle ? ': ' + String(x.detalle).slice(0, 80) : ''); })).join(' · ');
    } else if (!c.fechaPresentacion && !c.pausa) {
      // En pausa: lo resuelve Cobranzas con la compañía, no es pendiente de la sucursal
      var faltan = rda ? [] : ['factura', 'orden'].map(doc).filter(function (d) { return d.estado === 'faltante'; });
      if (rda) { tipo = 'documentacion'; motivo = 'sin presentar a la compañía'; }
      else if (faltan.length) { tipo = 'documentacion'; motivo = faltan.length === 2 ? 'falta la documentación' : 'falta ' + NOMBRE[faltan[0].tipo]; }
    }
    if (!tipo) return;
    var dias = diasEntre_(c.fecha, hoy);
    var suc = nombreSucursal_(c.sucursal);
    var s = porSucursal[suc] = porSucursal[suc] || { sucursal: suc, documentacion: [], rechazo: [], atrasadas: 0, total: 0 };
    var atrasada = tipo === 'documentacion' && dias > plazoDe_(c, p, sinFce);
    if (atrasada) s.atrasadas++;
    s.total += Number(c.total) || 0;
    s[tipo].push({
      numero: c.tipo + ' ' + Number(c.puntoVenta) + '-' + Number(c.numero), ref: refTexto_(c.ref), compania: (cias[c.aseguradoraId] || {}).nombre || c.aseguradoraId,
      siniestro: c.siniestro || '', fecha: c.fecha, dias: dias, total: Number(c.total) || 0, motivo: motivo, atrasada: atrasada,
      compromiso: compromisoVigente_(c, hoy) ? c.compromiso.fecha : '',
    });
  });
  return Object.keys(porSucursal).sort().map(function (k) {
    var s = porSucursal[k];
    var orden = function (a, b) { return b.dias - a.dias; };
    s.documentacion.sort(orden);
    s.rechazo.sort(orden);
    return s;
  });
}

function htmlPendientesSucursales_(lista, hoy) {
  // Una sola hoja: por sucursal, cuántas facturas tiene pendientes y por cuánto (el detalle, en Excel desde Seguimiento)
  var violeta = '#5b4fc7', claro = '#eceaf9';
  var celda = 'border:1px solid #cfcaee;padding:8px 14px;';
  var num = celda + 'text-align:right;white-space:nowrap;';
  var fecha = function (f) { return String(f || '').split('-').reverse().join('/'); };
  var cab = function (t, derecha) { return '<td bgcolor="' + violeta + '" style="' + celda + 'background-color:' + violeta + ';color:#ffffff;font-weight:bold;text-align:' + (derecha ? 'right' : 'left') + ';">' + t + '</td>'; };
  var cantidad = function (s) { return s.documentacion.length + s.rechazo.length; };
  var totalCant = lista.reduce(function (t, s) { return t + cantidad(s); }, 0);
  var totalImp = lista.reduce(function (t, s) { return t + s.total; }, 0);
  var tot = function (v, derecha) { return '<td bgcolor="' + claro + '" style="' + (derecha ? num : celda) + 'background-color:' + claro + ';font-weight:bold;">' + v + '</td>'; };
  return '<html><head><style>@page { size: A4 landscape; margin: 1.5cm; }</style></head><body style="font-family:Arial,Helvetica,sans-serif;color:#1f1d3a;font-size:14px;">' +
    '<h1 style="font-size:22px;color:' + violeta + ';margin:0;">Pendiente de las sucursales</h1>' +
    '<p style="margin:2px 0 18px;color:#666;">Grupo SVA · al ' + fecha(hoy) + ' · Cobranzas Seguros</p>' +
    (lista.length
      ? '<table style="border-collapse:collapse;width:70%;font-size:14px;">' +
        '<tr>' + cab('Sucursal') + cab('Facturas pendientes', true) + cab('Importe', true) + '</tr>' +
        lista.map(function (s) {
          return '<tr><td style="' + celda + 'font-weight:bold;">' + s.sucursal + '</td><td style="' + num + '">' + cantidad(s) + '</td><td style="' + num + '">' + pesosInforme_(s.total) + '</td></tr>';
        }).join('') +
        '<tr>' + tot('Total') + tot(totalCant, true) + tot(pesosInforme_(totalImp), true) + '</tr>' +
        '</table>' +
        '<p style="color:#555;font-size:11px;margin:6px 0 0;">Facturas de las que la sucursal tiene que enviar documentación o responder un rechazo o pedido de Cobranzas.</p>' +
        '<p style="margin:14px 0 0;font-size:13px;"><b>Detalle de las facturas:</b> en el Excel adjunto, una solapa por sucursal.</p>'
      : '<p>No hay nada pendiente de las sucursales.</p>') +
    '</body></html>';
}

/**
 * Un .xlsx armado a mano (es un zip de XML), sin pedir permisos nuevos: cada hoja con su encabezado
 * en negrita sobre lila. hojas: [{ nombre, filas: [[texto o número, …], …] }] (la primera fila es el encabezado).
 */
function xlsx_(hojas, nombreArchivo) {
  var esc = function (t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var col = function (i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  var usados = {};
  var nombres = hojas.map(function (h) {
    var n = String(h.nombre).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31) || 'Hoja';
    var base = n, k = 2;
    while (usados[n.toLowerCase()]) n = base.slice(0, 28) + ' ' + k++;
    usados[n.toLowerCase()] = true;
    return n;
  });
  var hoja = function (h) {
    var anchos = (h.filas[0] || []).map(function (_, j) {
      return Math.min(60, Math.max.apply(null, h.filas.map(function (f) { return String(f[j] === undefined || f[j] === null ? '' : f[j]).length; })) + 2);
    });
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<cols>' + anchos.map(function (w, j) { return '<col min="' + (j + 1) + '" max="' + (j + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' +
      h.filas.map(function (f, i) {
        return '<row r="' + (i + 1) + '">' + f.map(function (v, j) {
          var ref = col(j) + (i + 1);
          // Los enteros de las columnas marcadas (días, cantidades) sin decimales
          var estilo = i === 0 ? ' s="1"' : typeof v === 'number' ? ((h.enteros || []).indexOf(j) >= 0 ? ' s="3"' : ' s="2"') : '';
          if (typeof v === 'number' && i > 0) return '<c r="' + ref + '"' + estilo + '><v>' + v + '</v></c>';
          return '<c r="' + ref + '"' + estilo + ' t="inlineStr"><is><t>' + esc(v === null || v === undefined ? '' : v) + '</t></is></c>';
        }).join('') + '</row>';
      }).join('') + '</sheetData></worksheet>';
  };
  var archivos = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      nombres.map(function (_, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      nombres.map(function (n, i) { return '<sheet name="' + esc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      nombres.map(function (_, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
      '<Relationship Id="rId' + (nombres.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="#,##0"/></numFmts>' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF5B4FC7"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
  ].concat(hojas.map(function (h, i) { return ['xl/worksheets/sheet' + (i + 1) + '.xml', hoja(h)]; }));
  var blob = Utilities.zip(archivos.map(function (a) { return Utilities.newBlob(a[1], 'application/xml', a[0]); }), nombreArchivo);
  return blob.setContentType ? blob.setContentType('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') : blob;
}

/** El detalle de lo pendiente de las sucursales, en Excel: una solapa por sucursal (va junto con el PDF). */
function excelPendientesSucursales_() {
  var hoy = hoy_();
  var lista = datosPendientesSucursales_(hoy);
  if (!lista.length) return null;
  var fecha = function (f) { return String(f || '').split('-').reverse().join('/'); };
  var hojas = lista.map(function (s) {
    var filas = [['Factura', 'Ref.', 'Compañía', 'Siniestro / OT', 'Fecha', 'Días', 'Total', 'Qué necesitamos', 'Fuera de plazo']];
    s.rechazo.forEach(function (f) { filas.push([f.numero, f.ref, f.compania, f.siniestro, fecha(f.fecha), f.dias, f.total, 'Rechazo: ' + f.motivo, '']); });
    s.documentacion.forEach(function (f) {
      var m = String(f.motivo);
      filas.push([f.numero, f.ref, f.compania, f.siniestro, fecha(f.fecha), f.dias, f.total, m.charAt(0).toUpperCase() + m.slice(1) + (f.compromiso ? ' · fecha estimada ' + fecha(f.compromiso) : ''), f.atrasada ? 'Sí' : '']);
    });
    return { nombre: s.sucursal, filas: filas, enteros: [5] };
  });
  return xlsx_(hojas, 'Detalle pendiente de las sucursales ' + hoy + '.xlsx');
}

function pdfPendientesSucursales_() {
  var hoy = hoy_();
  var blob = Utilities.newBlob(htmlPendientesSucursales_(datosPendientesSucursales_(hoy), hoy), 'text/html', 'pendientes.html').getAs('application/pdf');
  blob.setName('Pendiente de las sucursales ' + hoy + '.pdf');
  return blob;
}

/** Botón de Informes: Cobranzas y Gerencia bajan el PDF con los números del momento. */
function bajarInformeSemanal(cual) {
  var u = usuarioActual_();
  if (u.rol === 'sucursal') throw new Error('El informe semanal es para Cobranzas y Gerencia.');
  var blob = cual === 'detalle' ? excelPendientesSucursales_() : cual === 'sucursales' ? pdfPendientesSucursales_() : pdfInformeSemanal_();
  if (!blob) throw new Error('No hay nada pendiente de las sucursales.');
  return { nombre: blob.getName(), b64: Utilities.base64Encode(blob.getBytes()), tipo: cual === 'detalle' ? 'xlsx' : 'pdf' };
}

/** Manda el informe con el PDF adjunto: a quien lo pide (prueba) o a los destinatarios de Ajustes. */
function enviarInformeSemanal(prueba) {
  var u = prueba ? exigirAdministradora_() : null;
  var para = prueba ? u.email : String(config_('informeCorreos') || '').trim();
  if (!para) throw new Error('Falta cargar a quiénes se manda el informe (Ajustes).');
  var blob = pdfInformeSemanal_();
  var adjuntos = [blob, pdfPendientesSucursales_()].concat((function () { var x = excelPendientesSucursales_(); return x ? [x] : []; })());
  MailApp.sendEmail({
    to: para,
    subject: String(config_('informeAsunto') || 'Informe Semanal del Sector Seguros'),
    body: String(config_('informeTexto') || 'Estimados,\n\nLes envío adjunto el informe semanal del sector Seguros, con los movimientos de la facturación del año: lo facturado, lo cobrado y lo pendiente (presentado y sin presentar), el ingreso total a los bancos y la proyección de cobros del mes según el vencimiento de las facturas.\n\nTambién adjunto el detalle de lo pendiente de cada sucursal: documentación faltante y rechazos o pedidos sin responder.\n\nQuedo a disposición por cualquier consulta o aclaración que puedan necesitar.\n\nAtentamente,\nCobranzas Seguros'),
    attachments: adjuntos,
    name: 'Cobranzas Seguros',
  });
  if (!prueba) {
    PropertiesService.getScriptProperties().setProperty('informeEnviado', hoy_());
    // Queda guardado en el Drive (los tres adjuntos): Cobranzas y Gerencia lo bajan después desde Resumen → Informes anteriores
    adjuntos.forEach(function (b) {
      try { guardarInformeEnviado_(b); } catch (e) { console.warn('No se guardó ' + b.getName() + ': ' + e); }
    });
  }
  return { para: para };
}

var CARPETA_INFORMES_ = 'Informes semanales';

function carpetaInformes_() {
  return subcarpeta_(DriveApp.getFolderById(config_('carpetaDriveId')), CARPETA_INFORMES_);
}

function guardarInformeEnviado_(blob) {
  var carpeta = carpetaInformes_();
  var nombre = blob.getName();
  var viejos = carpeta.getFilesByName(nombre);
  while (viejos.hasNext()) viejos.next().setTrashed(true); // si se mandó dos veces el mismo día, queda el último
  carpeta.createFile(blob.copyBlob().setName(nombre));
}

/** Los informes que ya se mandaron (los guardados en el Drive), del más nuevo al más viejo. */
function listarInformesEnviados() {
  var u = usuarioActual_();
  if (u.rol === 'sucursal') throw new Error('El informe semanal es para Cobranzas y Gerencia.');
  var lista = [];
  var it = carpetaInformes_().getFiles();
  while (it.hasNext()) {
    var f = it.next();
    var m = String(f.getName()).match(/(\d{4}-\d{2}-\d{2})/);
    if (m) lista.push({ id: f.getId(), nombre: f.getName(), fecha: m[1] });
  }
  return lista.sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
}

function bajarInformeEnviado(id) {
  var u = usuarioActual_();
  if (u.rol === 'sucursal') throw new Error('El informe semanal es para Cobranzas y Gerencia.');
  var f = DriveApp.getFileById(id);
  var padres = f.getParents();
  var esDeLaCarpeta = false;
  var carpeta = carpetaInformes_().getId();
  while (padres.hasNext()) if (padres.next().getId() === carpeta) esDeLaCarpeta = true;
  if (!esDeLaCarpeta) throw new Error('Ese archivo no es un informe enviado.');
  return { nombre: f.getName(), b64: Utilities.base64Encode(f.getBlob().getBytes()), tipo: f.getMimeType() };
}

/** Desde el disparador de cada hora: los viernes, a partir de la hora de Ajustes, una sola vez. */
function informeSemanalSiCorresponde_() {
  if (config_('informeActivo') !== 'SI') return;
  var ahora = new Date();
  var dia = Utilities.formatDate(ahora, 'America/Argentina/Buenos_Aires', 'u'); // 5 = viernes
  var hora = Number(Utilities.formatDate(ahora, 'America/Argentina/Buenos_Aires', 'H'));
  if (dia !== '5' || hora < (Number(config_('informeHora')) || 17)) return;
  if (PropertiesService.getScriptProperties().getProperty('informeEnviado') === hoy_()) return;
  enviarInformeSemanal(false);
}

/**
 * Soporte técnico (menú): le llega un mail solo a la desarrolladora
 * (el correo de soporte de la pestaña Config), con quién lo manda y desde qué pantalla.
 */
function reportarProblema(texto, contexto) {
  var usuario = usuarioActual_();
  var correo = String(config_('correoSoporte') || '').trim();
  if (!correo) throw new Error('Todavía no hay un correo de soporte cargado (Ajustes).');
  var detalle = String(texto || '').trim().slice(0, 4000);
  if (!detalle) throw new Error('Falta la descripción del problema.');
  var c = contexto || {};
  MailApp.sendEmail({
    to: correo,
    replyTo: usuario.email,
    subject: 'CobroSync · Problema técnico informado por ' + (usuario.nombre || usuario.email),
    body:
      detalle +
      '\n\n— Datos del reporte —' +
      '\nUsuario: ' + (usuario.nombre || '') + ' <' + usuario.email + '>' +
      '\nSector: ' + usuario.rol + (usuario.sucursal ? ' · ' + usuario.sucursal : '') +
      '\nPantalla: ' + String(c.pantalla || '') +
      '\nNavegador: ' + String(c.navegador || '') +
      '\nFecha: ' + new Date().toISOString(),
    name: 'CobroSync · Soporte',
  });
  return true;
}

/** Pantalla Ajustes: plazos, compañías que reciben FCE y avisos por mail. Solo Cobranzas. */
function guardarAjustes(a) {
  var quien = exigirAdministradora_();
  return conBloqueo_(function () {
    var valores = {
      plazoDocumentacion: a.plazos.comun,
      plazoDocumentacionMipyme: a.plazos.mipyme,
      diasCritica: a.plazos.criticaComun,
      diasCriticaMipyme: a.plazos.criticaMipyme,
      montoMinimoMipyme: a.plazos.montoMinimoMipyme,
      puntosVentaMipyme: (a.plazos.puntosVentaMipyme || []).join(', '),
      diasRespuestaReclamo: a.plazos.respuestaReclamo || 7,
      avisosPorMail: a.avisos.porMail ? 'SI' : 'NO',
      avisosHora: String(Number(a.avisos.hora) || 17),
      correosGerencia: String(a.avisos.correosGerencia || ''),
      correoSoporte: String(a.avisos.correoSoporte || ''),
      nombreSoporte: String(a.avisos.nombreSoporte || ''),
      textoAvisoApoyo: a.textos ? String(a.textos.apoyo || '') : String(config_('textoAvisoApoyo') || ''),
      textoAvisoCritica: a.textos ? String(a.textos.critica || '') : String(config_('textoAvisoCritica') || ''),
    };
    // El mail con el que se presenta cada factura a la compañía
    if (a.plantillaReclamo) {
      valores.mailReclamoAsunto = String(a.plantillaReclamo.asunto || '');
      valores.mailReclamoInicio = String(a.plantillaReclamo.inicio || '');
      valores.mailReclamoCierre = String(a.plantillaReclamo.cierre || '');
      valores.mailReclamoCc = String(a.plantillaReclamo.cc || '');
    }
    if (a.plantillaSiniestro) {
      valores.mailSiniestroAsunto = String(a.plantillaSiniestro.asunto || '');
      valores.mailSiniestroTexto = String(a.plantillaSiniestro.texto || '');
    }
    if (a.plantillaPresentacion) {
      valores.mailPresentacionAsunto = String(a.plantillaPresentacion.asunto || '');
      valores.mailPresentacionTexto = String(a.plantillaPresentacion.texto || '');
    }
    // Informe semanal (PDF por mail los viernes)
    if (a.informe) {
      valores.informeActivo = a.informe.activo ? 'SI' : 'NO';
      valores.informeCorreos = String(a.informe.correos || '');
      valores.informeHora = String(Number(a.informe.hora) || 17);
      valores.informeAsunto = String(a.informe.asunto || '');
      valores.informeTexto = String(a.informe.texto || '');
      valores.cobradoAnioAnterior = String(Number(a.informe.cobradoAnioAnterior) || 0);
    }
    var cfg = hoja_(HOJAS.config);
    var claves = cfg.getLastRow() > 1 ? cfg.getRange(2, 1, cfg.getLastRow() - 1, 1).getValues().map(function (f) { return f[0]; }) : [];
    Object.keys(valores).forEach(function (k) {
      var i = claves.indexOf(k);
      if (i >= 0) cfg.getRange(i + 2, 2).setValue(String(valores[k]));
      else cfg.appendRow([k, String(valores[k]), '']);
    });
    delete CACHE_HOJAS_.config;
    var sinFce = a.companiasSinFce || [];
    var hoja = hoja_(HOJAS.aseguradoras);
    var col = HOJAS.aseguradoras.columnas.indexOf('recibeFce') + 1;
    if (hoja.getLastRow() > 1) {
      var ids = hoja.getRange(2, 1, hoja.getLastRow() - 1, 1).getValues();
      ids.forEach(function (f, i) { hoja.getRange(i + 2, col).setValue(sinFce.indexOf(String(f[0])) >= 0 ? 'NO' : 'SI'); });
    }
    return true;
  });
}

// ── La planilla de control de Cobranzas se sigue llenando sola ─────────────────

/**
 * Mientras dure el piloto, la planilla de control sigue siendo la del sector, con su orden de
 * siempre. CobroSync la mantiene al día sin cambiarle la forma:
 * 1. Al cargar el Excel del ERP en CobroSync, las filas nuevas se agregan al final de la pestaña
 *    Quiter, tal cual (de todas las sucursales). La hoja Diario las toma como siempre.
 * 2. Cada hora, en la hoja Diario, se completan las columnas que hoy se escriben a mano para las
 *    facturas de las sucursales del piloto: Drive (documentación aprobada), Presentación, Cobro y la
 *    X de "Anula" si la factura se anuló con una nota de crédito. Se busca por la referencia (columna B).
 *    El Estado (columna O) no se toca: lo calcula la planilla con esas fechas.
 * Nunca se borra un dato, nunca se pisa una fórmula y no se mueve ninguna fila.
 */
var COLUMNAS_DIARIO = { ref: 2, siniestro: 7, drive: 9, presentacion: 11, cobro: 14, anula: 16, refAnulada: 17, observaciones: 18 }; // B, G, I, K, N, P, Q, R

function planillaDeControl_() {
  var id = config_('planillaControlId');
  return id ? SpreadsheetApp.openById(id) : null;
}

/** Botón de la aplicación al cargar el ERP: agrega a la pestaña Quiter las filas que no estén. Solo Cobranzas. */
function agregarAQuiter(filas) {
  if (usuarioActual_().rol !== 'auditoria') throw new Error('Solo Cobranzas puede cargar el Excel de Quiter.');
  // Cuándo se cargó por última vez (aunque no traiga facturas nuevas): para "Cargado hoy"
  PropertiesService.getScriptProperties().setProperty('ultimaCargaQuiter', hoy_());
  var libro = planillaDeControl_();
  if (!libro) return { configurada: false, agregadas: 0 };
  try {
    return agregarAQuiterEn_(libro, filas);
  } catch (e) {
    throw new Error(explicarErrorPlanilla_(e));
  }
}

/**
 * Los errores de la planilla de control, en palabras: el más común es una pestaña protegida (candado)
 * que no deja escribir a la cuenta con la que corre CobroSync.
 */
function explicarErrorPlanilla_(e) {
  var texto = String(e && e.message ? e.message : e);
  if (/protegid|protected|permiso|permission/i.test(texto)) {
    var cuenta = '';
    try { cuenta = Session.getEffectiveUser().getEmail(); } catch (x) { /* sin dato */ }
    return 'la pestaña está protegida: en la planilla de control, Datos → Hojas y rangos protegidos, hay que dejar editar a ' +
      (cuenta || 'la cuenta que publica CobroSync') + ' (detalle: ' + texto + ')';
  }
  return texto;
}

/**
 * Pega las filas nuevas en la pestaña Quiter de la planilla de control. No usa el bloqueo general de
 * CobroSync: escribe en otra planilla, y si en ese momento corría la lectura de cada hora (que lo tiene
 * tomado un buen rato), esperaba y fallaba. Las referencias repetidas se saltean igual.
 */
function agregarAQuiterEn_(libro, filas) {
  return (function () {
    var nombre = config_('pestanaQuiter') || 'Quiter';
    var hoja = libro.getSheetByName(nombre);
    if (!hoja) throw new Error('No encuentro la pestaña "' + nombre + '" en la planilla de control.');
    var refs = {};
    if (hoja.getLastRow() > 0) {
      hoja.getRange(1, 1, hoja.getLastRow(), 1).getValues().forEach(function (f) { refs[refTexto_(f[0])] = true; });
    }
    var nuevas = [];
    filas.forEach(function (f) {
      var ref = refTexto_(f[0]);
      if (!/^\d+$/.test(ref) || refs[ref]) return;
      refs[ref] = true;
      nuevas.push(f.map(valorDeCelda_));
    });
    if (nuevas.length) {
      var ancho = Math.max.apply(null, nuevas.map(function (f) { return f.length; }));
      nuevas = nuevas.map(function (f) { while (f.length < ancho) f.push(''); return f; });
      hoja.getRange(hoja.getLastRow() + 1, 1, nuevas.length, ancho).setValues(nuevas);
    }
    // Completar el Diario con lo de CobroSync: si no se puede ahora, lo hace la lectura de cada hora
    var completadas = 0;
    try { completadas = completarDiario_(libro); } catch (e) { console.warn('Diario: se completa en la próxima lectura: ' + e); }
    return { configurada: true, agregadas: nuevas.length, completadas: completadas };
  })();
}

/** Disparador de cada hora (y botón "Actualizar mi planilla ahora"). */
function actualizarPlanillaDeControl() {
  var libro = planillaDeControl_();
  if (!libro) return 0;
  // Primero se trae lo nuevo de la planilla (mientras se usan las dos) y después se le completa lo de CobroSync
  try {
    traerDiario_(libro);
    // "Última lectura" en Ajustes → Planilla: también la de cada hora, no solo la del botón
    PropertiesService.getScriptProperties().setProperty('ultimaLecturaPlanilla', ahora_());
  } catch (e) {
    console.warn('No se pudo leer la planilla de control: ' + e);
  }
  var completadas = completarDiario_(libro);
  // De paso, se deja lista la foto de las facturas para que el próximo ingreso sea rápido
  try { prepararIngreso(); } catch (e) { console.warn('No se pudo preparar el ingreso: ' + e); }
  // Y los PDF en espera que ya tienen factura pasan a su carpeta en Drive
  try { moverEsperaAsociada_(); } catch (e) { console.warn('Drive: ' + e); }
  // Los PDF unidos desde "en espera" que quedaron a nombre de quien los unió (ver repararQuienSubio_)
  try { repararQuienSubio_(); } catch (e) { console.warn('Reparación: ' + e); }
  // Los viernes, el informe semanal por mail (si está activado en Ajustes)
  try { informeSemanalSiCorresponde_(); } catch (e) { console.warn('Informe semanal: ' + e); }
  // Los viernes desde la hora de Ajustes, el resumen a los gerentes y a Gerencia General
  try { if (config_('avisosPorMail') === 'SI') resumenSemanalSiCorresponde_(); } catch (e) { console.warn('Resumen semanal: ' + e); }
  return completadas;
}

/** Botón "Traer los cambios de mi planilla ahora" (Ajustes → Planilla). Solo Cobranzas. */
function traerDeMiPlanilla() {
  exigirAdministradora_();
  var libro = planillaDeControl_();
  if (!libro) throw new Error('Falta el id de la planilla de control en la pestaña Config (planillaControlId).');
  var r = traerDiario_(libro);
  PropertiesService.getScriptProperties().setProperty('ultimaLecturaPlanilla', ahora_());
  return r;
}

/**
 * Lee la hoja Diario de la planilla de control y la pasa a CobroSync, con el mismo criterio que
 * "Usar mi planilla": agrega las facturas nuevas y, en las que ya están, completa Drive (documentación
 * aprobada), presentación, cobro y anulación. No toca lo que se hizo en la plataforma.
 * Columnas: A Fecha · B Ref. · C Sucursal · D CTE. · E Número · F Compañía · G Siniestro · H Total ·
 * I Drive · K Presentación · M Vto. · N Cobro · O Estado · R Observaciones · S/T/U reclamos (opcionales)
 */
function traerDiario_(libro) {
  var leido = leerDiario_(libro);
  if (!leido) return { nuevas: 0, actualizadas: 0, omitidas: 0 };
  if (leido.nuevasCompanias.length) {
    var hojaAseg = hoja_(HOJAS.aseguradoras);
    leido.nuevasCompanias.forEach(function (a) { escribirFila_(hojaAseg, HOJAS.aseguradoras, null, a); });
  }
  var r = sincronizarLista_(leido.lista, 'Planilla de control');
  PropertiesService.getScriptProperties().setProperty('ultimaLecturaPlanilla', ahora_());
  return r;
}

/** Las filas de la hoja Diario ya pasadas a comprobantes (sin guardar nada). null si la hoja está vacía. */
function leerDiario_(libro) {
  var hoja = libro.getSheetByName(config_('pestanaDiario') || 'Diario');
  if (!hoja || hoja.getLastRow() < 2) return null;
  var filas = hoja.getRange(1, 1, hoja.getLastRow(), 21).getDisplayValues();
  var aseguradoras = leerHoja_(HOJAS.aseguradoras);
  var porId = {};
  aseguradoras.forEach(function (a) { porId[a.id] = a; });
  var nuevasCompanias = [];
  var lista = [];
  filas.forEach(function (f) {
    var fecha = fechaPlanilla_(f[0]);
    var sucursal = String(f[2] || '').trim();
    if (!fecha || !sucursal) return;
    var compania = String(f[5] || '').trim();
    var tipo = /^NC/i.test(String(f[3] || '').trim()) ? 'NC' : 'FC';
    var partes = String(f[4] || '').split('-').map(function (x) { return Number(String(x).replace(/\D/g, '')) || 0; });
    var idCompania = slugPlanilla_(compania) || 'sin-compania';
    var aseguradora = porId[idCompania];
    if (!aseguradora) {
      aseguradora = { id: idCompania, nombre: compania || 'Sin compañía', email: '', canal: 'portal', plazoPagoDias: /patronal/i.test(compania) ? 7 : 30 };
      porId[idCompania] = aseguradora;
      nuevasCompanias.push(aseguradora);
    }
    var drive = fechaPlanilla_(f[8]);
    var presentacion = fechaPlanilla_(f[10]);
    var cobro = fechaPlanilla_(f[13]);
    var estadoTexto = String(f[14] || '').trim().toLowerCase();
    var estado = tipo === 'NC' ? 'nota_credito'
      : /^anul/.test(estadoTexto) ? 'anulada'
      : /^cobr/.test(estadoTexto) || cobro ? 'cobrada'
      : presentacion || /^vencid/.test(estadoTexto) || /^al d/.test(estadoTexto) ? 'presentada'
      : drive || /^p\. pend/.test(estadoTexto) ? 'en_gestion' : 'pendiente_drive';
    var completo = drive !== null || /^p\. pend/.test(estadoTexto) || presentacion !== null;
    var total = importePlanilla_(f[7]);
    var ref = String(f[1] || '').trim();
    lista.push({
      id: ref ? 'ref-' + ref : 'pl-' + tipo + '-' + (partes[0] || 0) + '-' + (partes[1] || 0),
      ref: ref, tipo: tipo, fecha: fecha, sucursal: sucursal, puntoVenta: partes[0] || 0, numero: partes[1] || 0,
      aseguradoraId: aseguradora.id, siniestro: limpiarSiniestro_(f[6]), patente: '',
      total: tipo === 'NC' ? -Math.abs(total) : total,
      fechaDrive: drive, subidoPor: null,
      fechaAprobacion: tipo === 'NC' || !completo ? null : (drive || presentacion),
      fechaPresentacion: estado === 'anulada' ? null : presentacion,
      vencimiento: estado === 'anulada' || !presentacion ? null : (fechaPlanilla_(f[12]) || sumarDias_(presentacion, aseguradora.plazoPagoDias || 30)),
      fechaCobro: estado === 'cobrada' ? cobro : null,
      estado: estado, ncReferencia: null, ncInformada: tipo === 'NC' ? true : null, compromiso: null,
      reclamos: [], observaciones: String(f[17] || '').trim(),
      documentos: tipo === 'NC' ? [] : ['factura', 'orden'].map(function (t) { return { tipo: t, estado: completo ? 'ok' : 'faltante' }; }),
      eventos: [],
      // Para la comparación: el nombre de la compañía y el estado como se ven en la planilla
      _compania: compania,
      // En una NC, la columna Q: la referencia de la factura que anula (así la vinculan en Cobranzas)
      _refAnulada: tipo === 'NC' ? refTexto_(f[16]) : '',
    });
  });
  return { lista: lista, nuevasCompanias: nuevasCompanias };
}

/**
 * Compara la hoja Diario de la planilla de control con lo que hay en CobroSync, factura por factura
 * (por la referencia) y campo por campo. No cambia nada. Solo la administradora.
 * Devuelve el resumen, cuántas diferencias hay por campo y la lista de las que no coinciden.
 */
function compararConPlanilla() {
  exigirAdministradora_();
  var libro = planillaDeControl_();
  if (!libro) throw new Error('Falta el id de la planilla de control en la pestaña Config (planillaControlId).');
  var leido = leerDiario_(libro);
  var lista = leido ? leido.lista : [];
  var delPiloto = leerHoja_(HOJAS.sucursales).map(function (s) { return s.nombre; });
  var esDelPiloto = function (suc) { return !delPiloto.length || delPiloto.some(function (n) { return mismaSucursal_(n, suc); }); };
  var nombres = {};
  leerHoja_(HOJAS.aseguradoras).forEach(function (a) { nombres[a.id] = a.nombre; });
  var actuales = leerHoja_(HOJAS.comprobantes);
  var porClave = {};
  actuales.forEach(function (c) { porClave[c.ref ? 'ref:' + c.ref : 'id:' + c.id] = c; });
  var vistas = {};

  var numero = function (c) { return c.tipo + ' ' + c.puntoVenta + '-' + c.numero; };
  // Cómo está cada una, en las palabras de la planilla
  var situacion = function (c) {
    if (c.tipo === 'NC') return 'Nota de crédito';
    if (c.estado === 'anulada') return 'Anulada';
    if (c.estado === 'cobrada') return 'Cobrada';
    if (c.fechaPresentacion) return 'Presentada';
    return 'Sin presentar';
  };
  var texto = function (v) { return v === null || v === undefined ? '' : String(v).trim(); };
  var CAMPOS = [
    { campo: 'Fecha', de: function (c) { return texto(c.fecha); } },
    { campo: 'Sucursal', de: function (c) { return texto(c.sucursal); }, igual: function (a, b) { return mismaSucursal_(a, b); } },
    { campo: 'Comprobante', de: numero },
    { campo: 'Compañía', de: function (c) { return texto(c.aseguradoraId); }, ver: function (v, c) { return c._compania || nombres[v] || v; } },
    // Mismo siniestro con o sin guiones/espacios, o con ceros de menos adelante (Sheets los borra); el orden nunca cambia
    { campo: 'Siniestro', de: function (c) { return limpiarSiniestro_(c.siniestro).replace(/[^0-9A-Za-z]/g, '').replace(/^0+/, '').toUpperCase(); }, ver: function (v, c) { return texto(c.siniestro); } },
    { campo: 'Importe', de: function (c) { return Number(c.total) || 0; }, igual: function (a, b) { return Math.abs(a - b) < 0.01; } },
    { campo: 'Drive', de: function (c) { return texto(c.fechaDrive); } },
    { campo: 'Presentación', de: function (c) { return texto(c.fechaPresentacion); } },
    { campo: 'Cobro', de: function (c) { return c.estado === 'cobrada' ? texto(c.fechaCobro) : ''; } },
    { campo: 'Estado', de: situacion },
  ];

  var resultado = {
    comparadas: 0, iguales: 0, conDiferencias: 0, omitidas: 0, porCampo: {}, diferencias: [], soloPlanilla: [], soloCobroSync: [],
    totales: { planilla: { cantidad: 0, facturado: 0, cobrado: 0 }, cobrosync: { cantidad: 0, facturado: 0, cobrado: 0 } },
    ahora: ahora_(),
  };
  CAMPOS.forEach(function (k) { resultado.porCampo[k.campo] = 0; });
  var MAX = 3000;
  var sumar = function (t, c) {
    t.cantidad++;
    if (c.estado !== 'anulada') t.facturado += Number(c.total) || 0;
    if (c.estado === 'cobrada') t.cobrado += Number(c.total) || 0;
  };
  var fila = function (c) { return { ref: texto(c.ref), comprobante: numero(c), fecha: c.fecha, sucursal: c.sucursal, compania: c._compania || nombres[c.aseguradoraId] || c.aseguradoraId, importe: Number(c.total) || 0 }; };

  lista.forEach(function (p) {
    if (!esDelPiloto(p.sucursal)) { resultado.omitidas++; return; }
    sumar(resultado.totales.planilla, p);
    var clave = p.ref ? 'ref:' + p.ref : 'id:' + p.id;
    var c = porClave[clave];
    if (!c) { if (resultado.soloPlanilla.length < MAX) resultado.soloPlanilla.push(fila(p)); return; }
    vistas[clave] = true;
    sumar(resultado.totales.cobrosync, c);
    resultado.comparadas++;
    var difs = [];
    CAMPOS.forEach(function (k) {
      var a = k.de(p), b = k.de(c);
      var igual = k.igual ? k.igual(a, b) : a === b;
      if (igual) return;
      resultado.porCampo[k.campo]++;
      difs.push({ campo: k.campo, planilla: k.ver ? k.ver(a, p) : a, cobrosync: k.ver ? k.ver(b, c) : b });
    });
    if (!difs.length) { resultado.iguales++; return; }
    resultado.conDiferencias++;
    if (resultado.diferencias.length < MAX) {
      var f = fila(p);
      f.campos = difs;
      resultado.diferencias.push(f);
    }
  });
  actuales.forEach(function (c) {
    var clave = c.ref ? 'ref:' + c.ref : 'id:' + c.id;
    if (vistas[clave] || !esDelPiloto(c.sucursal)) return;
    if (resultado.soloCobroSync.length < MAX) resultado.soloCobroSync.push(fila(c));
  });
  resultado.cantidadSoloCobroSync = actuales.filter(function (c) { return !vistas[c.ref ? 'ref:' + c.ref : 'id:' + c.id] && esDelPiloto(c.sucursal); }).length;
  return resultado;
}

/** "02-01-26", "02/01/26" o "02/01/2026" → "2026-01-02" (como se ve en la planilla) */
function fechaPlanilla_(v) {
  var m = /^\s*(\d{1,2})[-\/](\d{1,2})[-\/](\d{2}|\d{4})\s*$/.exec(String(v || ''));
  if (!m) return null;
  return (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}

/** "3.222.184,35", "(1.156.894,74)" o "$ 1.000" → número */
function importePlanilla_(v) {
  var t = String(v || '').trim();
  var negativo = t.charAt(0) === '-' || (t.charAt(0) === '(' && t.charAt(t.length - 1) === ')');
  var n = Number(t.replace(/[^\d,]/g, '').replace(',', '.'));
  return isFinite(n) ? (negativo ? -n : n) : 0;
}

function slugPlanilla_(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function sumarDias_(fecha, dias) {
  var d = new Date(fecha + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + Number(dias || 0));
  return Utilities.formatDate(d, 'UTC', 'yyyy-MM-dd');
}

function actualizarMiPlanilla() {
  exigirAdministradora_();
  if (!config_('planillaControlId')) throw new Error('Falta el id de la planilla de control en la pestaña Config (planillaControlId).');
  return { completadas: actualizarPlanillaDeControl(), ahora: ahora_() };
}

function completarDiario_(libro) {
  var hoja = libro.getSheetByName(config_('pestanaDiario') || 'Diario');
  if (!hoja || hoja.getLastRow() < 2) return 0;
  var ultima = hoja.getLastRow();
  var primera = COLUMNAS_DIARIO.siniestro;
  var refs = hoja.getRange(1, COLUMNAS_DIARIO.ref, ultima, 1).getValues();
  var bloque = hoja.getRange(1, primera, ultima, COLUMNAS_DIARIO.observaciones - primera + 1);
  var valores = bloque.getValues();
  var formulas = bloque.getFormulas();
  var filaDeRef = {};
  refs.forEach(function (f, i) { var r = refTexto_(f[0]); if (/^\d+$/.test(r) && !filaDeRef[r]) filaDeRef[r] = i; });

  var comprobantes = leerHoja_(HOJAS.comprobantes);
  var porId = {};
  comprobantes.forEach(function (c) { porId[c.id] = c; });
  // Lo que hay que escribir se junta y se escribe de a tramos seguidos por columna: celda por celda,
  // la primera vez (miles de siniestros) tardaba más de lo que Google deja correr y no terminaba
  var porEscribir = {};
  var cambios = 0;
  comprobantes.forEach(function (c) {
    var i = filaDeRef[refTexto_(c.ref)];
    if (i === undefined) return;
    // tipo: 'fecha', 'texto' (se escribe como texto, para que no lo cambie la planilla) o 'marca'
    var poner = function (columna, valor, tipo, soloSiVacia) {
      if (!valor) return; // nunca se borra lo que ya está
      var j = columna - primera;
      if (formulas[i][j]) return; // nunca se pisa una fórmula
      var actual = valores[i][j];
      if (soloSiVacia && String(actual).trim() !== '') return;
      var igual = tipo === 'fecha' ? fechaDeCelda_(actual) === valor : String(actual).trim().toUpperCase() === String(valor).toUpperCase();
      if (igual) return;
      (porEscribir[columna] = porEscribir[columna] || {})[i] = tipo === 'fecha' ? fechaParaCelda_(valor) : tipo === 'texto' ? "'" + valor : valor;
      valores[i][j] = valor;
      cambios++;
    };
    // El siniestro se completa si la celda está vacía; si Cobranzas lo corrigió en CobroSync, se reemplaza
    var siniestroCorregido = (c.eventos || []).some(function (e) { return e.area === 'auditoria' && /^Siniestro: /.test(e.texto || ''); });
    poner(COLUMNAS_DIARIO.siniestro, c.siniestro, 'texto', !siniestroCorregido);
    if (c.tipo === 'FC') {
      poner(COLUMNAS_DIARIO.drive, c.fechaAprobacion, 'fecha');
      poner(COLUMNAS_DIARIO.presentacion, c.fechaPresentacion, 'fecha');
      poner(COLUMNAS_DIARIO.cobro, c.fechaCobro, 'fecha');
      poner(COLUMNAS_DIARIO.anula, c.estado === 'anulada' ? 'X' : null, 'marca');
      // Lo que informó la sucursal sobre una nota de crédito para esta factura
      if (c.anulacionInformada && c.anulacionInformada.motivo) poner(COLUMNAS_DIARIO.observaciones, 'NC informada: ' + c.anulacionInformada.motivo, 'texto', true);
    } else if (c.tipo === 'NC') {
      var f = c.ncReferencia ? porId[c.ncReferencia] : null;
      if (f && f.ref) poner(COLUMNAS_DIARIO.refAnulada, refTexto_(f.ref), 'texto', true);
      poner(COLUMNAS_DIARIO.observaciones, motivoNc_(c, f), 'texto', true);
    }
  });
  var nota = 'Completado por CobroSync el ' + hoy_().split('-').reverse().join('/');
  Object.keys(porEscribir).forEach(function (columna) {
    var filas = Object.keys(porEscribir[columna]).map(Number).sort(function (a, b) { return a - b; });
    var desde = 0;
    for (var k = 1; k <= filas.length; k++) {
      if (k < filas.length && filas[k] === filas[k - 1] + 1) continue;
      var tramo = filas.slice(desde, k).map(function (i) { return [porEscribir[columna][i]]; });
      var rango = hoja.getRange(filas[desde] + 1, Number(columna), tramo.length, 1);
      rango.setValues(tramo);
      // Una nota en cada celda (el triangulito de la esquina): así se distingue lo que escribió CobroSync
      try { rango.setNotes(tramo.map(function () { return [nota]; })); } catch (e) { /* sin nota igual sirve */ }
      desde = k;
    }
  });
  return cambios;
}

/** El motivo de una NC que informó la sucursal (en la NC o en la factura que anula), para Observaciones. */
function motivoNc_(nc, factura) {
  var ev = (nc.eventos || []).filter(function (e) { return /^Motivo de la nota de crédito: /.test(e.texto); }).pop();
  if (ev) return ev.texto.replace(/^Motivo de la nota de crédito: /, '').split('. ')[0];
  if (factura && factura.anulacionInformada && factura.anulacionInformada.motivo) return factura.anulacionInformada.motivo;
  var ev2 = (factura ? factura.eventos || [] : []).filter(function (e) { return e.tipo === 'nota_credito' && e.area === 'sucursal'; }).pop();
  return ev2 ? ev2.texto : '';
}

function refTexto_(v) {
  return String(v === null || v === undefined ? '' : v).trim().replace(/\.0+$/, '');
}

/** "2026-10-30" → fecha de la hoja (al mediodía, para que ningún huso horario la corra de día). */
function fechaParaCelda_(iso) {
  var p = String(iso).split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12);
}

/**
 * El siniestro como se guarda: dos números largos separados por guion ("0042605268-0042584578", así lo da
 * Allianz) → el segundo. (La misma regla que limpiarSiniestro en src/domain/siniestros.ts.)
 */
function limpiarSiniestro_(texto) {
  var t = String(texto === null || texto === undefined ? '' : texto).trim();
  var m = t.match(/^[A-Za-z]?\d{8,}\s*[-\/]\s*[A-Za-z]?(\d{8,})$/);
  return m ? m[1] : t;
}

/** El nombre original del archivo (sin la ruta ni caracteres raros); si viene vacío, el de reserva. */
function nombreDeArchivo_(nombre, reserva) {
  var n = String(nombre || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f]/g, '').trim();
  return n || reserva;
}

/**
 * ¿El nombre del archivo tiene el punto de venta y el número de esta factura? Con o sin ceros adelante,
 * separados por guion, espacio, punto o barra: "21-20755", "0021 00020755", "21.20755". Pegados no:
 * podría ser un siniestro. (La misma regla que src/domain/archivos.ts.)
 */
function nombreTieneFactura_(nombre, pv, numero) {
  var base = String(nombre).replace(/\.[a-z0-9]+$/i, '');
  var runs = base.match(/\d+/g) || [];
  for (var i = 0; i < runs.length; i++) {
    if (i + 1 < runs.length && Number(runs[i]) === Number(pv) && Number(runs[i + 1]) === Number(numero)) return true;
  }
  return false;
}

/** Lo que hay en una celda de fecha → "AAAA-MM-DD" (acepta fecha, "30/10/2026" o "30-10-26"). */
function fechaDeCelda_(v) {
  if (v instanceof Date) return fechaIso_(v);
  var m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})$/.exec(String(v).trim());
  if (!m) return '';
  var a = m[3].length === 2 ? '20' + m[3] : m[3];
  return a + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}

/** Texto del Excel del ERP → valor para la hoja: fechas como fecha, importes como número, el resto igual. */
function valorDeCelda_(v) {
  var t = String(v === null || v === undefined ? '' : v).trim();
  if (t === '') return '';
  var f = fechaDeCelda_(t);
  if (f) return fechaParaCelda_(f);
  if (/^-?\(?\d{1,3}(\.\d{3})+(,\d+)?\)?$|^-?\(?\d+,\d+\)?$/.test(t)) {
    var n = Number(t.replace(/[()]/g, '').replace(/\./g, '').replace(',', '.'));
    return /\(/.test(t) ? -Math.abs(n) : n;
  }
  if (/^-?(0|[1-9]\d{0,14})$/.test(t)) return Number(t); // sin ceros adelante (esos quedan como texto)
  return t;
}

// ── Instalación (se corren una vez, desde el editor de Apps Script) ───────────

/** Crea las pestañas con sus encabezados y la configuración inicial. */
function configurarPlanilla() {
  Object.keys(HOJAS).forEach(function (k) {
    var h = HOJAS[k];
    var hoja = SpreadsheetApp.getActive().getSheetByName(h.nombre) || SpreadsheetApp.getActive().insertSheet(h.nombre);
    if (hoja.getLastRow() === 0) {
      // Todo como texto: así Google no convierte fechas, CUIT, siniestros ni referencias por su cuenta
      hoja.getRange(1, 1, hoja.getMaxRows(), h.columnas.length).setNumberFormat('@');
      hoja.getRange(1, 1, 1, h.columnas.length).setValues([h.columnas]).setFontWeight('bold');
      hoja.setFrozenRows(1);
    } else if (hoja.getLastColumn() < h.columnas.length) {
      // Columnas nuevas de una versión más reciente: se agregan al final
      var desde = hoja.getLastColumn() + 1;
      hoja.getRange(1, desde, hoja.getMaxRows(), h.columnas.length - desde + 1).setNumberFormat('@');
      hoja.getRange(1, 1, 1, h.columnas.length).setValues([h.columnas]).setFontWeight('bold');
    }
  });
  var cfg = hoja_(HOJAS.config);
  if (cfg.getLastRow() >= 2) {
    var claves = cfg.getRange(2, 1, cfg.getLastRow() - 1, 1).getValues().map(function (f) { return f[0]; });
    CONFIG_INICIAL.forEach(function (f) { if (claves.indexOf(f[0]) < 0) cfg.appendRow(f); });
  }
  var config = hoja_(HOJAS.config);
  if (config.getLastRow() < 2) config.getRange(2, 1, CONFIG_INICIAL.length, 3).setValues(CONFIG_INICIAL);
  CACHE_HOJAS_ = {};
}

/** Programa los avisos diarios (8 h); el resumen de los viernes sale con la lectura de cada hora. */
function instalarDisparadores() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('avisosDiarios').timeBased().everyDays(1).atHour(8).create();
  ScriptApp.newTrigger('actualizarPlanillaDeControl').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('hacerBackups').timeBased().everyDays(1).atHour(3).create();
}

// ── Backups ─────────────────────────────────────────────────────────────────

/**
 * Copias de la planilla "CobroSync · Datos" (todas las pestañas) en la carpeta "CobroSync · Backups",
 * dentro de la carpeta de documentos. Se hacen solas cada madrugada: la diaria siempre, la semanal los
 * domingos y la mensual el día 1. Las más viejas de cada tipo pasan a la papelera (se pueden recuperar
 * de ahí 30 días). Los documentos (PDF) no se copian ni se tocan: quedan siempre donde están.
 */
var BACKUPS_ = {
  carpeta: 'CobroSync · Backups',
  prefijo: 'CobroSync · Datos · ',
  guardar: { diario: 7, semanal: 4, mensual: 12, manual: 10 },
};

function carpetaBackups_() {
  return subcarpeta_(DriveApp.getFolderById(config_('carpetaDriveId')), BACKUPS_.carpeta);
}

/** Una copia de un tipo y, después, se dejan solo las más nuevas de ese tipo. */
function copiaDeBackup_(carpeta, tipo, fecha) {
  var nombre = BACKUPS_.prefijo + tipo + ' ' + fecha;
  var original = DriveApp.getFileById(SpreadsheetApp.getActive().getId());
  var copia = original.makeCopy(nombre, carpeta);
  var deEseTipo = [];
  var it = carpeta.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (f.getName().indexOf(BACKUPS_.prefijo + tipo + ' ') === 0) deEseTipo.push(f);
  }
  deEseTipo.sort(function (a, b) { return a.getName() < b.getName() ? 1 : a.getName() > b.getName() ? -1 : 0; }); // más nuevas primero
  deEseTipo.slice(BACKUPS_.guardar[tipo]).forEach(function (f) { f.setTrashed(true); });
  return { nombre: nombre, url: copia.getUrl() };
}

/** Lo corre el disparador de cada madrugada (ver instalarDisparadores). */
function hacerBackups() {
  var carpeta = carpetaBackups_();
  var hoy = hoy_();
  var dia = new Date(hoy + 'T12:00:00Z');
  var tipos = ['diario'];
  if (dia.getUTCDay() === 0) tipos.push('semanal');
  if (dia.getUTCDate() === 1) tipos.push('mensual');
  var hechos = tipos.map(function (t) { return copiaDeBackup_(carpeta, t, hoy); });
  PropertiesService.getScriptProperties().setProperty('ultimoBackup', ahora_());
  return hechos;
}

/** Botón "Hacer un backup ahora" (Ajustes). Solo la administradora. */
function hacerBackupAhora() {
  exigirAdministradora_();
  var hecho = copiaDeBackup_(carpetaBackups_(), 'manual', ahora_().slice(0, 16).replace('T', ' '));
  PropertiesService.getScriptProperties().setProperty('ultimoBackup', ahora_());
  return hecho;
}

/** Los backups que hay, de los más nuevos a los más viejos. Solo la administradora. */
function listarBackups() {
  exigirAdministradora_();
  var lista = [];
  var it = carpetaBackups_().getFiles();
  while (it.hasNext()) {
    var f = it.next();
    var nombre = f.getName();
    if (nombre.indexOf(BACKUPS_.prefijo) !== 0) continue;
    var resto = nombre.slice(BACKUPS_.prefijo.length);
    var tipo = resto.split(' ')[0];
    lista.push({ nombre: nombre, tipo: tipo, fecha: resto.slice(tipo.length + 1), url: f.getUrl() });
  }
  lista.sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; });
  var disparador = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'hacerBackups'; });
  return { backups: lista, ultimo: PropertiesService.getScriptProperties().getProperty('ultimoBackup') || '', automatico: disparador };
}

// ── Utilidades ──────────────────────────────────────────────────────────────

function usuarioActual_() {
  var email = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  var dominio = String(config_('dominio') || '').toLowerCase();
  if (!email || (dominio && email.split('@')[1] !== dominio)) throw errorAcceso_('dominio', email);
  var u = usuarios_().filter(function (x) { return String(x.email).toLowerCase() === email; })[0];
  if (!u) throw errorAcceso_('usuario', email);
  var textoRol = String(u.rol).toLowerCase();
  // Administradora (o desarrolladora): trabaja como Cobranzas y además maneja los Ajustes y mira como los demás
  var admin = /^(admin|desarroll)/.test(textoRol);
  var rol = textoRol.indexOf('geren') === 0 ? 'gerencia' : admin || /^(audit|cobran)/.test(textoRol) ? 'auditoria' : 'sucursal';
  if (rol === 'sucursal' && !u.sucursal) throw errorAcceso_('sucursal', email);
  // Cobranzas con una sucursal en Usuarios: además escanea la documentación de esa sucursal (la suya)
  return {
    email: email, nombre: u.nombre || email, rol: rol, sucursal: rol === 'sucursal' ? nombreSucursal_(u.sucursal) : null,
    sucursalPropia: rol === 'auditoria' && u.sucursal ? nombreSucursal_(u.sucursal) : null,
    administradora: rol === 'auditoria' && (admin || sinAdministradora_(email)),
    // Sucursal que además ve el control de las compañías de todo el grupo (rol "Sucursal + compañías")
    veCompanias: rol === 'sucursal' && /compa/.test(textoRol),
  };
}

/** Sucursales con un usuario "Sucursal + compañías" (para el Ver como de la administradora). */
function sucursalesConCompanias_() {
  return usuarios_().filter(function (x) {
    var t = String(x.rol).toLowerCase();
    return x.sucursal && !/^(admin|desarroll|audit|cobran|geren)/.test(t) && /compa/.test(t);
  }).map(function (x) { return nombreSucursal_(x.sucursal); });
}

/**
 * Mientras nadie tiene el rol Administradora en Usuarios, sigue valiendo lo de antes: la cuenta del
 * correo de soporte (o, si tampoco está cargado, cualquiera de Cobranzas, para la primera configuración).
 */
function sinAdministradora_(email) {
  var hay = usuarios_().some(function (x) { return /^(admin|desarroll)/.test(String(x.rol).toLowerCase()); });
  if (hay) return false;
  var soporte = String(config_('correoSoporte') || '').trim().toLowerCase();
  return !soporte || soporte === email;
}

/** Ajustes, compañías y planilla: solo la administradora. */
function exigirAdministradora_() {
  var u = usuarioActual_();
  if (!u.administradora) throw new Error('Esto lo cambia solo la administradora.');
  return u;
}

/** Si la pestaña es de una versión anterior, le agrega al final los encabezados de las columnas nuevas. */
function agregarColumnasNuevas_(hoja, h) {
  var ultima = hoja.getLastColumn();
  if (ultima >= h.columnas.length) return;
  hoja.getRange(1, ultima + 1, hoja.getMaxRows(), h.columnas.length - ultima).setNumberFormat('@');
  hoja.getRange(1, 1, 1, h.columnas.length).setValues([h.columnas]).setFontWeight('bold');
}

function hoja_(h) {
  var hoja = SpreadsheetApp.getActive().getSheetByName(h.nombre);
  if (!hoja) throw new Error('Falta la pestaña "' + h.nombre + '". Falta correr configurarPlanilla().');
  return hoja;
}

function leerHoja_(h) {
  var hoja = hoja_(h);
  if (hoja.getLastRow() < 2) return [];
  return hoja.getRange(2, 1, hoja.getLastRow() - 1, h.columnas.length).getValues()
    .filter(function (f) { return String(f[0]) !== ''; })
    .map(function (f) { return filaAObjeto_(h, f); });
}

/** Lee una celda con JSON; si está vacía o no es JSON válido, devuelve el valor por defecto (no se traba). */
function leerJson_(v, porDefecto) {
  if (!v) return porDefecto;
  try { return JSON.parse(v); } catch (e) { return porDefecto; }
}

/**
 * Fecha de la planilla → "aaaa-mm-dd" en hora de Buenos Aires (UTC−3, sin horario de verano).
 * Se calcula a mano: Utilities.formatDate tarda mucho cuando son miles de celdas (era casi todo el
 * tiempo del ingreso).
 */
function fechaIso_(d) {
  var t = new Date(d.getTime() - 3 * 3600 * 1000);
  return t.getUTCFullYear() + '-' + ('0' + (t.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + t.getUTCDate()).slice(-2);
}

function filaAObjeto_(h, fila) {
  var o = {};
  h.columnas.forEach(function (col, i) {
    var v = fila[i];
    if (v instanceof Date) {
      // Un siniestro que la planilla había tomado por fecha: se nota para repararlo con la planilla de control
      if (col === 'siniestro') o._siniestroDanado = true;
      v = fechaIso_(v);
    }
    // Un error de fórmula en la celda (#N/A, #REF!…) se toma como vacío: no puede trabar la plataforma
    if (typeof v === 'string' && /^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|ERROR!)/.test(v)) v = '';
    if (COLUMNAS_JSON.indexOf(col) >= 0) v = leerJson_(v, col === 'compromiso' || col === 'anulacionInformada' || col === 'refacturacion' || col === 'pausa' || col === 'pasos' ? null : []);
    // La firma ya no es un documento aparte (va en la orden firmada)
    if (col === 'documentos' && Array.isArray(v)) v = v.filter(function (d) { return d && d.tipo !== 'firma'; });
    else if (COLUMNAS_NUMERO.indexOf(col) >= 0) v = v === '' ? 0 : Number(v);
    else if (COLUMNAS_NUMERO_OPCIONAL.indexOf(col) >= 0) v = v === '' ? null : Number(v);
    else if (col === 'ncInformada') v = v === '' ? null : v === true || v === 'TRUE' || v === 'SI';
    else if (col === 'pausada' || col === 'presentaSucursal') v = v === true || /^(si|true)$/i.test(String(v));
    else if (col === 'recibeFce') v = v === '' || v === null || v === undefined ? null : !/^(no|false)$/i.test(String(v));
    else if (v === '') v = null;
    else if (typeof v === 'number') v = String(v);
    o[col] = v;
  });
  if (o.observaciones === null) o.observaciones = '';
  if (o.siniestro === null) o.siniestro = '';
  if (o.patente === null) o.patente = '';
  return o;
}

/**
 * Columnas que son texto aunque parezcan número o fecha. Google Sheets convierte solo lo que escribimos:
 * "20 02 92907" lo guardaba como la fecha 20/02/92907 y "004250654891" perdía los ceros de adelante.
 * Con un apóstrofo adelante, la planilla lo guarda tal cual (el apóstrofo no queda en el dato).
 */
var COLUMNAS_TEXTO = ['ref', 'siniestro', 'patente', 'observaciones'];

function escribirFila_(hoja, h, fila, o) {
  var valores = h.columnas.map(function (col) {
    if (col === 'actualizado') return ahora_();
    var v = o[col];
    if (COLUMNAS_JSON.indexOf(col) >= 0) return v === null || v === undefined ? '' : JSON.stringify(v);
    if (h === HOJAS.comprobantes && COLUMNAS_TEXTO.indexOf(col) >= 0 && typeof v === 'string' && v !== '') return "'" + v;
    return v === null || v === undefined ? '' : v;
  });
  if (fila) hoja.getRange(fila, 1, 1, valores.length).setValues([valores]);
  else hoja.appendRow(valores);
}

function leerFila_(hoja, fila) {
  return filaAObjeto_(HOJAS.comprobantes, hoja.getRange(fila, 1, 1, HOJAS.comprobantes.columnas.length).getValues()[0]);
}

function ahora_() {
  return new Date().toISOString();
}

function buscarFila_(hoja, id) {
  if (hoja.getLastRow() < 2) return null;
  var ids = hoja.getRange(2, 1, hoja.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return null;
}

function conBloqueo_(fn, espera) {
  var lock = LockService.getScriptLock();
  // Si otro proceso está guardando (la lectura de cada hora, otra persona), se espera; si tarda
  // demasiado, un mensaje en palabras en lugar del error de Google
  if (!lock.tryLock(espera || 30000)) {
    throw new Error('CobroSync está guardando otra cosa en este momento (por ejemplo, la actualización de cada hora). Probá de nuevo en un minuto: no se hizo ningún cambio.');
  }
  try { return fn(); } finally { lock.releaseLock(); }
}

/**
 * Lo leído en esta ejecución (Config y Usuarios), para no ir a la planilla una vez por cada dato.
 * Apps Script arranca de cero en cada llamada, así que nunca queda viejo de una llamada a otra.
 */
var CACHE_HOJAS_ = {};

function config_(clave) {
  if (!CACHE_HOJAS_.config) CACHE_HOJAS_.config = leerHoja_(HOJAS.config);
  var fila = CACHE_HOJAS_.config.filter(function (x) { return x.clave === clave; })[0];
  return fila ? fila.valor : '';
}

function usuarios_() {
  if (!CACHE_HOJAS_.usuarios) CACHE_HOJAS_.usuarios = leerHoja_(HOJAS.usuarios);
  return CACHE_HOJAS_.usuarios;
}

function subcarpeta_(padre, nombre) {
  var it = padre.getFoldersByName(nombre);
  return it.hasNext() ? it.next() : padre.createFolder(nombre);
}

/** Compara nombres de sucursal sin importar mayúsculas, tildes ni espacios de más. */
/**
 * ¿Es la misma sucursal? Sin importar mayúsculas, acentos ni puntos, y con nombres abreviados con la
 * inicial: "A. Thomas" es "Alvarez Thomas" (cada palabra igual, o una es la inicial de la otra).
 */
function mismaSucursal_(a, b) {
  var palabras = function (x) {
    return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(String);
  };
  var pa = palabras(a), pb = palabras(b);
  if (!pa.length || pa.length !== pb.length) return false;
  return pa.every(function (x, i) {
    var y = pb[i];
    return x === y || (x.length === 1 && y.charAt(0) === x) || (y.length === 1 && x.charAt(0) === y);
  });
}

/** El nombre de la sucursal como figura en la pestaña Sucursales (el que usan las facturas). */
function nombreSucursal_(nombre) {
  var s = leerHoja_(HOJAS.sucursales).filter(function (x) { return mismaSucursal_(x.nombre, nombre); })[0];
  return s ? s.nombre : nombre;
}

/** Compañías que presenta cada sucursal (por ejemplo, RDA): no se les pide documentación, sino presentarlas. */
var presentanSucursal_ = null;
function laPresentaLaSucursal_(aseguradoraId) {
  if (!presentanSucursal_) {
    presentanSucursal_ = {};
    leerHoja_(HOJAS.aseguradoras).forEach(function (a) { if (a.presentaSucursal) presentanSucursal_[a.id] = true; });
  }
  return !!presentanSucursal_[aseguradoraId];
}

function esperaALaSucursal_(c) {
  // En pausa: lo resuelve Cobranzas, no cuenta como atrasada para la sucursal
  if (c.pausa) return false;
  if (c.tipo !== 'FC' || c.estado === 'anulada' || c.estado === 'cobrada' || c.fechaPresentacion || (c.anulacionInformada && !c.anulacionInformada.parcial)) return false;
  // La presenta la sucursal: le toca hasta que la marque presentada
  if (laPresentaLaSucursal_(c.aseguradoraId)) return true;
  var docs = c.documentos || [];
  return docs.length === 0 || docs.some(function (d) { return d.estado === 'faltante' || d.estado === 'observado'; });
}

function hoy_() {
  return Utilities.formatDate(new Date(), 'America/Argentina/Buenos_Aires', 'yyyy-MM-dd');
}

function diasEntre_(desde, hasta) {
  return Math.round((new Date(hasta + 'T00:00:00Z') - new Date(String(desde) + 'T00:00:00Z')) / 86400000);
}

function buscarSucursal_(indice, nombre) {
  var claves = Object.keys(indice);
  for (var i = 0; i < claves.length; i++) if (mismaSucursal_(claves[i], nombre)) return indice[claves[i]];
  return {};
}

function indexar_(lista, clave) {
  var o = {};
  lista.forEach(function (x) { o[x[clave]] = x; });
  return o;
}

function agregar_(mapa, clave, valor) {
  (mapa[clave] = mapa[clave] || []).push(valor);
}

function enviar_(para, asunto, cuerpo) {
  var url = config_('urlAplicacion');
  MailApp.sendEmail({
    to: para,
    subject: asunto,
    body: cuerpo + (url ? '\n\nVer en CobroSync: ' + url : '') + '\n\n— Mensaje automático de CobroSync (Cobranzas)',
    name: 'CobroSync · Cobranzas',
  });
}
