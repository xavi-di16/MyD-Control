<!-- README.md -->
# MYD Control · Sistema Integral de Gestión Administrativa, Operativa y Financiera

**MYD Control** es una Single Page Application (SPA) desarrollada con **React, TypeScript, Firebase y AWS SES (vía Vercel Functions)**. Combina todos los requerimientos técnicos del **Proyecto Integrador del Módulo 4** (Gestor Estratégico de Tareas con persistencia en la nube, autenticación y notificaciones por correo) con las necesidades reales de gestión de obras, jornales de empleados, caja financiera, presupuestos y cierres semanales en PDF.

---

## 🌐 Demo en Producción
- **URL Pública (Vercel):** `https://myd-control.vercel.app` *(Reemplazar por tu URL final tras el deploy)*

---

## 🏗️ Decisiones Arquitectónicas y Estructura por Capas

El proyecto se diseñó siguiendo una arquitectura modular por capas para separar claramente la interfaz de usuario de la lógica de negocio y el acceso a datos:

```text
MYD_CONTROL/
├── api/
│   └── reports/
│       └── send-email.ts          # Vercel Serverless Function con AWS SES SDK
├── src/
│   ├── components/                # Componentes UI reutilizables y desacoplados
│   │   ├── layout/MainLayout.tsx  # Navegación responsive Mobile-First
│   │   └── tasks/                 # TodoForm.tsx, TodoList.tsx y sus tests
│   ├── contexts/
│   │   └── AuthContext.tsx        # Estado global de sesión con onAuthStateChanged
│   ├── hooks/
│   │   └── useTasks.ts            # Custom hook con suscripción onSnapshot y cleanup
│   ├── pages/                     # Vistas principales (Auth, Dashboard, Tasks, Works, Employees, Finance, Documents, Reports)
│   ├── routes/
│   │   └── RequireAuth.tsx        # Protección de rutas privadas sin parpadeos de sesión
│   ├── services/                  # Capa de integración externa (Firebase, Firestore, Email API)
│   ├── types/
│   │   └── index.ts               # Contratos e interfaces TypeScript estrictas (sin uso de any)
│   └── utils/
│       └── calculations.ts        # Funciones puras para cálculo de jornales y rentabilidad
├── firestore.rules                # Reglas de aislamiento de datos por userId
└── vite.config.ts                 # Configuración de Vite, Tailwind CSS y Vitest
## Perfiles, PDFs y Google Calendar

Publicá `firestore.rules` en el proyecto de Firebase que usa producción antes de activar esta versión. Las reglas permiten que una cuenta de empleado lea sus tareas personales y las asignadas a su ficha. Los empleados pueden cambiar el estado de las tareas asignadas. La información de administración queda disponible en las cuentas administradoras.

- **Empleados.** En **Nómina**, abrí la ficha de la persona, elegí **Invitar** y compartí el enlace privado. El enlace habilita una ficha, vence en siete días y se puede usar una sola vez. El empleado crea su cuenta o inicia sesión y confirma la ficha al abrirlo.
- **Documentos.** Elegí **Crear un presupuesto** o **Crear un informe**. Al guardar un presupuesto, se archiva en Drive como **Obras / Cliente / Nombre de la obra.pdf**. Los presupuestos vinculados aparecen en su trabajo. En **Documentos guardados** se puede buscar presupuestos e informes y abrir su PDF en Drive. Los cobros se registran desde **Importes de la obra**.
- **Cierres.** Elegí el período, agregá observaciones y guardá el PDF. **Historial de avances** conserva cada cierre y su enlace de Drive. El correo y el PDF comparten las cifras de Caja MYD y las tareas del período.

### Configurar Calendar y Drive en Vercel

Habilitá **Google Calendar API** y **Google Drive API** en Google Cloud. Usá el mismo cliente OAuth de tipo **Aplicación web** y registrá ambas URI de redirección en la tabla. Si la pantalla de consentimiento está en modo de prueba, agregá la cuenta de Sergio a los usuarios de prueba. Drive solicita acceso únicamente a los archivos creados o autorizados para la aplicación.

Configurá estas variables de servidor en Vercel.

| Variable | Valor |
| --- | --- |
| `GOOGLE_CALENDAR_CLIENT_ID` | ID del cliente OAuth web |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | Secreto del cliente OAuth web |
| `GOOGLE_CALENDAR_REDIRECT_URI` | `https://myd-control.vercel.app/api/calendar/google` |
| `GOOGLE_DRIVE_REDIRECT_URI` | `https://myd-control.vercel.app/api/documents/google` |
| `GOOGLE_CALENDAR_TOKEN_KEY` | Una clave aleatoria de 32 bytes en Base64, por ejemplo con `openssl rand -base64 32` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | JSON de una cuenta de servicio del proyecto de producción con acceso de lectura y escritura a Firestore |

