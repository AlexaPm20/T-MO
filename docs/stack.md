# Stack tecnológico de T'MO

Resumen general de herramientas, dependencias y servicios del proyecto, con una idea de dónde se usa cada capa y para
qué. Revisado el **2 de diciembre de 2026** (versión **0.19.0**).

> **Versión para compartir:** [Word](Stack%20tecnol%C3%B3gico%20-%20T%27MO.docx) · [PDF](Stack%20tecnol%C3%B3gico%20-%20T%27MO.pdf).
> Esta página conserva además el **inventario detallado** como anexo técnico.

## Vista general

| Capa | Tecnología principal | Uso |
|---|---|---|
| Frontend | React 19, Vite 8, React Router 7 y TanStack Query 5 | Interfaz web, navegación, estado del servidor, caché y experiencia móvil. |
| Backend | Python 3.12, Django 6.1 y Django REST Framework 3.18 | API REST, autenticación JWT, permisos, reglas de negocio y OpenAPI. |
| Base de datos | PostgreSQL 17 | Datos del sistema; funciones, triggers, vistas y procedimientos almacenados. |
| Tiempo real | SSE con uvicorn y PostgreSQL LISTEN/NOTIFY | Eventos en vivo de la oficina virtual y avisos internos. |
| Inteligencia artificial | Ollama con `qwen3:4b-instruct` y ESP32 puente | El agente elige herramientas y argumentos; opcionalmente OpenAI u Ollama directo. |
| Voz | faster-whisper y Piper | Transcripción de voz del Stick y del navegador; síntesis de respuestas y saludos. |
| Documentos | Gotenberg + LibreOffice, pdfmake, SuperDoc, pdf.js y SheetJS | Word, PDF y hojas de cálculo: generación, conversión, vista rápida y descarga. |
| Oficina virtual | Three.js, React Three Fiber y Node + jsdom | Escena 3D, avatares, animaciones y director de la oficina por proyecto. |
| IoT | M5Stack StickS3 (ESP32-S3) con MicroPython 1.29 | Asistente físico: pantalla, voz, puente de IA, OTA y ajustes desde la web. |
| Archivos | Cloudinary opcional y almacenamiento local | Entregables, evidencias, perfiles y documentos; miniaturas y descargas seguras. |
| Infraestructura | Debian 13, Docker, Caddy, systemd y Tailscale | Servidor, HTTPS, servicios, contenedores, respaldos y acceso remoto. |
| CI/CD | GitHub Actions | Pruebas, lint, build, auditoría de seguridad y promoción de `dev` a `main`. |
| Servicios externos | Gmail SMTP, Google Calendar/Meet y Google Drive | Correos, reuniones virtuales con Meet y respaldo semanal. |

## Inventario detallado

Las secciones siguientes conservan versiones exactas, dependencias directas y transitivas, y el detalle de cada
servicio. Sirven de anexo técnico; para una presentación general, usa el documento Word o la tabla de arriba.

### Backend — producción

Dependencias de `Backend/requirements.txt`. Las marcadas como «transitiva» están fijadas para reproducibilidad aunque
el código no las importe directamente.

