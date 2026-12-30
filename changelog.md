# Changelog

Desde la 1.0, el número de versión es el que se ve en la aplicación (junto al logo, en el ingreso y en el manual). Las versiones 0.x fueron el desarrollo previo al lanzamiento.

## Cómo se numeran las versiones

MAYOR.MENOR.ARREGLO (por ejemplo 0.9.2):
- **MAYOR**: un cambio grande en cómo se trabaja. Es 0 mientras dura la prueba piloto; **1.0.0** será el lanzamiento en todas las sucursales.
- **MENOR**: algo nuevo que se suma (una pantalla, una función). Al subirlo, ARREGLO vuelve a 0.
- **ARREGLO**: un error corregido o un detalle.

Cada cambio que se publica sube el número que corresponda (en `src/lib/marca.ts` y `package.json`) y suma su entrada acá. Las entradas marcadas 1.0.0 son anteriores a estas reglas (demo y presentación); el piloto arranca en 0.9.0.

## [0.42.12] - 2026-12-30
- Ingresos: cuando alguien de Cobranzas abre un pago, a la otra le aparece "Lo está conciliando …" en el listado y un aviso arriba si lo abre también. Se suelta al cerrar el pago (o sola a los 20 minutos si se cierra la página). Con Ingresos abierto los cambios se consultan cada 10 segundos.

## [0.42.11] - 2026-12-30
- Planilla de control: si se borra la fecha de cobro de una factura en la planilla y ese cobro había salido de la planilla (no de un pago de Ingresos ni del legajo), al actualizar vuelve a figurar sin cobrar en CobroSync. Lo cobrado en CobroSync no se toca aunque la planilla todavía no lo tenga. Cuando una factura se toma como cobrada desde la planilla, queda anotado en su legajo.

## [0.42.10] - 2026-12-30
- Ingresos, buscador de facturas de un pago: encuentra el número aunque se escriba con ceros adelante (0021-00017059), solo el número (17059) o con el tipo (FC E 21-17059), y por referencia. Si la factura buscada no se puede marcar en ese pago, dice por qué (ya está en otro pago, es de otra compañía, está anulada, figura cobrada hace más de un mes) con acceso al legajo, o que no está cargada en CobroSync.

## [0.42.9] - 2026-12-30
- Para arrepentirse: al guardar un extracto en Ingresos, al enviar los mails de presentación o de siniestro y al enviar un reclamo, el botón espera unos segundos ("Se guarda en 3…", "Se envía en 3…") y mientras tanto "Cancelar" lo frena sin guardar ni enviar nada. Una vez que salió, ya no se puede cancelar (el botón lo indica).

## [0.42.8] - 2026-12-30
- Ingresos, al subir un extracto o los eCheqs: solo se muestran los movimientos nuevos. Los que ya estaban cargados (en cualquier estado, también los conciliados) no aparecen; arriba dice cuántos eran. Los no reconocidos siguen abajo, plegados.

## [0.42.7] - 2026-12-30
- Ingresos: un pago pasa a Conciliados solo cuando se toca "Conciliar". Antes, si se marcaba una factura que ya estaba cobrada a mano, el pago quedaba conciliado solo y desaparecía de la lista. "Deshacer la conciliación" lo vuelve atrás.

## [0.42.6] - 2026-12-30
- En todas las pantallas (Saldos, Reclamos, Presentar, Resumen, legajo, mails de aviso) las facturas figuran por su importe original. Una nota de crédito parcial no cambia el importe: queda como aviso ("tiene NC parcial por…"). Los totales del sector (pendiente, vencido, previsto) siguen descontando las NC para que cierren con lo facturado y cobrado.

## [0.42.5] - 2026-12-30
- Ingresos: cada comprobante cuenta en el pago por su importe original. Antes, una factura con una NC parcial figuraba por el importe menos la NC y el pago no cerraba. Si la compañía descontó la NC, se marca la NC en el pago; la factura muestra que tiene NC, como aviso. También se pueden marcar las NC vinculadas a una factura.
- Lista de facturas de un pago: un clic en la fila solo la elige (resaltada) para moverse con las flechas; se tilda únicamente con el recuadro. Cada fila tiene un botón para abrir el legajo. Al cambiar de solapa (por ejemplo, de Todas a Marcadas) se borra lo escrito en el buscador.

## [0.42.4] - 2026-12-29
- Mails de presentación, de siniestro no habilitado y de reclamo: traen el texto predeterminado, pero con "Editar el mail" se cambian el asunto y el texto antes de enviarlo (solo ese mail; lo guardado en Correos no cambia). "Volver al texto predeterminado" deshace los cambios.

## [0.42.3] - 2026-12-29
- Ingresos: en la lista de facturas de un pago se sube y se baja con las flechas del teclado, y la fila donde se está parado queda resaltada. Con la barra espaciadora se marca o desmarca. Se empieza con un clic en la lista.

## [0.42.2] - 2026-12-29
- Ingresos: en un pago también se pueden marcar las notas de crédito que la compañía descontó (filtro "Notas de crédito"). Restan del total para que el pago cierre; al conciliar queda anotado en cada NC que se descontó en ese pago. No aparecen las NC que ya están descontadas de una factura sin cobrar.

## [0.42.1] - 2026-12-23
- Los importes que se escriben a mano (retenciones de un pago, cobro parcial, notas de crédito, monto de la orden) llevan los decimales con punto: 1256558.65. Si se pega uno con coma (1.256.558,65) también se entiende.
- Ingresos: un pago conciliado muestra solo las facturas que entraron en él, sin filtros ni buscador. Un pago con facturas ya marcadas (por ejemplo, un pago esperado) se abre mostrando las marcadas; se pueden cambiar.
- Ingresos: "Deshacer la conciliación" en un pago conciliado: las facturas que pasó a cobradas vuelven a figurar sin cobrar (queda anotado en cada una) y el pago se puede corregir y volver a conciliar.

## [0.42.0] - 2026-12-22
- Notas de crédito, caso completo en Revisar: junto a la NC se ven los PDF de la factura que motivó la NC y de la factura nueva (con sus órdenes). Se elige la factura que motivó la NC (CobroSync propone por importe), la factura nueva si se refacturó (primero las del mismo siniestro) y qué se hace: cruzar con la nueva (la nueva queda anulada y se anota la diferencia por anulación / refacturación), presentar la NC y la nueva, presentar la NC, o no se presenta. La factura nueva puede usar la orden firmada de la original. "Aprobar el caso" aplica todo junto.
- En el legajo de la NC se ve cómo se resolvió el caso.

## [0.41.0] - 2026-12-22
- Ingresos, pantalla reorganizada para el uso diario: arriba a la derecha, chicos, "Pago esperado" y "Subir extracto o eCheqs". Las tarjetas pasan a ser solapas que filtran la tabla: Pendientes (la que se abre), Sin identificar, Esperando retenciones, Faltan retenciones o no cierra, Listos para conciliar, Esperando el ingreso del pago, Conciliados y Todos; las que piden hacer algo se resaltan. Los totales (ingresado en el mes, eCheqs con pago a futuro) y la fecha de inicio, con un ícono de calendario, quedan a la derecha en chico.

## [0.40.6] - 2026-12-22
- Ingresos: los avisos de "Listo" se borran solos a los 8 segundos, y los de error a los 20.

## [0.40.5] - 2026-12-22
- Ingresos: un pago identificado sin facturas figura "Esperando retenciones" (el detalle del pago llega con ellas). Con facturas marcadas y sin las retenciones cargadas: "Faltan cargar las retenciones".

## [0.40.4] - 2026-12-22
- Ingresos: estados con otros nombres: "Esperando el ingreso del pago", "Esperando retenciones", "Listo para conciliar", "Conciliado" y "No cierra" (siguen "Sin identificar" y "Sin facturas"). El botón dice "Conciliar: pasar las facturas a cobradas".
- Ingresos: después de "Marcar" (números pegados) o "Marcar las que se ven", la lista pasa a "Marcadas" para ver lo que quedó elegido. "Cobrada dd/mm/aa" ya no se superpone con el siniestro.

## [0.40.3] - 2026-12-22
- Ingresos: la ficha de un pago y la vista previa del extracto se cierran solo con la cruz (ya no al hacer clic afuera, por ejemplo al seleccionar texto). Botón "Guardar y cerrar": espera a que se guarde lo último y confirma que quedó guardado.
- Copiar (referencias de un pago, mails y datos de las compañías, textos de mails): si el navegador no deja usar el portapapeles dentro de Google, se copia de otra forma. Si tampoco se puede, las referencias quedan a la vista y seleccionadas para copiarlas con Ctrl+C.

## [0.40.2] - 2026-12-22
- Ingresos: en cada pago se pueden marcar también las facturas que ya se pusieron cobradas a mano en el último mes y no tienen pago asociado (filtro "Ya cobradas"), para cruzar los pagos de antes de usar los ingresos.
- Ingresos: el botón "Unir" muestra "Uniendo…" mientras trabaja y no se puede volver a tocar. Al terminar se abre el pago ya unido (con sus facturas y retenciones) y avisa que quedó unido.

## [0.40.1] - 2026-12-22
- Pagos esperados: los une el servidor al guardar el extracto (por compañía e importe, con margen de $100), aunque quien lo sube tuviera la pantalla abierta desde antes. El pago esperado guarda lo que tiene que ingresar. Antes de leer un extracto se actualiza la lista.
- Al guardar un extracto se lista qué pagos entraron (compañía e importe) y cuáles se unieron a su pago esperado.

## [0.40.0] - 2026-12-22
- Ingresos: "Pago esperado", para cuando las retenciones llegan antes que el pago al banco. Se elige la compañía, se marcan las facturas (con sus referencias para copiar) y se cargan las retenciones; muestra cuánto tiene que ingresar.
- Al subir el extracto, el pago de esa compañía por ese importe (con margen de $100) se une solo al pago esperado y conserva sus facturas y retenciones. Si no coincide, en el pago del banco aparece el pago esperado de la compañía con el botón "Unir".

## [0.39.3] - 2026-12-22
- Ingresos: los eCheqs cargados con la versión anterior (con la fecha de pago como fecha) se borran solos al entrar, si todavía no se usaron. Al volver a subir el Excel de aceptados se cargan solo los recibidos desde la fecha de inicio.
- eCheqs: se lee bien el número de cheque aunque el banco escriba mal la "º" del encabezado.

## [0.39.2] - 2026-12-22
- eCheqs: la fecha del pago es la de recepción del cheque (la que trae el archivo, la de emisión) y aparte se muestra su fecha de pago (desde ese día se puede depositar, hasta 30 días después). La fecha de inicio se aplica a la recepción: los cheques recibidos antes (ya conciliados) no aparecen. Al volver a subir el archivo, los eCheqs ya cargados se corrigen solos.
- Las facturas pagadas con eCheq quedan cobradas el día que se recibió el cheque, y en el legajo figura la fecha de pago del cheque. En Ingresos, tarjeta nueva "eCheqs con pago a futuro". El depósito de un eCheq ya cargado, cuando aparece en el extracto (hasta 40 días después de su fecha de pago), no se vuelve a cargar.

## [0.39.1] - 2026-12-22
- Ingresos: una diferencia de hasta $100 entre las retenciones y la diferencia del pago se acepta (redondeos de la compañía); se muestra cuánto es.

## [0.39.0] - 2026-12-22
- Ingresos: las retenciones se cargan por impuesto (Ganancias, Ingresos Brutos, SUSS, IVA y Otras) y se suman solas. Mientras se escriben, avisa si cierran con la diferencia o cuánto falta o sobra.
- Ya no aparece "undefined" en las retenciones de un pago sin cargar.

## [0.38.2] - 2026-12-22
- Ingresos: la ficha de un pago ocupa casi toda la pantalla, sin barra para correr al costado; la lista de facturas es más alta.

## [0.38.1] - 2026-12-22
- Ingresos muestra cuándo está trabajando: "Cargando los ingresos…", "Leyendo el archivo…", "Guardando…" en el extracto y la fecha de inicio, y en cada pago "Guardando…" / "Guardado".
- Los ingresos se guardan con su propia espera: ya no quedan trabados mientras corre la actualización de cada hora. Al entrar se valida la cuenta una sola vez.

## [0.38.0] - 2026-12-22
- Ingresos: se puede subir el Excel de eCheqs aceptados. Las compañías se reconocen por el CUIT del emisor; cada cheque es un pago con fecha de cobro = fecha de pago del cheque, y no se repite (CheqID). Las facturas se marcan y se copian las referencias ya; pasan a cobradas recién el día de pago.
- Cuando el cheque se acredita en el extracto del banco, ese crédito no se vuelve a cargar.

## [0.37.1] - 2026-12-22
- Extracto del BBVA: se leen las dos hojas, "Movimientos Históricos" (hasta ayer) y "Movimientos del Día" (hoy). Antes, si el archivo venía como .xlsx, se leía solo la del día. El mismo movimiento no se repite al pasar de una hoja a otra.
- Los pagos a proveedores por Datanet aparecen en "Parecen de compañías" (el BBVA no trae en el Excel quién los manda: la compañía se elige a mano).

## [0.37.0] - 2026-12-22
- Ingresos: se elige desde qué fecha se usan; lo anterior (ya conciliado en Quiter) no se carga ni se muestra, aunque venga en el extracto.
- En cada pago, las facturas se filtran por Vencidas / Al día / Sin presentar / Marcadas, con la Ref. a la vista. "Marcar las que se ven" y "Desmarcar las que se ven". Con las marcadas: "Copiar las referencias" (una por renglón, para conciliar en Quiter) y Excel del pago.

## [0.36.5] - 2026-12-22
- Los números del menú cuentan lo mismo que muestra cada pantalla. Presentar: sin las en pausa, sin las que no tienen sus PDF en CobroSync y sin las anuladas o con anulación informada (lo mismo en el aviso de Inicio). Revisar, Seguimiento y Reclamos cuentan todas las sucursales, como sus tablas.

## [0.36.4] - 2026-12-22
- Siniestro no habilitado: el mail va con el PDF de la factura adjunto y nombra la plataforma donde no figura (se escribe al enviar y se recuerda por compañía; dato nuevo {plataforma} en Correos). Se pueden sumar imágenes a cada mail (la captura del error), con el botón o pegándolas con Ctrl+V. Si quedó guardado el texto anterior, se usa el nuevo.
- Datos de las compañías: cada mail o enlace tiene un botón para copiarlo; con varios mails, "Copiar todos".

## [0.36.3] - 2026-12-22
- Notas de crédito informadas por la sucursal: el aviso va arriba de todo en el legajo, en naranja, con quién lo informó. Muestra la NC de Quiter que corresponde (número, fecha, importe, PDF y su legajo) o avisa que todavía no entró. "Confirmar anulación" la vincula con esa NC; "No corresponde" pide el motivo y se lo avisa a la sucursal.
- Presentar: una factura con anulación informada ya no aparece (tampoco si era un reenvío). Arriba se avisa cuántas NC informadas hay para revisar, con la lista.

## [0.36.2] - 2026-12-21
- Los días que se muestran desde la factura (legajo, Control diario y su Excel, columna Días de Presentar) ahora son hábiles: de lunes a viernes, sin descontar feriados. Los plazos del semáforo no cambian.

## [0.36.1] - 2026-12-21
- Presentar, dentro de una compañía: buscador por siniestro, número o patente (el siniestro coincide aunque tenga guiones o ceros de menos). Las facturas que comparten siniestro muestran "N con este siniestro": al tocarlo quedan solo esas, para tildarlas y cargarlas juntas (Utrace). "Elegir todas" toma solo las que se ven.

## [0.36.0] - 2026-12-21
- Presentar y legajo: "Deshacer la presentación" para una factura marcada presentada por error. Vuelve a Presentar y se borra la fecha de presentación de la pestaña Diario de la planilla de control (si no, la actualización de cada hora la volvía a marcar). En Presentar, abajo, "Presentadas hoy" lista las del día con quién las marcó.
- Pedidos a la sucursal: lo que escribió Cobranzas se puede editar mientras la sucursal no contestó (queda "corregido"). En pausa: el comentario también se puede editar.
- Informe semanal: el Excel del detalle pendiente de las sucursales suma la columna "Ref." y los días van sin decimales.

## [0.35.30] - 2026-12-18
- Presentar: las reservas al tildar ya no esperan a la actualización de cada hora (que dejaba "CobroSync ocupado" varios minutos): se guardan aparte, con su propio bloqueo, y son más rápidas. Las de la otra persona llegan con la consulta de cada 10 segundos.

## [0.35.29] - 2026-12-17
- Presentar: al tildar, la factura dice "Reservando…" hasta que el servidor confirma, y mientras tanto no se puede descargar, mandar ni marcar con ella. Si no se puede confirmar, se destilda con aviso. Con una compañía abierta, lo que tildó la otra persona se ve en unos 10 segundos (antes, hasta un minuto).

