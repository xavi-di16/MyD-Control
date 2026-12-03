import { displayDate, isCalendarDate, money, todayInArgentina } from '../../src/utils/attendance.js';
import { parseBudgetPrice } from '../../src/utils/budgetPrice.js';
import { normalizeLocation } from '../../src/utils/workSites.js';
import { ApiError } from '../firebaseAdmin.js';

export const menu = {
    tarea: { title: 'Tarea', format: 'Título | Vencimiento | Prioridad | Empleado | Trabajo | Detalle', example: 'Llevar herramientas | mañana | alta | Franco | Gauss | Llevar mechas', minimum: 1 },
    movimiento: { title: 'Movimiento de caja', format: 'Empresa o personal | Ingreso o egreso | Importe | Concepto | Categoría | Fecha | Trabajo', example: 'personal | egreso | 5.200 | Coca cola | Hogar / Personal | hoy', minimum: 4 },
    cobro: { title: 'Cobro de obra o trabajo', format: 'Obra o trabajo | Importe | Medio de pago | Fecha | Referencia | Alcance', example: 'Instalación Gauss | 150.000 | transferencia | hoy | Seña | trabajo', minimum: 2 },
    obra: { title: 'Obra nueva', format: 'Nombre | Cliente | Domicilio | Localidad | Estado | Inicio | Fin previsto | Detalle | Presupuesto | Costos estimados', example: 'Obra Centro | Vanesa | 9 de Julio 120 | Córdoba | planificada | hoy', minimum: 4 },
    trabajo: { title: 'Trabajo nuevo dentro de una obra', format: 'Obra | Nombre del trabajo | Detalle | Estado | Inicio | Fin previsto | Presupuesto | Costos estimados', example: 'Obra Centro | Instalación eléctrica | Sector cocina | en ejecución', minimum: 2 },
    empleado: { title: 'Alta en nómina', format: 'Nombre | Rol | Valor del jornal | Propietario (sí/no)', example: 'Franco | Ayudante | 30.000 | no', minimum: 3 },
    asistencia: { title: 'Asistencia', format: 'Empleado | Presente, media jornada o ausente | Fecha | Trabajo | Jornal corregido', example: 'Franco | presente | hoy | Instalación Gauss', minimum: 2 },
    jornal: { title: 'Pago, adelanto o reintegro', format: 'Empleado | Pago, adelanto o reintegro | Importe | Fecha | Referencia | Lunes de la semana liquidada', example: 'Franco | adelanto | 10.000 | hoy | Transferencia', minimum: 3 },
    semana: { title: 'Cerrar semana de jornales', format: 'Lunes de la semana', example: '01/12/2025', minimum: 1 },
    presupuesto: { title: 'Presupuesto PDF', format: 'Trabajo o independiente | Importe | Alcance | Plazo | Forma de pago | Cliente | Nombre de la obra | Observaciones | Número | Fecha de emisión', example: 'Instalación Gauss | 150.000 | Canalización y cableado | 3 días | 50% de seña', minimum: 3 },
    informe: { title: 'Informe técnico PDF', format: 'Trabajo o independiente | Informe | Cliente | Detalle o dirección | Número | Fecha de emisión', example: 'Instalación Gauss | Se revisó el tablero y las protecciones', minimum: 2 },
    cierre: { title: 'Cierre de empresa PDF', format: 'Desde | Hasta | Observaciones', example: '01/12/2025 | 05/12/2025 | Se terminó la instalación', minimum: 2 },
    archivo: { title: 'Subir un PDF o una foto', format: 'PDF, JPEG o PNG de hasta 10 MB', example: '', minimum: 0 },
} as const;

export type Operation = keyof typeof menu;
const operations = Object.keys(menu) as Operation[];
export const normalized = (value: string) => normalizeLocation(value);
export const chooseOperation = (value: string): Operation | undefined => {
    const word = normalized(value);
    return /^\d{1,2}$/.test(word) ? operations[Number(word) - 1] : operations.find((key) => key === word);
};
export const guide = (operation: Operation) => {
    const item = menu[operation];
    if (operation === 'archivo') return 'Adjuntá un PDF o una foto (JPEG o PNG, hasta 10 MB). Después elegí el trabajo o escribí «general».';
    return [item.title, 'Separá los datos con |. Podés omitir los campos opcionales del final o dejar un campo vacío entre dos |.',
        item.format, 'Ejemplo', item.example, 'Escribí «obras» o «empleados» para consultar nombres.'].join('\n');
};
export const welcome = () => ['*MYD Control*', '¿Qué querés cargar? Mandá el número o el comando.',
    ...operations.map((key, index) => (index + 1) + '. ' + menu[key].title + ' (' + key + ')'),
    'Atajo: escribí el comando y los datos juntos. Ejemplo: tarea Llevar mechas | mañana.',
    '«obras» y «empleados» muestran tus registros. «cancelar» descarta la carga en curso.'].join('\n');

export const reject = (message: string): never => { throw new ApiError(message, 400); };
export const fields = (operation: Operation, input: string) => {
    const values = input.split('|').map((item) => item.trim());
    if (values.length > menu[operation].format.split('|').length || values.length < menu[operation].minimum
        || values.slice(0, menu[operation].minimum).some((value) => !value)) reject('Completá los campos obligatorios.\n\n' + guide(operation));
    return values;
};

export const day = (value: string, fallback = '') => {
    if (!value) return fallback;
    const key = normalized(value);
    if (key === 'hoy') return todayInArgentina();
    if (key === 'manana' || key === 'ayer') {
        const date = new Date(todayInArgentina() + 'T00:00:00Z');
        date.setUTCDate(date.getUTCDate() + (key === 'ayer' ? -1 : 1));
        return date.toISOString().slice(0, 10);
    }
    const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    const date = local ? local[3] + '-' + local[2].padStart(2, '0') + '-' + local[1].padStart(2, '0') : value;
    return isCalendarDate(date) ? date : reject('La fecha no es válida. Usá DD/MM/AAAA, «hoy», «ayer» o «mañana».');
};

export const amount = (value: string, allowZero = false) => {
    const parsed = parseBudgetPrice(value);
    return parsed !== undefined && (allowZero || parsed > 0) ? parsed : reject('Ingresá un importe en pesos. Ejemplo: 12.500,50.');
};
export const pick = <T extends string>(value: string, options: Record<string, T>, label: string) =>
    Object.hasOwn(options, normalized(value)) ? options[normalized(value)] : reject('Elegí un valor válido para ' + label + '. Opciones: ' + Object.keys(options).join(', ') + '.');

export const summary = (operation: Operation, items: [string, string | number | undefined][]) =>
    '*' + menu[operation].title + '*\n'
    + items.filter(([, value]) => value !== '' && value !== undefined).map(([label, value]) => {
        const text = typeof value === 'number' ? money(value) : value && isCalendarDate(value) ? displayDate(value) : value;
        return label + ': ' + text;
    }).join('\n').slice(0, 860) + '\n\nConfirmá para guardar en MYD Control.';