| Dependencia | Versión | Dónde se usa | Para qué |
|---|---:|---|---|
| Django | 6.1.2 | `Backend/config/`, apps, migraciones | Framework web, ORM, autenticación, migraciones y plantillas. |
| djangorestframework | 3.18.3 | `Backend/*/views.py`, `serializers.py` | API REST y serialización. |
| djangorestframework_simplejwt | 5.5.1 | `comun/autenticacion.py`, `usuarios/` | JWT de acceso (30 min) y refresh (1 día); sesión única. |
| drf-spectacular | 0.30.0 | `config/urls.py`, vistas | Esquema OpenAPI y Swagger en `/api/docs/`. |
| django-cors-headers | 4.9.0 | `config/settings.py` | CORS para la web y el proxy de Vite. |
| psycopg | 3.3.6 | `settings.py`, `basedatos/`, `agente/eventos_asgi.py` | Driver PostgreSQL; LISTEN/NOTIFY y SSE. |
| psycopg-binary | 3.3.6 | Igual que `psycopg` | Implementación binaria de libpq. |
| gunicorn | 23.0.0 | `deploy/tmo-gunicorn.service` | Servidor WSGI de producción (2 workers × 8 hilos). |
| uvicorn | 0.54.0 | `deploy/tmo-eventos.service` | Servidor ASGI para SSE de la oficina (puerto 8012). |
| httpx | 0.28.1 | `agente/chat.py`, `agente/proveedor_openai.py`, `documentos/conversion.py` | Cliente HTTP para Ollama directo, OpenAI y Gotenberg. |
| bcrypt | 5.0.0 | `settings.py` | Hash de contraseñas (`BCryptSHA256PasswordHasher`). |
| PyJWT | 2.15.1 | simplejwt | Codificación y validación de JWT. |
| python-docx | 1.2.0 | `documentos/hoja.py` | Genera el Word de reportes y minutas con campos, con el mismo formato que su PDF. |
| cloudinary | 1.46.3 | `comun/archivos.py`, `proyectos/descargas.py` | Subida opcional de archivos a Cloudinary. |
| bleach[css] | 6.4.0 | `proyectos/html.py` | Sanitización de HTML/CSS de descripciones. |
| pypdfium2 | 5.15.2 | `comun/archivos.py` | Miniatura de la primera página de un PDF. |
| Pillow | 13.0.0 | `comun/archivos.py` | Miniaturas de imágenes y corrección EXIF. |
| numpy | 2.5.4 | `analitica/servicio.py` | Arreglos numéricos para los modelos. |
| scikit-learn | 1.9.1 | `analitica/servicio.py` | Árbol de decisión, K-means, TF-IDF y métricas. |
| python-dotenv | 1.2.4 | `config/settings.py` | Carga de `Backend/.env`. |
| PyYAML | 6.0.3 | `agente/banco.py` | Banco de memoria y modismos en YAML; también lo usa drf-spectacular. |
| asgiref | 3.13.0 (transitiva) | Django | Utilidades ASGI. |
| sqlparse | 0.6.0 (transitiva) | Django | Parser SQL del ORM. |
| attrs | 26.1.0 (transitiva) | jsonschema | Clases de datos. |
| inflection | 0.5.1 (transitiva) | drf-spectacular | Pluralización y normalización. |
| jsonschema | 4.26.0 (transitiva) | drf-spectacular | Validación del esquema OpenAPI. |
| jsonschema-specifications | 2025.9.1 (transitiva) | jsonschema | Metaschemas. |
| referencing | 0.37.0 (transitiva) | jsonschema | Resolución de referencias. |
| rpds-py | 2026.9.1 (transitiva) | referencing | Estructuras persistentes. |
| uritemplate | 4.2.0 (transitiva) | drf-spectacular | Plantillas URI del esquema. |
| scipy | 1.18.1 (transitiva) | scikit-learn | Rutinas científicas. |
| joblib | 1.6.0 (transitiva) | scikit-learn | Paralelización y persistencia. |
| threadpoolctl | 3.7.0 (transitiva) | scikit-learn | Control de hilos nativos. |
| tinycss2 | 1.5.1 (transitiva) | bleach | Parser CSS para sanitización. |
| webencodings | 0.6.1 (transitiva) | bleach/tinycss2 | Codificaciones web. |

### Backend — desarrollo, pruebas y seguridad

| Herramienta | Versión | Dónde se usa | Para qué |
|---|---:|---|---|
| ruff | 0.17.6 | `Backend/ruff.toml`, CI y Seguridad | Lint Python y reglas de seguridad (`S`), longitud 120, target py312. |
| pip-audit | 2.10.1 | `.github/workflows/seguridad.yml` | Vulnerabilidades en dependencias Python. |
| Django test runner | Incluido en Django 6.1.2 | `Backend/*/tests.py`, `manage.py test` | Pruebas del backend (no se usa pytest). |
| `verificar.py` | Script propio | raíz | Versiones, pruebas, lint y build antes de integrar. |
| `iniciar_proyecto.py` | Script propio | raíz | Crea `.env` y `.venv`, instala, levanta PostgreSQL, migra, carga demo y arranca. |

### Voz — entorno aparte (`Backend/.venv-voz`)

No forma parte de gunicorn y `deploy/instalar.sh` no lo crea; se instala aparte.