## [0.35.28] - 2026-12-17
- Presentar: tildar una factura la reserva en el servidor en el momento. Si otra persona la tildó un instante antes, no se le da a la segunda: se destilda sola y se avisa quién la está presentando (antes se enteraba recién con la consulta de cada minuto).

## [0.35.27] - 2026-12-17
- Presentar: la factura queda a tu nombre apenas la tildás (antes, recién al descargar o mandar el mail), y la otra persona la ve en gris con "La está presentando …". Al destildarla se libera; mientras sigue tildada, se renueva. Después de marcar solo el mail (mail y plataforma) sigue a tu nombre hasta marcar la plataforma.

## [0.35.26] - 2026-12-17
- Revisar: dos personas ya no caen en la misma factura. La que estás mirando se renueva cada 5 minutos (antes, a los 15 se vencía y la otra persona podía tomarla); y si CobroSync está ocupado y no puede confirmar, reintenta en lugar de dejar revisar igual. Si aun así no puede, avisa en naranja.

## [0.35.25] - 2026-12-17
- Compañías que van por mail o por plataforma según la orden: las facturas que llegaron a Presentar sin elegir aparecen como "falta elegir por dónde va", con los botones "Según la orden, va: Por mail | Por plataforma" (en lugar de los dos pasos). En el panel de la factura también se puede elegir o cambiar.

## [0.35.24] - 2026-12-17
- El mismo PDF subido dos veces (mismo nombre) ya no aparece repetido ("Orden firmada · 1" y "· 2"): en Revisar se muestra una vez, y al descargar o mandar por mail va una sola vez. En la carga de varios archivos, si se elige o se suelta dos veces el mismo archivo, se sube una sola vez.

## [0.35.23] - 2026-12-17
- Revisar: "Saltear" vuelve a pasar a la siguiente (desde que la factura que se mira quedó fija, se quedaba en la misma).

## [0.35.22] - 2026-12-17
- Presentar: los enlaces de la compañía que son para consultar (nombre con "Retenciones", "Pagos", "Cobros" o "Consulta") no se muestran; queda solo la plataforma donde se presenta (CLAIMS, por ejemplo).

## [0.35.21] - 2026-12-17
- Revisar: la factura que estás mirando queda fija. Antes, si entraba una más vieja para revisar (la sucursal subía PDF de otra), saltaba sola a esa. Si la que mirabas deja de estar para revisar (la tomó o la resolvió otra persona, o cambió), aparece un aviso que lo dice.

## [0.35.20] - 2026-12-17
- Al corregir el siniestro (el PDF cambia de nombre), el documento quedaba a nombre de quien corregía en lugar de quien lo subió. Ahora sigue siendo de quien lo subió, y la reparación de cada hora arregla los que ya quedaron mal (toma de la conversación la última subida de la sucursal).

## [0.35.19] - 2026-12-17
- Compañías con "Mail y plataforma": nueva opción "Cada factura va por una u otra, según la orden" (La Caja: mail o CLAIMS). En Revisar hay que elegir "Por mail" o "Por plataforma" antes de aprobar, y en Presentar llegan separadas, con un solo paso. Para las que ya están en Presentar: Más → "Van por mail" / "Van por plataforma".

## [0.35.18] - 2026-12-17
- Compañías → Plataforma: varios usuarios y contraseñas por compañía, cada uno con su nombre (por ejemplo, "Facturas" para cargar y "Retenciones" para consultar). "+ Otro acceso", "Cambiar" y "Sacar" en cada uno. Los enlaces ocupan todo el ancho (el campo para agregar uno ya no queda apretado).

## [0.35.17] - 2026-12-17
- Si CobroSync está guardando otra cosa (por ejemplo, la actualización de cada hora), el aviso lo dice en palabras y que no se hizo ningún cambio, en lugar del error de Google. Eliminar cargados por error espera hasta 90 segundos.

## [0.35.16] - 2026-12-17
- Conversación de la factura: íconos según lo que es cada movimiento. Datos agregados (siniestro, patente): etiqueta. Aprobada o pedido resuelto: tilde verde. Pedido de Cobranzas: signo de exclamación en rojo. Respuesta de la sucursal: flecha de respuesta. En pausa y cambio de plataforma, con su ícono.

## [0.35.15] - 2026-12-17
- Pedidos a la sucursal: si la respuesta no alcanza, Cobranzas contesta con "Volver a pedirle" y el pedido vuelve a la sucursal (le toca a ella; los días se cuentan desde ese momento). Las idas y vueltas quedan en el pedido.

## [0.35.14] - 2026-12-17
- Control diario → "Eliminar cargados por error": se pegan los números de los comprobantes que entraron por error con el Excel de Quiter (por ejemplo, de otra empresa) y se eliminan los que no tienen movimiento. Quedan copiados en la pestaña "Eliminados"; en la pestaña Quiter de la planilla de control sus filas se vacían (no se borran, así no se corren los días de abajo). Las pantallas abiertas de los demás los sacan en la consulta de cada minuto.

## [0.35.13] - 2026-12-17
- Enviar reclamo: "Facturas del reclamo" lista las elegidas y se puede sacar cualquiera sin cerrar la ventana (los PDF ya soltados se mantienen). "Volver a poner las que saqué" las devuelve.

## [0.35.12] - 2026-12-14
- Los avisos de "listo" (Reclamos, Presentar, Compañías) se borran solos a los 8 segundos; los de error, a los 20.

## [0.35.11] - 2026-12-14
- Enviar reclamo: después de mandar el mail, dice cuántos PDF lleva guardados en las facturas ("5 de 14") y que no hay que cerrar la ventana; se guardan de a 3 a la vez (más rápido).

## [0.35.10] - 2026-12-14
- Filtros de las columnas (Compañía y otras): la lista se puede bajar con la rueda o la barra sin que se cierre, y con muchas opciones tiene un buscador arriba.

## [0.35.9] - 2026-12-14
- Correos → Reclamo de pago: el texto es un solo recuadro (ya no hay tabla en el medio). Lo que estaba guardado en inicio y cierre queda junto.

## [0.35.8] - 2026-12-14
- Excel del reclamo: "Días vencida" sin decimales; en la vista previa el título de la columna "PDF adjunto" ya no se pisa.
- Texto del reclamo nuevo (Correos → Reclamo de pago → "Volver al de siempre"): explica qué tiene el Excel, que cada PDF reúne la factura con su orden y cómo responder. Sin PDF, se saca solo la viñeta de los PDF.

## [0.35.7] - 2026-12-14
- Una factura sin presentar con un pedido a la sucursal ("Hay un problema" → pedido) sale de Presentar: le toca a la sucursal (en rojo, con el pedido como motivo). Cuando responde, le toca a Cobranzas cerrarlo; cerrado, vuelve a Presentar.

## [0.35.6] - 2026-12-14
- Enviar reclamo: el lugar para soltar los PDF que faltan aparece enseguida (ya no consulta Drive: las que faltan son las de la gestión anterior, sin archivo en CobroSync). La lista de cuáles faltan queda plegada.

## [0.35.5] - 2026-12-14
- Reclamos: columna "Ref." (la referencia de Quiter).
- Enviar reclamo: avisa mientras busca cuáles no tienen PDF, o que todas lo tienen.

## [0.35.4] - 2026-12-14
- Enviar reclamo: los PDF que se sueltan para las facturas sin documentos, además de ir en el mail, quedan guardados en el legajo de cada una (como documentos aprobados de la gestión anterior). Por el nombre: "OR" es la orden, "FC" la factura; si no dice, la documentación completa. Lo que ya estaba cargado no se toca.

## [0.35.3] - 2026-12-14
- Enviar reclamo: abajo aparecen las facturas que no tienen PDF en CobroSync; se les pueden soltar o elegir los PDF (por ejemplo, del Drive anterior) y van en ese mail. Se reconocen por el número de factura o el siniestro en el nombre del archivo; las que no, se eligen de una lista.

## [0.35.2] - 2026-12-14
- Enviar reclamo: tocando el nombre del Excel se baja para revisarlo antes de mandar.

## [0.35.1] - 2026-12-14
- Reclamo por mail: en lugar del cuadro, va un **Excel** con las facturas (con la columna "Comentario de la compañía" para que respondan ahí) y el **PDF de cada factura con su orden**. Si los PDF no entran en un mail, siguen en otros ("1 de 2"). Las que no tienen documentos van sin PDF y el Excel lo dice.
- Correos → Reclamo de pago: "Con copia a" para todos los reclamos.

## [0.35.0] - 2026-12-14
- Reclamos → **Enviar reclamo** (facturas de una compañía): un mail como el que se armaba a mano, "DEUDA PENDIENTE CUENTA ALLIANZ (ORION)", con la tabla de la planilla (Fecha, Ref., Sucursal, CTE., Número, Compañía, Siniestro, Total, Estado y Observaciones con los reclamos anteriores). Va a los mails de reclamos, con copia a quien se agregue, y el reclamo queda registrado en cada factura.
- Correos: tarjeta nueva "Reclamo de pago" para cambiar el asunto, el inicio y el cierre.

## [0.34.3] - 2026-12-14
- Informe semanal: cada viernes quedan guardados los tres adjuntos (informe, pendiente de las sucursales y su detalle en Excel). En Resumen → Informes anteriores se ven agrupados por viernes.

## [0.34.2] - 2026-12-14
- Menú de Gerencia: al abrir Control por sucursal, Saldos o Impacto económico se marca solo ese renglón (antes quedaban marcados los tres).

## [0.34.1] - 2026-12-14
- Correos → Informe semanal: "A quiénes" es una lista, un mail por renglón, con una cruz para sacarlo y un campo para agregar (revisa que el mail esté bien escrito).

## [0.34.0] - 2026-12-14
- Compañías: la ficha es igual para todas, en cinco partes fijas: 1 Datos (CUIT, plazo, reclamar después de, quién presenta) · 2 Cómo se presenta · 3 Mails (presentar, reclamar, siniestro no habilitado) · 4 Plataforma (enlaces, usuario y contraseña, peso del PDF) · 5 La orden puede corresponder a (Utrace para Allianz). Textos más cortos; lo de separar por siniestro queda plegado.

## [0.33.4] - 2026-12-14
- Allianz y Utrace: si una factura ya presentada se cambia de plataforma (en su panel, "Presentar y reclamar a"), pregunta si vuelve a Presentar (se mandó al lugar equivocado) o si solo cambia a quién se reclama.
- Enviar por mail en una compañía con otra plataforma: aviso para pasar antes las que van por la otra.
- Revisar: en Allianz (o cualquier compañía con otra plataforma) hay que elegir, según la orden, si se presenta y se reclama a Allianz o a Utrace antes de aprobar.

## [0.33.3] - 2026-12-09
- Presentar: menos botones. "Descargar" abre las dos opciones (cada PDF por separado o factura y orden juntas); "Más" tiene "Siniestro no habilitado" y "Pasar a …"; en mail y plataforma, "Marcar: Mail | Plataforma".

## [0.33.2] - 2026-12-09
- Presentar: en las compañías con otra plataforma (Allianz y Utrace), botón "Pasar a Utrace" (o "Pasar a Allianz") para las elegidas. Pasan a su fila y se presentan y se reclaman ahí.

## [0.33.1] - 2026-12-09
- Presentar → Enviar por mail: si los PDF de una factura pasan los 20 MB que acepta el mail, CobroSync los achica (las imágenes escaneadas) y la manda igual. En Drive quedan los originales.

## [0.33.0] - 2026-12-09
- Presentar, compañías por **mail y plataforma** (como Allianz): dos pasos, "Mail enviado" y "Subida a la plataforma". La factura queda en la lista con "Mail enviado · falta la plataforma" (o al revés) y se da por presentada recién con los dos. "Enviar por mail" marca solo el paso del mail.

## [0.32.4] - 2026-12-09
- Compañías: dato nuevo "La plataforma acepta PDF de hasta … MB" (San Cristóbal: 5). Al descargar desde Presentar, los PDF se achican hasta ese peso; vacío, 10 MB.

## [0.32.3] - 2026-12-09
- Presentar → descargar más rápido: se piden 4 PDF a la vez (antes de a uno) y la lista sale sin abrir cada archivo en Drive. Si alguno ya no está en Drive, se avisa al final.

## [0.32.2] - 2026-12-09
- Presentar: al descargar, la factura tildada ya no desaparece de la lista un momento (lo que volvía de Google llegaba incompleto).

## [0.32.1] - 2026-12-09
- Presentar → descargar: si un PDF (o la factura y la orden juntas) pasa los 10 MB que aceptan las plataformas, CobroSync lo **achica** bajando la resolución de las imágenes escaneadas; el texto de la factura queda igual. Si aun así pasa, se avisa cuál (y la factura y la orden bajan por separado).
- Presentar → Descargar documentos: con muchas facturas la pantalla se trababa (se pedían todos los PDF juntos). Ahora se baja de a uno, con "Bajando 3 de 12…", y la pantalla sigue andando.

## [0.32.0] - 2026-12-09
- Presentar → **Siniestro no habilitado** (compañías que van por plataforma, como Zurich en Grant): sale un mail por factura a quien habilita los siniestros, con el texto de Ajustes → Correos → "Siniestro no habilitado", y la factura queda **en pausa**. Cuando lo habilitan, se reanuda desde Seguimiento → En pausa y vuelve a Presentar para subirla a la plataforma.
- Compañías: dato nuevo "Si el siniestro no está habilitado en la plataforma, avisar a" (lo cargan Cobranzas y la administradora).

## [0.31.2] - 2026-12-09
- Compañías que van por mail y plataforma según el siniestro: se puede cargar que **el siniestro son los últimos N dígitos**. La Segunda pone delante sucursal, año y ceros (010120260002950082 → 2950082): con 7 dígitos, los que empiezan con 2 van por mail y los que empiezan con 3 por plataforma.
- Presentar: al abrir otra compañía ya no queda el aviso de la anterior (por ejemplo, "1 factura quedó presentada a Sancor" en la de Allianz).
- PDF de hasta **5 MB** por archivo (antes 20). Más pesado no entra en el mail a la compañía: Gmail acepta hasta 25 MB por mail, con la factura y la orden juntas. Al elegir un archivo más pesado, CobroSync avisa cuánto pesa y cómo achicarlo (escanear en blanco y negro o escala de grises, a 200 ppp, o comprimirlo) y no lo sube.

## [0.31.1] - 2026-12-04
- Pendiente de las sucursales (PDF): una sola hoja con cada sucursal, cuántas facturas tiene pendientes y por cuánto, y el total. El detalle de cada factura va en un **Excel aparte** (una solapa por sucursal) que sale adjunto en el mismo mail; también se baja desde Ajustes → Correos → Informe semanal.
- Informe semanal: la proyección queda más separada de los cuadros de arriba.
- Informe semanal: el cuadro general queda con facturado, notas de crédito y cobrado; lo pendiente y lo sin presentar van solo en sus dos cuadros (no se repiten).

## [0.31.0] - 2026-12-04
- Informe semanal: el cuadro general queda con los totales y al lado van dos cuadros con su detalle: "Pendiente de cobro (presentado)" (al día y vencido) y "Sin presentar" (falta documentación, en Cobranzas, en pausa), cada uno con su total. Aclaraciones más cortas.
- Los informes que se mandan los viernes quedan guardados en el Drive (carpeta "Informes semanales"). Desde Resumen → **Informes anteriores**, Cobranzas y Gerencia bajan el de cualquier semana.
- Los dos PDF con los colores de CobroSync (títulos en el lila de la marca, totales en lila claro), en hoja horizontal y con letra más grande. El informe queda en tres filas: general y bancos · pendiente de cobro y sin presentar · proyección.
- Pendiente de las sucursales (PDF): **una hoja por sucursal**, con sus números arriba (facturas pendientes, falta documentación, fuera de plazo, rechazos y pedidos, importe) y una sola tabla con cada factura y qué necesitamos. Las facturas en pausa no figuran como falta de documentación.

## [0.30.2] - 2026-12-04
- Informe semanal: el cuadro del año suma cada factura por su total, como la planilla de control (antes lo cobrado tomaba el importe cobrado o el total menos las notas de crédito parciales, y no daba igual que la planilla). La proyección sigue con lo que falta cobrar de verdad.

## [0.30.1] - 2026-12-04
- Control diario arranca sin filtros: muestra todas las facturas (antes se abría filtrado en el mes en curso).

## [0.30.0] - 2026-12-04
- Informe semanal: "Sin presentar" se abre en falta documentación de la sucursal, en Cobranzas (revisión y para presentar) y en pausa. Debajo del cuadro se explica cómo se reparte lo facturado.
- Proyección de cobro: aparte, lo vencido de meses anteriores que se viene arrastrando; después lo que vence en cada semana del mes, el total del mes y el total a cobrar. Incluye facturas presentadas de cualquier año.
- Texto sugerido nuevo para el mail del informe (Ajustes → Correos → Informe semanal → "Usar el texto sugerido").

