# Lista de requisitos

Un directorio abierto de habilidades, servidores MCP, CLI, API, bibliotecas, complementos, flujos de trabajo y harnesses para agentes de IA. Cada ficha enlaza al origen y explica configuración, licencia o condiciones y alcance de la revisión.

## Formas de añadir una herramienta

1. **Envía un pull request** (recomendado)
2. **Envía en el sitio web**
3. **Envía a través de tu agente** (MCP o CLI)
4. **Abre un issue** (solo como alternativa)

## 1. Envía un pull request

Un pull request añade un archivo, `data/listings/<id>.json`. Puedes hacerlo todo en la web de GitHub, y te convierte en colaborador.

1. **Abre [la página de nuevo archivo](https://github.com/OpenRootdev/toolindex/new/main/data/listings).** GitHub crea una copia (un fork) para ti.
2. **Llama al archivo `<id>.json`.** El id usa minúsculas, números y guiones, como `my-tool`, y no puede existir ya.
3. **Pega [el archivo de ejemplo](https://github.com/OpenRootdev/toolindex/blob/main/docs/listing.example.json)** y rellénalo. [AGENTS.md](../../../AGENTS.md) explica cada campo.
4. **Propón el cambio**, luego **Create pull request**, y marca la lista de comprobación.
5. **Espera la revisión.** Primero se ejecutan comprobaciones automáticas; después un mantenedor revisa y fusiona. El listado se publica con el siguiente despliegue.

### Imágenes y GIF

Los logotipos, capturas de pantalla y GIF de demostración son opcionales, pero **muy recomendables**: ayudan a entender de un vistazo qué hace tu herramienta. Para añadir capturas de pantalla o un GIF de demostración, arrastra los archivos a la descripción del pull request. GitHub sube cada uno e inserta un enlace que empieza por `https://github.com/user-attachments/assets/`. Copia esos enlaces en `media` en tu archivo, cada uno con un texto `alt` breve, y confirma el cambio en el mismo pull request. También sirven enlaces a imágenes de tu propio repositorio o release. Hasta 6 elementos.

```json
"media": [
  {"url": "https://github.com/user-attachments/assets/…", "alt": "The tool answering a question in the terminal"}
]
```

## 2. Envía en el sitio web

Crea una cuenta, verifica tu correo y elige un nombre de creador. Personaliza tu nombre, biografía, sitio web y avatar opcional. Tú decides si tu perfil es público e indexable.

Guarda un borrador privado y solicita revisión. Los logotipos, capturas y GIF de demostración son opcionales, pero muy recomendables. Sigue el estado y los comentarios en tu cuenta. Solo las revisiones aprobadas se publican; los cambios requieren otra revisión mientras la versión aprobada anterior sigue visible.

[Cuenta](https://toolindex.org/account/) · [Guía](https://toolindex.org/submit/)

## 3. Envía a través de tu agente

Conecta un agente al endpoint MCP o usa la CLI (`npx toolindex`). En el primer uso, el navegador abre el inicio de sesión o la creación de cuenta y una pantalla de permiso explícita. El agente puede gestionar tu perfil, borradores y solicitudes de revisión. No puede aprobar ni publicar un envío.

[MCP y CLI](https://toolindex.org/developers/)

## 4. Abre un issue

Solo si nada de lo anterior funciona: abre un issue con el formulario de envío.

## Lista de requisitos

Describe la tarea, origen o documentación oficial, tipo, categoría, versión, licencia o condiciones, instalación o conexión, autenticación y costes. Nunca incluyas secretos.

[JSON example](../../listing.example.json)

## Revisión y propiedad

Solo el propietario edita o retira una propuesta. Solo un revisor verificado y configurado expresamente puede publicarla. La evidencia pública tiene un alcance concreto y no garantiza todos los modelos o plataformas. Los rechazos y propuestas pendientes son privados.

## Contribuciones al código

Las contribuciones al código siguen siendo bienvenidas. Las fichas iniciales y registros de revisión e insignias permanecen en el repositorio; no modifiques los registros de los mantenedores al proponer una herramienta.

```sh
python scripts/catalog.py validate
python -m unittest discover -s tests -v
python scripts/validate_i18n.py
npm ci --prefix backend
python scripts/catalog.py build
npm test --prefix backend
```

[README.md](README.md) · [Backend](../../../backend/README.md) · [Badge program](docs/badge-program.md)