| Dependencia | Versión | Dónde se usa | Para qué |
|---|---:|---|---|
| faster-whisper | 1.2.1 | `agente/transcriptor.py`, `transcriptor_navegador.py`, `voz.py` | Transcripción del Stick y del dictado web; modelo `base`, CPU, `int8`, 2 hilos. |
| piper-tts | 1.3.0 | `agente/locutor.py`, `saludo.py`, `voz.py` | Síntesis de voz; voz `es_MX-claude-high` por defecto. |
| ctranslate2 | 4.9.0 (transitiva) | faster-whisper | Motor de inferencia de Whisper. |
| onnxruntime | 1.32.0 (transitiva) | faster-whisper / Piper | Inferencia ONNX. |
| av (PyAV) | 19.0.2 (transitiva) | faster-whisper, dictado web | Decodifica webm/ogg/mp4; incluye FFmpeg empaquetado. |
| tokenizers | 0.23.3 (transitiva) | faster-whisper | Tokenización. |
| huggingface-hub | 2.4.0 (transitiva) | faster-whisper / Piper | Descarga y caché de modelos. |
| numpy | 2.5.5 (transitiva) | transcripción | Arreglos de audio. |
| tqdm | 4.70.1 (transitiva) | faster-whisper | Barras de progreso. |
| filelock | 4.2.12 (transitiva) | caché de modelos | Bloqueo de caché. |
| fsspec / hf-xet | 2026.9.0 / 1.8.0 (transitivas) | Hugging Face | Sistema de archivos virtual y transferencia optimizada. |
| flatbuffers / protobuf | 25.12.19 / 7.36.2 (transitivas) | onnxruntime | Serialización. |
| truststore | 0.10.5 (transitiva) | Hugging Face | Certificados TLS. |
| Modelo Whisper `base` | `base` | `VOZ_WHISPER_MODELO` | Modelo de transcripción por defecto (caché en `Backend/voces/hf`). |
| Voz Piper `es_MX-claude-high` | `es_MX-claude-high` | `VOZ_HABLA_MODELO` | Voz de respuestas y saludos. |
| Voz Piper `es_ES-davefx-medium` | `es_ES-davefx-medium` | alternativa de `locutor.py` | Voz alterna. |

### Frontend — producción

Versiones resueltas de `Frontend/package-lock.json`.

| Dependencia | Versión | Dónde se usa | Para qué |
|---|---:|---|---|
| react / react-dom | 19.3.1 | Todo `Frontend/src/` y `ServidorOficina/` | Biblioteca de UI y renderizado. |
| react-router-dom | 7.18.5 | `App.jsx`, layout, auth, módulos | Ruteo SPA y transiciones. |
| @tanstack/react-query | 5.105.0 | `conexion/`, páginas y modales | Estado del servidor, caché y mutaciones. |
| @tanstack/react-query-persist-client | 5.105.0 | `main.jsx` | Persistencia de la caché de consultas. |
| @tanstack/query-async-storage-persister | 5.105.0 | `conexion/cache.js` | Adaptador de almacenamiento asíncrono. |
| idb-keyval | 6.2.2 | `conexion/cache.js` | Caché en IndexedDB (24 h). |
| @fontsource/plus-jakarta-sans | 5.3.0 | `main.jsx`, `utilidades/pdf.js` | Fuente de la interfaz y de los PDF, incluida en el build. |
| lucide-react | 1.57.0 | Toda la UI | Iconos SVG. |
| pdfjs-dist | 6.5.438 | `documentos/VisorPdf.jsx` | Vista rápida del PDF del servidor con zoom de 50 a 300 % y «Ajustar al ancho»; se carga bajo demanda. |
| dompurify | 3.4.17 | `proyectos/htmlPermitido.js` | Sanitización de HTML en el navegador. |
| pdfmake | 0.3.13 | `utilidades/pdf.js`, PDF de documentos y conocimiento | Generación de PDF en el navegador. |
| html-to-pdfmake | 2.5.36 | `utilidades/pdf.js` | Convierte HTML de documentos a nodos pdfmake. |
| superdoc | 2.21.0 | `utilidades/word.js`, `EditorWord.jsx`, documentos | Edición de Word `.docx`; se carga solo al editar. La vista rápida y el PDF de los Word usan `pdfjs-dist` y Gotenberg. |
| xlsx (SheetJS) | 0.20.3 (tarball oficial) | `VistaPreviaHoja.jsx`, `presentacion/preparar.js` | Lectura y vista previa de `.xlsx`, `.xls`, `.csv` y `.ods`; no se usa para exportar. |
| three | 0.187.0 | `modulos/oficina/*` | Motor 3D de la oficina. |
| @react-three/fiber | 9.8.2 | `modulos/oficina/*` | Renderizador React para Three.js. |
| esptool-js | 0.7.0 | `modulos/agente/InstalarStick.jsx` | Flasheo del Stick por Web Serial (Chrome/Edge). |