## [0.29.1] - 2026-12-04
- Informe semanal (PDF): los títulos de cada cuadro en violeta con letra oscura, como el mail que se mandaba (el PDF perdía el fondo y el título quedaba gris claro). La aclaración de "pendiente" y "sin presentar" va debajo de su cuadro.
- Salen del informe los ingresos según los extractos (hasta probarlos) y la previsión informada por las compañías (ya no se usa).

## [0.29.0] - 2026-12-04
- Seguimiento → En pausa → **Poner varias en pausa**: se pegan los números de factura (por ejemplo, las que estaban en rojo en la planilla), se elige el motivo y un comentario, y quedan todas en pausa. Avisa cuáles no están en CobroSync, cuáles ya estaban en pausa y cuáles están cobradas o anuladas.

## [0.28.1] - 2026-12-04
- Arreglo: el extracto del Galicia no mostraba ningún pago. El Galicia guarda las fechas como texto y CobroSync no las entendía; ahora sí.

## [0.28.0] - 2026-12-04
- Legajo → **Hay un problema**: motivo, un espacio para desarrollarlo y quién lo resuelve.
  - **Cobranzas / la compañía** (error en la plataforma, siniestro inhabilitado, patente no encontrada, error en la documentación u otro): la factura queda **En pausa**. No sale en Presentar ni en Reclamos, no cuenta como atrasada para la sucursal (ve solo "En revisión de Cobranzas") y queda en **Seguimiento → En pausa** con los días que lleva. Con "Ya se resolvió: reanudar" sigue donde estaba.
  - **La sucursal** (error en la factura, refacturar, falta un dato, documentación a corregir u otro): se le pide, con el motivo y el comentario.
- Conversación del legajo: **Nota interna** para Cobranzas (la sucursal no la ve ni le llega). Reemplaza a "Observaciones", que queda solo para leer lo que vino de la planilla.

## [0.27.1] - 2026-12-04
- Los mails de los viernes (avisos a los gerentes y a Gerencia General) salen **desde las 17**. La hora se cambia en Ajustes → Correos → Avisos de los viernes. El informe semanal también toma las 17 si no se eligió otra hora.
- Sale de Ajustes la tarjeta "Nombres de los PDF": era para acomodar una sola vez los PDF viejos (ya se usó). Los PDF nuevos y los corregidos se nombran solos.

## [0.27.0] - 2026-12-04
- **Ingresos** (nuevo, solo Cobranzas): los pagos de las compañías en los bancos. Se sube el extracto tal como lo baja el banco (BBVA en .xls, Galicia en .xlsx); CobroSync toma los créditos de compañías (por CUIT, por la razón social o por cómo figura en el banco) y no repite lo que ya estaba. Lo que no reconoce se identifica a mano una vez y la próxima vez lo reconoce solo.
- Cada pago se une a las facturas que paga (pegando los números de la orden de pago o tildándolas). La diferencia entre las facturas y lo que entró son las retenciones y percepciones; mientras faltan, la factura figura "Pagada, falta recibir las retenciones". Con las retenciones cargadas y la cuenta cerrada, las facturas pasan a cobradas con la fecha del pago.
- Informe semanal: si hay ingresos cargados, suma lo que entró a los bancos por semana del mes y lo pagado que espera retenciones.

## [0.26.0] - 2026-12-04
- Los avisos por mail a los gerentes y a Gerencia General salen los **viernes** desde las 8 (antes, los lunes). Salen con la lectura de cada hora, una sola vez por viernes.
- Compañías (Ajustes y Cobranzas) y Presentar ordenan las compañías de la A a la Z.
- Presentar → **Descargar documentos** baja cada PDF por separado, sin .zip. Opción nueva **En un solo PDF**: un PDF por factura con la factura y la orden juntas (por ejemplo, "21-20893 FC OR.pdf").

## [0.25.0] - 2026-12-04
- Ajustes tiene una solapa nueva, **Correos**, con tarjetas para elegir qué mail cambiar: presentación a las compañías, avisos de los lunes (con los textos para Gerencia), informe semanal y soporte técnico. Cada tarjeta dice si ese envío está activo o apagado. En **Plazos** quedan los plazos, las facturas MiPyME, los nombres de los PDF y las copias.
- El botón **Guardar** está en una barra abajo, siempre a la vista. Avisa en naranja si hay cambios sin guardar y permite descartarlos. Lo cambiado en una solapa no se pierde al pasar a la otra: se guarda todo junto.

## [0.24.2] - 2026-12-04
- Observar un documento (en Revisar y en el legajo): se puede dejar un comentario para la sucursal, y elegir "Otro motivo" cuando ninguno de la lista corresponde (ahí el comentario es obligatorio). La sucursal lo ve en la notificación y en la conversación del legajo.

## [0.24.1] - 2026-12-03
- Compañías y Ajustes → Compañías con el mismo formato: "Se presenta por" con la misma etiqueta de color (Mail, Plataforma, Mail y plataforma, La sucursal) y la columna Plataformas con el nombre de cada enlace.
- "Mail y plataforma" en vez de "mail o plataforma" en Presentar y en Compañías.
- Al tocar un dato de la tabla (plataformas, acceso, mails, tolerancia, cómo se presenta) se abre solo ese dato para completarlo, en una ventana chica. Tocando el nombre de la compañía se abre la ficha entera; desde un dato también se puede pasar a "Ver toda la ficha".
- En Ajustes → Compañías, cada columna abre solo su dato: también el plazo de pago y el CUIT (que ahora se pueden cambiar desde la ficha). "Datos" abre justo lo que falta. Las facturas del año y, en la pestaña de Cobranzas, "Se presenta por" no abren nada. Las columnas Acceso y los mails quedan a la vista, en el mismo orden que la pestaña de Cobranzas.
- Arreglo: al cargar varios mails o enlaces seguidos, la lista se vaciaba y volvía a aparecer, y a veces quedaba guardado solo el primero. Ahora se ve enseguida y los guardados salen de a uno, en orden.

## [0.24.0] - 2026-12-03
- Ajustes → **Mail de presentación a las compañías**: se cambia el asunto y el texto del mail que sale desde Presentar → Enviar por mail, con los datos entre llaves ({factura}, {siniestro}, {patente}, {importe}, {compania}) y cómo queda con una factura de ejemplo. Si una factura no tiene un dato, se saca esa parte.
- **Nombre de cada plataforma**: los enlaces de una compañía llevan nombre (por ejemplo, Federación Patronal: Taller y Repuestos) en vez de "Plataforma 1 / Plataforma 2". Se ve en Presentar y en Compañías.
- **Compañías** de Cobranzas en filas, como la de Ajustes: compañía, cómo se presenta, plataformas, acceso y mails. Al tocar una se abre su ficha para cambiar enlaces, mails y acceso.
- La ficha de una compañía (en Compañías y en Ajustes → Compañías) se abre en una ventana grande en el centro en vez del panel angosto de la derecha.
- La administradora ya no ve la pestaña Compañías del menú (es lo mismo que Ajustes → Compañías). Su ficha suma el usuario y la contraseña de la plataforma.

## [0.23.1] - 2026-12-03
- Enviar por mail: cada factura muestra el mail completo antes de enviarlo (para, asunto, adjuntos —se pueden abrir— y texto). El primero se ve abierto; los demás, con "Ver el mail".

## [0.23.0] - 2026-12-03
- Presentar → **Enviar por mail**: CobroSync manda un mail por factura desde la cuenta de Cobranzas, a los mails de presentación de la compañía (o de su otra plataforma), con el asunto de siempre y sus PDF adjuntos. Antes de enviar se ve a quién va y el asunto de cada una; las que salen quedan presentadas con la fecha elegida y lo dice la conversación. Reemplaza "Armar los mails", que abría el correo y no funcionaba desde CobroSync.
- **Descargar documentos**: cada PDF va una sola vez (la factura y la orden en el mismo archivo ya no se repiten) y con el nombre que tiene en el Drive. Si es un solo PDF, se baja el PDF; si son varios, un .zip.

## [0.22.1] - 2026-12-03
- Arreglo: un PDF que la sucursal subió **en espera** y se unió a su factura desde CobroSync de Cobranzas quedaba a nombre de la persona de Cobranzas que lo unía. Esa persona después no lo podía aprobar: el servidor ignoraba la aprobación sin avisar (quedaba "Documentación revisada y aprobada" en la conversación, pero los documentos seguían para revisar). Ahora queda a nombre de quien lo subió, y si alguien intenta aprobar algo que subió ella misma, se le avisa.
- Reparación automática (cada hora): los PDF que quedaron mal firmados vuelven a quien los subió, y las aprobaciones que se habían ignorado quedan aplicadas con su fecha.

## [0.22.0] - 2026-12-03
- **Informe semanal del sector Seguros en PDF**: año (facturado, notas de crédito, cobrado, pendiente de cobro presentado —al día y vencido— y lo sin presentar), ingreso total a los bancos (lo cobrado de facturas del año más lo cobrado de facturas del año anterior, que se carga en Ajustes), proyección según vencimiento y previsión informada por las compañías del mes, por semana (1–7, 8–14, 15–21, 22 a fin de mes).
- **Pendiente de las sucursales en PDF**: resumen por sucursal (falta documentación, atrasadas, rechazos y pedidos sin responder) y el detalle de cada factura (compañía, siniestro u OT, fecha, días, total y qué falta). Va adjunto junto con el informe los viernes.
- Informes → **Informe semanal (PDF)** y **Pendiente de las sucursales (PDF)** para Cobranzas y Gerencia.
- Ajustes → **Informe semanal**: mandarlo por mail los viernes a partir de una hora, destinatarios, asunto y texto; botones para bajar el PDF y mandárselo de prueba.

## [0.21.0] - 2026-12-03
- Nueva pantalla **Compañías** en el menú de Cobranzas: cada compañía con su plataforma, acceso (usuario y contraseña, para ver y copiar), mails para presentar y para reclamos. Cualquiera de Cobranzas cambia los mails, los enlaces y el acceso; el resto de la ficha sigue solo en Ajustes → Compañías.
- **Presentar** más limpio: solo por dónde se presenta cada compañía (abrir la plataforma o sus mails). Sin mails de reclamo, sin acceso y sin editar contactos (eso está en Compañías).
- **Seguimiento → Compañías**: al elegir facturas de una compañía, se ve a qué mails se reclama.

## [0.20.2] - 2026-12-03
- Ajustes → Planilla: **"Última lectura"** con la hora de Argentina (antes mostraba la hora UTC, 3 horas más) y también se actualiza con la lectura automática de cada hora, no solo con el botón.

## [0.20.1] - 2026-12-03
- RDA (la presenta la sucursal): en el legajo queda la **Documentación (opcional)** para subir la factura u orden si hace falta, también desde Cobranzas. No frena nada ni pasa por Revisar.
- Presentar: cualquiera de Cobranzas puede **sumar o cambiar los mails** (para presentar y para reclamos) y **los enlaces a la plataforma** de una compañía, debajo de sus contactos. El usuario y la contraseña ya se cambiaban ahí. El resto de la ficha sigue solo en Ajustes → Compañías.

## [0.20.0] - 2026-12-03
- **Compañías que presenta la sucursal** (por ejemplo, RDA): nueva opción "La presenta la sucursal" en Ajustes → Compañías → Presentación. Esas facturas no piden documentación ni pasan por Revisar y Presentar: la sucursal (o Cobranzas) marca **"Marcar presentada"** en el legajo, con el número de OT y la fecha. Mientras no se presenta, figura "Sin presentar" (o "Pres. atrasada" si pasó el plazo, el mismo de la documentación) y cuenta como pendiente de la sucursal. Una vez presentada, vence con el plazo de pago de la compañía y Cobranzas reclama como siempre. Los avisos de plazo dicen "sin presentar".

## [0.19.8] - 2026-12-03
- "Cobranzas pasó … a la FC …" ya no aparece en las notificaciones de la sucursal (tampoco en Resueltas): lo resolvió Cobranzas y no le pide nada. Sigue en la conversación de la factura.

## [0.19.7] - 2026-12-03
- Notificaciones de la sucursal: los rechazos y pedidos ya resueltos no desaparecen, pasan a la solapa **Resueltas** con la etiqueta "Resuelto" (no cuentan como sin leer). Todas y Rechazos y pedidos muestran solo lo pendiente.

## [0.19.6] - 2026-12-03
- Criterio de las notificaciones de la sucursal: avisan solo **mientras haya algo pendiente** (un documento observado o un pedido sin responder). Si ya se resolvió, la notificación deja de aparecer.
- "Es de otra factura": en la factura de origen el documento queda como **faltante** (antes, observado), sin rechazo ni notificación. Los que ya se habían pasado se ven igual.

## [0.19.5] - 2026-12-03
- Notificaciones de la sucursal: solo lo que le pide algo. **Rechazos** (de documentación, de Cobranzas o de la compañía), **pedidos de Cobranzas** y los **mensajes que Cobranzas escribe** en la conversación. Ya no avisan las aprobaciones, los datos corregidos (siniestro, patente), los cambios de compañía ni los avisos de plazo: todo eso se sigue viendo en la factura y en Mis facturas. La solapa "Documentación faltante" de Notificaciones se saca; "Rechazos" pasa a "Rechazos y pedidos".
- El número de **Revisar** en el menú cuenta lo mismo que muestra la pantalla: sin las que subió esa persona (las aprueba otra) ni las que está revisando otra.

## [0.19.4] - 2026-12-02
- Al **corregir el siniestro** (en Revisar o en el legajo), los PDF de la factura cambian el siniestro en el nombre, en el Drive y en CobroSync.
- Ajustes → **Nombres de los PDF** (administradora): los PDF que ya estaban subidos toman el número de factura y el siniestro del legajo, en el Drive y en CobroSync. Primero se revisa (cuántos y ejemplos) y después se corrige. Los que comparten varias facturas del siniestro mantienen el número.
- Planilla de control: el siniestro que **corrige Cobranzas** en CobroSync también se reemplaza en la columna Siniestro del Diario (hasta ahora solo se completaba si estaba vacía). Cada celda que escribe CobroSync en el Diario lleva una nota "Completado por CobroSync el …".
- Revisar: antes de mostrar una factura, CobroSync la **toma en el servidor**. Si otra persona de Cobranzas ya la está viendo, pasa sola a la siguiente; si las dos llegan a la vez, solo una la toma. Al pasar a otra, se libera.

## [0.19.3] - 2026-12-02
- **Otras plataformas** ahora es otra ficha de Compañías (por ejemplo, Iutrace para Allianz): se elige de la lista en Ajustes → Compañías, y de esa ficha salen los mails y el enlace. En Revisar y en el legajo: **Presentar y reclamar a** Allianz o Iutrace.
- Las que van por Iutrace: en **Reclamos**, la compañía dice "Allianz · Iutrace" y el mail sale a los contactos de reclamo de Iutrace; en **Saldos por compañía** y en el Resumen van en una fila aparte; en **Presentar**, con la vía, los mails y el enlace de Iutrace.

## [0.19.2] - 2026-12-02
- **Otras plataformas** de una compañía (Ajustes → Compañías), por ejemplo Utrace para Allianz. En Revisar y en el legajo, Cobranzas elige **Presentar en** Allianz o Utrace; la factura sigue siendo de Allianz (saldos, vencimiento con el mismo plazo, reclamos). En Presentar, las de Utrace van en una fila aparte ("Allianz · Utrace") y al marcarlas queda "Presentado a Allianz por Utrace".

## [0.19.1] - 2026-12-02
- Revisar: **Corregir datos** (siniestro y patente) y, en cada documento para revisar, **Es de otra factura**: se escribe el número que corresponde y el documento pasa a esa factura para revisar, también en el Drive (carpeta y número en el nombre). En la factura de origen queda observado ("No corresponde a esta factura") para que la sucursal suba el correcto, y las dos conversaciones lo cuentan.

## [0.19.0] - 2026-12-02
- **Revisar** (Cobranzas): la documentación en seguidilla, con el PDF adentro de la pantalla y los datos de la factura al lado. Aprobar u observar pasa sola a la siguiente; filtro por compañía y sucursal; teclas A, O y →. Las que está revisando otra persona no aparecen. "Para revisar y tildar" en Inicio lleva acá.
- PDF en espera: **Corregir número** (solo Cobranzas). Cambia el número en CobroSync y el nombre en el Drive; si la factura ya está cargada, el PDF se une enseguida y queda anotado en su conversación.

## [0.18.1] - 2026-11-27
- **Sucursal + compañías**: en lugar de solo los totales, ahora tiene **Control compañías** con el Resumen, Saldos por compañía y Detalle de facturas de todo el grupo, como Gerencia. No ve Control por sucursal ni Impacto económico.
- En Control compañías solo mira: las facturas de otras sucursales se abren sin acciones, y el servidor rechaza cualquier cambio que no sea de su sucursal.
- El legajo ya no muestra el cuadro para escribir mensajes a Gerencia (solo consulta).

