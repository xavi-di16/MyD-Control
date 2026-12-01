import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { createMovement, subscribeToMovements } from '../../../services/firestore/financeService';
import { FinancePage } from '../FinancePage';

vi.mock('../../../contexts/AuthContext', () => {
    const user = { uid: 'owner' };
    return { useAuth: () => ({ user }) };
});

vi.mock('../../../services/firestore/financeService', () => ({
    createMovement: vi.fn(),
    subscribeToMovements: vi.fn(),
    deleteMovement: vi.fn(),
    updateMovement: vi.fn(),
}));

vi.mock('../../../services/firestore/worksService', () => ({ subscribeToWorks: () => () => {} }));

it('bloquea escrituras simultáneas y conserva el movimiento si falla el guardado', async () => {
    vi.mocked(subscribeToMovements).mockImplementation((_, onData) => {
        onData([]);
        return () => {};
    });
    let rejectWrite!: (error: Error) => void;
    vi.mocked(createMovement).mockReturnValueOnce(new Promise<string>((_, reject) => {
        rejectWrite = reject;
    }));

    render(<FinancePage account="household" />, { wrapper: MemoryRouter });
    const amount = screen.getByLabelText(/importe/i);
    const description = screen.getByLabelText(/concepto/i);
    const submit = screen.getByRole('button', { name: 'Guardar' });
    fireEvent.change(amount, { target: { value: '5200' } });
    fireEvent.change(description, { target: { value: 'Gasto personal' } });
    fireEvent.click(submit);
    expect(amount).toBeDisabled();
    expect(description).toBeDisabled();
    fireEvent.submit(submit.closest('form')!);
    expect(createMovement).toHaveBeenCalledTimes(1);

    rejectWrite(new Error('Permiso denegado.'));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar el movimiento.');
    expect(description).toBeEnabled();
    expect(description).toHaveValue('Gasto personal');
    expect(amount).toHaveValue(5200);
});
