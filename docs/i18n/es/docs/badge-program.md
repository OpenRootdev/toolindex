# Listed in ToolIndex: programa de insignias y recompensas en esmeraldas

El programa recompensa a quienes facilitan el descubrimiento de herramientas reutilizables. No hay pagos ni obligación de usar Harneloop. Los impulsos existentes de **14 días** concedidos antes del **2026-12-16** UTC completan su período restante; las nuevas verificaciones de insignias a partir del **2026-12-16** UTC otorgan **30** esmeraldas una vez por ficha en lugar de un impulso automático.

1. Consigue la aprobación de tu ficha.
2. Copia el fragmento de la insignia desde su página de detalle en el directorio y colócalo dentro de las primeras **30 líneas** del README de la rama predeterminada del repositorio de origen.
3. Mantén la imagen enlazada a tu ficha exacta. La siguiente ejecución de verificación concede un único **período de 14 días**, que comienza en la primera comprobación satisfactoria en UTC.

Ejemplo:

```md
[![Listed in ToolIndex](https://toolindex.org/badges/your-slug.svg)](https://toolindex.org/tools/your-slug/)
```

Se admite el Markdown exacto o una imagen HTML enlazada equivalente. El texto alternativo de la imagen debe ser «Listed in ToolIndex». Los ejemplos dentro de bloques de código o comentarios HTML no cuentan.

Los enlaces de vuelta `https://toolindex.org/#your-slug` emitidos anteriormente siguen siendo válidos y llevan a la página correspondiente. Usa la URL real de la página para las nuevas insignias.

La vista usa por defecto un nuevo orden aleatorio. También se puede elegir Popular (visitas contadas a la página de la herramienta) o Recent (fecha de primera publicación). Las promociones activas conservan la etiqueta **Community boost** y la fecha de caducidad en la página de detalle, pero no alteran el orden seleccionado. Los filtros de búsqueda y categoría siguen aplicándose. El estado de revisión y las afirmaciones de calidad siguen siendo independientes.

El flujo de trabajo diario de la rama main de confianza lee únicamente metadatos públicos del README en GitHub. Registra la concesión inicial, la caducidad, la presencia más reciente de la insignia y la hora de comprobación en `data/boosts.json`. No ejecuta código del repositorio de un harness. Quitar la insignia detiene el impulso tras la siguiente comprobación. Volver a colocarla solo puede restaurar el tiempo restante del período original. Las concesiones caducadas nunca se renuevan automáticamente. Los envíos duplicados, los cambios de slug o las transferencias de repositorio no dan derecho al mismo harness a una segunda recompensa inicial; los mantenedores revisan su identidad.

Si GitHub no está disponible temporalmente, no se concede ningún impulso nuevo. Las insignias ya comprobadas siguen siendo elegibles durante un máximo de 48 horas sin una nueva comprobación y nunca después de su caducidad original. Tanto la generación estática como el navegador vuelven a comprobar las marcas de tiempo. Los registros requieren aprobación de un mantenedor; cambiar un campo JSON en un envío no puede conceder un impulso.

La insignia puede permanecer tras la caducidad. Cualquier política nueva se debatiría públicamente; no hay promoción recurrente oculta ni posiciones de pago.

Las insignias emitidas antes de la migración a Kaelux Labs en `https://toolindex.org/` siguen siendo válidas. La migración no reinicia el período original de 14 días. Actualiza tanto la imagen como el enlace de vuelta a la nueva dirección canónica cuando te resulte conveniente.

ToolIndex incluye cualquier herramienta que puedan usar los agentes de IA: habilidades, servidores MCP, CLI, API, bibliotecas, complementos, flujos de trabajo y harnesses. Se aceptan servicios alojados y comerciales si explican acceso, precios, autenticación y condiciones. Cada ficha enlaza directamente al repositorio de origen o a la documentación oficial.

## Fichas enviadas a través del sitio

Las herramientas publicadas desde una cuenta de ToolIndex reclaman el impulso por sí mismas en **Tu cuenta → Tus envíos → Impulso por insignia**:

1. Copia la insignia (Markdown o HTML) que aparece allí. Debe enlazar a la página de tu ficha, con el texto alternativo “Listed in ToolIndex”.
2. Colócala en una página propia: el sitio de tu herramienta (el mismo dominio que su enlace de origen, subdominios incluidos), el sitio web de tu perfil o el README del repositorio. En GitHub se lee el propio archivo README.
3. Introduce la dirección de esa página y pulsa **Comprobar insignia**. La primera comprobación correcta inicia un único impulso de **14 días**.

Después, ToolIndex revisa la página una vez al día mientras dure el impulso. Si la insignia ha desaparecido, el impulso se detiene en esa revisión; volver a ponerla solo recupera el tiempo restante. Si no se puede leer la página, el impulso se mantiene como máximo 48 horas desde la última revisión correcta. Un impulso nunca se renueva y cada ficha recibe uno, se reclame como se reclame. Retirar la ficha, o cambiar su origen de modo que la página ya no le pertenezca, pone fin al impulso.

La comprobación lee el HTML de la página tal como se sirve, por HTTPS, y no ejecuta nada. No se detectan las insignias añadidas solo con JavaScript, ni las que están dentro de comentarios, scripts o ejemplos de código. Solo se guarda el resultado (encontrada o no, y cuándo), nunca la página.

El logotipo o la imagen personalizada son opcionales. Si se añaden, indica su origen y texto alternativo; en caso contrario se muestran iniciales neutras. Elige el tipo de herramienta y explica la instalación o el acceso al servicio. Se aceptan fuentes fuera de GitHub. Las fichas de repositorio se comprueban en su README de GitHub; las de sitio, en la página que indique su propietario (ver arriba).

## Requisito previo de envío y cambio a esmeraldas desde el 2026-12-16

A partir del **2026-12-16** UTC, cada nuevo envío (a través del sitio web, MCP, CLI o PR de GitHub) requiere uno de estos dos requisitos previos:

- Dar una estrella a https://github.com/OpenRootdev/toolindex en GitHub (con tu cuenta de GitHub vinculada en el sitio, o la cuenta del autor del PR o propietario del repositorio en GitHub).
- Colocar la insignia `Listed in ToolIndex` en el README o sitio web de tu herramienta usando `https://toolindex.org/badges/toolindex.svg` enlazada a `https://toolindex.org/`, o la insignia de tu propia ficha.

Desde el **2026-12-16** UTC en adelante, verificar la insignia de una ficha publicada ya no activa un impulso automático de 14 días. Los impulsos de 14 días concedidos antes del **2026-12-16** UTC siguen activos hasta su caducidad. Las nuevas verificaciones otorgan **30** esmeraldas una vez por ficha, la mitad del camino hacia un impulso de Workshop de **7** días (**60** esmeraldas mínimo).
