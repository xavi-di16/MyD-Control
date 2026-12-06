# MYD Control — Mejora N.º 002 · Logo e íconos de la aplicación

## Objetivo

Usar la identidad visual de MYD Control en el acceso a la aplicación, la pestaña del navegador y el acceso directo desde la pantalla de inicio del celular.

## Funcionamiento

La referencia es el logo propuesto en el chat de desarrollo: fondo negro, marco amarillo redondeado, techo amarillo, letras grandes «MYD» y una franja con la palabra «CONTROL». Usar la composición completa en la pantalla de inicio de sesión. Para tamaños reducidos, preparar una variante cuadrada con el techo y «MYD», con suficiente margen para el recorte del sistema.

## Superficies y archivos

| Superficie | Variante | Punto de integración |
| --- | --- | --- |
| Inicio de sesión | Logo completo | Revisar los usos de `BrandMark` en `src/pages/auth/LoginPage.tsx` y su componente compartido |
| Pestaña del navegador | Ícono simplificado | `public/favicon.svg` y referencia en `index.html` |
| Acceso directo en el celular | Ícono simplificado con margen | Agregar el recurso para la pantalla de inicio y verificar qué formato requiere cada navegador contemplado |

El ícono móvil está pensado para un acceso directo web. La incorporación de un manifiesto, si hace falta para anunciar los íconos, no implica agregar funciones sin conexión.

## Flujo

```mermaid
flowchart LR
    A[Logo de referencia] --> B[Logo completo]
    A --> C[Ícono simplificado]
    B --> D[Inicio de sesión]
    C --> E[Pestaña del navegador]
    C --> F[Pantalla de inicio del celular]
```

## Previsualización esquemática

```text
Inicio de sesión         Pestaña / acceso directo
┌──────────────┐         ┌───────┐
│    /\/\      │         │  /\   │
│     MYD      │         │  MYD  │
│   CONTROL    │         └───────┘
└──────────────┘
```

## Ejemplos de uso

- Al abrir `/login` desde el celular, se ve el logo completo sin recorte encima del formulario.
- Al abrir varias pestañas, se reconoce la de MYD Control por el ícono negro y amarillo.
- Si el navegador permite agregar el sitio a la pantalla de inicio, el acceso directo muestra el ícono simplificado.

## Requisitos de implementación

1. Conseguir el archivo fuente del logo compartido y preparar las dos variantes a partir de esa referencia. La imagen original vive en el chat y queda pendiente adjuntarla al trabajo de implementación.
2. Mantener proporciones, contraste y márgenes. Probar el favicon a 16 y 32 píxeles y ajustar el dibujo si los detalles se pierden.
3. Reutilizar los puntos de integración existentes y revisar los otros usos del componente de marca antes de cambiarlo. Cuando el logo aparezca junto a un texto equivalente, usar un atributo alternativo vacío para evitar la repetición en lectores de pantalla.
4. Confirmar los tamaños, formatos y referencias para los navegadores móviles que se validen.

## Criterios de validación

- El logo completo se ve sin deformación en `/login` en escritorio y celular.
- El favicon se carga sin error y se distingue en una pestaña a tamaño real.
- El acceso directo usa la variante simplificada y conserva el techo y «MYD» dentro del recorte del sistema.
- Los cambios de marca conservan el funcionamiento del formulario de inicio de sesión y la compilación del proyecto.

## Registro de versiones

| Versión | Fecha | Estado |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Especificación inicial para revisión e implementación |
