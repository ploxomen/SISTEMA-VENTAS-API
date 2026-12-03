import { BadRequestException } from '@nestjs/common';
import { PaymentMethod } from '../generated/prisma/enums.js';
import { computeTotals, normalizePayments, round2 } from './sales.calculations.js';

describe('computeTotals', () => {
  it('calcula el total y desglosa el IGV incluido (18 %)', () => {
    const totals = computeTotals([
      { unitPrice: 9.5, quantity: 2 },
      { unitPrice: 10, quantity: 1 },
    ]);
    expect(totals.total).toBe(29);
    expect(totals.subtotal).toBe(24.58);
    expect(totals.tax).toBe(4.42);
    expect(round2(totals.subtotal + totals.tax)).toBe(totals.total);
  });

  it('redondea cada línea a 2 decimales antes de sumar', () => {
    expect(computeTotals([{ unitPrice: 0.1, quantity: 3 }]).total).toBe(0.3);
  });
});

describe('normalizePayments', () => {
  it('acepta un pago que cubre exactamente el total', () => {
    const [p] = normalizePayments(29, [{ method: PaymentMethod.YAPE, amount: 29, reference: '123' }]);
    expect(p).toMatchObject({ method: 'YAPE', amount: 29, reference: '123' });
    expect(p.changeAmount).toBeUndefined();
  });

  it('calcula el vuelto en efectivo', () => {
    const [p] = normalizePayments(29, [
      { method: PaymentMethod.CASH, amount: 29, receivedAmount: 50 },
    ]);
    expect(p.changeAmount).toBe(21);
  });

  it('admite pagos mixtos que suman el total', () => {
    const payments = normalizePayments(30, [
      { method: PaymentMethod.CASH, amount: 10, receivedAmount: 10 },
      { method: PaymentMethod.PLIN, amount: 20 },
    ]);
    expect(payments).toHaveLength(2);
  });

  it('rechaza pagos que no coinciden con el total', () => {
    expect(() =>
      normalizePayments(29, [{ method: PaymentMethod.CASH, amount: 20 }]),
    ).toThrow(BadRequestException);
    expect(() =>
      normalizePayments(29, [{ method: PaymentMethod.CASH, amount: 30 }]),
    ).toThrow(BadRequestException);
  });

  it('rechaza un monto recibido menor al cobrado', () => {
    expect(() =>
      normalizePayments(29, [
        { method: PaymentMethod.CASH, amount: 29, receivedAmount: 10 },
      ]),
    ).toThrow(BadRequestException);
  });
});
