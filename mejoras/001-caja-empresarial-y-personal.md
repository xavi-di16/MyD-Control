# MYD Control — Mejora N.º 001

## Objetivo

Desglosar los egresos de Caja MYD y Caja Personal para saber cuánto cuesta operar la empresa, cuánto cuesta mantener el hogar y qué parte del dinero se destina a ahorro o patrimonio. La primera entrega prioriza las categorías, la imputación a obras y el resumen mensual.

## Funcionamiento

En Caja MYD se eligen una categoría principal y una subcategoría. El movimiento puede quedar como gasto general o vincularse a una obra. La unidad de negocio se registra de forma independiente de la categoría y la obra. Una primera configuración puede usar MYD Construcciones y Servicios como unidad activa y dejar preparadas MYD Care, MYD Saneamiento y MYD Obras Públicas y Licitaciones.

Caja Personal reemplaza «Hogar / Personal» en el alta de movimientos por conceptos concretos. El vehículo de trabajo se registra en Caja MYD, incluida su patente, seguro y mantenimiento. En Caja Personal queda Transporte familiar para remises, colectivos y otros traslados de la familia.

## Módulos y categorías

### Caja MYD

| Categoría principal | Subcategorías |
| --- | --- |
| Costos de obras y servicios | Materiales, jornales y sueldos, adelantos al personal, subcontrataciones, alquiler de maquinaria, consumibles, fletes y logística, alimentación laboral |
| Vehículo y movilidad laboral | Combustible, peajes y estacionamiento, mantenimiento preventivo, reparaciones, cubiertas, seguro vehicular, patente e ITV, cuota del vehículo, limpieza vehicular |
| Herramientas y equipamiento | Compra de herramientas, reparación de herramientas, maquinaria y equipamiento, ropa de trabajo, seguridad laboral |
| Administración y obligaciones | Monotributo e impuestos, cargas sociales y aportes, seguros laborales, honorarios profesionales, matrículas y habilitaciones, telefonía e internet laboral, software y sistemas, gastos bancarios, servicios y alquileres, papelería y administración |
| Desarrollo y crecimiento | Publicidad y marketing, imagen corporativa, registro de marcas, capacitación profesional, licitaciones y concursos, desarrollo de nuevos negocios |
| Movimientos financieros | Amortización de préstamos, intereses, pago de compras pendientes a proveedores, retiro del titular, fondo de reserva, otros egresos excepcionales |

### Caja Personal

| Categoría | Ejemplo |
| --- | --- |
| Alimentos del hogar | Supermercado, verdulería, almacén |
| Limpieza e higiene | Detergente y productos de higiene personal |
| Servicios del hogar | Luz, gas, agua e internet |
| Hijos | Meriendas escolares y dinero para gastos cotidianos |
| Educación y capacitación | Cursos, cuotas escolares y útiles |
| Comidas de fin de semana | Asados, delivery y comidas especiales |
| Cigarrillos | Compras de cigarrillos |
| Salud | Farmacia, consultas y obra social |
| Vestimenta | Ropa y calzado |
| Telefonía y suscripciones | Celulares personales y plataformas |
| Mejoras y equipamiento del hogar | Materiales, muebles y reparaciones |
| Cuotas y deudas personales | Préstamos, deudas y liquidación de tarjeta cuando corresponda |
| Recreación, deportes y salidas | Cancha, paseos y vacaciones |
| Transporte familiar | Remís o colectivo |
| Regalos y ayuda familiar | Cumpleaños, regalos y ayudas |
| Impuestos personales | Impuesto inmobiliario de la vivienda |
| Otros gastos | Egresos excepcionales |

### Patrimonio personal

Prever una sección propia para ahorro, fondo de emergencia, inversiones financieras, construcción de departamentos y adquisición de activos. Mostrar estas salidas en el resumen de disponibilidad y por separado del consumo.

## Flujo de registro y consulta

```mermaid
flowchart LR
    A[Elegir caja y tipo de movimiento] --> B[Elegir categoría]
    B --> C[Completar importe, fecha y concepto]
    C --> D{Caja MYD}
    D -->|Sí| E[Elegir subcategoría, unidad y obra opcional]
    D -->|Caja Personal| F[Guardar movimiento]
    E --> F
    F --> G[Consultar libro diario y resumen del período]
```

## Previsualizaciones de interfaz

```text
Caja MYD · Nuevo egreso
Categoría       Vehículo y movilidad laboral
Subcategoría    Combustible
Unidad          MYD Construcciones y Servicios
Imputación      Gasto general ▾
Fecha           [dd/mm/aaaa]    Importe [        ]
Concepto        [Carga de combustible            ]
                                      [Guardar]
```

```text
Caja Personal · Resumen mensual
Período [Diciembre 2026 ▾]    Categoría [Todas ▾]

Ingresos personales           $3.000.000
Gastos personales             $2.300.000
Ahorro e inversiones            $400.000
Saldo disponible                $300.000

Alimentos del hogar             [ total del mes ]
Comidas de fin de semana        [ total del mes ]
```