#### Transitivas npm relevantes

| Dependencia | Versión | Dónde se usa | Para qué |
|---|---:|---|---|
| @superdoc/docx-engine | 0.20.0 | SuperDoc | Motor DOCX. |
| pdfjs-dist (SuperDoc) | 5.7.284 | SuperDoc | Renderizado de PDF interno de SuperDoc; la vista rápida usa la 6.5.438 directa. |
| vue | 3.5.44 | SuperDoc | Runtime interno de SuperDoc; la app sigue siendo React. |
| yjs / @hocuspocus/provider | 13.6.33 / 2.15.3 | SuperDoc | Modelo colaborativo interno. |
| konva | 10.9.0 | SuperDoc | Canvas interno. |
| pdfkit / fontkit | 0.20.2 / 2.0.4 | pdfmake | Generación y fuentes de PDF. |

### Frontend — desarrollo y build

| Herramienta | Versión | Dónde se usa | Para qué |
|---|---:|---|---|
| vite | 8.3.5 | `npm run dev`, `npm run build`, `vite.config.js` | Servidor de desarrollo y build. |
| @vitejs/plugin-react | 6.1.2 | `vite.config.js` | JSX, Fast Refresh y transformación React. |
| oxlint | 1.90.0 (declarado `^1.89.0`) | `npm run lint`, `.oxlintrc.json`, CI | Lint de JavaScript/React. |
| jsdom | 27.4.0 | `ServidorOficina/src/servidor.mjs`, CI | DOM headless para ejecutar la oficina en Node. Aunque está en `devDependencies`, el servicio de producción lo necesita. |
| @types/react / @types/react-dom | 19.3.0 | editor/IDE | Tipos de React. |
| Node `zlib` | Incluido en Node | `scripts/comprimir.mjs` | Precompresión Brotli/gzip del build. |
| `auditar:oficina` | Script propio | `scripts/auditar-oficina.mjs` | Auditoría de plano, rutas y geometría. |
| `node --test` | Incluido en Node | `src/modulos/oficina/*.test.js` | Seis pruebas de la oficina. |

### Base de datos

| Componente | Versión | Dónde se usa | Para qué |
|---|---:|---|---|
| PostgreSQL | 17.x (`postgres:17`, sin revisión fija) | `Backend/docker-compose.yml`, CI, `settings.py` | Base relacional `gestion_equipos`. |
| Contenedor `gestion_equipos_db` | Imagen `postgres:17` | `Backend/docker-compose.yml` | Base local/producción en `127.0.0.1:${DB_PORT}`, volumen `pgdata`, límite 384 MB. |
| `pg_dump` / `pg_restore` | Incluidos en PostgreSQL 17 | `deploy/respaldar.sh`, `deploy/restaurar.sh` | Respaldos `-Fc` y restauración. |
| `Backend/basedatos/sql/` | 17 archivos SQL | Migraciones de `basedatos` | Funciones, triggers, vistas y procedimientos: reglas de negocio. |
| Canales LISTEN/NOTIFY | `tmo_recordatorios`, `tmo_oficina` | `0016_recordatorios_notify.sql`, `agente/eventos_asgi.py` | Despertar recordatorios y publicar eventos de oficina. |
| `Database/*.sql` | Scripts históricos | `Database/` | Referencia; no crean la base actual. |

### IoT y firmware

