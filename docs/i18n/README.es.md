<a name="pi-native"></a>

# pi-native

<img src="../../docs/assets/pi-native-mark.svg" alt="Logotipo de engranaje y pi de pi-native" width="96">

[![stars](https://img.shields.io/github/stars/nurmdrafi/pi-native?label=stars&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/nurmdrafi/pi-native/ci.yml?label=CI&logo=githubactions&logoColor=2088FF&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/nurmdrafi/pi-native?logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/releases)
[![tests](https://img.shields.io/badge/tests-6822-2ea44f?logo=github&logoColor=ffffff&labelColor=181717&style=flat-square)](../../tests/)
[![last commit](https://img.shields.io/github/last-commit/nurmdrafi/pi-native?label=last%20commit&logo=github&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/commits)
[![license](https://img.shields.io/badge/license-MIT-3DA639?logo=opensourceinitiative&logoColor=3DA639&labelColor=24292f&style=flat-square)](../../LICENSE)
[![pi coding agent](https://img.shields.io/badge/pi-coding_agent-000000?logo=github&logoColor=ffffff&labelColor=24292f&style=flat-square)](https://github.com/earendil-works/pi/tree/main/packages/coding-agent)
[![node](https://img.shields.io/badge/node-%E2%A5%BC%2022.19%20%C2%B7%20.nvmrc%2024-5FA04E?logo=nodedotjs&logoColor=5FA04E&labelColor=24292f&style=flat-square)](#quick-start)
[![macOS](https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=ffffff&labelColor=24292f&style=flat-square)](../../rules/portability.md)
[![Linux](https://img.shields.io/badge/Linux-FCC624?logo=linux&logoColor=FCC624&labelColor=24292f&style=flat-square)](../../rules/portability.md)
[![rust](https://img.shields.io/badge/rust-default-000000?logo=rust&logoColor=ffffff&labelColor=24292f&style=flat-square)](#quick-start)
[![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/nurmdrafi/badge.svg)](https://hub.xerj.org/contributors/nurmdrafi)
[![Rex](https://img.shields.io/badge/Rex-optional-555?labelColor=24292f&style=flat-square)](../../docs/subagents.md)
[![contributors](https://img.shields.io/github/contributors/nurmdrafi/pi-native?style=flat-square)](https://github.com/nurmdrafi/pi-native/graphs/contributors)
[![skills](https://img.shields.io/badge/skills-manual-8CA1AF?logo=readthedocs&logoColor=8CA1AF&labelColor=24292f&style=flat-square)](../../docs/skills.md)
![Harness engineering: Codex](../../docs/assets/codex-harness-badge.svg)
[![issues](https://img.shields.io/github/issues/nurmdrafi/pi-native?label=issues&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/issues)
[![extensions](https://img.shields.io/badge/extensions-ts-555?labelColor=24292f&style=flat-square)](../../extensions/README.md)

[English](../../README.md#pi-native) · [বাংলা](README.bn.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Français](README.fr.md) · **Español**

Las insignias de CI y de versiones se refieren a la rama predeterminada del repositorio y a la última versión publicada, respectivamente.

**Conserva Pi. Envía menos salida de compilación y pruebas al modelo.** pi-native funciona sobre el [agente de programación Pi](https://github.com/earendil-works/pi) oficial y conserva sus sesiones, proveedores y habilidades. Superbash devuelve una vista previa breve y el estado de salida; cuando guarda la salida completa, puedes recuperar las líneas faltantes por referencia sin repetir el comando.

En una [prueba de búsqueda sin conexión](#first-task), Superbash devolvió unos 800 bytes de un resultado de 3,148 bytes y conservó toda la salida para recuperarla.

<a href="#quick-start"><picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/benchmark-intro-mobile.svg">
  <img src="../../docs/assets/benchmarks/benchmark-intro.svg" width="680" alt="Probar pi-native: instalación nueva y Pi existente. En una prueba emparejada: 30.5% menos tokens de entrada sin caché, coste estimado por aprobado 12.5% menor y medianas de 12.72 s frente a 13.14 s.">
</picture></a>

En la prueba emparejada GPT-6-Luna Low frente a [Microsoft FreeHand](https://github.com/microsoft/FreeHand), ambos aprobaron 24/24. pi-native usó más tokens de entrada y salida en total, y la prueba no estableció una ventaja de velocidad. [Consulta el gráfico y las condiciones](#benchmarks).

[Inicio rápido](#quick-start) · [Funciones](#features) · [Pruebas de rendimiento](#benchmarks) · [Arquitectura](#architecture) · [Referencia](#reference)

<a name="quick-start"></a>

## <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> Inicio rápido

<a name="fresh-checkout"></a>

### <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> Copia nueva

**Empieza aquí si `~/.pi/agent` no existe.** En macOS o Linux, copia el bloque siguiente para obtener una revisión fija de la [vista previa pública de Superbash](https://github.com/nurmdrafi/pi-native/commit/d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf) y comprobar los requisitos. Se detiene si el directorio ya existe. Esta vista previa es anterior a los objetivos persistentes; para una versión etiquetada, usa [su propio README](https://github.com/nurmdrafi/pi-native/releases/latest). Necesitas Git y un sistema macOS o Linux para obtenerla. La compilación requiere Node, Rust, herramientas de compilación C y Pi, como detalla la comprobación siguiente. Las funciones descritas corresponden a la copia de este README. La vista previa fijada puede carecer de funciones y pruebas posteriores, incluidos los objetivos persistentes y la prueba de recuperación de búsquedas. Si Git no puede obtener el commit fijado, detente y comprueba su disponibilidad antes de elegir otra revisión. Otra revisión puede tener funciones distintas.

```sh
destination="$HOME/.pi/agent"
test ! -e "$destination" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$destination" &&
  git -C "$destination" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$destination/scripts/setup.sh" --check
```

Compila la vista previa después de comprobar los requisitos. Usa `--install` solo si quieres que setup aprovisione los requisitos faltantes; puede pedir sudo. Ambas formas descargan dependencias npm y pueden compilar `rg` y `fd` en la copia local. Incluso setup sin opciones puede usar un gestor de paquetes para instalar `gh` o `jq` si faltan.

```sh
cd "$HOME/.pi/agent"
sh scripts/setup.sh
# To provision missing prerequisites instead: sh scripts/setup.sh --install
```

Cuando termine la configuración, comprueba la instalación:

```sh
export PATH="$HOME/.pi/agent/bin:$PATH"
pidoc
```

Espera cero filas **FAIL** de `pidoc`. Luego ejecuta `pi` desde tu proyecto. Usa `/login` para iniciar sesión y `/model` para elegir un modelo. Para disponer de `pidoc` en nuevas shells, añade la exportación de PATH al archivo de inicio de tu shell. Si setup o `pidoc` informa de un fallo, lee la fila correspondiente y consulta la [guía de configuración y desarrollo](../../docs/development.md#requirements) antes de continuar.

<a name="existing-pi-installation"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> Instalación existente de Pi

**Pruébalo sin reemplazar tu perfil (prototipo local de macOS).** En una copia compilada de pi-native que contenga el prototipo, con Node y las dependencias del SDK de Pi ya disponibles:

```sh
sh scripts/try-pi-native.sh
```

Un resultado correcto significa que el perfil temporal cargó Superbash y verificó un turno de herramienta programado sin acceso a la red. El prototipo no copia credenciales, modifica tu configuración de Pi, instala paquetes ni contacta a un proveedor de modelos. Elimina el perfil temporal al salir. No está incluido en la vista previa pública fijada y no es una instalación en una máquina limpia ni un instalador de versiones.

Para una copia existente de pi-native, inspecciona `git status` y la revisión antes de actualizar mediante tu proceso habitual de Git. Para una instalación de Pi sin personalizar, guarda una copia privada y revisa los ajustes, instrucciones, extensiones y colecciones en otra copia antes de conciliarlos. Setup compila en la copia que contiene el script. Las sesiones y la autenticación existentes permanecen en el almacenamiento local de Pi. Consulta [estado local de la máquina](../../docs/machine-local.md).

Para inspeccionar la misma vista previa pública sin cambiar tu directorio Pi, elige una ruta sin usar y ejecuta lo siguiente. Comprueba los requisitos sin activar la vista previa ni fusionarla con tu configuración.

```sh
preview="$HOME/pi-native-preview"
test ! -e "$preview" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$preview" &&
  git -C "$preview" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$preview/scripts/setup.sh" --check
```

Revisa los ajustes y extensiones de la vista previa junto a los tuyos antes de cambiar nada. Esta guía no ofrece un comando de migración automática.

Para compilar esa copia separada, ejecuta `sh "$preview/scripts/setup.sh"` tras revisar los efectos de instalación anteriores. Setup puede usar un gestor de paquetes del sistema incluso sin `--install`. Una vez compilados sus dependencias y binario nativo, comprueba el inicio sin usar tu configuración Pi existente ni iniciar sesión:

```sh
mkdir -p "$preview/home" "$preview/project"
cd "$preview/project" &&
  printf '%s\n' '{"type":"get_state"}' | \
    HOME="$preview/home" PI_CODING_AGENT_DIR="$preview" PI_OFFLINE=1 \
    pi --agent-dir "$preview" --offline --no-session --mode rpc --no-approve
```

Una respuesta correcta contiene `"command":"get_state"` y `"success":true`. Con un directorio personal vacío se espera una advertencia de que no hay modelo disponible. Esta comprobación sin conexión se ejecutó con el host Pi instalado, las dependencias locales existentes y el binario Superbash. Los cuatro binarios nativos también se compilaron sin conexión desde la fuente fijada usando una copia de la caché de Cargo. Una llamada directa al Superbash recién compilado devolvió el texto y estado esperados. Estas comprobaciones no verifican una instalación limpia de dependencias ni una primera tarea autenticada. Para usar un proveedor en la vista previa separada, inicia Pi desde tu proyecto seleccionando su directorio:

```sh
preview="$HOME/pi-native-preview"
pi --agent-dir "$preview"
```

Usa `/login` y `/model` en esa sesión. Su autenticación y almacenamiento predeterminado de sesiones son independientes del directorio Pi existente. Pi aún puede descubrir habilidades de usuario y recursos de proyectos de confianza. Esta ruta interactiva se abrió sin conexión con las mismas dependencias reutilizadas y sin modelo configurado. No se ha verificado de principio a fin con un proveedor.

`--check` informa de los requisitos sin cambiar la máquina. `--install` puede instalar requisitos del sistema, usar gestores de paquetes y pedir sudo. macOS necesita Command Line Tools funcionales. Linux necesita compilador C, enlazador y make. Se requieren Node 22.19 o posterior, npm, Rust 1.88 o posterior, Git, curl y un host Pi resoluble. Setup compila Superbash, pidx y Docheck y enlaza los paquetes Pi del host. Usa versiones adecuadas de `rg` con PCRE2 y `fd` o instala copias locales. Consulta [configuración y desarrollo](../../docs/development.md#requirements) para detalles por plataforma.

Usa `/login` para tu proveedor y `/model` para elegir un modelo configurado. Los ajustes del repositorio seleccionan `zai/glm-5.3` con razonamiento medio. Elige un proveedor disponible para tu cuenta. Guarda las credenciales en el almacén local de autenticación de Pi. Por defecto se pregunta si confías en el proyecto. Revisa sus instrucciones antes de confiar en él. Pi admite `--approve` y `--no-approve` para un único inicio.

Por ejemplo, la comprobación de requisitos de la vista previa aislada terminó con esta salida:

```text
== optional: Rex is unavailable on this host (needed only for subagents)
== setup prerequisites ready
```

Si hace falta, conserva la exportación de PATH en `~/.zshenv` o `~/.bashrc`. Una ejecución correcta de `pidoc` informa cero filas FAIL. Revisa las advertencias sobre PCRE2, el PATH de la shell y el soporte opcional de Rex antes de diagnosticar un comando ausente.

<a name="first-task"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Primera tarea

**Comprueba Superbash antes de iniciar sesión.** Desde la copia de pi-native que compilaste, ejecuta:

```sh
./bin/superbash --command 'printf "%s\n" pi-native-ready' --timeout 5
```

Busca `pi-native-ready` en el resultado JSON y comprueba `"exit_code":0`. Esto confirma que se ejecutó la herramienta shell nativa. No llama al proveedor ni confirma que un modelo pueda usarla. Si falta el binario, termina la compilación de esa copia antes de continuar.

**Pruébalo con Pi.** En un proyecto de confianza con un comando de prueba conocido, inicia `pi` para la configuración elegida y prueba esta instrucción:

> Ejecuta la prueba pertinente más pequeña del proyecto. Indica el comando y el estado de salida
> y, si falla, el primer archivo y línea del fallo. No edites nada.

Una respuesta útil nombra la prueba e indica su estado de salida. Una prueba exitosa no tiene archivo fallido que indicar. Si no hay una prueba pertinente, pide al agente que lo diga sin inventar un resultado.

Si un comando produce más salida de la que muestra la vista previa, usa la referencia guardada para recuperar las líneas faltantes sin repetir la prueba.

En una copia que la contenga, la [prueba de recuperación de búsquedas](../../benchmark/superbash-search-recovery.mjs) comprueba esta ruta sin modelo. No está incluida en la vista previa fijada.

```sh
node benchmark/superbash-search-recovery.mjs
```

En esta prueba, limitar la búsqueda a un archivo conocido da la misma respuesta de una coincidencia en una llamada en vez de dos. El extracto indica bytes devueltos, no tokens del proveedor:

```json
{
  "focusedCase": {
    "broadThenPageBytes": 1398,
    "focusedBytes": 33,
    "broadThenPageCalls": 2,
    "focusedCalls": 1
  }
}
```

Una búsqueda enfocada funciona si se conoce el archivo. Si se requieren todas las coincidencias, recorre la salida guardada por páginas. La prueba verifica la recuperación completa y conserva un estado de salida distinto de cero para búsquedas incompletas.

<a name="features"></a>

## <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> Funciones

Las compilaciones y pruebas pueden producir páginas de salida aunque el fallo útil ocupe pocas líneas. Por ejemplo, pide a Pi que ejecute la prueba más cercana a tus cambios e informe del primer fallo. Superbash ejecuta el comando una vez, devuelve un resultado limitado y puede guardar toda la salida localmente para consultas posteriores. Así se conserva la evidencia sin enviar todo el registro a la conversación de golpe. La búsqueda de sesiones, las herramientas del navegador y los agentes Rex se pueden cargar cuando hagan falta.

<a name="available-tools"></a>

### <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> Herramientas disponibles

Superbash es la herramienta predeterminada para el modelo. Otras herramientas pueden activarse durante una sesión. Los comandos pueden estar disponibles en la terminal antes de que sus esquemas entren en el contexto del modelo.

Esta copia selecciona el transporte SSE y desactiva la compactación automática en `settings.json`. Revisa estos valores para tu proveedor y sesiones largas.

[Shell y permisos](#shell-and-permissions) · [Historial, objetivos y traspaso](#history-goals-and-handoff) · [Navegador y medios](#browser-and-media) · [Agentes Rex](#rex-workers) · [Descubrimiento de comandos](#commands-and-session-ui) · [Mascotas](#desktop-pet-controls) · [Panel](#dashboard-and-private-usage)

<a name="shell-and-permissions"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Shell y permisos

Superbash inicia un trabajador Rust al primer uso y lo reutiliza mientras siga activo. Lee stdout y stderr simultáneamente. Los resultados grandes pueden guardarse localmente con una vista previa compacta. Si se pierde una respuesta tras enviar el comando, inspecciona sus efectos antes de reintentar. Los tiempos de espera y cancelaciones afectan al grupo de procesos de la shell. Consulta la [guía de ejecución](../../docs/native/superbash.md).

Activa el [control de permisos](../../extensions/README.md#configuring-rules) con `/extension on permission-gate` y revisa sus reglas con `/permissions`. Comprueba las llamadas de herramientas Pi y puede pedir confirmación antes de operaciones destructivas. No proporciona un entorno aislado del sistema operativo.

<a name="history-goals-and-handoff"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Historial, objetivos y traspaso

Una solicitud de historial coincidente puede activar pidx para ese turno. Usa `/pidx on` para mantenerlo disponible, `/pidx status` para comprobar su modo y `/pidx off` para desactivar la búsqueda automática. Consulta registros locales y puede guardar extractos grandes en un archivo en vez de insertarlos. Consulta [pidx](../../docs/native/pidx.md) para los ámbitos de datos y formato de salida.

`/goal set <objective>` registra un objetivo en la rama de sesión. `/goal` abre el menú interactivo. El estado muestra progreso, uso registrado y totales incompletos. Continuar puede hacer llamadas adicionales al proveedor. Pausa con `/goal pause` y reanuda con `/goal resume`. `/goal clear` elimina el objetivo de la rama actual. Las interrupciones y errores del proveedor pueden pausar la continuación para revisarla.

En modo interactivo, `/handoff <goal>` usa el modelo seleccionado para redactar una transferencia de contexto. Revísala y edítala antes de abrir la nueva sesión. La extensión puede ofrecer un traspaso una vez por sesión al límite de turnos configurado. El borrador puede incluir contexto del proyecto. Consulta el [comportamiento de la extensión](../../extensions/README.md#persistent-goals).

<a name="browser-and-media"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> Navegador y medios

Para Chrome, activa la depuración remota en `chrome://inspect/#remote-debugging`. Abre Chrome normalmente y aprueba la conexión cuando se solicite. Luego usa `/browser on` y `/browser pages`. Selecciona una pestaña y confirma el permiso cuando se solicite, o usa `/browser grant <id>` para elegirla por ID. Seleccionarla por sí sola no concede acceso. `/browser pause` detiene llamadas nuevas y `/browser off` libera el puente dejando las pestañas abiertas. El puente puede acceder al contenido autenticado de las pestañas autorizadas. Consulta la [guía del navegador](../../extensions/chrome-devtools-mcp/SETUP.md).

Para una aplicación ya activa en loopback, `/browser verify http://localhost:3000` comprueba vistas de escritorio y móvil con Playwright y Chromium instalados en el proyecto y soporte de `routeWebSocket` (1.48+). `/browser evidence http://localhost:3000` guarda artefactos locales.

`/media on` carga el visor local de imágenes cuando se necesita; `/media off` oculta su herramienta al modelo. La [vista previa multimedia](../../docs/development.md#local-media-previews) independiente combina imágenes existentes sin iniciar Pi.

<a name="rex-workers"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> Agentes Rex

Instala Rex por separado en un host compatible y consulta `rex new --help`. `/subagents <agent> <task>` activa la creación de agentes para la sesión. Indica los archivos o directorios que cada agente puede modificar. Los ámbitos solapados esperan en cola y los separados pueden ejecutarse juntos. Usa `/workers` para inspeccionar resultados y `/subagents off` para ocultar las herramientas tras el último seguimiento.

Los presupuestos de rol pueden limitar tiempo, turnos y coste declarado. El rol reviewer incluido y muchos otros declaran `budget: none`. Revisa el rol antes de iniciarlo. El uso no declarado no permite imponer un límite de coste. Un agente reanudado no conserva su límite original. El gasto agregado de los agentes sigue siendo responsabilidad de la sesión padre. Las ejecuciones reanudadas y los hijos cuyo padre termina tienen límites adicionales descritos en la [guía Rex](../../extensions/subagents/README.md#budgets). Revisa las [reglas de orquestación](../../docs/subagent-orchestration.md) antes de delegar escrituras.

<a name="commands-and-session-ui"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Comandos e interfaz de sesión

Usa `/extension list` para descubrir extensiones opcionales y `/extension on NAME` para cargar una en la sesión actual. Que los comandos estén disponibles no significa que su herramienta para el modelo esté activa.

`/commands` busca comandos instalados y prepara un ejemplo elegido en el editor. Revisa el borrador antes de enviarlo. `/context` enumera instrucciones cargadas, `/recall` selecciona una lección del proyecto guardada en Git y `/worktree list` muestra los árboles de trabajo Git locales. `/web` prepara una búsqueda. Los informes de solo lectura admiten flechas, Page Up y Page Down, desplazamiento con ratón, **C** para copiar y **Esc** para cerrar. La selección y captura de pestañas tienen sus propias confirmaciones.

<a name="desktop-pet-controls"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> Controles de mascotas de escritorio

`/pets` abre el selector de compañero. `/pets NAME` selecciona uno directamente. Usa `/pets show` para abrir el compañero de escritorio. En macOS puedes arrastrarlo sin quitar el foco al terminal. El clic izquierdo lo acaricia y el derecho lo alimenta. Las mismas acciones están disponibles mediante `/pets pet` y `/pets feed`. Usa `/pets overlay` para fijarlo cerca de Rex, `/pets detach` para soltarlo, `/pets widget` para la versión de terminal y `/pets off` para cerrarlo. El modo escritorio requiere herramientas de línea de comandos Swift. Consulta la [guía de mascotas](../../extensions/pet/README.md).

<a name="dashboard-and-private-usage"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Panel y uso privado

Compila el panel una vez con `npm run dashboard:build`, luego ejecuta `npm run dashboard` y abre `http://127.0.0.1:8787`. Lee registros locales de sesión y usa pidx para sesiones terminadas. El servidor escucha en loopback. Las vistas cubren sesiones, actividad en vivo, agentes e información de permisos. El uso y los costes en USD dependen de los datos registrados por el proveedor.

Los informes pueden contener rutas de proyectos y detalles de sesión. Para cambiar el puerto, directorio de registros o alerta de coste, consulta los [ajustes de entorno](#configuration-and-refresh). Para un registro local de fallos, ejecuta `/extension on tool-errors`. Registra categorías y códigos de salida opcionales en `.cache/errors/`, sin datos brutos de herramientas o proveedores. Solo registra fallos observados tras activarlo. Para agregar sesiones nuevas hasta el momento actual, ejecuta:

```sh
END="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
python3 scripts/pi-usage-audit/audit.py --end "$END" --fresh-only --summary-json
```

Consulta la [guía de auditoría de uso](../../scripts/pi-usage-audit/README.md) para elegir el periodo y gestionar la salida privada. No publiques transcripciones brutas ni credenciales con los informes.

<a name="skills--subagents"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> Habilidades y subagentes

Usa una habilidad como `/skill:code-reviewer` o `/skill:systematic-debugging` para una tarea concreta. El [índice de habilidades](../../docs/skills.md) enumera sus fines. Elige un [rol Rex](../../docs/features.md#agent-roles), por ejemplo `/subagents reviewer review the staged changes`, y dale un ámbito de archivos. Estos son los roles disponibles. Cada uno puede requerir sus propias herramientas o credenciales.

- Revisión y verificación: `reviewer` comprueba la corrección, `architect-reviewer` la estructura, `security-reviewer` los límites de confianza, `verifier` los criterios de aceptación y `ui-verifier` una interfaz activa en Chrome.
- Implementación: `worker` maneja cambios generales, `frontend-engineer` el frontend, `auth-worker` la autenticación, `map-engineer` los mapas y `rust-engineer` Rust.
- Investigación: `scout` cartografía código, `build-diagnoser` diagnostica fallos de compilación, `researcher` busca en la web, `sentry-triage` investiga Sentry y `session-auditor` analiza el historial de sesiones.
- Planificación y mantenimiento: `product-manager` desarrolla documentos de requisitos, `docs-optimizer` revisa instrucciones y documentación, `bench-runner` ejecuta evaluaciones y `pi-mechanic` trabaja en el entorno.

Para instrucciones reutilizables como `/standup`, `/optimize-docs` y `/update-changelog`, consulta el [índice de instrucciones](../../docs/features.md#prompt-templates). Las plantillas pueden iniciar un turno del modelo.

Las habilidades aportan instrucciones específicas al invocarlas explícitamente, por lo que no hace falta cargarlas en cada sesión. Prueba `/skill:systematic-debugging` para investigar un fallo, `/skill:archify` para un diagrama o `/skill:documentation-writer` para documentación de desarrollo. Algunas habilidades requieren herramientas o credenciales adicionales. Consulta el [catálogo completo](../../docs/skills.md) para ver la lista y los requisitos.

Las plantillas inician turnos del modelo. `/critical-thinking` diagnostica un problema, `/optimize-docs` revisa documentación, `/standup` resume commits, `/ticket` redacta un ticket de producto y `/update-changelog` actualiza un registro de cambios. `/issue` trabaja con incidencias, `/issue-orchestrator` coordina incidencias y agentes, y `/harness-watch` examina comentarios del entorno. `/commit-and-push` y `/pr-merge-assist` solicitan acciones Git o GitHub. Revisa la plantilla y sus acciones propuestas antes de aceptar operaciones externas o Git.

<a name="benchmarks"></a>

## <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Pruebas de rendimiento

Los gráficos de recursos usan ejecuciones programadas. La prueba de programación emparejada siguiente mide resultados, tiempo y coste estimado del modelo.

<a name="resource-use-across-13-published-harnesses"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Uso de recursos de 13 entornos publicados

El [test de recursos de KonghaYao](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results) usa un proveedor local programado y muestreo del árbol de procesos. Sus filas publicadas incluyen varios lotes y hosts. La instantánea se recuperó el 19 de diciembre de 2026. Conserva las unidades de memoria declaradas e identifica nuestra evidencia separada. La fila Pi publicada es Pi estándar. Ninguna de estas filas se probó directamente frente a pi-native en las condiciones publicadas. El [gráfico en vivo](https://konghayao.github.io/harness-perf-benchmark/) del proyecto usa otro conjunto de datos generado, por lo que su lista y valores pueden diferir de esta instantánea del README.

<details>
<summary>Resultados de recursos: versiones, CU, CPU y RSS (CU ascendente)</summary>

| Entorno | Versión | CU | CPU media / pico | RSS media / pico (MiB) |
| --- | --- | ---: | ---: | ---: |
| [ccode](https://github.com/MoyaMryia/ccode) † | c8fb352 | 0.114 | 47.2% / 99.0% | 3.8 / 4.4 |
| [Pi](https://github.com/earendil-works/pi) | 0.85.1 | 1.271 | 65.5% / 128.8% | 186.2 / 234.4 |
| [Codex CLI](https://github.com/openai/codex) | 0.155.1 | 1.383 | 10.5% / 26.0% | 123.4 / 163.7 |
| [pi-native ‡](../../benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md) | SDK replay | 2.032 | — / 169.0% | — / 224.8 |
| [peri](https://github.com/KonghaYao/peri) | 3.17.0 | 2.102 | 32.6% / 43.7% | 54.7 / 71.7 |
| [Grok Build](https://x.ai/build) † | 1.0.41 | 2.357 | 26.9% / 63.8% | 96.7 / 102.6 |
| [Claude Code](https://github.com/anthropics/claude-code) | 2.1.277 | 2.828 | 71.8% / 122.4% | 310.9 / 351.0 |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) | 0.1.5-rc.2 | 3.101 | 46.3% / 128.0% | 185.6 / 231.2 |
| [Cline](https://github.com/cline/cline) † | 3.0.62 | 3.397 | 23.3% / 138.4% | 443.5 / 706.1 |
| [Kimi Code](https://www.kimi.com/code) † | 2.0.0 | 4.364 | 63.5% / 176.8% | 491.9 / 603.6 |
| [Antigravity CLI](https://antigravity.google/) † | 1.2.7 | 4.593 | 173.4% / 213.0% | 208.6 / 225.1 |
| [OpenCode v2](https://github.com/anomalyco/opencode) † | 2.0.10 | 9.595 | 48.6% / 105.2% | 576.1 / 849.6 |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) † | 0.21.3 | 10.706 | 73.1% / 131.8% | 147.3 / 201.1 |
| [MiniMax Code](https://github.com/MiniMax-AI/minimax-code) | 0.4.12 | 31.995 | 98.1% / 177.8% | 617.6 / 892.0 |

</details>

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/resource-cohorts-mobile.svg">
  <img src="../../docs/assets/benchmarks/resource-cohorts.svg" width="900" alt="Puntuación total, pico CPU y pico RSS, ordenados de menor a mayor. El verde azulado indica la reproducción local separada de pi-native. No es una clasificación directa.">
</picture>

[Abrir el gráfico para pantallas estrechas](../../docs/assets/benchmarks/resource-cohorts-mobile.svg)

La fuente informa de tres ejecuciones en serie de 100 turnos programados con unos 4 KB por respuesta. CPU es por núcleo y RSS incluye el árbol de procesos. CU es su integral beta combinada de CPU y memoria. † marca lotes o hosts separados. El pico CPU de ccode es un artefacto de muestreo. El [código fuente del gráfico](https://github.com/KonghaYao/harness-perf-benchmark/blob/main/scripts/perf/gen-chart-data.ts#L379-L381) divide los bytes RSS por 1,048,576, por lo que el gráfico usa MiB para los valores que la tabla etiqueta MB. ‡ Cada gráfico ordena los valores de menor a mayor. El verde azulado indica una ejecución local separada, sin comparación directa.

Nuestra [reproducción del SDK de pi-native](../../benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md) separada aprobó **300/300** respuestas programadas en tres pruebas de 100 turnos. Medianas: **5.505 s** de tiempo, **169.0%** de pico CPU muestreado (un núcleo = 100%), **224.8 MiB** de RSS máximo y **2.032 CU brutas muestreadas**. Las CU brutas locales suman segundos de núcleo muestreados a RSS integrada en GiB-segundos sin calibración. El host, la carga y el muestreo difieren del test publicado; son medidas locales, no una posición en la clasificación.

El informe publicado enumera OpenCode v1, [Qwen Code](https://github.com/QwenLM/qwen-code) y [GitHub Copilot CLI](https://github.com/github/copilot-cli) como integraciones sin resultado de recursos en esta tabla. No hay resultado emparejado para [nwyin/pi-freehand](https://github.com/nwyin/pi-freehand) ni [Pi-Bolt](https://github.com/opensec-git/Pi-Bolt).

Para otros enfoques de agentes de programación, consulta [Aider](https://github.com/Aider-AI/aider) y [mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent). Estos enlaces no implican una prueba emparejada con pi-native.

<a name="matched-coding-run-pi-native-freehand-and-codex-cli"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Prueba de programación emparejada: pi-native, FreeHand y Codex CLI

La prueba emparejada del 18 de diciembre usó GPT-6-Luna con esfuerzo bajo y 24 ensayos por entorno. Todos superaron sus comprobaciones independientes sin infracciones de alcance detectadas. El brazo pi-native usó una configuración anterior; no se registró su commit exacto.

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/harness-benchmark-mobile.svg">
  <img src="../../docs/assets/benchmarks/harness-benchmark.svg" width="768" alt="Prueba emparejada: los tres entornos aprobaron 24 de 24. pi-native usó menos tokens de entrada sin caché y menor coste estimado por aprobado que Microsoft FreeHand, pero más entrada total. Las medianas no establecieron ventaja de velocidad.">
</picture>

Los tres empataron en aprobados. pi-native tuvo el menor coste estimado por aprobado y la menor mediana observada en esta muestra. El orden temporal observado por sí solo no establece una ventaja de velocidad repetible.

La diferencia mediana entre pi-native y Microsoft FreeHand fue 0.418 s. El intervalo por grupos de tareas fue de −1.258 a +1.629 s. La estimación de Codex usa el límite superior porque sus escrituras de caché no se informaron por separado. Los precios son estimaciones equivalentes a la API, no facturas reales.

La reducción del **30.5%** fue solo en entrada sin caché. pi-native usó **6.8% más entrada total** y **7.2% más salida** que Microsoft FreeHand.

Consulta el [informe de la prueba emparejada](../../benchmark/runs/freehand-vs-pi-compact-2026-12-18.md) para detalles e incertidumbre, la [guía de pruebas](../../docs/benchmarks.md) para otras ejecuciones y el [archivo de evidencia](../../docs/historical-evidence.md) para comparaciones anteriores.

<a name="search-recovery-fixture"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Prueba de recuperación de búsquedas

Ambas rutas encuentran la misma coincidencia. Si ya se conoce el archivo objetivo, una búsqueda enfocada evita leer otra página. El gráfico muestra bytes devueltos, no tokens del proveedor ni una comparación con RTK.

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/search-recovery-mobile.svg">
  <img src="../../docs/assets/benchmarks/search-recovery.svg" width="680" alt="La búsqueda amplia con paginación devolvió 1,398 bytes en dos llamadas. La búsqueda enfocada devolvió 33 bytes en una llamada para la misma coincidencia.">
</picture>

<a name="what-the-measurements-support"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> Qué respaldan las mediciones

| Claim | Evidence |
| --- | --- |
| Same pass rate as Microsoft FreeHand | 24/24 in each arm of one matched run. |
| Lower estimated cost per pass and fewer uncached tokens | 12.5% and 30.5% lower, respectively; total input and output were higher. |
| Faster than Microsoft FreeHand | Not established; the timing interval includes zero. |
| Lower resource use than stock Pi or equivalence to RTK | Not established; no matched stock Pi or command-by-command RTK run is shown here. |

<a name="local-checks-and-published-resource-measurements"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Comprobaciones locales y mediciones de recursos publicadas

[Inicio de CLI y gráficos de recursos](../../docs/benchmarks.md#offline-startup-and-scripted-tasks)

La prueba local de ayuda midió 20 ejecuciones por condición. No abrió sesión ni invocó un modelo. Las pruebas programadas de lectura, edición y test aprobaron 27/27 tanto para Pi como para Claude Code. Pi tardó unos 439–443 ms por proceso y Claude unos 149–150 ms. Los transportes y herramientas diferían. Claude tuvo la menor mediana de proceso, mientras Pi devolvió menos bytes en las tres. [Oh My Pi](https://github.com/can1357/oh-my-pi) aprobó 15/15 en otro lote, lo que no establece un ganador cronometrado frente a Pi. En pruebas anteriores de recuperación de ediciones dirigidas, Pi emitió menos texto mientras Oh My Pi resolvió una edición ambigua que Pi rechazó hasta recibir un ancla vecina. Consulta la [tabla de resultados](../../benchmark/competitor-scorecard.md) para versiones y límites.

Para `--help` en frío, Oh My Pi midió 13.5 ms, Codex CLI 16.8 ms y Pi 146.4 ms de mediana. Estas pruebas no abrieron sesiones ni cargaron extensiones Pi, por lo que no determinan un ganador en programación. Una medición separada del inicio con caché de compilación nueva dio 195.1 ms para Pi con herramientas integradas frente a 253.2 ms con adaptadores nativos. Esos adaptadores históricos no miden el perfil Superbash actual.

Regenera los gráficos con `python3 scripts/render-harness-comparison.py`. Aplica el mismo tema a la arquitectura y diagramas archivados con `python3 scripts/theme-doc-diagrams.py`.

<a name="architecture"></a>

## <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> Arquitectura

La configuración del repositorio elimina las herramientas integradas de lectura, escritura, edición y Bash de Pi. La [extensión Superbash](../../extensions/superbash/index.ts) maneja la interfaz de herramientas de Pi y delega la ejecución al [trabajador Rust](../../rust-tools/superbash/). Las herramientas opcionales pueden conectar procesos separados como Chrome y Rex. Consulta el [catálogo de extensiones](../../extensions/README.md) para la integración y el [índice de pruebas](../../tests/README.md) para la cobertura por componente.

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/architecture/pi-native-mobile.svg">
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/assets/architecture/pi-native-dark.svg">
  <img src="../../docs/assets/architecture/pi-native-light.svg" width="700" alt="Pi envía una llamada shell por la extensión Superbash y el trabajador Rust a la shell local. El resultado devuelve vista previa y estado, con archivo de recuperación si se guarda. Navegador, pidx y Rex se cargan a demanda.">
</picture>

- **Lo que sigue en Pi.** Pi conserva la selección de proveedor, sesiones y contexto del proyecto. Superbash cambia cómo se ejecutan los comandos locales y cuánto de su salida llega al modelo; no reemplaza el ciclo del modelo Pi.
- **Cuando se recorta la salida.** Superbash separa el estado de salida de la vista previa. Si una compilación larga oculta la línea de fallo y el resultado incluye una ruta de recuperación, busca o pagina el registro guardado en vez de repetirla. Una vista previa no es un registro completo.
- **Carga a demanda.** Una extensión instalada o comando visible no implica que su esquema esté en el contexto del modelo. Usa `/extension list` para ver extensiones y carga una para la tarea. Las herramientas opcionales no convierten la shell local en un entorno aislado.

<a name="reference"></a>

## <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> Referencia

<a name="reusable-scripts"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Scripts reutilizables

Usa `npm run workflow -- help` en la copia o `node "$HOME/.pi/agent/scripts/workflow.mjs" help` desde otro repositorio. El comando interactivo `/workflow` ofrece atajos locales. Por ejemplo, `/workflow review summary` da recuentos del árbol de trabajo y `/workflow check whitespace` comprueba cambios rastreados. Una vista previa limitada puede omitir líneas; revisa el diff Git completo del ámbito cuando haga falta.

```sh
node scripts/workflow.mjs catalog
npm run release:prep -- summary v1.83.0 HEAD
node scripts/session-cost.mjs --help
```

Elige la base real de versión para tu repositorio. La preparación resume el historial localmente. Consulta [scripts reutilizables](../../docs/workflows.md) para argumentos, límites de salida y verificación.

<a name="configuration-and-refresh"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> Configuración y actualización

Los hooks merge y rewrite de Husky ejecutan `scripts/after-pull.sh` para actualizar dependencias y compilaciones nativas cuando hace falta. Tras un pull ya actualizado, ejecuta `sh scripts/after-pull.sh` directamente si hay que reparar la configuración. Self-heal es opcional. Cárgalo con `/extension on self-heal` y revisa la confirmación antes de sincronizar la configuración shell y enlaces nativos.

| Ajuste | Efecto |
| --- | --- |
| `PI_CODING_AGENT_DIR` | Directorio de configuración del agente Pi |
| `SUPERBASH_BIN` | Sustituye el binario shell para una ejecución aislada |
| `PI_PIDX_BIN`, `PI_PIDX_MAX_INLINE` | Selecciona el binario de índice o limita la salida en línea |
| `PI_SUBAGENT_MAX_CONCURRENT` | Límite de trabajadores concurrentes |
| `PI_SUBAGENT_MAX_AUTO_RESUMES` | Limita reanudaciones transitorias |
| `HANDOFF_TURN_LIMIT` | Frecuencia en turnos de la oferta de traspaso |
| `PI_MANAGED_INSTALL_ROOT` | Localiza versiones Pi gestionadas al enlazar paquetes |
| `PI_DASH_PORT` | Puerto local del panel |
| `PI_DASH_SESSIONS_DIR` | Directorio de sesiones indexado por el panel |
| `PI_DASH_SESSION_BUDGET` | Umbral de alerta USD por sesión, cero desactiva alertas |

Pi transmite identidad de sesión e información del modelo a comandos shell mediante `PI_SESSION_ID`, `PI_SESSION_FILE`, `PI_PROVIDER`, `PI_MODEL` y `PI_REASONING_LEVEL`. La [guía de extensiones](../../extensions/README.md) cubre otros ajustes y reglas predeterminadas.

<a name="how-you-can-help"></a>

### <img src="https://api.iconify.design/withicons-anime/handshake.svg" height="18" alt="" /> Cómo contribuir

Ejecuta las comprobaciones sin conexión en tu plataforma, informa de fallos de configuración con la salida de `pidoc` o propone una prueba emparejada con verificación independiente de corrección. Se agradecen correcciones de documentación y habilidades. Consulta [Contribuir](../../CONTRIBUTING.md), el [código de conducta](../../CODE_OF_CONDUCT.md) y el [reporte de seguridad](../../SECURITY.md).

<a name="docs"></a>

### <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> Documentación

- [Herramientas nativas](../../docs/native-tools.md) y [ejecución Superbash](../../docs/native/superbash.md)
- [Habilidades](../../docs/skills.md), [roles e instrucciones de agentes](../../docs/features.md)
- [Orquestación de subagentes](../../docs/subagent-orchestration.md)
- [Reglas de diseño](../../rules/design-rules.md) y [habilidad de ingeniería del entorno](../../skills/harness-engineer/SKILL.md)
- [Desarrollo](../../docs/development.md), [catálogo de extensiones](../../extensions/README.md) y [registro de cambios](../../CHANGELOG.md)
- [Métodos y resultados](../../docs/benchmarks.md)

<a name="verification"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Verificación

Para comprobar la instalación, consulta el [inicio rápido](#quick-start). Para reproducir el control de salida shell sin inferencia, consulta la [primera tarea](#first-task). La [verificación sin conexión](../../benchmark/README.md) enumera las demás pruebas.

<a name="development"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Desarrollo

```sh
npm run typecheck
npm run lint:agents
npm run doc:check
npm test
npm run dashboard:build
```

`npm run check` ejecuta estas comprobaciones juntas. `npm run doc:check` ejecuta Docheck, el control de presupuesto de contexto y la auditoría de instrucciones. Para cambios Rust usa `cargo test --manifest-path rust-tools/Cargo.toml --locked`. La [guía de desarrollo](../../docs/development.md) cubre el espacio de trabajo, las comprobaciones previas de actualización de Pi y los requisitos de plataforma. Consulta [Contribuir](../../CONTRIBUTING.md) y la [licencia MIT](../../LICENSE).

<a name="license"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> Licencia

[MIT](../../LICENSE) © nurmdrafi
