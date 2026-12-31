# Accesibilidad

ToolIndex busca que descubrir, evaluar y enviar herramientas para desarrolladores y agentes de IA sea cómodo para todos, incluidas personas con baja visión, deficiencia en la percepción del color, fatiga visual o flujos de trabajo solo con teclado.

## Controles de accesibilidad integrados en ToolIndex

Abre el botón **Accessibility** en la barra de navegación superior (o pulsa `Alt+A` desde cualquier página en `https://toolindex.org`) para activar modos opcionales de visualización y navegación. Los ajustes se guardan en tu navegador (`localStorage`) y funcionan con o sin cuenta.

- **Modos de contraste:** Cambia entre Predeterminado, Alto contraste claro y Alto contraste oscuro (orientado a legibilidad WCAG 2.1 AAA para texto, bordes, bloques de código e indicadores de foco).
- **Paletas aptas para daltonismo:** Elige paletas seguras para Rojo-Verde (Protanopía / Deuteranopía) o Azul-Amarillo (Tritanopía) acompañadas de texto y símbolos para que el estado nunca dependa solo del color.
- **Escalado de texto seguro para el diseño:** Escala la tipografía al `100%`, `115%`, `130%` o `150%` con contenedores fluidos para que encabezados, controles de búsqueda y tarjetas de herramientas se expandan sin recortes ni solapamientos.
- **Vista simplificada y legible:** Elimina texturas punteadas y de plano técnico en tarjetas, expande resúmenes recortados, amplía el interlineado y muestra las notas de revisión de seguridad en línea en lugar de cuadros emergentes al pasar el cursor.
- **Modo de navegación por teclado:** Muestra contornos de foco de alto contraste en todos los controles interactivos, pulsa `Escape` para cerrar ventanas, vistas previas, visores de imágenes o avisos, y activa opcionalmente la navegación 2D (`I`/`J`/`K`/`L` o flechas para Arriba/Izquierda/Abajo/Derecha en todas las páginas, `Enter` para abrir, `P` para vista previa en línea, `/` para buscar, `?` para ver los atajos). Las teclas de un solo carácter pueden desactivarse por separado para compatibilidad con lectores de pantalla.

## Estándares y prácticas de diseño

- Regiones semánticas (`<header>`, `<nav>`, `<main>`, `<footer>`) y un enlace **Saltar al contenido** al inicio de cada página.
- Contornos `:focus-visible` visibles y controles accesibles por teclado en menús, diálogos, carruseles y formularios de reseñas.
- Alternativas en Markdown plano (`/index.md`, `/tools/<id>/index.md`), APIs estructuradas y CLI (`npx toolindex`) para flujos de texto o tecnología de asistencia.
- Respeta la preferencia del sistema `prefers-reduced-motion` y desactiva la rotación animada de insignias en la vista simplificada.

## Limitaciones conocidas

- Las capturas de pantalla, GIFs de demostración y logotipos de terceros enviados por autores externos pueden variar en contraste o depender del texto `alt` proporcionado por el autor.
- Algunos marcos cosméticos comunitarios opcionales usan arte pixelado decorativo; activar la **Vista simplificada y legible** elimina las superposiciones decorativas en listados y perfiles.

## Informar un problema de accesibilidad

Si encuentras alguna barrera en `https://toolindex.org` o en la CLI, avísanos:

1. Abre un reporte en [GitHub Issues](https://github.com/OpenRootdev/toolindex/issues) indicando la URL de la página, el navegador o tecnología de asistencia y qué te impidió continuar.
2. Envía un correo a [hello@toolindex.org](mailto:hello@toolindex.org) si prefieres no usar GitHub.