## [0.18.0] - 2026-11-27
- Nuevo rol **Sucursal + compañías** (en Usuarios): trabaja como su sucursal y además tiene **Compañías**, con los totales de todo el grupo (año, pendiente de cobro hoy y saldo de cada compañía). No ve cómo está cada sucursal, el impacto económico ni el detalle de las facturas de otras sucursales: de esas facturas solo le llegan importes, fechas y estados.
- Ver como: la sucursal con ese rol aparece también como "Sucursal · … + compañías".

## [0.17.32] - 2026-11-26
- Arreglo: al aprobar (o hacer cualquier cambio) la factura podía mostrar por un momento un estado viejo y después volver al correcto. La consulta de cada minuto traía la factura como estaba antes del cambio y lo pisaba en pantalla mientras se guardaba; ahora no pisa lo que se está guardando ni lo que cambió después de pedirla.

## [0.17.31] - 2026-11-20
- Subir varios en "Ver como": el botón queda desactivado y lo aclara (antes intentaba subir y decía que no se habían podido subir todos).
- Si no se sube ningún archivo, el aviso dice por qué; y cada archivo que falló muestra su motivo en la fila.

## [0.17.30] - 2026-11-20
- Condiciones de Subir varios: los ejemplos, uno por línea con qué es cada uno.
- Presentar: solo las facturas que tienen sus PDF en CobroSync (sin fecha de corte). Las de la gestión anterior, aprobadas en la planilla y sin archivo acá, se presentan como siempre.
- Dentro de una factura de la gestión anterior, Cobranzas puede **subir el PDF** de cada documento: queda aprobado con su archivo y la factura pasa a Presentar.
- Subir varios: un documento de la gestión anterior (aprobado sin PDF) sí se puede subir; solo se frena lo que ya está aprobado con su PDF.

## [0.17.29] - 2026-11-20
- Condiciones de Subir varios: la FC no se sube sola, va con su orden (en otro PDF o junta).
- Nombres: también valen las siglas pegadas o con puntos ("21-20834FC", "F.C.", "O.R.", "21-803NC") y los guiones bajos ("21-20834_104-4-137055_OR").
- Nombres de hasta 50 caracteres (antes 40): entra lo obligatorio más largo, con o sin ceros y con siniestros largos como los de Allianz.
- Un siniestro escrito con espacios ("104 4 137055") se arma con la forma de los siniestros de esa compañía que ya están cargados ("104-4-137055").
- Un documento ya aprobado no se puede volver a subir (pisaría la aprobación): queda en rojo "ya está aprobada". En un PDF con todo junto, solo se toma lo que falta.

## [0.17.28] - 2026-11-20
- Condiciones de Subir varios: la aclaración del siniestro solo donde hace falta (OR y FC OR).

## [0.17.27] - 2026-11-20
- Condiciones de Subir varios ordenadas: número de factura siempre; documentos separados (FC sin siniestro, OR con siniestro, NC) y juntos (FC OR con siniestro); patente o compañía opcionales; ejemplos. Se vuelven a mostrar una vez.

## [0.17.26] - 2026-11-20
- **Nombres de los PDF, formato único**: número de factura, siniestro y al final qué es. `21-20834 FC` (solo la factura), `21-20834 104-4-137055 OR` (la orden), `21-20827 4500546 FC OR` (las dos juntas), `21-803 NC` (nota de crédito), `21-803 104-4-54203 OR` (la orden de la NC). La compañía o la patente pueden ir. Sin aclarar qué es, queda en rojo.
- El siniestro se toma solo del nombre: la orden y el archivo con todo junto lo tienen que traer (salvo que la factura ya lo tenga). Se sacan los casilleros para escribirlo, en Subir varios y en la factura.
- Subir varios: una FC sola, sin su orden en la lista ni ya subida, queda en rojo y no se sube. Lo que queda en rojo no frena al resto.
- Si hay una factura y una NC con el mismo número y el nombre no dice FC ni NC, pide aclararlo.
- Condiciones de Subir varios más cortas (se vuelven a mostrar una vez).

## [0.17.25] - 2026-11-20
- **PDF de las notas de crédito**: se suben con "Subir varios PDF de una vez" (con "nc", "N-C" o "N/C" en el nombre, por ejemplo `21-803 104-4-54203 nc.pdf`) o al informar la nota de crédito (campo opcional). Si la NC todavía no entró de Quiter, queda en espera y se une cuando entra. Si tiene orden (una anulación), va junto con la NC.
- Cobranzas aprueba u observa el PDF de la NC como el de una factura: aparece en "Le toca a Cobranzas" y, si se observa, la sucursal lo ve en Rechazos y pedidos.
- Siniestro: alcanza con que esté en uno de los PDF de cada factura (por ejemplo, en el de la orden); el otro ya no lo pide.
- En Drive, todos los PDF de la factura quedan con el siniestro en el nombre (se le agrega " siniestro X" al que no lo tenía), así buscando el siniestro aparecen todos sus documentos. También los que llegan desde la espera.

## [0.17.24] - 2026-11-20
- Excel de Quiter: a la pestaña Quiter de la planilla van las mismas filas que toma CobroSync (compañías de seguros **y** puntos de venta de las sucursales). Antes iban también las de otros puntos de venta.
- Subida de escaneos más rápida: los PDF se suben de a 4 a la vez; el servidor ya no lee toda la hoja de facturas por cada PDF (solo la fila de esa factura) y recuerda las carpetas de Drive en vez de buscarlas cada vez.
- Si un PDF no se puede subir, los demás siguen; ese queda en la lista con el motivo, para volver a intentar.

## [0.17.23] - 2026-11-19
- Drive: los PDF en espera que ya se unieron con su factura pasan de la carpeta "En espera" a la carpeta de la factura (sucursal / mes / FC). El link no cambia. Los que ya estaban unidos se mueven en la próxima actualización de cada hora.

## [0.17.22] - 2026-11-19
- Control diario: "Cargado hoy" también cuando el Excel de Quiter no trae facturas nuevas (antes seguía diciendo "Todavía no se cargó hoy" y parecía que no lo había tomado).
- PDF en espera cuya factura ya está en CobroSync (por ejemplo, porque entró desde la planilla de control): se unen solos con la factura. Si a la factura ya no le faltaba ese documento, solo dejan de figurar en espera.
- Al cargar el Excel se ve enseguida "Leyendo…" y el resultado, mientras se agregan las filas a la planilla.
- Completar la planilla de control (siniestros, notas de crédito, observaciones) escribe de a tramos en vez de celda por celda: la primera vez son miles de celdas.

## [0.17.21] - 2026-11-18
- Al traer los cambios de la planilla de control, el **siniestro** que figura en la planilla completa el de CobroSync si todavía no lo tiene (no pisa uno cargado).
- Planilla → CobroSync: una NC con la referencia de la factura en la **columna Q** queda vinculada sola (anula la factura o, si es por menos, le descuenta el importe). Los reclamos anotados en Observaciones se suman si son más nuevos que el último de CobroSync.
- CobroSync → planilla: además de Drive, Presentación, Cobro y la X de Anula, completa el **siniestro** (G), en las NC la **referencia de la factura que anulan** (Q) y en **Observaciones** (R) el motivo de la nota de crédito que informó la sucursal. Solo en celdas vacías: nunca pisa lo que ya está.
- La consulta de cada minuto compara la hora de cada cambio igual que el ingreso (si la planilla la guardó como fecha, ya no trae todas las filas).
- El aviso diario de plazos no se corta si una factura es de una sucursal que no está en la pestaña Sucursales.
- Los cambios ya aplicados se anotan de una vez (más rápido al subir muchos PDF juntos).

## [0.17.20] - 2026-11-18
- Arreglo: si la página reintentaba un envío que sí había llegado (por un corte o una demora de Google), se repetía. Volvían a aparecer los mensajes ("Subió la documentación", "Quitó…") y el documento volvía a "en revisión" aunque ya estuviera aprobado. Ahora cada cambio tiene su identificador y el servidor no lo aplica dos veces.
- Nombres de PDF: "FC 35-5749" es el número de la factura, no quiere decir que el PDF sea solo la factura (se toma como factura y orden juntas; para un solo documento, "fc" u "or" al final). El punto de venta tiene que ir **separado** del número (guion, espacio, punto o barra): pegado ("302333") no se toma, porque podría ser un siniestro. Un siniestro con guiones ("104-4-102868") no se toma como punto de venta. Si la factura es de otra sucursal, el aviso dice de cuál.
- Además, un documento no se pisa si mientras tanto otra persona lo aprobó, lo observó o lo cambió: se avisa y se muestra como está.

## [0.17.19] - 2026-11-18
- En una nota de crédito no aparece el Recorrido (factura, documentación, presentación, cobro), que no le corresponde.

## [0.17.18] - 2026-11-18
- Nota de crédito que entró sin aviso: la sucursal la responde con **Informar la nota de crédito** (el mismo formulario de siempre, con la factura, el motivo y si se refactura), en vez de escribir un texto libre.
- En la nota de crédito: "Emitida" en vez de "Factura emitida", sin repetir "Nota de crédito" y sin la sección de reclamos.
- **Quiter** en vez de "ERP" en todos los textos. La carga dice "Nota de crédito cargada desde Quiter" o "Factura cargada desde Quiter".
- Mis facturas: Rechazos y pedidos sin la columna de días; en Vencidas o por vencer, las que todavía no vencieron dicen 0.

## [0.17.17] - 2026-11-18
- Mis facturas: columna **Fecha** aparte (ya no va debajo del número) y sin el comentario sobre la lista.
- Columnas: Fecha, Días (de atraso, o restantes en "En plazo", solo el número), Ref., Factura, Patente, Siniestro, Total y Documentación.
- La etiqueta MiPyME dice solo "MiPyME".
- **Patente opcional**: al subir desde la factura hay un campo "Patente (opcional)" junto al de siniestro; al subir varios PDF se toma del nombre del archivo si está (ABC123 o AB123CD). Cobranzas puede editar el siniestro y la patente dentro de la factura.
- **Ordenar** en Mis facturas: Más urgentes primero, Más viejas primero o Más nuevas primero.

## [0.17.16] - 2026-11-18
- Mis facturas: columnas Plazo, Ref., Factura, Patente, Siniestro, Total y Documentación. MiPyME se marca junto al número y se filtra desde el título Factura.
- Mis facturas: títulos y datos centrados.
- Tablas: el orden se elige en **Ordenar**, al lado de Columnas (cada columna de menor a mayor o de mayor a menor), en vez de tocando cada título.
- Tablas: el filtro de cada columna se abre desde el título (se toca el título), en vez de un desplegable fijo debajo. El encabezado queda en una sola línea y cuando hay un filtro puesto se ve en el título.

## [0.17.15] - 2026-11-18
- Naranja = hay que corregir algo: la solapa **Rechazos y pedidos**, los documentos observados y el estado "Doc. observada" pasan a naranja. El rojo queda para lo vencido.

## [0.17.14] - 2026-11-18
- Mis facturas: la columna "Qué hay que hacer" pasa a **Documentación** ("Faltante", "Falta orden", "Falta factura", "Orden observada").
- **Plazo** es la primera columna, y **Tipo de factura** va al lado de Factura.
- Sin el filtro de siniestro (casi todas las pendientes todavía no lo tienen).
- Al avisar una fecha estimada de entrega, se puede cargar el **siniestro** y la **patente** si ya se saben (opcional), para buscar la orden que falta.

## [0.17.13] - 2026-11-18
- Mis facturas: "Vencidas o por vencer" sin la columna "Por qué", que repetía el plazo.
- "Rechazos y pedidos" pasa a violeta (lo pide Cobranzas), para no confundirse con el rojo de lo vencido.
- La columna MiPyME pasa a **Tipo de factura** (MiPyME o Común).
- Ref., Patente y Siniestro vacíos dicen "Sin dato".
- Sin la cantidad al lado del buscador: ya está en las solapas.
- Notificaciones de la sucursal: la carga del Excel del ERP ya no avisa, y los avisos de plazo ("pasó el plazo", "se avisó a la gerencia general") llegan en uno solo por día con la lista de facturas.

## [0.17.12] - 2026-11-18
- Mis facturas: "Para subir" y "Por vencer o vencidas" ya no se repiten. Ahora son **Vencidas o por vencer** (rojo, se abre primero) y **En plazo**: a las dos les falta documentación y ninguna factura aparece en las dos.
- La columna "Días" pasa a **Plazo**: "Quedan 5 días", "Vence hoy", "Vencida hace 3 días" (rojo si está vencida o vence en 2 días o menos).
- En la factura, la casilla para usar la misma orden firmada en otras facturas del siniestro aparece solo si a alguna le falta, y dice a cuál.
- En la factura: "Subir factura y orden firmada en un solo PDF" y sin la aclaración de abajo (los errores ya dicen qué corregir).
- En la factura, el atraso se dice una sola vez: "Plazo vencido hace 205 días (10 días)". Sin la explicación del estado debajo del título, sin "hace X días" en la fecha y sin repetir lo que falta (ya está en Documentación).
- Notificaciones: las actualizaciones automáticas desde la planilla de control ya no le llegan a la sucursal.
- "Qué hay que hacer" en una línea de texto, sin recuadros: "Falta factura y orden firmada", "Orden firmada observada", "Factura aprobada · Orden firmada en revisión".

## [0.17.11] - 2026-11-18
- Mis facturas, nueva forma: arriba, del mismo tamaño, **Subir varios PDF de una vez** (también soltando los PDF en cualquier lugar de la pantalla) e **Informar una nota de crédito**. Abajo, las facturas en solapas (Para subir, Por vencer o vencidas, Rechazos y pedidos, En revisión, Todas) con la lista a todo el ancho, sin abrir otra ventana.
- Cada lista tiene buscador (número, ref., siniestro o patente) y filtros en las columnas: Siniestro (con o sin), MiPyME y, en Todas, Estado.
- "Subir documentación" aparece solo en las facturas a las que les falta algo.

## [0.17.10] - 2026-11-18
- Mis facturas: columnas **Ref.** y **Patente** a la vista, para ubicar la factura en Quiter aunque todavía no tenga siniestro. El buscador también lo dice. La elección de columnas de esta pantalla vuelve a cero: todas a la vista y cada uno oculta las que no use.
- Mis facturas: tarjeta **Todas mis facturas** (gris, informativa) con todas las facturas de la sucursal en cualquier estado, con columna Estado para filtrar.

## [0.17.9] - 2026-11-17

### Corregido
- **Una sucursal veía Mis facturas vacío** cuando en Usuarios su sucursal estaba escrita distinto que en la pestaña Sucursales ("Alvarez Thomas" y "A. Thomas"). Ahora se reconocen las abreviaturas con la inicial, y sin importar mayúsculas, acentos ni puntos; la plataforma usa el nombre de la pestaña Sucursales.

## [0.17.8] - 2026-11-17

### Corregido
- **"No se pudo agregar a la pestaña Quiter… tiempo de espera para la solicitud de bloqueo":** pasaba si se cargaba el Excel del ERP justo mientras corría la lectura automática de la planilla. Pegar en Quiter ya no espera a ese proceso; si en ese momento no se puede completar el Diario, lo completa la lectura siguiente. Además, los demás guardados esperan un poco más antes de dar error.

## [0.17.7] - 2026-11-16

### Cambiado
- **Soporte técnico:** textos más cortos; arriba solo a quién le llega, el campo dice "Qué pasó" y se sacaron las aclaraciones repetidas.

## [0.17.6] - 2026-11-16

### Cambiado
- **El siniestro del nombre del PDF se toma siempre:** al subir desde el detalle de la factura, si el legajo todavía no tiene siniestro y el nombre del archivo lo trae, se guarda aunque sea solo la factura (antes solo con la orden). Así la factura pasa enseguida a su siniestro en Mis siniestros. Con la orden sigue siendo obligatorio.
- **Siniestros:** las facturas que todavía no tienen número de siniestro van juntas en un solo renglón arriba de la lista ("Sin número de siniestro todavía · N facturas"), que se abre para verlas. Buscando por número de factura se encuentran igual.
- **Siniestros:** al cambiar de estado o de compañía se cierra el siniestro que estaba abierto, para que no parezca que es del estado nuevo.

## [0.17.5] - 2026-11-16

### Cambiado
- **Siniestros con dos números largos separados por guion** (como los da Allianz, "0042605268-0042584578" o "C0042601693117-0042601893777"): se guarda solo el segundo, que es el siniestro. Vale para lo que se escribe, lo que se toma del nombre del archivo y lo que viene de la planilla. Los siniestros con guiones más cortos ("029-9-506622") quedan como están.

## [0.17.4] - 2026-11-16

