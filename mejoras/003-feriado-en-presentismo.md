# MYD Control — Mejora N.º 003 · Feriado en presentismo

## Objetivo

Registrar manualmente qué días fueron feriados en el control de presentismo de los empleados y distinguirlos de las ausencias.

## Funcionamiento

En Nómina, al marcar el presentismo de un empleado para una fecha, ofrecer «Feriado» junto con «Presente», «Ausente» y «Media jornada». La persona que carga el presentismo elige la opción para cada empleado y fecha. La selección se guarda, queda visible al volver a la semana y se puede corregir mediante el mismo flujo de edición. No hace falta un calendario automático de feriados.

## Módulos y estados

| Componente | Cambio |
| --- | --- |
| Presentismo semanal | Agregar la opción «Feriado» y mostrarla como estado seleccionado, con la abreviatura «F» si la vista es compacta |
| Registro de asistencia | Guardar un estado específico para feriado, separado de ausente y pendiente |
| Resúmenes y liquidación | Mantener el feriado registrado como tal. La marca por sí sola no representa una jornada trabajada ni define cómo se paga |

## Flujo

```mermaid
flowchart LR
    A[Seleccionar fecha y empleado] --> B[Marcar Feriado]
    B --> C[Guardar el estado en la semana]
    C --> D[Mostrar Feriado al volver a consultar]
```

## Previsualización

```text
Nómina · Presentismo semanal
Empleado de ejemplo · 08/12/2026

[ Presente ] [ Ausente ] [ Media jornada ] [ Feriado ✓ ]
```

## Ejemplo práctico

Si el 8 de diciembre es feriado para el registro de un empleado, se selecciona «Feriado» en esa fecha. Al volver a la semana, el día figura como «Feriado» y se distingue de otro día que se marcó «Ausente».

## Requisitos de implementación

1. Agregar el valor de feriado al tipo `AttendanceStatus` y revisar su persistencia en `attendanceService.ts`, incluidas las validaciones de Firestore que apliquen.
2. Integrar la opción en `AttendanceWeek.tsx` mediante el flujo de selección existente. Darle un nombre accesible y un indicador de selección que se entienda sin depender del color.
3. Revisar los lugares que leen el registro semanal para que el nuevo estado se conserve y se muestre correctamente. Mantener la compatibilidad con las semanas anteriores.
4. Verificar que «Feriado» no aparezca como ausencia ni sume tiempo trabajado o costos de obra por sí solo. Si se quiere configurar su remuneración, definir esa regla por separado.

## Criterios de validación

- «Feriado» aparece en el mismo control que los otros estados, también en el celular.
- Se puede elegir y guardar para un empleado y una fecha, y la selección sigue visible después de recargar la aplicación.
- Se puede corregir el estado sin alterar registros de otros empleados o fechas.
- Un feriado se diferencia de una ausencia y de un día pendiente. Ninguna fecha se marca automáticamente.
- Los registros previos siguen funcionando y Presente, Ausente y Media jornada conservan su comportamiento.

## Registro de versiones

| Versión | Fecha | Estado |
| --- | --- | --- |
| 0.1 | 2026-12-08 | Especificación inicial |
