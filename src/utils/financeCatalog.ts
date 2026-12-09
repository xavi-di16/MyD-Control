import type { AccountType, Movement, MovementType } from '../types/index.js';

type Category = { id: string; label: string; children?: readonly [string, string][]; financial?: boolean };

export const businessCategories: readonly Category[] = [
    { id: 'work', label: 'Costos de obras y servicios', children: [
        ['materials', 'Materiales'], ['wages', 'Jornales y sueldos'], ['advances', 'Adelantos al personal'],
        ['subcontracts', 'Subcontrataciones'], ['rental', 'Alquiler de maquinaria'], ['supplies', 'Consumibles'],
        ['freight', 'Fletes y logística'], ['meals', 'Alimentación laboral'],
    ] },
    { id: 'vehicle', label: 'Vehículo y movilidad laboral', children: [
        ['fuel', 'Combustible'], ['tolls', 'Peajes y estacionamiento'], ['maintenance', 'Mantenimiento preventivo'],
        ['repairs', 'Reparaciones'], ['tires', 'Cubiertas'], ['insurance', 'Seguro vehicular'],
        ['tax', 'Patente e ITV'], ['installment', 'Cuota del vehículo'], ['cleaning', 'Limpieza vehicular'],
    ] },
    { id: 'equipment', label: 'Herramientas y equipamiento', children: [
        ['tools', 'Compra de herramientas'], ['tool-repair', 'Reparación de herramientas'], ['machines', 'Maquinaria y equipamiento'],
        ['clothes', 'Ropa de trabajo'], ['safety', 'Seguridad laboral'],
    ] },
    { id: 'admin', label: 'Administración y obligaciones', children: [
        ['tax', 'Monotributo e impuestos'], ['contributions', 'Cargas sociales y aportes'], ['insurance', 'Seguros laborales'],
        ['fees', 'Honorarios profesionales'], ['licenses', 'Matrículas y habilitaciones'], ['connectivity', 'Telefonía e internet laboral'],
        ['software', 'Software y sistemas'], ['bank', 'Gastos bancarios'], ['rent', 'Servicios y alquileres'], ['office', 'Papelería y administración'],
    ] },
    { id: 'growth', label: 'Desarrollo y crecimiento', children: [
        ['marketing', 'Publicidad y marketing'], ['branding', 'Imagen corporativa'], ['trademarks', 'Registro de marcas'],
        ['training', 'Capacitación profesional'], ['tenders', 'Licitaciones y concursos'], ['development', 'Desarrollo de nuevos negocios'],
    ] },
    { id: 'financial', label: 'Movimientos financieros', financial: true, children: [
        ['principal', 'Amortización de préstamos'], ['interest', 'Intereses'], ['suppliers', 'Pago de compras pendientes a proveedores'],
        ['owner', 'Retiro del titular'], ['reserve', 'Fondo de reserva'], ['other', 'Otros egresos excepcionales'],
    ] },
];

export const personalCategories: readonly Category[] = [
    { id: 'groceries', label: 'Alimentos del hogar' }, { id: 'hygiene', label: 'Limpieza e higiene' },
    { id: 'utilities', label: 'Servicios del hogar' }, { id: 'children', label: 'Hijos' },
    { id: 'education', label: 'Educación y capacitación' }, { id: 'weekend-food', label: 'Comidas de fin de semana' },
    { id: 'cigarettes', label: 'Cigarrillos' }, { id: 'health', label: 'Salud' }, { id: 'clothing', label: 'Vestimenta' },
    { id: 'subscriptions', label: 'Telefonía y suscripciones' }, { id: 'home', label: 'Mejoras y equipamiento del hogar' },
    { id: 'debts', label: 'Cuotas y deudas personales', financial: true }, { id: 'leisure', label: 'Recreación, deportes y salidas' },
    { id: 'family-transport', label: 'Transporte familiar' }, { id: 'gifts', label: 'Regalos y ayuda familiar' },
    { id: 'taxes', label: 'Impuestos personales' }, { id: 'other', label: 'Otros gastos' },
];
const incomeCategories: readonly Category[] = [{ id: 'income', label: 'Ingresos' }, { id: 'other-income', label: 'Otros ingresos' }];
export const categoriesFor = (account: AccountType, type: MovementType = 'expense') =>
    type === 'income' ? incomeCategories : account === 'myd' ? businessCategories : personalCategories;

export const businessUnits = {
    construction: 'MYD Construcciones y Servicios',
    care: 'MYD Care',
    sanitation: 'MYD Saneamiento',
    publicWorks: 'MYD Obras Públicas y Licitaciones',
} as const;

export const paymentLabels = { cash: 'Efectivo', transfer: 'Transferencia', card: 'Tarjeta', other: 'Otro' };

type Classification = Pick<Movement, 'account' | 'type' | 'category' | 'categoryId' | 'subcategoryId' | 'source' | 'description'>;

export function movementCategory(movement: Classification) {
    const catalog = categoriesFor(movement.account, movement.type);
    if (movement.source === 'payroll') {
        if (movement.category === 'Remuneración del propietario') return { label: movement.category };
        const subcategory = movement.description.startsWith('Adelanto · ') ? 'Adelantos al personal'
            : movement.description.startsWith('Pago de jornal · ') ? 'Jornales y sueldos' : '';
        if (subcategory) return { id: 'work', label: 'Costos de obras y servicios', subcategory };
    }
    const category = catalog.find(({ id }) => id === movement.categoryId);
    if (category) return { id: category.id, label: category.label, financial: category.financial,
        subcategory: category.children?.find(([id]) => id === movement.subcategoryId)?.[1] };
    return { label: movement.category, financial: movement.category === 'Pago de Deuda' };
}

export function validateCategory(account: AccountType, type: MovementType, categoryId?: string, subcategoryId?: string) {
    if (!categoryId) return;
    const category = categoriesFor(account, type).find(({ id }) => id === categoryId);
    if (!category || (category.children && !category.children.some(([id]) => id === subcategoryId))) {
        throw new Error('Elegí una categoría y una subcategoría válidas para esta caja.');
    }
    if (!category.children && subcategoryId) throw new Error('Esta categoría no tiene subcategorías.');
    return category;
}
