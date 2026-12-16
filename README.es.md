<img src="media/icon.png" width="72" align="right" alt="DB Client">

# DB Client

[English](README.md) · [Português](README.pt.md)

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/cgalvisleon.dbclient?label=VS%20Code%20Marketplace)](https://marketplace.visualstudio.com/items?itemName=cgalvisleon.dbclient) [![Open VSX version](https://img.shields.io/open-vsx/v/cgalvisleon/dbclient)](https://open-vsx.org/extension/cgalvisleon/dbclient) [![Open VSX downloads](https://img.shields.io/open-vsx/dt/cgalvisleon/dbclient)](https://open-vsx.org/extension/cgalvisleon/dbclient) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Un cliente de bases de datos gratuito y de código abierto (MIT) para VS Code y Cursor: PostgreSQL, MySQL, SQL Server, Oracle, SQLite, Redis, MongoDB y NATS en un solo árbol de conexiones, sin instalar nada más.

<!-- GIF (vista general, ~8 s): el árbol con varios motores, ejecutar una consulta, pestaña de resultados. Guárdalo como img/screenshots/overview.gif y enlázalo como
![DB Client](https://raw.githubusercontent.com/cgalvisleon/dbclient/main/img/screenshots/overview.gif) — URL absoluta para que se vea en Open VSX y en el Marketplace. -->

## Instalación

Busca **DB Client** (`cgalvisleon.dbclient`) en la vista de extensiones. VS Code la instala desde el [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=cgalvisleon.dbclient); Cursor, VSCodium y Windsurf desde [Open VSX](https://open-vsx.org/extension/cgalvisleon/dbclient). Para instalarla sin conexión, descarga `dbclient-<versión>.vsix` de los [GitHub Releases](https://github.com/cgalvisleon/dbclient/releases) (o genéralo con `npm install && npm run package`), abre la paleta de comandos (`Ctrl/Cmd+Shift+P`), ejecuta **Extensions: Install from VSIX…** y elige el archivo. Requiere VS Code 1.90 o superior; las conexiones SQLite requieren un editor con Node 22.13 o superior (Cursor, VS Code 1.101+). No necesita módulos nativos ni clientes de bases de datos.

## Qué es

Un cliente de bases de datos dentro del editor. Las conexiones a PostgreSQL, MySQL, SQL Server, Oracle, SQLite, Redis, MongoDB y NATS están en un solo árbol, y cada tipo abre su propio editor: un editor SQL inspirado en el de NetBeans, un editor de comandos Redis con visor de valores, un editor MongoDB con sintaxis de mongosh y una consola NATS.

Es gratuito, sin versión de pago, y tiene licencia MIT. Los drivers son JavaScript puro, así que no necesita módulos nativos, Oracle Instant Client ni herramientas de línea de comandos de las bases. Redis, MongoDB y NATS (con JetStream) están junto a los motores SQL, y la interfaz está en inglés, español y portugués de Brasil.

Las conexiones se guardan una sola vez por usuario y se comparten entre todas las ventanas y espacios de trabajo. Las contraseñas y los tokens van al almacenamiento seguro del editor, nunca al archivo de configuración. El botón **Show** (**Ver**) junto a cada campo de contraseña muestra lo que escribes.

## Funcionalidades

| Área | Qué ofrece |
|---|---|
| Conexiones | Un solo árbol para todos los motores; crear, editar, duplicar, eliminar, probar, conectar y desconectar desde un formulario. |
| Carpetas | Agrupar conexiones en carpetas anidadas; crear, renombrar, eliminar (el contenido sube un nivel), mover con **Move to Folder…** o arrastrando y soltando. |
| Almacenamiento | `connections.json` a nivel de usuario; secretos en el almacenamiento seguro del editor. |
| Configuración y acerca de | El botón ⚙ del título de la vista abre un panel con dónde guarda la extensión sus datos (carpeta de almacenamiento, `connections.json`, historial de consultas, archivos SQL guardados) con **Copiar** y **Abrir carpeta**, la configuración `dbclient.*` actual frente a sus valores por defecto, el entorno (editor, Node.js, soporte de SQLite) y los enlaces de GitHub del autor. |
| SSL/TLS | PostgreSQL, MySQL, Oracle (TCPS), Redis, MongoDB y NATS: **desactivado**, **requerido** (cifrado) o **verificar todo** (certificado y nombre del host), con archivo de CA, certificado y clave del cliente (con frase). SQL Server: **Cifrar** confiando o no en el certificado, y un archivo de CA. |
| Túnel SSH | Todos los motores menos SQLite pueden conectarse a través de un servidor SSH, con contraseña o clave privada (con frase) y una huella opcional de la llave del host. |
| Conexiones productivas | Marca una conexión como **Conexión productiva**: nunca se conecta sola (al expandir el árbol o ejecutar una consulta te pide usar **Conectar**), se muestra con `PROD` en el árbol y se desconecta al cumplirse su **Tiempo de sesión** (30 minutos por defecto, 0 = sin límite). |
| Idiomas | Inglés, español y portugués de Brasil. Por defecto la interfaz sigue el idioma del editor; `dbclient.language` (o el selector de **Configuración y acerca de**) elige uno. |
| Exportar / importar | **Export Connections…** guarda todas las conexiones, una carpeta (sobre la carpeta) o las conexiones seleccionadas (sobre una conexión) en un archivo JSON sin contraseñas; **Import Connections…** lo fusiona (conserva las existentes y omite las idénticas) o reemplaza la lista, y sobre una carpeta importa dentro de ella. |
| Iconos y colores | Cada conexión puede elegir su icono en el árbol (base de datos, servidor, nube, con engranaje o con lupa) y uno de 7 colores (azul, verde, rojo, naranja, morado, amarillo, gris) en la sección **Apariencia** del formulario; por ejemplo, rojo para producción. Las carpetas también cambian de color con **Change Color…** (**Cambiar color…**). |
| Explorador (SQL) | Bases/esquemas → tablas, vistas, funciones, procedimientos, triggers, índices (Oracle: paquetes, secuencias) → columnas con tipo, PK y NOT NULL. |
| Editor SQL | La primera línea de los editores SQL, Redis y MongoDB muestra `Conexión:` con la conexión y la base como lista desplegable (clic para elegir una conexión y luego una base; confirma antes de cambiar), seguida de la barra del editor SQL de DB Client como botones de icono (ejecutar archivo, sentencia o selección, ■ Cancel mientras corre, conectar/desconectar, historial, guardar, copiar, pegar, exportar, importar) y, al final, uno que abre el archivo en el editor SQL de DB Client; ▶ Run sobre cada sentencia (mientras se ejecuta, ■ Cancel). Los botones de la barra de título ejecutan el archivo o la sentencia del cursor (o la selección), conectan o desconectan, guardan, copian y pegan, y ■ Cancel mientras corre una consulta; su menú `…` ejecuta la selección, cambia la conexión, abre el historial, exporta e importa. La lista de conexiones muestra cada conexión con su carpeta (`Trabajo / Prod / prod-pg`). |
| Editor SQL de DB Client | Editor opcional al estilo NetBeans para archivos `.sql` (**Abrir con…** o el botón del título del editor): una barra con listas desplegables reales para la conexión (agrupadas por carpeta) y la base, botones de icono más grandes para todas las acciones, el SQL con resaltado de sintaxis y el mismo autocompletado del editor de texto, y los resultados debajo en la misma pestaña, con un divisor que se arrastra. El archivo sigue siendo un documento normal (guardar, deshacer, Git). |
| Archivos SQL guardados | Cada conexión SQL, y cada una de sus bases, tiene un nodo **SQL** con sus propios archivos `.sql`; al abrir uno queda vinculado a esa conexión y base. Crear, renombrar, eliminar, **Save** (en archivos con cambios sin guardar) y guardar ahí la consulta actual. |
| Ubicaciones SQL | Vincular a una conexión carpetas existentes con archivos `.sql` (por ejemplo la carpeta `sql/` de un repositorio) y recorrerlas con sus subcarpetas; elegir dónde se guardan los archivos nuevos. Las rutas aceptan `~` y `${workspaceFolder}`; desvincular nunca borra archivos. |
| División de sentencias | `;` en todos los motores, más `GO` (SQL Server), `DELIMITER` (MySQL), `/` y bloques PL/SQL (Oracle), cuerpos `$$` (PostgreSQL) y triggers (SQLite). |
| Resultados | Panel inferior con **Output** primero y una pestaña por conjunto de resultados, que se conservan entre ejecuciones (hasta 50; con **Keep tabs** apagado se limpian en cada ejecución) y se reordenan arrastrándolas, paginación, orden, selección de celdas con navegación por flechas (Shift para un rango), selección de filas, copiar como TSV y exportar a CSV, JSON o Excel (`.xlsx`, con números y fechas como valores de Excel). |
| Salida SQL | Cada sentencia queda registrada con su tiempo, filas traídas/afectadas y errores; los errores llevan a la línea y columna del editor y quedan subrayados. **Clear** vacía el registro y vuelve a numerar las consultas desde 1. |
| Historial de consultas | **Query History…** lista lo que se ejecutó en cada conexión SQL, Redis o MongoDB, lo más reciente primero, con base, hora, duración y filas o error; se puede buscar, insertar una sentencia en el editor o abrirla en uno nuevo. |
| Acciones sobre tablas | En una tabla o vista: **Open Data**, **Open SQL**, **Show Structure** (columnas e índices), **Show DDL** y **Generate SQL** → SELECT, INSERT, UPDATE, DELETE en un editor nuevo. |
| Actualizar y eliminar | **Refresh** sobre una conexión, base, esquema, carpeta o tabla la vuelve a leer, así aparecen los esquemas y tablas creados o borrados por fuera; el DDL ejecutado desde el editor actualiza la conexión solo. **Drop…** elimina una tabla o vista (CASCADE en PostgreSQL, CASCADE CONSTRAINTS en Oracle) y, donde el motor los tiene, un esquema: esquemas de PostgreSQL y SQL Server, bases de MySQL, usuarios de Oracle. **Truncate Table…** limpia una tabla y la conserva (CASCADE en PostgreSQL; `DELETE` en SQLite). |
| Espacio en disco | **Disk Usage** sobre una conexión, base, esquema o tabla ejecuta la consulta de tamaños del motor en MB: cada base del servidor, el total de una base y sus tablas de mayor a menor (filas, datos, índices), un esquema o una tabla. PostgreSQL, MySQL y SQL Server; Oracle por esquema y tabla; SQLite el archivo completo. |
| Menú del registro | Clic derecho sobre una celda del resultado: **Copy Value**, **Copy Row** (TSV con encabezado), **Copy Row as JSON**; **Generate INSERT/UPDATE/DELETE from Row(s)** abre una sentencia por registro (el registro del clic, o la selección a la que pertenece) en un editor nuevo vinculado a la conexión. El botón **SQL…** hace lo mismo con los registros seleccionados, o con todos si no hay selección. |
| Edición en la grilla | Los resultados de una sola tabla con clave primaria se pueden editar: celdas, agregar y eliminar filas, poner NULL, y luego **Commit** (una transacción, por clave primaria) o **Cancel**. |
| Autocompletado SQL | Palabras clave, tipos y funciones del dialecto de la conexión; con la conexión abierta, sus esquemas, tablas, vistas y columnas, resolviendo los alias de la consulta. Lo mismo en el editor de texto y en el editor SQL de DB Client. |
| Explorador Redis | Bases con su número de llaves → llaves agrupadas por separador (`:`) con su tipo, usando `SCAN`. |
| Editor Redis | Archivos `.redis`, un comando por línea; autocompletado de comandos, opciones y llaves existentes; pide confirmación antes de `FLUSHDB`/`FLUSHALL`. |
| Valores Redis | Visor/editor de string, hash, list, set, sorted set y stream; TTL, renombrar y eliminar. |
| Conexiones MongoDB | **Host y puerto** o una **cadena de conexión** (`mongodb://`, `mongodb+srv://` para Atlas; se guarda en el almacén de secretos), usuario, contraseña y base de autenticación, conexión directa, SSL/TLS, túnel SSH y modo producción como los demás motores. |
| Explorador MongoDB | Bases con su tamaño → colecciones con un conteo estimado de documentos, y vistas → índices con sus llaves. **Open Data** ejecuta `find({})` sobre una colección; **Drop…** elimina una colección, una vista o una base (el nombre de la base hay que escribirlo). Las bases del sistema y las colecciones `system.*` se ocultan salvo que la conexión pida mostrarlas. |
| Editor MongoDB | Archivos `.mongodb` con sintaxis de mongosh: `db.orders.find({ total: { $gt: 10 } }).sort({ at: -1 }).limit(20)`, `aggregate`, `countDocuments`, `distinct`, `insertOne/Many`, `updateOne/Many`, `replaceOne`, `deleteOne/Many`, `findOneAnd…`, `bulkWrite`, índices, `createCollection`, `createView`, `runCommand`, `use`, `show dbs`, `show collections`. Los valores aceptan `ObjectId()`, `ISODate()`, `NumberLong()`, `NumberDecimal()`, `UUID()`, `/regex/`… Las sentencias se analizan, nunca se ejecutan como JavaScript. Los documentos llenan la grilla de resultados (una columna por campo, los valores anidados en sintaxis del shell); pide confirmación antes de `drop`, `dropDatabase` y `deleteMany({})`; autocompletado de colecciones, métodos, operadores `$` y constructores; historial y cancelar. |
| URL JDBC de Oracle | Las conexiones Oracle pueden usar **Connect by → JDBC URL** en vez de host y servicio: `jdbc:oracle:thin:@//host:1521/servicio`, `@host:1521:SID`, `tcps://…`, `(DESCRIPTION=…)` o un alias de tnsnames.ora con `?TNS_ADMIN=<carpeta>`. Si la URL trae usuario y contraseña, pasan a sus campos, así la contraseña nunca se guarda en texto plano. Funciona con SSL y con el túnel SSH. |
| NATS | Conexión sin autenticación o con usuario/clave, token, seed NKey o archivo `.creds`. Publicar con headers, request/reply, suscribirse con comodines `*`/`>` y grupos de cola, lista de mensajes en vivo; streams y consumers de JetStream en el árbol. |

## Uso

Con el editor en español, los comandos y menús aparecen traducidos; en esta guía se nombran en inglés, como en la versión original.

**Agregar una conexión.** Abre la vista **DB Client** en la barra de actividad, pulsa **+**, elige el tipo, completa el formulario, pulsa **Test** y luego **Save**. Expande la conexión para explorarla.

**Conectar de forma segura.** En el formulario de la conexión, la sección **SSL / TLS** define el modo y los archivos PEM; **verificar todo** comprueba el certificado contra el archivo de CA (o las CA del sistema) y el nombre del host. La sección **Túnel SSH** llega a una base que solo se ve desde un servidor intermedio (bastión): completa el host SSH, el usuario y una contraseña o clave privada, y deja **Host** y **Puerto** como los ve la base desde ese servidor. Pega la huella `SHA256:` del servidor (`ssh-keygen -lf` sobre su llave pública de host) para rechazar cualquier otro servidor.

```text
Host: db.internal   Puerto: 5432   SSL: verificar todo   Certificado de la CA: ~/certs/ca.pem
Túnel SSH: clave privada   Host SSH: bastion.example.com   Usuario SSH: deploy   Clave privada: ~/.ssh/id_ed25519
```

**Proteger una base productiva.** En la sección **Producción** del formulario marca **Conexión productiva** y define **Tiempo de sesión (minutos)**. La conexión entonces solo se abre con **Conectar** (menú de la conexión en el árbol o botón Conectar del editor); al cumplirse el tiempo se desconecta y ofrece **Conectar** de nuevo.

```text
Conexión productiva: ☑   Tiempo de sesión (minutos): 15
```

**Llevar las conexiones a otra máquina.** En el menú **…** de la vista elige **Export Connections…** (o **Export Connections…** sobre una carpeta para exportar solo esa carpeta) y guarda el archivo `.json`; contiene carpetas, conexiones y ubicaciones SQL, nunca contraseñas. En la otra máquina elige **Import Connections…**, selecciona el archivo y **Merge** o **Replace**, y luego ingresa las contraseñas con **Edit Connection**. Al restaurar una copia en la misma máquina se conserva el id de cada conexión, así que su contraseña guardada y sus archivos SQL vuelven a funcionar.

**Ver dónde están tus datos.** Pulsa **⚙ Settings and About** (**Configuración y acerca de**) en el título de la vista. **Persistencia** lista la carpeta de almacenamiento, el archivo de conexiones, el historial de consultas y la carpeta de los archivos SQL guardados, cada una con **Copiar** y **Abrir carpeta**; las contraseñas no están ahí sino en el almacén de secretos del editor. **Configuración** muestra cada valor `dbclient.*`, dónde está definido y su valor por defecto (**Abrir en Configuración** para cambiarlos), y **Acerca de** tiene la versión y el perfil de GitHub, el repositorio y los reportes de problemas del autor.

**Cambiar el idioma.** DB Client usa por defecto el idioma del editor. Para usar otro, abre **⚙ Configuración y acerca de**, elígelo en **Idioma de la interfaz** (o pon `dbclient.language` en `en`, `es` o `pt-br`) y pulsa **Recargar ventana**. Los títulos de los comandos en los menús y el editor de Configuración siempre siguen el idioma del editor; es una limitación de VS Code.

**Compartir una conexión o llenar una carpeta.** Clic derecho sobre una conexión (o varias seleccionadas) → **Export Connections…** para guardar solo esas, sin carpetas ni contraseñas. Clic derecho sobre una carpeta → **Import Connections…** para fusionar un archivo dentro de esa carpeta: sus conexiones y carpetas quedan adentro.

**Distinguir las conexiones.** En el formulario de conexión, **Apariencia** muestra las formas y los colores del icono con vista previa; elige, por ejemplo, la base de datos con engranaje en rojo para producción y la verde para desarrollo. **Automático** conserva el icono del motor. Para colorear una carpeta, clic derecho sobre ella → **Change Color…** (**Cambiar color…**).

**Organizar con carpetas.** Pulsa el botón **New Folder** en el título de la vista (o **New Folder** sobre una carpeta para crear una subcarpeta). Arrastra conexiones o carpetas sobre una carpeta, o usa **Move to Folder…**; suéltalas en un espacio vacío para devolverlas al nivel superior. **Add Connection** sobre una carpeta crea la conexión dentro de ella, y el campo **Folder** del formulario permite cambiarla después.

**Consultar una base SQL.** Pulsa **New Query** sobre una conexión o una base. Escribe SQL y pulsa `Ctrl/Cmd+Enter` para ejecutar la sentencia bajo el cursor (o la selección), o `Ctrl/Cmd+Shift+Enter` para ejecutar el archivo completo:

```sql
select id, name from customers where created_at > now() - interval '7 days';
update customers set active = false where id = 42;
```

<!-- GIF (sql-editor.gif): Ctrl/Cmd+Enter sobre una sentencia, pestaña de resultados, exportar a Excel. ![Editor SQL](https://raw.githubusercontent.com/cgalvisleon/dbclient/main/img/screenshots/sql-editor.gif) -->

Cada consulta abre una pestaña en **DB Client → Results**, después de las anteriores; la pestaña **Output**, siempre primera, lista cada sentencia con su tiempo y número de filas. Arrastra una pestaña para reordenarla (suéltala sobre **Output** para dejarla como primer resultado); clic central o **×** la cierra. **CSV**, **JSON** y **Excel** en la barra de la pestaña exportan todas sus filas en el orden actual.

**Guardar consultas por conexión.** Expande una conexión SQL y usa **New SQL File** sobre su nodo **SQL**, o pulsa **Save to Connection's SQL Folder** en la barra del editor para conservar la consulta actual. Los archivos se abren ya vinculados a su conexión. Se guardan en el almacenamiento de la extensión, una carpeta por conexión; configura `dbclient.sqlFolder` para guardarlos en otro lugar, como una carpeta sincronizada o versionada.

**Vincular carpetas de archivos SQL.** Usa **Link SQL Folder…** sobre una conexión o su nodo **SQL** y elige una o varias carpetas. Si la carpeta está dentro del proyecto abierto puedes guardarla como `${workspaceFolder}/…`, así la misma conexión muestra la carpeta `sql/` del proyecto que tengas abierto. Cada carpeta vinculada aparece bajo **SQL** con sus subcarpetas (se omiten las ocultas, `.git` y `node_modules`). Los archivos abiertos desde una carpeta vinculada se ejecutan contra esa conexión; si dos conexiones vinculan la misma carpeta, gana la carpeta más específica y en caso de empate se pregunta una vez. **Set Save Location for SQL Files…** elige dónde escriben **New SQL File** y **Save to Connection's SQL Folder**. La sección **SQL files** del formulario de conexión edita lo mismo:

```text
Save new files in:  ${workspaceFolder}/sql
Linked folders:     ${workspaceFolder}/sql
                    ~/projects/reports
```

**Ver y cambiar la conexión del editor.** La primera línea de cada editor SQL, Redis y MongoDB muestra la conexión y la base contra la que se ejecuta, al estilo NetBeans; haz clic en ella (o en la barra de estado) para elegir otra conexión y luego, en una conexión SQL o MongoDB con varias bases, la base. Si el editor ya tenía una conexión, un diálogo pide confirmación antes de cambiarla. ▶ Run aparece sobre cada sentencia.

```
Conexión: 🛢 prod-pg / sales ▾ | ⏩ | ▶ | ☰ | 🔌 | 🕘 | 💾 | ⧉ | 📋 | ⇪ | ⇩ | ▣
▶ Run
select id, name from customers;
```

La barra de título del editor tiene botones para **ejecutar todo el archivo**, **ejecutar la sentencia** del cursor (o la selección), **conectar** o **desconectar**, **guardar** en la carpeta SQL de la conexión, **copiar** (la selección o todo el archivo) y **pegar**; mientras corre una consulta, un botón **■ Cancel** la detiene (la sentencia en curso también muestra **Ejecutando…** y **■ Cancel**). Su menú `…` tiene el resto: ejecutar la selección, cambiar la conexión, historial de consultas, exportar a un archivo, importar un archivo en el cursor y abrir el archivo en el editor SQL de DB Client. La lista de conexiones muestra cada conexión con la carpeta donde está (`Trabajo / Prod / prod-pg`). La primera línea repite esas acciones como botones de icono (los mismos de la barra del editor SQL de DB Client; pasa el puntero para ver qué hacen), y su último botón abre el archivo en el editor SQL de DB Client. Apaga la línea de la conexión con `dbclient.connectionLens`.

**Usar el editor SQL de DB Client.** En un editor `.sql` pulsa el botón **Abrir en el editor SQL de DB Client** de la barra de título (o clic derecho en la pestaña → **Reopen Editor With…** → **Editor SQL de DB Client**). La pestaña muestra una barra, el SQL y sus propios resultados:

```
Conexión: [prod-pg (PostgreSQL) ▾]  Base de datos: [sales ▾] │ ⏩ ▶ ☰ ■ │ 🔌 🕘 💾 │ ⧉ 📋 ⇪ ⇩ │      📄
select id, name from customers;
═════════════════════ (arrastra para cambiar el tamaño) ═════════════════════
Output │ select id, name from…
```

Elige la conexión y la base en las listas (las bases aparecen cuando la conexión está abierta), ejecuta con los botones o con `Ctrl/Cmd+Enter` (la sentencia del cursor o la selección) y `Ctrl/Cmd+Shift+Enter` (todo). Los resultados, la edición en la grilla y las exportaciones funcionan como en el panel inferior, pero cada editor SQL tiene los suyos (la pestaña **DB Client** del panel inferior queda oculta hasta que Redis, Show Structure o el editor de texto muestran algo ahí). Pasa el puntero sobre un botón para ver qué hace (y su atajo). El botón de diseño mueve los resultados abajo, arriba, a la izquierda o a la derecha del SQL. 📄 vuelve al editor de texto. Es opcional: activa `dbclient.sqlEditor.openByDefault` para abrir ahí las consultas nuevas, los archivos SQL guardados del árbol y las acciones de tabla (una consulta guardada o renombrada desde él sigue en él de todos modos); para usarlo con todos los `.sql`, elige **Configure default editor for '*.sql'** en la lista de **Reopen Editor With…**. El autocompletado sugiere lo mismo que en el editor de texto (al escribir, después de `.` o de un espacio, o con `Ctrl+Espacio`); los errores subrayados en el texto siguen solo en el editor de texto (llegan en una próxima versión).

**Guardar archivos SQL por base de datos.** Expande una base en el árbol: su primer hijo es **SQL**, con los archivos de esa base. **New SQL File** sobre la base o su nodo **SQL** crea uno ahí, y al abrirlo se ejecuta contra esa conexión y base. Un archivo con cambios sin guardar muestra `● unsaved` y un botón **Save** en el árbol.

**Trabajar con una tabla.** Haz clic derecho sobre una tabla del árbol. **Open Data** ejecuta `SELECT * FROM` la tabla; **Open SQL** abre esa misma consulta en un editor nuevo sin ejecutarla; **Show Structure** lista sus columnas e índices en el panel Results; **Show DDL** y **Generate SQL** abren la sentencia en un editor nuevo vinculado a la conexión. Esos editores, el SQL generado desde una fila del resultado y las sentencias que abre Query History son editores de texto (editores SQL de DB Client si `dbclient.sqlEditor.openByDefault` está activado).

**Actualizar o eliminar objetos.** Si alguien cambió la base por fuera de la extensión, pulsa el botón de actualizar sobre la conexión, base, esquema o carpeta (o **Refresh** en su menú contextual) para leerla de nuevo. Para quitar una tabla, vista o esquema, clic derecho → **Drop…**: el diálogo muestra la sentencia `DROP` y, en PostgreSQL y Oracle, ofrece **Drop with CASCADE**; los esquemas además piden escribir su nombre. El árbol se actualiza después de eliminar. Para borrar todas las filas de una tabla sin eliminarla, clic derecho → **Truncate Table…**: el diálogo muestra el `TRUNCATE` y, en PostgreSQL, ofrece **CASCADE** para las tablas que la referencian.

**Ver cuánto espacio en disco se usa.** Clic derecho sobre una conexión, base, esquema o tabla → **Disk Usage** (**Espacio en disco**). Abre en un editor la consulta de tamaños de ese motor y la ejecuta: una base muestra su total y luego sus tablas de mayor a menor con filas, datos e índices en MB. La consulta queda en el editor para filtrarla u ordenarla. En MySQL los tamaños salen de las estadísticas de `information_schema`, que pueden ir atrasadas; en Oracle, los esquemas de otros usuarios requieren privilegios de DBA.

**Convertir un registro en SQL.** Haz clic derecho sobre una celda de un resultado y elige **Generate UPDATE from Row(s)** (**Generar UPDATE con el registro o la selección**). Se abre un editor nuevo vinculado a la misma conexión con los valores del registro como literales y un `WHERE` por la clave primaria:

```sql
UPDATE public.items
SET name = 'O''Brien',
    active = TRUE
WHERE id = 7;
```

Si el resultado no incluye la clave primaria, el `WHERE` usa todas las columnas y un comentario pide comprobar que coincida con un solo registro.

**Convertir varios registros en SQL.** Selecciona registros con clic o arrastrando sobre los números de fila (`Shift` para un tramo, `Ctrl`/`Cmd` para sumar uno; clic en **#** selecciona todos), luego clic derecho sobre uno → **Generate INSERT from Row(s)**, o pulsa **SQL…** en la barra de la pestaña y elige INSERT, UPDATE o DELETE. Sin selección, **SQL…** usa todo el resultado. Sale una sentencia por registro. Si la consulta une tablas o lee una subconsulta, DB Client pregunta para qué tabla son las sentencias (ofrece la primera tabla que lee la consulta), omite las columnas que esa tabla no tiene y, para UPDATE/DELETE, pregunta qué columnas identifican un registro (por ejemplo `_id`).

**Copy Value**, **Copy Row** y **Copy Row as JSON** en el mismo menú copian al portapapeles. **Clear** en la pestaña **Output** vacía el registro y vuelve a numerar las consultas siguientes desde 1.

**Seleccionar y copiar celdas.** Haz clic en una celda y muévete con las flechas (`Inicio`/`Fin`, `RePág`/`AvPág`, `Ctrl`/`Cmd` + flecha hasta el borde; al pasar de la página cambia de página). `Shift` + flechas o `Shift` + clic seleccionan un bloque de celdas, `Ctrl`/`Cmd`+`A` todas, y `Escape` lo quita. `Ctrl`/`Cmd`+`C` copia el valor enfocado o el bloque como TSV, listo para pegar en una hoja de cálculo. Haz clic o arrastra sobre los números de fila (con `Shift` o `Ctrl`/`Cmd`) para seleccionar filas completas, o clic en **#** para seleccionarlas todas; esas se copian con el encabezado.

**Editar datos en la grilla.** En un resultado que lee una sola tabla e incluye su clave primaria, haz doble clic en una celda (o pulsa `Enter` o `F2`), escribe y pulsa `Enter`; `Tab` pasa a la columna siguiente y `Escape` descarta. **+ Row** agrega una fila (las celdas sin tocar conservan su DEFAULT), **Delete** marca las filas seleccionadas y **NULL** vacía la celda enfocada. **Commit** guarda todo en una transacción y recarga las filas; si una fila cambió mientras tanto, no se guarda nada. Los resultados de vistas, joins o sin la clave muestran una etiqueta **read-only** con el motivo.

<!-- GIF (grid-editing.gif): editar una celda, + Row, Commit. ![Edición en la grilla](https://raw.githubusercontent.com/cgalvisleon/dbclient/main/img/screenshots/grid-editing.gif) -->

**Completar nombres de tablas y columnas.** Con la conexión abierta, escribe `select * from ` para ver sus tablas, o un alias y un punto para ver las columnas de esa tabla:

```sql
select o.id, o.total, c.name
from orders o join customers c on c.id = o.customer_id
where o.   -- sugiere las columnas de orders
```

**Reutilizar una consulta anterior.** Haz clic derecho sobre una conexión SQL, Redis o MongoDB, o usa el menú **…** de la barra del editor, y elige **Query History…**. Escribe para filtrar, por ejemplo `orders`. Enter inserta la sentencia en el editor activo cuando este corre sobre la misma conexión; si no, la abre en un editor nuevo vinculado a su conexión y base. Los botones de cada elemento la abren en un editor nuevo o la copian. Configura `dbclient.historySize` en `0` para apagar el historial.

**Ejecutar un lote de SQL Server o un bloque de Oracle.** Separa los lotes con `GO` y los bloques PL/SQL con `/`:

```sql
create or alter procedure dbo.touch as
begin
  update dbo.items set updated_at = sysdatetime();
end
GO
exec dbo.touch;
```

**Trabajar con Redis.** Pulsa **New Query** sobre una conexión Redis o sobre una de sus bases (`db0`, `db1`…) y escribe un comando por línea; `Ctrl/Cmd+Enter` ejecuta la línea actual o las líneas seleccionadas:

```redis
HSET user:1 name "Ana Maria" age 30
HGETALL user:1
EXPIRE user:1 3600
```

Haz clic en una llave del árbol para abrir su visor de valores y editarla.

<!-- GIF (redis.gif): ejecutar comandos, abrir un hash en el visor de valores. ![Redis](https://raw.githubusercontent.com/cgalvisleon/dbclient/main/img/screenshots/redis.gif) -->

**Trabajar con MongoDB.** Pulsa **New Query** sobre una conexión MongoDB o sobre una de sus bases y escribe sentencias de mongosh, una tras otra; `Ctrl/Cmd+Enter` ejecuta la sentencia del cursor (o las seleccionadas) y `Ctrl/Cmd+Shift+Enter` todo el archivo. Los documentos aparecen en la grilla de resultados:

```javascript
db.orders.insertOne({ customer: 'ana', total: 42, at: ISODate('2026-01-15T10:00:00Z') })
db.orders.find({ total: { $gt: 10 } }, { customer: 1, total: 1 })
  .sort({ at: -1 })
  .limit(20)
db.orders.aggregate([{ $group: { _id: '$customer', total: { $sum: '$total' } } }])
```

`use otra_base` cambia la base del editor. Pulsa **Open Data** sobre una colección para ver sus documentos.

**Publicar y suscribirse con NATS.** Pulsa **Open NATS Console** sobre una conexión NATS. Suscríbete a `orders.>` y publica en `orders.created` con un payload JSON y headers como `X-Trace: abc`; los mensajes recibidos aparecen en la lista y, al seleccionar uno, se ven su payload y sus headers.

<!-- GIF (nats.gif): suscribirse a orders.>, publicar, lista de mensajes. ![NATS](https://raw.githubusercontent.com/cgalvisleon/dbclient/main/img/screenshots/nats.gif) -->

## Configuración

| Opción | Valor por defecto | Descripción |
|---|---|---|
| `dbclient.maxRows` | 5000 | Filas traídas por sentencia; los resultados más grandes se truncan. |
| `dbclient.pageSize` | 100 | Filas por página en la grilla de resultados. |
| `dbclient.codeLens` | true | Mostrar ▶ Run sobre cada sentencia SQL. |
| `dbclient.connectionLens` | true | Mostrar la conexión y la base del editor en la primera línea de los editores SQL, Redis y MongoDB. |
| `dbclient.sqlFolder` | (vacío) | Carpeta de los archivos `.sql` guardados, una subcarpeta por conexión; vacío usa el almacenamiento de la extensión. |
| `dbclient.historySize` | 500 | Entradas que se guardan en el historial de cada conexión; `0` lo apaga. Los comandos que pueden llevar credenciales (`AUTH`, `HELLO`, `ACL`, `MIGRATE`, `CONFIG`) nunca se registran. |
| `dbclient.sqlEditor.openByDefault` | false | Abrir las consultas nuevas y los archivos SQL guardados del árbol en el editor SQL de DB Client en lugar del editor de texto. |
| `dbclient.sqlEditor.resultsPosition` | bottom | Dónde muestra el editor SQL de DB Client sus resultados respecto al SQL: `bottom`, `top`, `left` o `right` (también con el botón de diseño de su barra). |
| `dbclient.language` | auto | Idioma de la interfaz: `auto` (igual que el editor), `en`, `es` o `pt-br`. |

## Desarrollo

```bash
npm install
npm run build        # empaqueta en dist/
npm test             # pruebas unitarias; las de integración corren si hay variables DBCLIENT_*
npm run test:smoke   # ejecuta la extensión dentro de un VS Code descargado
npm run package      # genera el .vsix
```

Para probar SSL y SSH, `eval "$(scripts/tls-fixture.sh start)"` y `eval "$(scripts/ssh-fixture.sh start)"` levantan servidores temporales con Docker (certificados y llaves nuevos) y exportan sus variables `DBCLIENT_TLS_*` / `DBCLIENT_SSH_*`; `stop` los elimina. Con todos los servidores arriba, ejecuta `npm run test:integration` (los archivos de prueba de uno en uno). Las traducciones están en `l10n/bundle.l10n.<es|pt-br>.json` y `package.nls.<es|pt-br>.json`; `npx tsx test/unit/l10nKeys.ts l10n/bundle.l10n.pt-br.json` lista los textos que falten.

Para probar las autenticaciones de NATS, `eval "$(scripts/nats-auth-fixture.sh start)"` levanta servidores temporales (usuario/clave, NKey, token y `.creds`, con Docker) y exporta sus variables `DBCLIENT_NATS_AUTH_*`; `scripts/nats-auth-fixture.sh stop` los elimina.

### Publicar

Sube `version` en `package.json`, agrega su sección en `CHANGELOG.md`, haz commit y empuja un tag con la misma versión:

```bash
git tag v0.19.0 && git push origin main v0.19.0
```

El workflow **Release** (`.github/workflows/release.yml`) corre las pruebas, genera el `.vsix`, lo adjunta a un GitHub Release con las notas del changelog y lo publica en Open VSX y en el VS Code Marketplace cuando existen los secretos del repositorio `OVSX_PAT` y `VSCE_PAT`. Desde esta máquina: `OVSX_PAT=… npm run publish:ovsx` y `VSCE_PAT=… npm run publish:vsce`.

Pulsa **F5** en esta carpeta para abrir un Extension Development Host. Los requisitos y el avance están en [spec.md](spec.md).