| Componente | Versión | Dónde se usa | Para qué |
|---|---:|---|---|
| M5Stack StickS3 / ESP32-S3 | Hardware | `IoT/micropython/` | Pantalla, botones, micrófono y bocina; también es puente de IA. |
| MicroPython | 1.29.0 (`ESP32_GENERIC_S3`, `SPIRAM_OCT`) | `Frontend/public/firmware/`, `InstalarStick.jsx` | Runtime del Stick. |
| Firmware T'MO | Hash SHA-256 de 12 hex | `IoT/micropython/` | `boot.py`, `main.py`, `tmo/`; versión para OTA. |
| Módulos MicroPython | Incluidos | `tmo/*` | `machine`, `network`, `ssl`, `socket`, `ntptime`, `_thread`, `framebuf`, `I2S`, `I2C`, `PWM`, `SPI`, `hashlib`, `json`, `os`, `sys`, `gc`, `time`, `select`, `array`, `struct`, `math`, `esp`. |
| Certificado ISRG Root X1 | Válido 2015-06-04 a 2035-06-04 | `tmo/isrg_raiz.pem` | Validar HTTPS de Let's Encrypt/Tailscale. |
| Códec ES8311 / PMIC M5PM1 | Hardware | `tmo/placa.py` | Audio 16 kHz/22.05 kHz y gestión de energía. |
| mpremote | Sin versión fijada | `IoT/laptop/`, `IoT/README.md` | Copiar archivos, reiniciar y ejecutar en el Stick por USB. |
| esptool + pyserial | Sin versión fijada | `IoT/ACTIVAR_ESP.md` | Recuperación y lectura de MAC. |
| esptool-js | 0.7.0 | `InstalarStick.jsx` | Flasheo desde Chrome/Edge por Web Serial. |
| Modelos GLB de oficina | Kenney/KayKit (CC0) | `oficina/modelos/` | Muebles y vegetación de la oficina 3D. |

### Infraestructura, servicios y CI/CD

| Componente | Versión | Dónde se usa | Para qué |
|---|---:|---|---|
| Debian | 13 | `deploy/README.md` | SO del servidor y del equipo de respaldo. |
| systemd | Incluido en Debian | `deploy/*.service`, `deploy/*.timer` | Servicios y timers. |
| Caddy | Sin versión fijada (comentario menciona 2.6) | `deploy/tmo.caddy`, `instalar.sh` | Sirve `dist`, `/static`, `/media`; proxy a gunicorn, SSE y `/puente-ia/`. |
| Tailscale + Funnel | Sin versión fijada | `deploy/README.md` | HTTPS público y SSH por tailnet. |
| gunicorn | 23.0.0 | `tmo-gunicorn.service` | API en `127.0.0.1:8000`, 2 workers × 8 hilos, timeout 120. |
| uvicorn | 0.54.0 | `tmo-eventos.service` | SSE en `127.0.0.1:8012`. |
| Gotenberg + LibreOffice | 8.40.0 (imagen `tmo-convertidor:8.40.0`) | `Backend/convertidor/`, `Backend/docker-compose.yml` | Convierte los Word de reportes y minutas a PDF; contenedor `tmo_convertidor` en `127.0.0.1:3010`, tope 1 GB, fuentes Carlito/Caladea/Liberation/Plus Jakarta Sans. |
| Docker + Compose | Sin versión fijada | `iniciar_proyecto.py`, `instalar.sh` | Contenedores PostgreSQL y Gotenberg. |
| uv | Sin versión fijada | `instalar.sh` | Crear `.venv` con Python 3.12 e instalar requirements. |
| nvm | Sin versión fijada | `instalar.sh`, `tmo-oficina-control.service` | Cargar Node 22. |
| rclone | Sin versión fijada | `deploy/respaldar.sh` | Respaldos a Google Drive (`gdrive-tmo`). |
| OpenSSL CLI | Sin versión fijada | `instalar.sh` | Generar `OFICINA_SIM_TOKEN` y clave de Caddy. |
| ufw / fail2ban / auditd | Incluidos en Debian | `deploy/README.md` | Firewall, protección SSH y auditoría. |
| GitHub Actions checkout / setup-python / setup-node | v5 | `.github/workflows/` | CI y Seguridad. |
| CodeQL Action | v4 | `seguridad.yml` | Análisis estático Python y JavaScript. |
| gitleaks | 8.30.1 | `seguridad.yml` | Búsqueda de secretos en todo el historial. |
| Vigía | Workflow propio | `vigia.yml` | Revisa web y API cada 15 min; salta 06:00–12:10 de Tijuana. |
| Servicios systemd | `tmo-gunicorn`, `tmo-eventos`, `tmo-notificaciones`, `tmo-avisos`, `tmo-evidencias`, `tmo-recordatorios`, `tmo-respaldo`, `tmo-oficina-control` | `deploy/` | API, SSE, correos, avisos, evidencias, recordatorios, respaldos y oficina. |
| Contenedor `tmo_convertidor` | Gotenberg 8.40.0 | `Backend/docker-compose.yml`, `instalar.sh` | Conversión Word → PDF y caché privada en `Backend/privado/pdf/`. |

### Servicios externos e IA

