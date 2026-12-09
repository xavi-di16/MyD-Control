# MYD Control — Mejora N.º 003 · Feriados y días sin actividad en presentismo

## Objetivo

Registrar manualmente los feriados y los días sin actividad en el presentismo de los empleados, y distinguirlos de las ausencias.

## Funcionamiento

En Nómina, al marcar el presentismo de un empleado para una fecha, ofrecer «Feriado» y «No se trabajó» junto con «Presente», «Ausente» y «Media jornada». La persona que carga el presentismo elige la opción para cada empleado y fecha. La selección se guarda, queda visible al volver a la semana y se puede corregir mediante el mismo flujo de edición. Se usa «No se trabajó» cuando no hubo jornada para esa persona, por ejemplo porque faltó trabajo o se suspendió la actividad por lluvia. «Ausente» se usa cuando se esperaba que la persona trabajara y no asistió. «Feriado» identifica los días que se registran como feriado. Ambas opciones nuevas se marcan manualmente.

## Módulos y estados

| Componente | Cambio |
| --- | --- |
| Presentismo semanal | Mostrar «Feriado» (F) y «No se trabajó» (N/T), con el nombre completo disponible en la vista compacta |
| Registro de asistencia | Guardar estados específicos para feriado y día sin actividad, separados de ausente y pendiente |
| Resúmenes y liquidación | Distinguir ambos estados en los resúmenes de asistencia. La marca registra el motivo de la jornada sin actividad y por sí sola no computa tiempo trabajado |

## Flujo

```mermaid
flowchart LR
    A[Seleccionar fecha y empleado] --> B[Marcar Feriado o No se trabajó]
    B --> C[Guardar el estado en la semana]
    C --> D[Mostrar el estado al volver a consultar]
```

## Previsualización

```text
Nómina · Presentismo semanal
Empleado de ejemplo · 08/12/2026

[ Presente ] [ Ausente ] [ Media jornada ] [ Feriado ] [ No se trabajó ✓ ]
```

## Ejemplo práctico

Si el 8 de diciembre es feriado para el registro de un empleado, se selecciona «Feriado» en esa fecha. Al volver a la semana, el día figura como «Feriado» y se distingue de otro día que se marcó «Ausente».

Si el jueves no hubo trabajo para una persona, se marca «No se trabajó». Si el viernes había una jornada prevista y esa persona faltó, se marca «Ausente». Si el jueves trabajó media jornada, corresponde «Media jornada».

## Requisitos de implementación

1. Agregar ambos estados al tipo `AttendanceStatus` y revisar su persistencia en `attendanceService.ts`, incluidas las validaciones de Firestore que apliquen.
2. Integrar las opciones en `AttendanceWeek.tsx` mediante el flujo de selección existente. Darles nombres accesibles y un indicador de selección que se entienda sin depender del color.
3. Revisar los lugares que leen el registro semanal para que ambos estados se conserven y se muestren correctamente. Mantener la compatibilidad con las semanas anteriores.
4. Verificar que ambos estados se distingan de una ausencia y se excluyan del cómputo de tiempo trabajado y del costo de obra por jornales trabajados. Una regla de remuneración requiere una definición aparte.

## Criterios de validación

- «Feriado» y «No se trabajó» aparecen en el mismo control que los otros estados, también en el celular. En la vista compacta, «N/T» identifica «No se trabajó».
- Se pueden elegir y guardar ambos estados para un empleado y una fecha. La selección sigue visible después de recargar la aplicación.
- Se puede corregir el estado sin alterar registros de otros empleados o fechas.
- Feriado, No se trabajó, Ausente y Pendiente se distinguen entre sí. Ninguna fecha se marca automáticamente.
- Los registros previos siguen funcionando y Presente, Ausente y Media jornada conservan su comportamiento.

## Registro de versiones

| Versión | Fecha | Estado |
| --- | --- | --- |
| 0.1 | 2026-12-08 | Especificación inicial |
| 0.2 | 2026-12-08 | Agrega el estado manual «No se trabajó» (N/T) |
| 0.3 | 2026-12-09 | Estados integrados en el selector semanal y el detalle de días sin actividad |
