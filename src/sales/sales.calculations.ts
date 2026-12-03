import { BadRequestException } from '@nestjs/common';
import { PaymentMethod } from '../generated/prisma/enums.js';

/** IGV incluido en el precio de venta (mismo valor que usa el POS del frontend). */
export const IGV_RATE = 0.18;

export const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export interface SaleLine {
  unitPrice: number;
  quantity: number;
}

export function computeTotals(lines: SaleLine[]) {
  const total = round2(
    lines.reduce((sum, l) => sum + round2(l.unitPrice * l.quantity), 0),
  );
  const subtotal = round2(total / (1 + IGV_RATE));
  const tax = round2(total - subtotal);
  return { subtotal, tax, total };
}

export interface PaymentInput {
  method: PaymentMethod;
  amount: number;
  receivedAmount?: number;
  reference?: string;
}

/**
 * Los pagos deben cubrir exactamente el total. En efectivo, si se informa el
 * monto recibido debe alcanzar para lo que se cobra y se calcula el vuelto.
 */
export function normalizePayments(total: number, payments: PaymentInput[]) {
  const paid = round2(payments.reduce((sum, p) => sum + p.amount, 0));
  if (Math.abs(paid - total) > 0.009) {
    throw new BadRequestException(
      `Los pagos (S/ ${paid.toFixed(2)}) deben coincidir con el total (S/ ${total.toFixed(2)})`,
    );
  }
  return payments.map((p) => {
    const amount = round2(p.amount);
    if (p.method === PaymentMethod.CASH && p.receivedAmount !== undefined) {
      if (round2(p.receivedAmount) < amount) {
        throw new BadRequestException(
          'El monto recibido en efectivo es menor al monto a cobrar',
        );
      }
      return {
        method: p.method,
        amount,
        receivedAmount: round2(p.receivedAmount),
        changeAmount: round2(p.receivedAmount - amount),
        reference: p.reference,
      };
    }
    return {
      method: p.method,
      amount,
      receivedAmount: undefined,
      changeAmount: undefined,
      reference: p.reference,
    };
  });
}