### Corregido
- **PDF en espera en Mis facturas:** cada sucursal ve solo los de sus puntos de venta. Antes, mirando como otra sucursal, aparecían también los de Rocamora.

## [0.17.3] - 2026-11-16

### Corregido
- **Las notas de crédito decían "Anulada / NC":** ahora su estado es **Nota de crédito**, y "Anulada" queda solo para las facturas anuladas (también en el filtro de la columna Estado).

### Cambiado
- **Colores de Inicio con el mismo sentido que en toda la plataforma:** el color dice quién tiene que actuar (ámbar la sucursal, violeta Cobranzas, azul la compañía), rojo es urgente y gris es para tener a la vista. Lo que hay que atender pronto va con el color lleno; lo del día a día, más suave.

## [0.17.2] - 2026-11-16

### Cambiado
- **Seguimiento** (Documentación, Pedidos y Vencidas y reclamos): sin el filtro de sucursal de arriba; se filtra en la columna de la tabla, como en Control diario.
- Textos más cortos: sin "Tocar una tarjeta para ver solo esas facturas" y con subtítulos de una línea en Inicio, Control diario, Siniestros, Compañías y Ajustes.

## [0.17.1] - 2026-11-16

### Agregado
- **Usuario y contraseña de la plataforma** de cada compañía (las cuentas que comparte el sector), en **Presentar**, junto al enlace a la plataforma: se ven, se copian con un toque (la contraseña se muestra con el ojito) y se cargan o cambian ahí mismo. Los puede cargar cualquiera de Cobranzas. Solo le llegan a Cobranzas: a las sucursales y a gerencia no.

## [0.17.0] - 2026-11-16

### Agregado
- **Reclamos anotados en la planilla de control:** si en Observaciones dice "Reclamado 05/08" (o "RECLAMADO", "reclamada", "recl."), CobroSync registra un reclamo con la última fecha anotada y todas las fechas en la nota. Así esas facturas ya no figuran como "Vencidas sin reclamar" y, si pasó el plazo, quedan en "Volver a reclamar". "Reclamado a (sucursal)" no cuenta, porque es un pedido a la sucursal. Se toma solo si la factura todavía no tiene reclamos en CobroSync; se aplica en la próxima lectura de la planilla.

## [0.16.7] - 2026-11-16

### Cambiado
- **Inicio con colores de prioridad:** cada tarjeta tiene un borde y un ícono según qué tan urgente es: rojo (documentación crítica, pedir apoyo a gerencia), ámbar (atrasadas, compromisos vencidos, observadas, notas de crédito sin aviso, vencidas sin reclamar, volver a reclamar), violeta (revisar, presentar, notas de crédito avisadas) y gris (pendientes al día). Arriba está qué significa cada color.

## [0.16.6] - 2026-11-16

### Cambiado
- **Cerrar sesión:** pantalla simple, "Cerraste sesión · Ya podés cerrar esta pestaña", sin botón para volver a entrar.

## [0.16.5] - 2026-11-16

### Cambiado
- **Pantalla de carga igual en todas las computadoras:** la animación del imán se ve también donde Windows tiene apagadas las animaciones (antes ahí quedaba el logo quieto o los puntitos congelados).

## [0.16.4] - 2026-11-16

### Agregado
- **Inicio de Cobranzas, sector Sucursales:** nueva tarjeta **Documentación pendiente al día**, con las facturas a las que les falta la documentación pero todavía están dentro del plazo de la sucursal. Es para tenerlas a la vista: no suma al número de Inicio del menú, que cuenta lo que hay que hacer.

## [0.16.3] - 2026-11-16

### Corregido
- **Cerrar sesión ya no cierra la cuenta de Google** (que también cerraba el mail y el Drive): ahora sale de CobroSync y muestra "Saliste de CobroSync", con "Volver a entrar" y, para computadoras compartidas, "Elegir otra cuenta". En la pantalla de sin acceso, "Cambiar de cuenta" también deja elegir otra cuenta sin cerrar la que está abierta.
- **Los errores se muestran con su detalle** (antes algunos decían solo "error"). Si la pestaña Quiter de la planilla de control está protegida, el aviso dice qué cuenta tiene que poder editarla.
- **La animación de la pantalla de carga se trababa en algunas computadoras:** los puntitos ahora se mueven con la placa de video y siguen fluidos aunque la computadora esté ocupada armando los datos. Si la computadora tiene las animaciones apagadas, se ve el logo quieto con sus puntitos.

## [0.16.2] - 2026-11-16

### Cambiado
- **Cargar Excel del ERP:** se sube el Excel completo, sin filtrarlo. A la pestaña Quiter de la planilla de control se copian solo las filas de compañías de seguros (reconocidas por CUIT o razón social, como en Ajustes → Compañías), igual que cuando se filtraba a mano. CobroSync ya tomaba solo esas.

## [0.16.1] - 2026-11-15

### Cambiado
- **Los PDF conservan su nombre:** en Drive y en la plataforma quedan con el nombre que les puso quien los subió (antes se guardaban como "documentacion_fecha.pdf"). El zip para presentar a las compañías los sigue nombrando con el número de factura.

## [0.16.0] - 2026-11-15

### Cambiado
- **Nombres de los archivos más flexibles:** alcanza con el punto de venta y el número de la factura, con o sin ceros adelante y separados por guion, espacio, punto, barra o todo junto ("21-20755", "0021-00020755", "21.20755", "2100020755"). Un siniestro no se confunde con una factura: solo vale un número que sea de una factura de la sucursal.
- **El siniestro en el nombre** se reconoce con la palabra bien escrita, abreviada (sin, stro, sto) o mal escrita (sinestro, siniesto), o sin la palabra si es un número aparte. Una fecha no se toma por siniestro. Si no está, se sigue pidiendo aparte.
- **La administradora puede aprobar lo que escaneó ella.** El resto de Cobranzas sigue necesitando que otra persona apruebe lo suyo.

## [0.15.1] - 2026-11-15

### Corregido
- **Subir varios PDF de una vez:** soltar los PDF no siempre funcionaba. Ahora se pueden soltar en la zona punteada o en cualquier lugar de la pantalla mientras la ventana está abierta, y el navegador ya no intenta abrir el archivo. Si todavía no se tocó "Entendido" en las condiciones, avisa que falta eso.

## [0.15.0] - 2026-11-15

### Agregado
- **Backups automáticos** de la planilla "CobroSync · Datos" (todas las pestañas) en la carpeta **CobroSync · Backups**, dentro de la carpeta de documentos: diario (quedan 7), semanal los domingos (quedan 4) y mensual el día 1 (quedan 12), cada madrugada a las 3. Las copias más viejas de cada tipo van a la papelera. Los documentos PDF no se copian ni se tocan nunca.
- En **Ajustes**, solo la administradora: cuándo fue el último backup, si se están haciendo solos, la lista con el enlace a cada copia y el botón **Hacer un backup ahora** (quedan los últimos 10 hechos a mano).
- Para que empiecen a hacerse solos, hay que correr una vez **instalarDisparadores** en Apps Script.

### Mejorado
- **Primer ingreso de una sucursal más rápido:** si todavía no tiene su foto de facturas, se arma a partir de la de todas en lugar de leer la planilla entera.

## [0.14.3] - 2026-11-15

### Mejorado
- **Ingreso rápido con una foto de las facturas:** leer las ~9.200 filas de Comprobantes tardaba de 8 a 20 segundos en cada ingreso. Ahora se guarda una foto comprimida de las facturas en la memoria de Apps Script y al entrar solo se leen las filas que cambiaron desde la foto. La foto se rehace sola cada hora (con la lectura de la planilla de control), si no está o si cambiaron muchas filas. En Ejecuciones queda "Ingreso rápido" con el tiempo y si salió de la foto o se leyó todo.
- Una fila borrada o editada a mano en "CobroSync · Datos" se ve, como mucho, a la hora.

## [0.14.2] - 2026-11-15

### Corregido
- **Siniestros que Google Sheets tomaba por fechas** ("20 02 92907" quedaba como la fecha 20/02/92907 y se veía "92907-02-20"; "6498-05" como mayo de 6498) y números que perdían los ceros de adelante. Ahora el número de referencia, el siniestro, la patente y las observaciones se guardan siempre como texto.
- Los siniestros que ya habían quedado dañados se reparan solos con el dato de la planilla de control en la próxima lectura (cada hora o con "Traer los cambios de mi planilla ahora").
- **Comparar con mi planilla:** el siniestro se toma como igual con o sin guiones o espacios y con o sin ceros adelante; si los números están en otro orden, es distinto.

## [0.14.1] - 2026-11-15

### Mejorado
- **Ingreso mucho más rápido:** el servidor pasaba cada fecha de la planilla a texto con una función de Google muy lenta (decenas de miles de fechas en cada ingreso: era casi todo el tiempo de espera). Ahora se calcula directamente. El registro de Ejecuciones muestra además cuánto tarda leer los comprobantes.

## [0.14.0] - 2026-11-15

### Agregado
- **Comparar con mi planilla** (Ajustes → Planilla, solo la administradora): CobroSync lee la hoja Diario y la compara factura por factura (por la referencia) y dato por dato: fecha, sucursal, comprobante, compañía, siniestro, importe, Drive, presentación, cobro y estado. Muestra cuántas coinciden, cuántas tienen diferencias y en qué dato (tocando uno se filtra la lista), las que están solo en la planilla o solo en CobroSync, y los totales (cantidad, facturado y cobrado) de los dos lados. Todo se baja en Excel. No cambia ningún dato.

## [0.13.2] - 2026-11-15

### Mejorado
- **Ingreso más rápido:** los datos viajan comprimidos (alrededor de 10 veces menos peso) y el servidor lee Config y Usuarios una sola vez por ingreso en lugar de una vez por cada dato (eran unas 20 lecturas de la planilla). En Ejecuciones de Apps Script queda cuánto tardó cada ingreso y cuánto pesó.
- Si el Código.gs todavía es el anterior, la pantalla sigue entrando como antes.

## [0.13.1] - 2026-11-15

