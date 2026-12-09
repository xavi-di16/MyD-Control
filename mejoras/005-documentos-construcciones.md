# MYD Control — Mejora N.º 005 · Documentos de Construcciones y Servicios

## Objetivo y alcance

Centralizar los presupuestos, informes, presentaciones comerciales y archivos de obra de MYD Construcciones y Servicios en una primera etapa operativa. Preparar la misma estructura para incorporar luego, en orden, MYD Care, MYD Saneamiento y MYD Obras Públicas y Licitaciones.

## Funcionamiento

En esta etapa, la biblioteca de Documentos abre con MYD Construcciones y Servicios. Mantiene las opciones para crear presupuestos e informes y permite consultar los archivos guardados. Los documentos vinculados a una obra se abren también desde su ficha, con referencia al mismo archivo. La unidad identifica a qué negocio pertenece cada documento, independientemente de su tipo y de si tiene obra asociada.

| Ubicación | Contenido |
| --- | --- |
| Documentos → Presupuestos | Presupuestos guardados, con vínculo a la obra cuando corresponda. |
| Documentos → Informes | Informes técnicos y de avance, consultables por obra o cliente. |
| Documentos → Presentaciones comerciales | Carpeta institucional, presentación comercial y presentación breve de servicios. Se guardan en su PDF original y pueden abrirse y compartirse. |
| Obras → [Obra] → Planos y archivos | Planos, proyecto completo, memorias y documentación de ejecución. Cuando se recibe una corrección, se conserva el historial y se identifica la revisión vigente. |

Conservar el acceso a **Archivos** y a los adjuntos recibidos por WhatsApp. En una etapa posterior, MYD Care podrá reutilizar Presupuestos e Informes y tener su propia sección de material comercial con propuesta, ficha de adhesión y folleto imprimible. Saneamiento y Obras Públicas y Licitaciones se incorporarán después.

## Flujo

```mermaid
flowchart LR
    A[MYD Construcciones y Servicios] --> B[Documentos]
    A --> C[Ficha de obra]
    B --> D[Presupuestos e informes]
    B --> E[Presentaciones comerciales]
    E --> F[Abrir o compartir por WhatsApp]
    C --> D
    C --> G[Planos y archivos]
    G --> H[Revisión vigente e historial]
```

## Previsualización

```text
Documentos · MYD Construcciones y Servicios
[Presupuestos] [Informes] [Presentaciones comerciales] [Archivos]

Presentación breve de servicios       [Abrir] [Compartir por WhatsApp]

Obra de ejemplo · Planos y archivos
Plano de instalaciones · Rev. 02     Vigente   [Abrir]
Plano de instalaciones · Rev. 01     Historial [Abrir]
```

## Ejemplos

- Desde el celular, abrir Presentaciones comerciales y compartir el PDF breve con el contacto elegido en WhatsApp. Cuando el navegador admita compartir archivos, ofrecer el PDF. Si se comparte un enlace, comprobar que el destinatario tenga acceso.
- Encontrar un informe de avance desde la biblioteca y desde la ficha de su obra. Ambas entradas abren el mismo archivo.
- Recibir una corrección del plano, guardar la revisión anterior y marcar explícitamente la nueva versión vigente para ejecutar.

## Requisitos de implementación

1. Reutilizar la biblioteca de `DocumentsPage.tsx`, el archivado existente en Drive y los vínculos por `workId`. Usar el identificador existente de Construcciones y Servicios (`construction`) donde corresponda. Conservar accesibles los documentos anteriores y evitar asignar automáticamente archivos de unidad incierta.
2. Permitir a un usuario autorizado cargar o registrar los tres PDF comerciales dentro de la aplicación. Guardar el título y la referencia al archivo. Los PDF de trabajo se cargan a través del almacenamiento de la aplicación.
3. Incorporar el acceso a planos y archivos desde la ficha de obra. Asociar las revisiones al plano correspondiente y mantener una sola revisión vigente por plano, seleccionada explícitamente. Aplicar los permisos de la obra al consultar o descargar.
4. Abrir el flujo de compartir mediante una acción explícita. Si el navegador no permite compartir el PDF, ofrecer descargarlo o compartir un enlace autorizado. Mantener el archivo privado por defecto y evitar cambiar sus permisos automáticamente.
5. Conservar los flujos existentes de creación, búsqueda y archivo de presupuestos e informes. Extender el modelo de unidad para futuras etapas, sin exigir que las demás unidades tengan archivos o flujos activos para usar Construcciones.

## Criterios de validación

- La biblioteca de Construcciones muestra los tres PDF con títulos diferenciados y permite abrirlos desde el celular.
- Se puede iniciar el envío de una presentación por WhatsApp con un PDF o un enlace que funcione para el destinatario autorizado. La descarga funciona como alternativa.
- Un presupuesto o informe vinculado se abre desde Documentos y desde la obra sin duplicarlo.
- Dos revisiones del mismo plano aparecen en la misma obra y se distingue cuál está vigente. Los usuarios sin acceso a esa obra quedan excluidos.
- Los archivos, presupuestos e informes existentes siguen accesibles tras el cambio.

## Registro de versiones

| Versión | Fecha | Estado |
| --- | --- | --- |
| 0.1 | 2026-12-09 | Especificación inicial de la primera etapa |