Los importes de la maqueta son ficticios. El saldo del ejemplo parte de cero y no incluye otros movimientos.

## Ejemplos prácticos

- Materiales comprados para una obra se imputan a esa obra. El combustible usado en varios trabajos queda como gasto general de Caja MYD.
- Una obra con facturación de $650.000 y costos imputados de $260.000 muestra un resultado estimado de $390.000 y un margen del 60 %. Mostrar por separado los cobros efectivamente percibidos y los gastos generales.
- Una merienda escolar se carga en Hijos y un remís familiar en Transporte familiar.
- Si una compra con tarjeta ya figura como gasto, su pago cancela la deuda y afecta fondos disponibles sin sumar el mismo consumo otra vez. Aplicar el mismo principio a adelantos vinculados con liquidaciones y a pagos vinculados con compras a proveedores.
- Un retiro del titular aparece como salida de Caja MYD y entrada de Caja Personal, con un vínculo entre ambas. Afecta los saldos de las cajas y queda fuera de los costos operativos.

## Requisitos de implementación

1. Reutilizar el campo `workId` y el selector de obra de Caja MYD. Revisar los orígenes de movimientos de Nómina, Obras y WhatsApp para mantener sus vínculos y su trazabilidad.
2. Agregar un catálogo con identificadores estables y, para Caja MYD, dependencia entre categoría y subcategoría. Validar la selección al crear y editar. Conservar importes, fechas, descripciones y categoría original de los registros históricos. Permitir reclasificación manual cuando una categoría antigua contenga conceptos distintos.
3. Preparar una referencia de unidad extensible. Mantener los registros históricos sin unidad explícita hasta que exista una regla de asignación aprobada.
4. Incorporar resumen mensual con ingresos, egresos, costos operativos por categoría y subcategoría y separación entre gastos generales y de obra. En Caja Personal, distinguir consumo de movimientos patrimoniales cuando estos se incorporen. Aplicar límites de período según la fecha del movimiento en Argentina.
5. Programar como etapa posterior las transferencias vinculadas, medios de pago y conciliación, saldo inicial, presupuesto mensual por categoría, gastos fijos, filtro anual, exportación a Excel y respaldo. Dejar el patrimonio completo y Meta 49 para mejoras posteriores. Definir los vínculos que evitan duplicaciones antes de agregar liquidaciones al cálculo de costos.

## Criterios de validación

- El formulario empresarial muestra solo las subcategorías de la categoría elegida y permite diferenciar jornales de adelantos, mantenimiento de reparaciones y compra de reparación de herramientas.
- Caja Personal permite elegir Transporte familiar. Combustible, seguro, patente y mantenimiento del vehículo laboral están disponibles en Caja MYD.
- Un egreso imputado a obra aparece una sola vez en el libro diario y se atribuye a la obra correcta. Un gasto general aparece en el resumen empresarial sin atribuirse a una obra.
- El resumen coincide con la suma del período, cambia con el mes seleccionado y excluye categorías financieras del total operativo. Validar meses sin movimientos y fechas cercanas al cierre de mes.
- Los movimientos anteriores siguen legibles y editables. Las fuentes de Nómina, Obras y WhatsApp siguen registrando y mostrando movimientos sin duplicarlos.
- En la etapa financiera posterior, comprobar el pago de una compra con tarjeta y la transferencia entre cajas con ejemplos de principio a fin. Los saldos deben reflejar los pagos reales y los totales de consumo u operación deben contar cada gasto una sola vez.

## Implementación

La pantalla de cada caja muestra el catálogo correspondiente y el libro diario con filtros por mes, año y categoría. La ficha de obra muestra los gastos imputados desde Caja MYD junto a los costos registrados y los cobros por separado.

En **Herramientas de caja y conciliación** se registran saldos iniciales, transferencias y retiros del titular. Cada transferencia crea una salida y una entrada enlazadas. Los presupuestos por categoría se guardan por mes y los gastos fijos se pueden registrar una vez por mes, previa confirmación de la persona que opera la caja.

Para conciliar una tarjeta o proveedor, registrá el gasto como compra pendiente y después elegí **Conciliar pago** en el libro diario. La compra cuenta en el costo del período y los pagos parciales afectan el saldo de caja a medida que se registran. Los adelantos y pagos de jornales mantienen el vínculo con Nómina. La exportación CSV toma el filtro actual y el respaldo JSON descarga los movimientos y la configuración de la caja seleccionada.

Las operaciones vinculadas usan el Firebase Admin que ya utiliza la aplicación. El patrimonio y Meta 49 siguen previstos para una mejora posterior.

## Registro de versiones

| Versión | Fecha | Estado |
| --- | --- | --- |
| 0.1 | 2026-12-06 | Especificación inicial para revisión e implementación |
| 0.2 | 2026-12-09 | Clasificación, imputación, resumen y operaciones financieras implementados |