### Corregido
- **No se podía entrar a la plataforma** ("Unexpected token '#', "#N/A" is not valid JSON"): una celda de la pestaña Comprobantes con un error de fórmula trababa la carga. Ahora un error de fórmula o un texto que no es JSON se toma como vacío.

### Cambiado
- **Pantalla de sin acceso:** mensajes cortos según el caso. Sin usuario: "Todavía no tenés acceso · Para solicitarlo, escribí a" el correo de soporte de Ajustes. Cuenta de afuera de la empresa: "Cuenta no permitida", con "Cambiar de cuenta". Los errores técnicos ya no se muestran: aparece "No se pudo abrir CobroSync" con "Reintentar", y el detalle queda en el registro de Apps Script y en la consola.

## [0.13.0] - 2026-11-14

### Agregado
- **¿Se vuelve a facturar?** Al informar una nota de crédito, la sucursal dice si lo anulado se refactura (por cuánto, si ya se sabe) o no (por qué: se anuló la orden, la compañía no reconoce el importe, se le factura al cliente u otro).
- En **Siniestros** y en el detalle de la factura, si la nota de crédito llegó sin aviso, aparecen los botones **Se refactura** / **No se refactura**. Con "no", el siniestro deja de figurar como pendiente de facturar; con "sí", queda pendiente (con el importe) hasta que llega la factura nueva. Queda en el historial y le avisa a Cobranzas.
- Servidor: columna nueva `refacturacion` en Comprobantes (el encabezado se agrega solo); la respuesta la firma el servidor.

## [0.12.1] - 2026-11-14

### Cambiado
- **Siniestros:** los botones de estado (Falta documentación, Pendiente de facturar…) quedan con su color apagado; el elegido se marca con su propio color, más fuerte, y los demás se apagan, como las tarjetas de "Le toca a…".

## [0.12.0] - 2026-11-14

### Cambiado
- **Pestañas** (Control diario, Seguimiento, Informes, Ajustes y Documentación/Pedidos): ahora son un interruptor; la elegida se ve en blanco sobre una cápsula gris. Se sacaron las flechitas que aparecían a la derecha (era una barra de desplazamiento de más).
- **Control diario:** arriba, una franja con el botón **Cargar Excel del ERP** bien a la vista y si ya se cargó hoy (verde) o todavía no (ámbar, con la fecha de la última carga).
- **Control diario:** sin el filtro de sucursal de arriba (se filtra en la columna de la tabla) y sin "Novedades" (nuevas del último ERP y con cambios desde ayer).

## [0.11.4] - 2026-11-14

### Cambiado
- **Ver como:** deja de ser un desplegable con recuadro; es un renglón más del pie del menú (como Ajustes) y al tocarlo se abre la lista hacia arriba. Mientras se mira como otro, el renglón dice a quién.
- **Menú de la administradora:** sin Manual de uso ni Soporte técnico (aparecen cuando mira como otro usuario).

## [0.11.3] - 2026-11-14

### Cambiado
- **Pantalla de ingreso:** los puntitos ya no van en una sola fila: salen de distintas alturas y con distintos tamaños, como los del logo, y van hacia la boca del imán.

## [0.11.2] - 2026-11-14

### Cambiado
- **Menú de la administradora:** "Ver como" y Ajustes pasan abajo de todo, junto al manual y soporte; el menú entra entero en la pantalla sin tener que bajar.

## [0.11.1] - 2026-11-14

### Cambiado
- **Pantalla de ingreso:** en vez de titilar, el imán del logo queda quieto y atrae una fila de puntitos que avanza hacia él mientras se carga la plataforma.

## [0.11.0] - 2026-11-14

### Agregado
- **Administradora:** nuevo rol para la pestaña Usuarios ("Administradora" o "Desarrolladora"). Trabaja como Cobranzas (con su sucursal propia, si tiene) y además es la única que entra a Ajustes.
- **Ver como:** la administradora elige en el menú ver la plataforma como Cobranzas, Gerencia o cualquier sucursal, sin tocar la planilla. Arriba queda un aviso con "Volver a mi vista". Mientras tanto es solo para mirar: no se guarda nada ni se marcan notificaciones como leídas.

### Cambiado
- **Ajustes** (plazos y avisos, compañías y planilla) sale del menú de Cobranzas: solo lo ve y lo cambia la administradora, también del lado del servidor.
- Mientras nadie tenga el rol Administradora en Usuarios, sigue valiendo la regla anterior (la cuenta del correo de soporte).

## [0.10.0] - 2026-11-13

### Agregado
- **Compañías que reciben por mail y por plataforma:** en Ajustes → Compañías, nueva opción **Por las dos**. Se puede indicar cómo empiezan los siniestros que van por cada vía (por ejemplo, 2 por mail y 3 por plataforma) y Presentar separa las facturas solas; las que no coinciden aparecen con las dos opciones.
- **Un mail por factura:** en Presentar, "Armar los mails" prepara un mail para cada factura elegida, con la factura, el siniestro, la patente y la compañía en el asunto y el detalle en el texto. Cada uno se abre en el correo, se copia, baja sus documentos y se marca como presentada.

### Cambiado
- **Presentar:** la vía de cada compañía ya no se cambia desde ahí; se define solo en Ajustes → Compañías.

## [0.9.1] - 2026-11-13

### Corregido
- **Menú:** el logo de SVA vuelve al lado del nombre; las notificaciones vuelven a ser un renglón del menú, como antes, para todos; más aire entre el nombre y el sector, y entre el recuadro del usuario y el menú (Inicio ya no queda pegado).
- **Menú de Cobranzas:** sin el título "De vez en cuando"; Informes y Ajustes van en la misma lista.

## [0.9.0] - 2026-11-13 (inicio de la prueba piloto)

### Agregado
- **Números de versión con reglas:** MAYOR.MENOR.ARREGLO. Al lado del logo se ve la versión corta (v0.9) y al pie del menú la completa.

### Corregido
- **Nombre en el menú:** si es largo, ocupa hasta dos renglones y al pasar el mouse se ve completo.

## [1.0.0] - 2026-11-04 (repaso antes de la presentación)

### Corregido
- **Menú de Cobranzas en 7 lugares:** Inicio, Control diario (por factura o por siniestro), Presentar, Seguimiento (solapas Sucursales y Compañías), Mi sucursal, Informes (Resumen, Por sucursal, Saldos, Impacto) y Ajustes (Plazos y avisos, Compañías, Planilla). Las notificaciones pasan a una campanita con el número, al lado del nombre.
- **La planilla de control se lee sola cada hora:** CobroSync suma las facturas nuevas y actualiza Drive, presentación, cobro y anulación de la hoja Diario, sin tocar lo hecho en la plataforma. En Ajustes → Planilla se ve la última lectura y se puede traer los cambios en el momento. La carga a mano del Excel queda guardada para cuando haga falta.
- **Presentar:** en la ventana de cada compañía están a mano sus enlaces a la plataforma y sus mails (para abrir o copiar), y los de reclamos.
- **Planilla y CobroSync a la par:** al volver a pasar la planilla, si una factura ahora tiene fecha de Drive (la documentación llegó al Drive de siempre), en CobroSync queda aprobada y sigue el circuito; también se actualizan presentación, cobro y anulación. No se pisa lo que se subió u observó en la plataforma.
- **Facturas de antes de CobroSync, como en la planilla:** se quita la fecha de inicio y el estado "Gestión anterior". Cada factura sigue su estado real: si la planilla tiene fecha de Drive, la documentación figura aprobada y la factura sigue el circuito (para presentar, presentada, cobrada); si no la tiene, falta documentación y la sucursal la puede subir. Los documentos aprobados que vinieron de la planilla dicen "Guardado en Drive de (sucursal) · gestión anterior".
- **Usar mi planilla:** una factura sin número de referencia ya no se duplica al volver a pasar la planilla (se reconoce por tipo, punto de venta y número).
- **Usar mi planilla:** si se cambia de pantalla mientras se guarda, la carga sigue y el avance se ve abajo en cualquier pantalla (al tocarlo vuelve a Usar mi planilla). Si se intenta cerrar o recargar la página mientras guarda, el navegador avisa antes.
- **Arreglo: pantalla en blanco con los datos reales.** Google puede omitir los campos vacíos al pasar los datos a la página; ahora se completan al recibirlos (sin compromiso, sin reclamos, etc.) y la pantalla ya no se rompe.
- **Auditoría pasa a llamarse Cobranzas** en toda la plataforma (menú, rol, mensajes, mails y manual), igual que la casilla cobranzas.seguros@. En Usuarios se puede poner "Cobranzas" o "Auditoría" como rol.
- **Logo de Grupo SVA en la versión de Google:** no se veía porque la imagen se buscaba en una carpeta que Apps Script no tiene; ahora va incluido en el código (menú, ingreso, Resumen impreso y Excel).
- **Auditoría que escanea su propia sucursal:** en Usuarios, a una persona de Auditoría se le puede completar la sucursal (por ejemplo, Rocamora). Sigue viendo todo como Auditoría y tiene "Mi sucursal · Rocamora" para subir la documentación, cargar varios archivos y PDF en espera. Lo que sube una persona de Auditoría lo aprueba otra (el servidor firma quién subió cada archivo).
- **Siniestros para Auditoría:** en Trabajo diario, la misma vista por siniestro que "Mis siniestros" de la sucursal, con todas las sucursales (o una), filtros por estado y compañía, y la carga del monto de la orden.
- **Documentos en Drive:** cada PDF subido queda visible para las cuentas de la empresa con el link, así la sucursal y Gerencia lo abren desde CobroSync sin acceso a la unidad compartida (no ven la carpeta).
- **Mis facturas:** la etiqueta de un documento ya subido ("✓ Factura en revisión", "Orden aprobada") abre el PDF al tocarla.
- Usar mi planilla: en la plataforma real ya no dice que los datos se pierden al recargar (eso es solo en la demo); dice que quedan en la planilla de CobroSync.
- **Inicio de CobroSync (16/11/2026 en la plataforma real):** las facturas anteriores a esa fecha quedan como "Gestión anterior": su documentación está en el Drive de la empresa, no se le pide a la sucursal, no generan avisos ni mails y no cuentan como pendientes. Si ya se presentaron, siguen presentación, cobro y reclamos. La fecha se cambia en Ajustes (nueva clave fechaInicio en Config). En la demo no se aplica.
- **Cerrar sesión en el menú**, debajo de Soporte técnico. En la plataforma real cierra la sesión de la cuenta de Google en ese navegador (útil en las computadoras compartidas); en la demo vuelve a la elección de usuario.
- **Compañías: alta, pausa y varios contactos.** Botón "Nueva compañía" (nombre obligatorio; razón social, CUIT y plazo opcionales). Una compañía que ya no se usa se pausa desde su ficha: no se borra, queda en "Pausadas" y se puede reactivar. En la ficha se cargan varios mails para presentar, varios para reclamar y varios enlaces a la plataforma, cada uno con su cruz para quitarlo; los enlaces se abren desde ahí y desde Presentar. Nueva columna pausada en la planilla.
- **Reclamos: error informado por la compañía.** Nueva respuesta "Informa un error en la factura" (con el detalle obligatorio): la factura queda "Con error a corregir" y no se vuelve a reclamar hasta marcarla corregida, desde la factura o en lote. Las tarjetas pasan a ser cuatro: Reclamar, Corregir (errores y documentación a reenviar), Pedir apoyo (sin respuesta a 3 reclamos) y Esperando.
- **Compañías:** la cantidad de facturas es la del año en curso y lo dice ("Facturas 2026" en la columna, "N facturas en 2026" en la ficha). Antes contaba todo lo cargado sin aclarar el período.
- **Menú:** "v1.0 · by CB" sale de al lado del logo (en el celular quedaba cortado) y pasa al final del menú, en chico: "CobroSync v1.0 · by CB".
- **Celular:** la franja violeta de arriba, con la marca y el botón del menú, queda fija al bajar.
- **Soporte técnico:** la ventana se abre en el centro de la pantalla, más grande y con la cruz siempre visible (antes quedaba angosta al costado y en la computadora no se podía cerrar). Indica a quién le llega el aviso: el nombre se carga en Ajustes ("Nombre de quien da soporte"); el correo no se muestra.
- **Tarjetas que filtran (Control diario / Detalle de facturas y Vencidas y reclamos):** cada tarjeta tiene su color; la elegida se pinta de ese color y dice "Filtrando", y las otras quedan apagadas. Debajo se indica qué se está mostrando, con un botón "Ver todas" para quitar el filtro.
- **Soporte técnico guiado:** se elige la pantalla (viene marcada la que está abierta) y el problema de una lista (no carga, un botón no responde, no se puede subir un archivo, un cambio no se guarda, un dato no coincide, un mensaje de error u otro), se puede indicar la factura o el siniestro y se cuenta qué pasó. Sin pantalla, problema y explicación no se envía.
- Manual: "¿Qué hacer si algo de la plataforma no funciona?" es una pregunta más (al final), con el botón para avisar el problema.
- **Compañías más simple:** la tabla muestra nombre, cómo se presenta, plazo de pago, tolerancia, si faltan datos y cantidad de facturas. Al tocar una compañía se abre su ficha, donde se cambia el canal, la plataforma, los mails y la tolerancia. CUIT y correos siguen disponibles en "Columnas".
- **Pendientes de sucursales:** días y estado en una sola columna (a quién se escaló, al pasar el mouse); compañía y siniestro juntos; 7 columnas.
- **Vencidas y reclamos:** arriba, tres tarjetas (Reclamar, Resolver, Esperando) que filtran la tabla; 7 columnas (vencida con días y fecha, reclamos con la fecha del último). Con varias elegidas, "Registrar reclamo" y "Registrar respuesta" abren cada uno solo sus campos.
- **Soporte técnico en el menú:** el botón para avisar un problema sale del manual y queda en el menú, debajo de Manual de uso; abre una ventana para escribir el mensaje (le llega solo al correo de soporte de Ajustes).
- Manual: la primera pregunta de cada sector es "¿Qué es CobroSync?".
- **Control diario más claro:** arriba, tres tarjetas con dónde está cada factura pendiente (le toca a la sucursal, a Auditoría o está en la compañía), que filtran la tabla al tocarlas. La tabla queda con 7 columnas: las cinco fechas se reemplazan por una barra de avance (subida, aprobada, presentada, cobrada) con la última fecha debajo; las fechas sueltas, el aviso de NC y otras siguen disponibles en "Columnas". Las NC sin aviso se marcan debajo del estado.
- **Excel con el logo de Grupo SVA:** todo lo que se exporta sale con el logo, el título del informe y la fecha arriba de la tabla. El Resumen impreso también lleva el logo.
- **Menú:** el usuario va arriba, junto al logo de Grupo SVA; debajo del nombre de CobroSync, "v1.0 · by CB" en chico (la autoría completa sigue en el pie). Abajo queda solo Manual de uso; el cambio de usuario de la demo queda guardado en "Vista de demostración".
- **Manual por sector:** cada usuario ve solo el suyo, con las preguntas en orden de importancia para su tarea.
- **Mis siniestros:** cada siniestro tiene su estado con color (pendiente de documentación, a refacturar, en revisión, presentado, vencido, cobrado, anulado) y se filtra por estado debajo del buscador. "Sin número de siniestro" pasa a "Pendiente de documentación". En el detalle, los documentos solo aparecen si falta algo o fue observado. Auditoría puede cargar el monto de la orden y se ve cuánto falta facturar (o si se facturó de más), contando las notas de crédito parciales. Nueva columna montoOrden en la planilla.
- **Notificaciones:** se pueden destacar (filtro "Destacadas") y dejar una nota propia en cada una; las dos cosas son de cada persona. Cuando llega una nueva, aparece un aviso en la esquina de la pantalla, que lleva a la notificación.
- **Control por sucursal** (antes Ranking de sucursales): sucursales en orden alfabético, sin posiciones ni gráfico, con el porcentaje de subidas en plazo y el de lo pendiente fuera de plazo.
- **Control diario:** columnas agrupadas por etapa (factura, documentación, presentación, cobro y estado) con colores suaves, fechas en color y, arriba, cuántas facturas hay en cada estado.
- **Presentar:** al abrir una compañía se puede cambiar si se presenta por mail o por plataforma (es lo mismo que en Compañías).
- **Manual por preguntas:** cada tema es una pregunta que se despliega al tocarla, con un buscador; primero las del propio sector. "¿Algo no funciona?" va arriba, destacado, con el botón Avisar un problema (le llega solo al correo de soporte de Ajustes).
- **PDF de facturas de hoy:** la sucursal puede subir en "Subir varios PDF" los de facturas que todavía no están (el ERP se carga al día siguiente), si el punto de venta es suyo. Quedan en espera y, al cargar el ERP, se unen solos a su legajo (en revisión, con el siniestro). Mis facturas muestra lo que está en espera; Control diario muestra a Auditoría los PDF que llevan más de 2 días sin factura, para revisar el número o quitarlos. Nueva pestaña EnEspera en la planilla (se crea sola).
- **Nombres de archivo:** número de factura y siniestro ("35-11032 siniestro 22365.pdf"; "fc" u "or" opcionales), hasta 40 caracteres. En la carga de varios, si falta el siniestro se escribe en la fila. Las condiciones se leen sí o sí la primera vez (hasta tocar Entendido no se pueden agregar archivos).
- Pie de página sin el logo de Grupo SVA (queda en el menú, junto al usuario).
- Menú: la barra de desplazamiento va del color del menú, sin la franja gris.
- **Foto desde el celular, revisada:** se elige cómo queda cada página (original, mejorada o blanco y negro) mirándola; tocar una página la muestra grande; la mejora ya no exagera los colores; antes de subir, una pantalla muestra el documento completo (Volver a editar o Subir PDF). En la demo, lo subido se puede abrir.
- **Siniestro al subir la orden:** la factura no tiene siniestro hasta que la sucursal sube la orden; al subirla se pide el número (un campo en el legajo, o en el nombre del archivo: "35-11032 orden 029-9-506622.pdf").
- Subir varios PDF: las condiciones se muestran la primera vez y después quedan en el botón Condiciones; más cortas.
- Logo de Grupo SVA en el menú, junto al usuario (en el celular sigue en el pie).
- Ranking de sucursales: sin los días promedio hasta subir ni la comparación con el mes anterior.
- Resumen: el porcentaje de cada parte del año va junto a su título.
- Resumen, recuadro del año: la barra va debajo de lo facturado y cada parte (cobrado, notas de crédito, falta cobrar) muestra su importe, su color y su porcentaje una sola vez.
- **Foto desde el celular:** cada documento de la sucursal tiene el botón Foto, que abre la cámara. Cada foto es una página; se mejora en el navegador (luz pareja, papel blanco, más contraste, opción blanco y negro), se puede girar o quitar, y se sube como un solo PDF.
- Los desplegables que deciden algo (la factura que anula una nota de crédito, motivos de observación, rechazo y demora, documento rechazado, tipo de pedido y respuesta de la compañía) arrancan en "Seleccionar…": no vienen con la primera opción elegida y el botón se habilita recién al elegir.
- Logo de Grupo SVA en el ingreso y en el pie de cada pantalla.
- Sin la aclaración "(restan)" en las notas de crédito del Resumen y del manual.
- Presentar: el encabezado de cada compañía pasa a dos renglones (datos arriba, botones abajo) para que no se aprieten.
- Pedidos a sucursales: el detalle tiene más ancho y el de las notas de crédito sin aviso es más corto.
- Mis facturas (rechazos y por vencer): sin la columna Prioridad, que repetía la marca MiPyME; el motivo tiene más ancho.
- Mis siniestros: las cuatro cifras del siniestro en dos columnas, para que los importes entren completos.
- **Menú de Auditoría ordenado:** Avisos junto a Notificaciones; Trabajo diario (Control diario, Presentar, Compañías); Seguimiento y reclamos (Pendientes de sucursales, Pedidos a sucursales, Vencidas y reclamos); Informes; Configuración (Usar mi planilla y Ajustes).
- **Ajustes, solo de la administradora:** con el correo de soporte cargado, solo esa cuenta ve y guarda los Ajustes (también lo controla el servidor).
- Los importes vencidos van en el mismo rojo oscuro que su marca.
- **Presentar, más simple:** sin el texto de explicación; una fila por compañía (cantidad, canal, MiPyME, reenvíos y total) que abre su pantalla con las facturas para elegir, descargar los documentos, armar el mail o abrir la plataforma y marcarlas como presentadas.
- **Notificaciones de Auditoría, menos mensajes:** lo que sube cada sucursal en el día llega en un solo aviso ("Documentación subida en 8 facturas") con la lista para abrir cada una. Las observaciones, notas de crédito, compromisos y respuestas siguen llegando de a uno.
- **Seguimiento y reclamos, más liviano:** sin los textos de explicación ni las tarjetas grandes; arriba de cada tabla, una fila de botones con cantidad e importe por estado. Pendientes y Pedidos a sucursales quedan en una sola opción del menú, con dos pestañas (Documentación y Pedidos). En Vencidas y reclamos, la barra para reclamar o registrar la respuesta aparece solo al marcar facturas.
- En el celular: los botones de estado pasan de renglón en vez de deslizarse, sin el importe, y en Presentar cada factura muestra número, sucursal, días y total sin tener que deslizar la tabla.

## [1.0.0] - 2026-11-04 (marca)

### Cambiado
- **Logo nuevo:** un imán en forma de C (lila) con los polos en verde agua, que atrae puntitos: los cobros. También en el ícono de la pestaña.
- **Paleta del imán, en tonos sobrios:** tinta (menú y textos), lila (marca y botones principales) y verde agua (aprobado y cobrado). "Al día" pasa a azul para no confundirse con el lila. Mismo significado de siempre para cada color.
- **Mis facturas:** cada tarjeta lleva una franja de color según la urgencia, de arriba hacia abajo: ámbar (para subir), celeste (en revisión), naranja (por vencer o vencidas) y rojo (rechazos y pedidos).

## [1.0.0] - 2026-11-04 (Auditoría)

### Agregado
- **Pedidos a sucursales:** Auditoría le pide algo a la sucursal desde la factura (error en la factura, refacturar, otro). La sucursal lo ve en Mis facturas (tarjeta "Rechazos y pedidos de Auditoría") y responde; Auditoría lo da por resuelto. Una nota de crédito que entra sin aviso genera su pedido sola. Pantalla nueva con los días de espera de cada pedido, y los pedidos sin responder van en el mail de los lunes de cada sucursal.
- **Respuesta de la compañía a un reclamo, con un clic** (en la factura o en lote): pasa a pagos (se espera un mes), reenviar la documentación (vuelve a Presentar) o refacturar (pedido a la sucursal). Para pedir apoyo a Gerencia solo cuentan los reclamos sin respuesta.
- **Tolerancia por compañía:** días después del vencimiento antes de reclamar, para las que suelen pagar.
- **Presentar por compañía y por canal:** mail o plataforma (con el acceso), descarga de todos los documentos en un .zip con el número de factura en cada nombre, y marcar como presentadas por compañía.
- **Para no pisarse:** una factura abierta o en preparación queda tomada unos minutos a nombre de quien la tiene; la otra persona ve el aviso.

### Cambiado
- La marca MiPyME es una pastilla con un rayo, sin el signo "!" que se confundía con un 1.

## [1.0.0] - 2026-11-04 (ajustes previos al lanzamiento)

### Cambiado
- **Sucursal · Mis facturas:** las cuatro tarjetas van una debajo de la otra, a lo ancho: Para subir, En revisión, Por vencer o vencidas y Rechazos y observaciones.
- **Aviso de plazos:** al abrirlo desde el botón, el cartel sale de la esquina y se agranda (el mismo movimiento que al cerrarlo).
- **Sucursal · Mis siniestros, rediseñada como bandeja:** lista de siniestros a la izquierda (lo más reciente primero) y el siniestro elegido a la derecha, con facturado, notas de crédito, cobrado y lo que falta cobrar, y cada factura con sus documentos y sus notas de crédito colgadas debajo. Búsqueda, filtro por compañía y por estado. Sin etiquetas de estado en la lista (eso ya está en Mis facturas).
- **Notificaciones como un correo:** la bandeja ocupa todo el ancho, con cada mensaje en una línea (remitente, asunto, vista previa y fecha); al abrir uno, se lee a lo ancho y se vuelve a la bandeja.
- **Manual de uso:** cada sector ve lo general y lo suyo; Auditoría ve todo. Nuevo apartado "¿Algo no funciona?" para mandarle un reporte técnico a la desarrolladora: llega por mail solo a ella (correo de soporte en Ajustes), con el usuario, el sector y la pantalla.
- **Sucursal · Mis facturas con los cuatro estados juntos:** Rechazos y observaciones, Por vencer o vencidas, Para subir y En revisión. Cada tarjeta abre su listado en una pantalla encima, que se cierra para volver (también con Escape). Se quita la pestaña "Para resolver": sus dos listas son ahora las dos primeras tarjetas.
- **Aviso de plazos:** al cerrarlo, el cartel se achica y viaja hasta el botón "Plazos", que se resalta un momento; así se ve dónde queda.
- **Notificaciones:** en la sucursal, filtros Todas / Rechazos / Documentación faltante (lo no leído ya va en negrita); en Auditoría y Gerencia, Todas / Sin leer. Buscador por número de factura o siniestro.
- **Marca:** "CobroSync v1.0" con la versión chica al lado del nombre; debajo del logo, "by Carola Benvenuto"; en el pie de cada pantalla, "CobroSync v1.0 · Diseño y desarrollo: Carola Benvenuto".
- **Tono:** se reemplazan las formas de "usted" que sonaban forzadas por frases sin verbo o impersonales ("Sin tareas pendientes", "Buscar por número…", "Hay que cambiarle el nombre"), con trato formal.

## [1.0.0] - 2026-11-04

### Agregado
- **Manual de uso** (en el menú, abajo, y en la pantalla de ingreso): qué es CobroSync, el camino de una factura, qué significa cada color, notificaciones, listas y Excel, y una guía por sector (Sucursal y Gerencia completas; Auditoría, base para completar). Reemplaza a la presentación del producto.
- **Marca y autoría:** CobroSync 1.0, un desarrollo de Benvenuto Desarrollos · Carola Benvenuto. La firma va debajo del logo, en el ingreso, en el pie de cada pantalla y en el manual. Todo sale de un solo archivo (src/lib/marca.ts).

### Cambiado
- **Sucursal · Mis facturas, más liviana:** el aviso de plazos aparece grande la primera vez, con "Entendido", y después queda en un botón chico "Plazos" arriba a la derecha. Los dos botones de acción son finos y van arriba. Queda una sola tarjeta, "Para subir", que se abre y se cierra tocándola. Lo que está en revisión pasa a una línea con "Verlas". El buscador va pegado a la lista, con el resultado justo debajo.
- **Sucursal · Para resolver:** tarjetas más chicas, con flecha para abrir y cerrar.
- **Tono formal en toda la aplicación:** los textos, ayudas, errores y mails pasan de "vos" a "usted" ("Toque", "Tiene", "su sucursal").
- **Sin avisos de demostración:** se quitaron los carteles que aclaraban que es una demo (ingreso, pie, notificaciones, legajo, Ajustes, Compañías).
- **Resumen · Año:** cada importe dice qué porcentaje es de lo facturado, y un gráfico muestra cómo se reparte lo facturado del año: cobrado, notas de crédito y lo que falta cobrar. Llena el espacio que quedaba en blanco.

## [0.12.9] - 2026-11-04

### Corregido
- **Exportar a Excel:** ahora baja un Excel de verdad (.xlsx) en lugar de un CSV. Cada dato va en su columna en cualquier computadora (antes, con Excel configurado con coma, quedaba todo en una celda). Los importes son números (se pueden sumar), las fechas son fechas, y la primera fila va en negrita, fija y con filtro.

## [0.12.8] - 2026-11-04

### Cambiado
- **Sucursal · Mis facturas:** se quitó la leyenda + ! … ✓ del recuadro Importante (queda solo el plazo y la fecha estimada). Las etiquetas de cada factura se leen solas: "+ Falta la orden firmada", "✓ Factura aprobada", "… Factura en revisión", "! Orden firmada observada". Mismo criterio en Mis siniestros, donde además cada etiqueta queda junto a su explicación (no se separan al bajar de renglón) y "Con nota de crédito" lleva borde para no perderse contra el fondo.

## [0.12.7] - 2026-11-04

### Corregido
- **Ordenar por una columna ya no "pierde" filas:** las que no tienen dato (por ejemplo, sin fecha de subida) quedan siempre al final, en las dos direcciones. Un tercer toque en el título vuelve al orden original.
- **Filtros:** cada filtro ofrece solo las opciones que existen con los demás filtros puestos, con cuántas filas hay de cada una ("Factura (812)"). Un filtro que tiene una sola opción (por ejemplo, Comprobante cuando no hay notas de crédito en la lista) no se muestra. Las opciones de Estado siguen el orden en que avanza una factura, y las de Fecha, el orden de los meses.

## [0.12.6] - 2026-11-04

### Cambiado
- **Celular:** las listas ya no se corren de costado. Cada fila es una tarjeta: arriba la factura y el botón (Subir, o el estado), abajo el resto de los datos con su nombre. Los filtros y el orden quedan en "Filtrar y ordenar". Vale para Mis facturas, Para resolver, Detalle de facturas y las listas de Auditoría. Las tablas con totales al pie (Saldos) siguen como tabla, con la compañía fija.
- **Mis facturas:** en la compu, la primera columna (la que queda fija) es la factura; los días van al lado.
- **Mis siniestros:** las facturas de cada siniestro bajan de renglón en el celular en vez de apretarse.
- **Resumen e Impacto:** en el celular, los importes del mes van uno debajo del otro, para que entren completos.
- "En revisión" usa el celeste también en el botón de la lista.

## [0.12.5] - 2026-11-04

### Cambiado
- **Gerencia · textos más formales:** "Auditoría solicita su apoyo con…" y "Se solicita su intervención para que la sucursal la regularice", en las notificaciones y en el mail de los lunes. Si en Ajustes se había guardado un texto propio, se sigue usando ese.
- **Sucursal · Notificaciones:** los rechazos llevan la etiqueta roja "Rechazo" y una franja roja en la bandeja, y tienen su propio filtro. Lo de documentación faltante lleva la etiqueta amarilla "Documentación".
- **Sucursal · Mis facturas:** "Informar una nota de crédito" pasa a blanco con borde azul (menos pesado).
- **Colores con el mismo significado en toda la aplicación** (anotados en los estilos): rojo = rechazado/atrasado, rojo oscuro = vencido o crítico y lo que resta, amarillo = falta documentación, celeste = en revisión, azul = acciones e información, violeta = al día, verde = aprobado/cobrado, gris = informativo. Cambios: en el Resumen, "Al día" es violeta y "Vencido" rojo oscuro, como en las etiquetas de las facturas; en Saldos, las notas de crédito en rojo con "−"; el contador de notificaciones en azul (no es un error); MiPyME es una pastilla oscura, porque es un dato de la factura y no un estado.

## [0.12.4] - 2026-11-04

### Cambiado
- **Notificaciones:** el asunto dice lo que pasó ("Observado", "Pasaron 10 días sin legajo completo") y la factura va aparte, en vez de repetir el número. A Gerencia le escribe "Auditoría · sucursal", y en los avisos agrupados cada factura muestra sus días de espera.
- **Sucursal:** el número de "Mis facturas" en el menú es el mismo que la tarjeta Para subir. Si la fecha estimada que avisaron ya pasó, se ve en rojo. La marca MiPyME es la misma (roja, con "!") en todas las pantallas. En Mis siniestros, lo que falta refacturar va primero.
- La carga de varios archivos ya no dice "PDF o fotos": solo PDF.

## [0.12.3] - 2026-11-04

### Cambiado
- **Notificaciones como un mail, para todos los sectores:** pantalla propia con la bandeja a la izquierda (remitente, asunto, cuándo; las no leídas en negrita) y el mensaje completo a la derecha, con la factura (o la lista de facturas en los avisos agrupados) y el botón para abrirla. Filtro Sin leer / Todas. En el celular, primero la bandeja y al tocar se abre el mensaje.
- **Sucursal:** "Para resolver" va debajo de "Mis facturas" en el menú. Se quitó el recuadro de mensajes sin leer de Para resolver (ya están en Notificaciones). La etiqueta MiPyME pasa a "! MiPyME · 5 días" en rojo.

## [0.12.2] - 2026-11-04

### Cambiado
- **Sucursal · Para resolver:** dos tarjetas separadas, "Rechazos y observaciones" (Auditoría o la compañía no aceptó un documento) y "Documentación por vencer o vencida", cada una con su cantidad y cuántas son MiPyME. La lista muestra un tema a la vez, con las MiPyME arriba de todo y después lo más atrasado; columna "Prioridad" con filtro MiPyME/Común y casilla "Ver solo las MiPyME". El motivo dice si el rechazo vino de la compañía o de Auditoría.
- **Sucursal · Mis facturas:** el plazo (10 días; 5 si es MiPyME) va en un recuadro "Importante" bien visible, con las marcas + ! … ✓ más grandes y en color. La lista aparece recién al tocar "Para subir" o "En revisión".
- **Sucursal · Para resolver:** la lista aparece recién al tocar una de las dos tarjetas.
- **Sucursal · Mis siniestros, rearmada:** primero el buscador (siniestro, patente o factura). Las compañías son desplegables, cerradas, con cuántos siniestros tienen, cuántos con documentación pendiente o por refacturar y el saldo sin cobrar. Cada siniestro es una fila que se abre para ver sus facturas, documentos y notas de crédito. Los filtros ahora son En curso / Terminados / Todos, y etiquetas explicadas ("Falta documentación", "Falta refacturar", "Con nota de crédito"). Al buscar se abre solo lo que coincide.
- **Sucursal · Fecha estimada:** "No lo puedo subir todavía" pasa a ser "Avisar fecha estimada de entrega", y el recuadro Importante explica qué pasa al avisarla.
- **Sucursal · Mis facturas:** los botones "Subir varios archivos de una vez" (azul) e "Informar una nota de crédito" (oscuro) van con fondo de color para que se distingan de las tarjetas.
- **Números de factura sin ceros a la izquierda** en toda la aplicación, los mails y los Excel: "FC E 35-11032" en lugar de "FC E 35-00011032". Los nombres de archivo con ceros se siguen aceptando.

## [0.12.1] - 2026-11-04

### Cambiado
- **Solo PDF:** los documentos tienen que ser PDF (las compañías no aceptan fotos ni otros formatos). Lo controlan la pantalla y el servidor.
- **El nombre del archivo se exige, no solo se pide:** tiene que tener el punto de venta y el número de la factura ("35-11032 orden.pdf"). En la carga de varios archivos, uno sin número o con un número que no es de una factura pendiente de la sucursal queda en rojo y no se sube. En el legajo, el archivo tiene que tener el número de esa factura. El legajo le muestra a la sucursal cómo tiene que llamarse.

## [0.12.0] - 2026-11-04

### Agregado
- **Auditoría · Presentar:** pantalla nueva con las facturas con documentación aprobada. Se eligen varias (o todas las filtradas), se arma el mail de presentación con la lista y se marcan como presentadas de una vez, con la fecha.
- **Auditoría · Reclamos en lote:** en Vencidas y reclamos se eligen varias, se arma el mail de reclamo (con vencimiento, días y número de reclamo) y se registra el reclamo en todas.
- **Auditoría · Revisión en serie:** en el legajo, "Siguiente para revisar" pasa a la próxima factura que espera revisión, de la más vieja a la más nueva.
- **Auditoría · Novedades del control diario:** botones para ver las facturas que entraron con la última carga del ERP y las que tuvieron cambios desde ayer.
- **Sucursal · Quitar un documento subido por error,** mientras Auditoría no lo revisó (queda registrado).
- **Gerencia · Imprimir o guardar en PDF** el Resumen, sin menú ni botones.
- **Sucursal · Para resolver:** pestaña nueva con lo observado, lo fuera de plazo y lo que vence en 2 días (con el motivo), y los mensajes de Auditoría sin leer, con cuántos días llevan. Mis facturas queda solo para subir documentación e informar notas de crédito.
- **Sucursal · Mis siniestros:** ordenados por compañía (con filtro), con "Te queda pendiente" en palabras (qué subir, qué reemplazar, qué refacturar) y filtros "Tengo algo para hacer" y "Anuladas o con nota de crédito". Si después se emitió otra factura del siniestro, lo anulado se da por refacturado.
- **Nota de crédito en el legajo:** dice qué hace (anula completa o acredita una parte de tal factura, con el saldo que queda) y el motivo que informó la sucursal.

### Corregido
- Abrir una factura da por leídas sus notificaciones: si se resolvió entrando por la tabla o el buscador, el aviso no queda colgado como pendiente.

## [0.11.0] - 2026-11-04

### Agregado (vista de la sucursal)
- **Dos documentos por factura: la factura y la orden firmada.** La firma del cliente ya no se pide aparte (va en la orden). Los datos que tenían la firma como documento separado se leen sin ella.
- **Subir varios archivos de una vez:** se sueltan todos los escaneos juntos y CobroSync sugiere a qué factura va cada uno (por número de factura, siniestro, patente o referencia que tenga el nombre) y qué documento es. Se revisa y se sube todo; cada factura sigue con su legajo.
- **Mis siniestros:** todas las facturas de cada siniestro con sus documentos (también los aprobados, con enlace para verlos), las notas de crédito y avisos de lo que puede quedar para refacturar (NC parcial, factura anulada sin la nueva).
- **Cada documento muestra quién lo subió y cuándo**, también en la carga de varios archivos. Si CobroSync lo asignó solo por el nombre, Auditoría lo ve marcado para revisar que corresponda; se observa igual que siempre ("No corresponde a esta factura").
- **Guía para nombrar los archivos** dentro de la carga (punto de venta y número, qué documento es, ejemplos).
- **Para resolver primero:** arriba de Mis facturas, las observadas, las que pasaron el plazo y las que vencen en 2 días, con las MiPyME primero.
- **Informar una nota de crédito** pasa a ser un botón grande, al lado de "Subir varios archivos".

### Cambiado
- A la sucursal ya no le llegan notificaciones por cada aprobación (se ve en la factura); sí las observaciones, los mensajes y los avisos de plazo.

## [0.10.1] - 2026-11-04

### Cambiado
- **Tablas a la vista:** más compactas (letra y márgenes más chicos, títulos en dos renglones) para que entren a lo ancho sin correr la barra. Botón **Columnas** para ocultar o mostrar las que se usan poco (se recuerda en cada computadora); Ref., Patente y Observaciones arrancan ocultas en el control diario. Si igual hay que correr de costado, la primera columna queda fija, y las filas se alternan en gris para no perderse. En el control diario, el siniestro va debajo de la compañía y los días debajo de cada fecha.
- **Notas de crédito con signo menos** en el Resumen (año y mes), para que no se confundan con importes a favor.
- **Pendiente de cobro hoy:** el total va pegado al título.
- **Resumen:** el recuadro del año pasa a un tono claro, como el resto. En el mes, las notas de crédito tienen su propio dato (antes estaban debajo de lo facturado). En meses que ya pasaron dice "faltó cobrar".
- **Impacto económico:** el cartel "En revisión" aparece cada vez que se entra a la pantalla.

## [0.10.0] - 2026-11-04

### Agregado
- **Plazos distintos para facturas MiPyME:** 10 días para la documentación de una factura común y 5 para una MiPyME; críticas a los 21 y 12 días. Una factura es MiPyME si va a una compañía que recibe factura de crédito y su total llega al monto mínimo vigente ($ 5.549.862), o si sale de un punto de venta marcado como MiPyME. La sucursal la ve marcada "MiPyME · 5 d".
- **Ajustes (Auditoría):** pantalla para cambiar los plazos, el monto mínimo, las compañías que reciben FCE, **los textos de las notificaciones a Gerencia** (con vista previa) y los avisos por mail (activarlos y los correos de Gerencia General). Con Google se guarda en la pestaña Config.

### Cambiado
- **Reclamos con espera de respuesta:** después de cada reclamo se espera 7 días (se cambia en Ajustes) en "Esperando respuesta". Si no responde, pasa a "Volver a reclamar"; con 3 reclamos sin respuesta, a "Sin respuesta" y se le pide apoyo a Gerencia.
- **Saldos por compañía:** tocando "N reclamos" se despliegan las fechas de cada reclamo, factura por factura, y se puede abrir cada legajo.
- **Resumen:** el pendiente de hoy aparece una sola vez, debajo del año y del mes, con una barra que muestra cuánto es sin presentar, al día y vencido.
- **Resumen:** el recuadro del año tiene el mismo formato que el del mes (títulos legibles, notas de crédito aparte, todo nivelado). Con una sucursal elegida, abajo se ven los datos de esa sucursal en lugar del ranking.

## [0.9.2] - 2026-11-04

### Cambiado
- **Todos los mails salen solo los lunes:** al gerente de cada sucursal, la lista de sus facturas atrasadas; a Gerencia General, un único mail con lo que quedó sin resolver (compañías sin respuesta a 3 reclamos y documentación crítica). Si no hay nada pendiente, no sale ningún mail. En la semana lo ven en las notificaciones de CobroSync.
- **Tarjetas del Resumen:** se pueden tocar y abren el Detalle de facturas con ese grupo (pendiente, sin presentar, al día o vencido), con todos los filtros de la tabla. Los importes se ajustan al ancho de la pantalla y ya no se salen de la tarjeta.
- **Ranking:** nueva columna con la tendencia de cada sucursal contra el mes anterior (días promedio hasta subir el legajo).

## [0.9.1] - 2026-11-04

### Cambiado (vistas de Gerencia)
- **Resumen:** el filtro de sucursal queda debajo del título y el mes se elige en el mismo cuadro del mes. El año va aparte, en un recuadro destacado a la izquierda. El gráfico compara los **cobros previstos** (por vencimiento) con lo **realmente cobrado**, semana por semana; se puede mirar también el mes que viene. Se sacó "informado por las compañías".
- **Saldos por compañía:** sin los totales que repetían el Resumen; filtro de sucursal debajo del título; nueva columna **Reclamos hechos** (cantidad, facturas reclamadas y último reclamo).
- **Impacto económico:** al entrar aparece un cartel "En revisión" que explica que el costo es una estimación.
- **Detalle de facturas** reemplaza a "Buscar una factura": la tabla completa, con el buscador.
- **Notificaciones de Gerencia** escritas como lo que hay que hacer: "Auditoría necesita tu apoyo con Sancor: no responde los reclamos de 2 facturas vencidas" o "Auditoría marcó como críticas 5 facturas de Alvarez Thomas…". Los pedidos de apoyo se agrupan por compañía.
- **Mail diario a Gerencia General** (solo si hay algo nuevo): un único mail con las compañías que no responden 3 reclamos y las sucursales con documentación crítica, sin listar factura por factura.
- El estado de reclamo "Escalar a gerencia" pasa a llamarse **"Sin respuesta"** (pedir apoyo a gerencia es una acción de Auditoría).
- La fecha del día ya no se repite en cada pantalla (queda una sola vez, en el menú). El filtro de sucursal está debajo del título en todas las pantallas.

## [0.9.0] - 2026-11-04

### Agregado
- **La planilla de control se sigue llenando sola, sin cambiarle la forma:** al cargar el ERP en CobroSync, las filas nuevas se agregan al final de la pestaña Quiter, tal cual. Cada hora se completan en Diario Drive, Presentación, Cobro y la X de Anula de las facturas del piloto (el Estado lo calcula la planilla) (buscadas por referencia). No borra datos, no pisa fórmulas, no mueve filas. También hay un botón para hacerlo en el momento.
- **Fecha de documentación aprobada:** se guarda el día en que Auditoría aprueba toda la documentación (es la que va a la columna Drive). Si después se observa algo, se vacía hasta la nueva aprobación. La fecha de subida pasa a ser la de la última subida.
- Al pasar la planilla, solo entran las sucursales de la prueba.
- **Notas de crédito parciales:** la sucursal avisa si la NC anula toda la factura o solo una parte (con el importe). La factura queda con su saldo pendiente.
- **Percepciones:** la carga del ERP guarda las percepciones de IIBB de cada factura. Una NC total se reconoce aunque no incluya las percepciones.
- **Vínculo automático NC → factura:** al cargar el ERP, cada NC se une con la factura avisada por la sucursal. Si no hubo aviso y hay una sola factura posible, también se vincula y queda marcada para revisar.
- **Varias facturas por siniestro:** el legajo muestra las otras facturas del mismo siniestro y permite usar la misma orden y firma en todas.
- **Cobros parciales:** al registrar un cobro se puede indicar un importe distinto del total.
- **Archivos Excel (.xlsx):** el ERP, la planilla y la pestaña CP se cargan directamente, sin pasar a CSV.
- **Varias páginas por documento** y fotos del celular reducidas automáticamente antes de subirlas.
- Auditoría ve un aviso con las notas de crédito informadas por las sucursales.

### Corregido
- Una sucursal no puede marcar como aprobados sus propios documentos (lo controla el servidor).
- Al aprobar un documento de varias páginas se conservan todas las páginas.
- Un cambio rechazado por el servidor ya no frena el resto de los cambios pendientes.
- Si se corta la conexión, los cambios se reintentan solos y la página avisa antes de cerrarse con cambios sin guardar.
- La fecha del día se toma del servidor (hora de Buenos Aires).
- No se envían avisos de facturas con un compromiso de entrega vigente.
- Las compañías cargadas desde la pestaña CP se guardan en Google.

## [0.8.0] - 2026-11-04

### Agregado
- **Actualización automática (con Google):** cada minuto y al volver a la pestaña, la aplicación trae los cambios de los demás y avisa con una notificación, sin recargar.
- **Trabajo simultáneo sin pisarse:** cada cambio (campos, documento, mensaje) se guarda por separado sobre lo que hay en ese momento. El servidor firma cada mensaje con la cuenta de quien lo escribió.
- **Notificaciones leídas en la cuenta:** valen en cualquier computadora o celular (pestaña Lecturas).

## [0.7.2] - 2026-11-04

### Agregado
- **Registrar cobro** desde el legajo (Auditoría), con la fecha de cobro.
- **Prueba del servidor de Google** (`npm run test:apps-script`): recorre un día completo con planilla, Drive y mails simulados. Corre en cada cambio.
- Guía de instalación: qué revisar el primer día y qué hacer si algo falla.

### Corregido
- Pasar la planilla a CobroSync se puede repetir: agrega las nuevas y completa presentación y cobro de las que ya están, sin duplicar (antes dependía del número de fila).
- Las compañías que llegan de la planilla toman razón social, CUIT y plazo de la pestaña CP, así la carga del ERP las reconoce.
- Una factura repetida dentro de la misma carga del ERP ya no se duplica.
- Los nombres de sucursal se comparan sin importar mayúsculas, tildes ni espacios.

## [0.7.1] - 2026-11-04

### Agregado
- **Pantalla de inicio.** En la demo se elige con qué usuario de ejemplo entrar (Gerencia, Auditoría o una sucursal) y se puede volver con "Cambiar de usuario". Con Google, la persona entra directo con su cuenta: se ve una pantalla de bienvenida mientras carga, o un aviso claro si su cuenta no tiene acceso.

## [0.7.0] - 2026-11-04

### Agregado
- **Preparado para la prueba piloto con Google** (`google/`): la aplicación puede publicarse en Google Apps Script con las cuentas de la empresa. Los datos quedan en una planilla de Google y los documentos, en el Drive de la empresa. Cada persona entra con su cuenta y su rol sale de la pestaña Usuarios. Incluye los avisos por mail (día 8 al gerente de la sucursal, día 22 a Gerencia General) y un resumen semanal los lunes.
- **Pasar la planilla a CobroSync:** con Google, "Usar mi planilla" agrega las facturas actuales sin duplicarlas.
- **Paquete para Google:** GitHub lo genera en cada actualización (Actions → `cobrosync-google`). Instalación en `google/LEEME.md`.

### Cambiado
- **Notificaciones de Gerencia agrupadas:** un aviso por sucursal ("Alvarez Thomas: 15 facturas pasaron a documentación crítica"), que abre la lista filtrada.
- **Mis facturas:** "Qué hay que hacer" muestra tres etiquetas (Factura · Orden · Firma) según lo que falta, lo observado y lo aprobado.
- **Textos más formales:** "importe retenido" en lugar de "plata retenida".

## [0.6.1] - 2026-11-03

### Agregado
- **Notificaciones para Gerencia:** solo los escalamientos (documentación crítica y facturas con 3 reclamos sin respuesta).

### Corregido
- Al pasar de la vista de Sucursal a Auditoría o Gerencia, el filtro de sucursal vuelve a "Todas".
- En pantallas angostas, el botón de "Mis facturas" dice "Subir" para que no quede cortado.
- "Buscar una factura" (Gerencia) busca en todos los meses y sin el filtro de sucursal de arriba (ya está en la columna).
- Si una búsqueda no encuentra nada con los filtros puestos, la tabla avisa cuántos resultados hay en otros meses o filtros y ofrece "Buscar en todo".

## [0.6.0] - 2026-11-03

### Cambiado
- **Una vista distinta por rol.** Gerencia entra a un Resumen simple (más Ranking, Saldos, Impacto y "Buscar una factura", solo para consultar). Auditoría entra a **Avisos**, con todo el detalle. Cada sucursal entra a **Mis facturas**, una pantalla guiada: qué subir, qué corregir y qué está en revisión.
- **Avisos** reemplaza a Alertas: tarjetas grandes por sector (Sucursales, Auditoría, Compañías) que abren la tabla correspondiente ya filtrada.
- **Resumen** reúne el informe del mes, el del año y los cobros esperados por semana (antes en "Cobros previstos"). Se sacaron los datos repetidos del Inicio.
- **Todas las tablas:** filtros sobre el nombre de cada columna, encabezado fijo al bajar, orden ascendente o descendente tocando el título, lupa para buscar una factura y exportar lo filtrado.
- **Montos con centavos** en todas las tablas.
- **Pendientes de sucursales:** las tarjetas filtran la tabla (se arregló "Compromisos vencidos"); "Todos los niveles" pasó a llamarse "Estado".
- **Control diario:** "En Drive" pasó a "Subida" (fecha en que se subió a la plataforma); siniestro y patente en columnas separadas; columna "Aviso de NC"; se sacó "Subir escaneo".
- **Observaciones** editables desde el legajo (Auditoría).
- **Ranking:** se puede elegir cualquier mes del año.
- **Impacto:** aviso de que la estimación está en revisión con Contabilidad; lo retenido es real y el costo de la demora, estimado.
- **Saldos:** filtros en las columnas y sin el "paga a X días".

### Agregado
- **Notificaciones** (campana) para Sucursal y Auditoría con los movimientos del otro lado.
- **Compañías:** razón social, CUIT, plazo de pago y correos. En la demo los correos son inventados; los reales se ven al cargar la pestaña CP o Info. Compañías (solo en el navegador).
- **Cargar Excel del ERP** (vista previa): lee la exportación de facturas en CSV y agrega las nuevas en Doc. pendiente. No se guarda.

### Quitado
- Pantallas Alertas, Cobros previstos y el Inicio anterior.

## [0.5.1] - 2026-11-03

### Cambiado
- Escalamiento de reclamos: se escala a gerencia cuando la compañía no respondió a 3 reclamos, sin importar los días de vencida.

## [0.5.0] - 2026-11-03

### Cambiado
- **Estados con el vocabulario de la planilla:** Doc. pendiente, Doc. atrasada, Doc. observada, En revisión, Pres. pendiente, Al día, Vencida y Cobrado, cada uno con su color y a quién le toca.
- **Documentación en tres puntos para tildar:** factura, orden de reparación o repuestos y firma del cliente. La sucursal sube (también un PDF con todo) y Auditoría aprueba o observa cada punto con un motivo; con los tres aprobados queda para presentar.
- **Inicio detallado:** informe del mes (indica si está en curso) e informe general del año con montos completos, cobrado del mes separado en facturas del mes y de meses anteriores, tabla de facturas abiertas por estado y semanas solo hasta hoy.
- **Ranking de sucursales** ordenado por plata retenida, con la documentación pendiente en plazo, atrasada y crítica; los promedios con pocas facturas se marcan como poco representativos.
- **Filtros dentro de cada pantalla**, solo donde se usan. "Ver como" pasó a la barra izquierda.
- **Control diario** con las columnas de la hoja Diario.
- **Saldos** separados en sin presentar, al día y vencido, con el estado de los reclamos.

### Agregado
- **Vencidas y reclamos:** registro de reclamos a las compañías (fecha, medio, nota) y alerta para escalar a gerencia cuando no responden. Lectura opcional de las columnas S, T y U de la planilla.

## [0.4.0] - 2026-11-03

### Agregado
- **Usar mi planilla**: se carga la hoja Diario exportada como CSV y toda la app (pendientes, alertas, ranking, impacto, saldos, control diario) pasa a mostrar los datos reales.
  - Se procesa solo en el navegador: el archivo no se sube ni se guarda; al recargar vuelve la demo.
  - Traduce los estados de la planilla: Cobrado, Al día / Vencida (esperando pago), P. Pend. (para presentar), D. Pend. (pendiente de la sucursal), Anulada y NC.
  - Aviso en la barra superior mientras se usan datos reales, con opción de volver a la demo.
- Tests de lectura de la planilla con filas de ejemplo.

## [0.3.0] - 2026-11-03

### Cambiado
- Datos de ejemplo más reales: sucursales (Alvarez Thomas, Rocamora, San Miguel, Triunvirato, Vicente Lopez, Warnes) con sus puntos de venta, y compañías de seguro reales con su plazo de pago (30 días; Federación Patronal 7).
- El volumen por mes, el pico de fin de mes, el peso de cada compañía, las demoras de cada sucursal y la distribución de montos salen de estadísticas de la planilla. Fechas, montos, números y siniestros son inventados, con el formato real de cada compañía.
- Formato de comprobante como en la planilla: `FC E 35-00004570`.
- Personas genéricas por sucursal ("Facturación Rocamora 1", "Gerente de Rocamora").
- Facturas sin presentar calibradas con la planilla (filas en lila): unas 360 a la fecha, la mayoría del último mes y algunas de hace meses que nunca se subieron, sobre todo de Alvarez Thomas.

## [0.2.0] - 2026-11-03

### Agregado
- **Pendientes de sucursales** (y "Mis pendientes" para el rol Sucursal): días de espera, nivel (en plazo, atrasado, crítico), qué falta, compromiso y a quién se avisó.
- Regla de plazo: 7 días para subir el legajo; aviso al gerente de sucursal desde el día 8 y a la gerencia general desde el día 22.
- En el legajo: subir cada documento a su factura, "no lo puedo subir todavía" con motivo y fecha, registrar rechazos y **conversación** entre sucursal y auditoría.
- **Informar nota de crédito** desde la sucursal, vinculada a la factura que anula.
- **Alertas**: escaneos críticos, compromisos vencidos, rechazos sin respuesta, NC sin aviso, legajos listos para presentar y vencidos sin cobrar.
- **Ranking de sucursales** e **Impacto económico** (tasa y objetivo ajustables).
- **Exportar a Excel** en Pendientes, Control diario, Ranking, Impacto, Saldos y Cobros previstos.

### Cambiado
- Etapas con colores propios: el amarillo se divide en "esperando sucursal" (amarillo), "para presentar" (azul) y "esperando pago" (violeta).
- Roles: Sucursal, Auditoría y Gerencia. Menú en dos secciones: Operación e Informes.
- La demo abre directo en la app; la presentación del producto pasó a `#/presentacion`.
- Datos de demo: 6 sucursales con ritmos de escaneo distintos, plazos de pago de 30 y 7 días, picos de facturación a fin de mes, eventos y compromisos.

## [0.1.1] - 2026-11-03

### Corregido
- Los montos abreviados ($ 9,2 M) ya no se cortan en dos líneas.
- Tarjetas semanales de Cobros previstos más legibles en pantallas medianas.
- Las observaciones de los legajos que la sucursal no subió ahora dicen que se reclamó el legajo.

## [0.1.0] - 2026-11-03

### Agregado
- Base del proyecto con React 19, Vite, TypeScript y Tailwind CSS 4.
- Workflow de GitHub Actions: tests y build en cada PR, publicación en GitHub Pages al mergear a `main`.
- Modelo de datos (comprobantes, documentos del legajo, aseguradoras, cobros previstos) y DER.
- Generador de datos ficticios reproducibles (`npm run datos:demo`).
- Reglas del semáforo operativo y cálculos de saldos, vencidos, DSO y proyección semanal, con tests en Vitest.
- Landing page, Dashboard general, Control diario con panel de legajo, Saldos por compañía y Cobros previstos.
- Selector de rol (Taller, Administración, Gerencia) que cambia el menú y las acciones disponibles.
- `.gitignore` que bloquea planillas, CSV y PDF para evitar subir datos reales.