| Servicio | Versión / modelo | Dónde se usa | Para qué |
|---|---|---|---|
| Ollama | Sin versión fijada; `qwen3:4b-instruct` | `agente/puente.py`, `chat.py`, `deploy/tmo.caddy` | IA local en `127.0.0.1:11434`; Caddy expone `/puente-ia/` con `X-Puente-Clave`. |
| Modelo del chat web | `qwen3:4b-instruct-2507-q4_K_M`, contexto 8192 | `.env.example`, `chat.py` | Opción de Ollama directo (`IA_OLLAMA_URL`). |
| OpenAI API | `gpt-5.4` por defecto | `agente/proveedor_openai.py` | Alternativa opcional (`IA_PROVEEDOR_WEB=openai`). |
| Hugging Face Hub | `huggingface_hub` 2.4.0 | transcripción y Piper | Descarga y caché de modelos. |
| Cloudinary | SDK 1.46.3; SaaS | `comun/archivos.py` | Almacenamiento opcional; en producción se usa `Backend/media`. |
| Gmail SMTP | `smtp.gmail.com:587` | `config/settings.py`, `comun/correo.py` | Verificación, recuperación, invitaciones, avisos y recordatorios. |
| Google Calendar API | v3, OAuth 2.0, scope `calendar.events` | `reuniones/google.py` | Eventos y enlaces de Meet. |
| Google Drive | rclone remoto `gdrive-tmo` | `deploy/respaldar.sh` | Copias semanales. |
| Tailscale Funnel | Cliente sin versión fijada | `deploy/README.md` | HTTPS público sin abrir puertos. |
| espeak-ng | Incluido con Piper; versión no verificada | `locutor.py` | Fonemas para la síntesis. |
| FFmpeg | Incluido en PyAV 19.0.2; versión no verificada | dictado web | Decodificación de audio. |

### Requisitos de sistema

| Requisito | Versión | Notas |
|---|---:|---|
| Python | 3.12+ | CI y despliegue usan 3.12; Django 6.1.2 exige >= 3.12. |
| Node.js | 20.19+ / 22.12+ / 24+ | CI y despliegue usan Node 22. |
| PostgreSQL | 17.x | Contenedor Docker; `DB_PORT` configurable. |
| Docker + Compose | Sin versión fijada | PostgreSQL y Gotenberg; no hay Dockerfile de la app. |
| Sistema operativo del servidor | Debian 13 | Caddy, systemd, Tailscale y rclone se instalan aparte. |

### Lo que no se usa

- No hay Redis, Celery, Nginx, Kubernetes, S3, SendGrid ni WebSockets. Las tareas programadas son systemd timers +
  comandos `manage.py`; los eventos en vivo son SSE sobre PostgreSQL `LISTEN/NOTIFY`.
- No hay Dockerfile de la aplicación ni archivo `VERSION` independiente: la versión vive en `package.json`,
  `SPECTACULAR_SETTINGS['VERSION']` y `CHANGELOG.md`.
- No se usa ESLint, Prettier, TypeScript, Vitest, Jest, Playwright ni Cypress. El frontend se valida con oxlint, build,
  `auditar:oficina` y las pruebas Node de la oficina.
- `xlsx` se usa para **leer y previsualizar** hojas, no para exportar; la exportación tabular de analítica es CSV del
  servidor.

### Notas de mantenimiento

1. Al cambiar una dependencia, actualiza `requirements*.txt` o `package.json`/`package-lock.json` y este documento.
2. Las versiones de infraestructura sin fijar (Caddy, Ollama, Tailscale, rclone, uv, nvm, Docker) deben verificarse en
   el servidor antes de asumir una versión.
3. `deploy/backend.env.ejemplo` puede ir detrás de `settings.py` (por ejemplo, `IA_MODELO`); la referencia vigente es
   `Backend/config/settings.py` y `docs/agent-tools.md`.
4. El entorno `.venv-voz` se crea aparte con Python 3.12; no lo instala `deploy/instalar.sh`.
5. El convertidor usa `CONVERTIDOR_URL` (`http://127.0.0.1:3010` por defecto) y guarda los PDF en `PDF_ROOT`
   (`Backend/privado/pdf/`, fuera de `media/` y fuera del respaldo). `instalar.sh` construye y levanta
   `tmo_convertidor` junto con PostgreSQL; sin él, la descarga PDF de un Word responde 503, pero el resto de la app
   sigue funcionando.