El servidor usa Node.js 24 y el proyecto indicado en `VITE_FIREBASE_PROJECT_ID`. Guardá las credenciales en las variables de Vercel para **Production** y volvé a desplegar. Conservá la misma clave de cifrado mientras existan conexiones activas. El resumen por correo también usa Firebase Admin y las variables `GMAIL_USER` y `GMAIL_APP_PASSWORD`.

Después de desplegar, Sergio autoriza su cuenta desde **Configuración → Conectar mi Google Calendar**. Las tareas pendientes con fecha que estén sin asignar o asignadas a su ficha **Propietario** generan eventos a las 09:00 de Argentina y un aviso 30 minutos antes. Las modificaciones de las tareas se reflejan en el calendario al sincronizar. Los avisos de eventos ya sincronizados los entrega Google Calendar aun con MyD Control cerrado.

Para archivar PDF, Sergio elige **Conectar Google Drive** en **Configuración**. Los presupuestos actualizan el mismo archivo al volver a guardarse. Los cierres se guardan como entradas separadas en la carpeta **Informes y Cierres**.

### Carga desde WhatsApp

1. En una app de **Meta for Developers** con WhatsApp Business Cloud API, agregá el número que va a atender el bot. En Vercel → Environment Variables → Production, cargá `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` (con permiso para enviar mensajes desde ese número), `WHATSAPP_APP_SECRET` y un valor aleatorio propio en `WHATSAPP_VERIFY_TOKEN`. Cargá el número del bot en formato internacional en `WHATSAPP_PUBLIC_NUMBER` para habilitar el enlace directo. Conservá la configuración de Firebase Admin y de Google Drive de la app.
2. Volvé a desplegar producción. En la configuración del webhook de Meta, usá `https://myd-control.vercel.app/api/whatsapp/webhook` y el mismo token de verificación. Suscribí el campo `messages`. Si usás el número de prueba de Meta, agregá el número de Sergio como destinatario autorizado en ese entorno.
3. En la web, abrí **Configuración → WhatsApp → Vincular mi número** desde la cuenta administradora. Mandá el código de un solo uso desde el número personal autorizado y escribí **menú**. Podés revocar el número desde esa misma sección.

Los datos se guardan en la misma cuenta de MYD Control y se consultan desde la web. Los presupuestos, informes, cierres y adjuntos requieren una cuenta de Google Drive conectada. Los PDF y las fotos que ya existen se suben por separado en **Documentos → Archivos**. Alojan una copia privada en Drive. El bot admite PDF, JPEG y PNG de hasta 10 MB. El token de acceso de servidor y el secreto de la app se configuran únicamente en Vercel.

Se puede activar una política TTL de Firestore en el campo `expiresAt` de los grupos `whatsappDrafts`, `whatsappLinkCodes` y `whatsappReceipts` para eliminar registros temporales vencidos. Los códigos y borradores se validan por vencimiento en el servidor aunque la política todavía no esté habilitada.
