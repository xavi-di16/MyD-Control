# MYD Control — Mejora N.º 004 · Categorías y filtros de Caja MYD

## Objetivo

Encontrar un gasto con los mismos nombres que se usaron para cargarlo y ver cuánto se gastó por rubro o por concepto. Esta corrección continúa la Mejora N.º 001.

## Funcionamiento

Conservar dos niveles para los egresos de Caja MYD. En pantalla, llamar **Rubro** al grupo y **Concepto** a la subcategoría. Por ejemplo, al elegir **Vehículo laboral**, aparecen **Combustible**, **Mantenimiento preventivo** y los demás conceptos de ese rubro. La descripción libre sigue disponible para detalles como «Carga de gasoil». La obra vinculada se elige en su propio campo.

El filtro superior empieza en **Todos los movimientos** y permite elegir **Ingresos** o **Egresos**. El importe de una cobranza se consulta bajo Ingresos. Bajo Egresos se puede elegir un rubro y, si hace falta, un concepto perteneciente a ese rubro. Al seleccionar solo un rubro, se muestran todos sus conceptos. Los nombres y relaciones coinciden con el formulario de carga.

## Rubros y conceptos

| Rubro propuesto | Conceptos del catálogo |
| --- | --- |
| Obras y servicios | Materiales, jornales y sueldos, adelantos al personal, subcontrataciones, alquiler de maquinaria, consumibles, fletes y logística, alimentación laboral |
| Vehículo laboral | Combustible, peajes y estacionamiento, mantenimiento preventivo, reparaciones, cubiertas, seguro vehicular, patente e ITV, cuota del vehículo, limpieza vehicular |
| Herramientas, equipos y seguridad | Compra y reparación de herramientas, maquinaria y equipamiento, ropa de trabajo, seguridad laboral |
| Administración e impuestos | Monotributo e impuestos, cargas sociales y aportes, seguros laborales, honorarios, habilitaciones, telefonía e internet, software, gastos bancarios, servicios y alquileres, papelería |
| Desarrollo comercial | Publicidad, imagen corporativa, marcas, capacitación, licitaciones y nuevos negocios |
| Movimientos financieros | Amortización de préstamos, intereses, pagos de compras pendientes, retiros del titular y fondo de reserva |

Los nombres en la tabla proponen rótulos de rubro más cortos. Mantener las opciones individuales de concepto que ofrece el catálogo. Revisar «Otros egresos excepcionales» según el tipo real de movimiento antes de incluirlo en un rubro operativo o financiero.

## Flujo y previsualización

```mermaid
flowchart LR
    P[Elegir período] --> T[Elegir tipo de movimiento]
    T -->|Ingresos| I[Consultar cobranzas y otros ingresos]
    T -->|Egresos| R[Elegir rubro]
    R --> C[Elegir concepto si se necesita más detalle]
    C --> L[Consultar movimientos y totales del filtro]
```

```text
Caja MYD · Consultar movimientos
Período     [ Por mes             ▾ ]
Tipo        [ Egresos             ▾ ]
Rubro       [ Vehículo laboral    ▾ ]
Concepto    [ Todos los conceptos ▾ ]
```

## Ejemplos

- **Obras y servicios → Materiales** reúne compras nuevas y registros históricos equivalentes. Si la compra corresponde a una obra, conserva esa imputación.
- **Vehículo laboral → Todos los conceptos** reúne combustible, seguro, patente y demás conceptos. Cambiar a **Combustible** muestra solo las cargas clasificadas así.
- Una cobranza automática de obra aparece en **Ingresos → Cobranza de obra**. Se mantiene su vínculo con el cobro original.

## Requisitos de implementación

1. Usar el mismo catálogo en el formulario, el filtro y el desglose de costos. Mantener identificadores estables y filtrar por identificadores, con el rubro en la clave de selección cuando un concepto solo sea único dentro de su rubro. Restablecer el concepto cuando cambia el rubro o deja de aplicar por el tipo seleccionado.
2. Actualmente, `FinancePage.tsx` construye el filtro a partir de las etiquetas de los movimientos del período y `financeCatalog.ts` devuelve la etiqueta original cuando el movimiento carece de una clasificación reconocida. Resolver las equivalencias al leer el movimiento, sin reescribir automáticamente el histórico. Por ejemplo, «Materiales» con tipo egreso en Caja MYD se puede mostrar como Obras y servicios → Materiales. Para cobros automáticos, usar el origen del movimiento y respetar el importe y vínculo originales.
3. Mantener «General», «Herramientas / Inversión» y «Hogar / Personal» históricos localizables bajo «Pendientes de clasificar» cuando no haya una equivalencia inequívoca. Conservar la etiqueta original y permitir revisión manual. Si un registro histórico pertenece a otra caja, corregirlo únicamente con una acción explícita.
4. Mantener los totales filtrados y el saldo general claramente identificados. El filtro de rubro o concepto acota movimientos y subtotales. El saldo acumulado al cierre sigue correspondiendo a la caja y al período seleccionado.
5. Preservar la clasificación financiera de los registros antiguos, los movimientos de Nómina y WhatsApp, y los vínculos a obras. Caja Personal conserva su catálogo.

## Criterios de validación

- En celular se pueden consultar todos los egresos de un rubro o solo un concepto. Un cambio de rubro no deja seleccionado un concepto de otro grupo.
- «Materiales» histórico y nuevo se encuentran juntos, cada movimiento aparece una vez y el total coincide con el libro diario.
- Las cobranzas se consultan en Ingresos, separadas de los rubros de egresos.
- Los registros ambiguos siguen visibles con su etiqueta original. Sus importes, fechas, caja y vínculos no cambian al consultar el filtro.
- Los nombres de los rubros coinciden al cargar, consultar y revisar los costos. Cambiar el filtro no altera el saldo general de la caja.

## Registro de versiones

| Versión | Fecha | Estado |
| --- | --- | --- |
| 0.1 | 2026-12-09 | Propuesta de rubros, conceptos y compatibilidad con el historial |
