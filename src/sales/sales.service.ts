import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaginationDto } from '../common/dto/pagination.dto.js';
import { paginate } from '../common/utils/paginate.utils.js';
import { CreateSaleDto } from './dto/create-sale.dto.js';
import { computeTotals, normalizePayments, round2 } from './sales.calculations.js';

const toNumber = (value: { toString(): string }) => Number(value.toString());
type SaleListRow = Prisma.SaleGetPayload<{
  select: {
    id: true;
    total: true;
    createdAt: true;
    user: { select: { firstName: true; lastName: true } };
    payments: { select: { method: true } };
    _count: { select: { items: true } };
  };
}>;
export const saleCode = (id: number) => `V-${String(id).padStart(6, '0')}`;

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateSaleDto, userId: number) {
    const productIds = dto.items.map((i) => i.productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException(
        'Un producto no puede repetirse: agrupe las cantidades en una sola línea',
      );
    }
    const sale = await this.prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
        include: { productLote: true },
      });
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);

      const lines = dto.items.map((item) => {
        const product = products.find((p) => p.id === item.productId);
        if (!product) {
          throw new NotFoundException(`El producto #${item.productId} no existe`);
        }
        const unitPrice = toNumber(product.salePrice);
        if (
          item.unitPrice !== undefined &&
          Math.abs(item.unitPrice - unitPrice) > 0.009
        ) {
          throw new ConflictException(
            `El precio de "${product.name}" cambió a S/ ${unitPrice.toFixed(2)}. Actualice el carrito`,
          );
        }
        if (product.initialStock < item.quantity) {
          throw new ConflictException(
            `Stock insuficiente de "${product.name}": disponible ${product.initialStock}`,
          );
        }
        // Lotes: obligatorios (y suficientes) solo en productos con vencimiento.
        const lotsInput = new Map<number, number>();
        for (const l of item.lots ?? []) {
          lotsInput.set(l.lotId, (lotsInput.get(l.lotId) ?? 0) + l.quantity);
        }
        if (!product.hasExpiration && lotsInput.size > 0) {
          throw new BadRequestException(`"${product.name}" no maneja lotes`);
        }
        const lots = [...lotsInput.entries()].map(([lotId, quantity]) => {
          const lot = product.productLote.find((l) => l.id === lotId);
          if (!lot) {
            throw new BadRequestException(
              `El lote #${lotId} no pertenece a "${product.name}"`,
            );
          }
          if (lot.expirationDate < today) {
            throw new ConflictException(
              `El lote ${lot.lotNumber} de "${product.name}" está vencido`,
            );
          }
          if (lot.quantity < quantity) {
            throw new ConflictException(
              `Stock insuficiente en el lote ${lot.lotNumber} de "${product.name}": disponible ${lot.quantity}`,
            );
          }
          return { lotId, lotNumber: lot.lotNumber, quantity };
        });
        if (product.hasExpiration) {
          const assigned = lots.reduce((s, l) => s + l.quantity, 0);
          if (assigned !== item.quantity) {
            throw new BadRequestException(
              `Indique los lotes de "${product.name}": se venden ${item.quantity} y se asignaron ${assigned}`,
            );
          }
        }
        return { product, quantity: item.quantity, unitPrice, lots };
      });

      const totals = computeTotals(lines);
      if (Math.abs(totals.total - dto.total) > 0.009) {
        throw new ConflictException(
          `El total (S/ ${dto.total.toFixed(2)}) no coincide con los precios vigentes (S/ ${totals.total.toFixed(2)})`,
        );
      }
      const payments = normalizePayments(totals.total, dto.payments);

      // Descuento atómico: la condición evita stock negativo si dos ventas compiten.
      for (const line of lines) {
        const done = await tx.product.updateMany({
          where: { id: line.product.id, initialStock: { gte: line.quantity } },
          data: { initialStock: { decrement: line.quantity } },
        });
        if (done.count !== 1) {
          throw new ConflictException(
            `Stock insuficiente de "${line.product.name}"`,
          );
        }
        for (const lot of line.lots) {
          const lotDone = await tx.productLote.updateMany({
            where: { id: lot.lotId, quantity: { gte: lot.quantity } },
            data: { quantity: { decrement: lot.quantity } },
          });
          if (lotDone.count !== 1) {
            throw new ConflictException(
              `Stock insuficiente en el lote ${lot.lotNumber} de "${line.product.name}"`,
            );
          }
        }
      }

      return tx.sale.create({
        data: {
          userId,
          subtotal: totals.subtotal,
          tax: totals.tax,
          total: totals.total,
          items: {
            create: lines.map((l) => ({
              productId: l.product.id,
              productName: l.product.name,
              quantity: l.quantity,
              unitPrice: l.unitPrice,
              subtotal: round2(l.unitPrice * l.quantity),
              lots: { create: l.lots },
            })),
          },
          payments: { create: payments },
        },
        include: { payments: true },
      });
    });
    return {
      success: true,
      message: `Venta ${saleCode(sale.id)} registrada correctamente`,
      data: {
        id: sale.id,
        code: saleCode(sale.id),
        total: toNumber(sale.total),
        changeAmount: round2(
          sale.payments.reduce(
            (s, p) => s + (p.changeAmount ? toNumber(p.changeAmount) : 0),
            0,
          ),
        ),
      },
    };
  }

  async findAll(pagination: PaginationDto) {
    const result = await paginate<SaleListRow, any>(this.prisma.sale as any, pagination, {
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        total: true,
        createdAt: true,
        user: { select: { firstName: true, lastName: true } },
        payments: { select: { method: true } },
        _count: { select: { items: true } },
      },
    });
    return {
      data: result.data.map((s) => ({
        id: s.id,
        code: saleCode(s.id),
        total: toNumber(s.total),
        createdAt: s.createdAt,
        seller: `${s.user.firstName} ${s.user.lastName}`,
        items: s._count.items,
        methods: [...new Set(s.payments.map((p) => p.method))],
      })),
      pagination: result.pagination,
    };
  }

  async findOne(id: number) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: {
        user: { select: { firstName: true, lastName: true } },
        items: { include: { lots: true } },
        payments: true,
      },
    });
    if (!sale) {
      throw new NotFoundException(`La venta #${id} no existe`);
    }
    return { ...sale, code: saleCode(sale.id) };
  }
}
