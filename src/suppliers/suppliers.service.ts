import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { paginate } from '../common/utils/paginate.utils.js';
import { ApiResourcesResponse } from '../common/interfaces/api-response.interface.js';
import { Prisma } from '../generated/prisma/client.js';
import { TypeSupplier } from '../generated/prisma/enums.js';
import { CreateSupplierDto } from './dto/create-supplier.dto.js';
import { UpdateSupplierDto } from './dto/update-supplier.dto.js';
import { GetSuppliersDto } from './dto/get-suppliers.dto.js';

const SELECT = {
  id: true,
  type: true,
  fullName: true,
  numberDocument: true,
  email: true,
  phone: true,
  cellphone: true,
  status: true,
} as const;

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Empresa: RUC de 11 dígitos. Persona natural: DNI (8) o RUC (11). */
  private validateDocument(type: TypeSupplier, numberDocument?: string | null) {
    if (!numberDocument) return;
    const pattern = type === TypeSupplier.EMPRESA ? /^\d{11}$/ : /^(\d{8}|\d{11})$/;
    if (!pattern.test(numberDocument)) {
      throw new BadRequestException(
        type === TypeSupplier.EMPRESA
          ? 'El RUC de una empresa debe tener 11 dígitos'
          : 'El documento debe ser un DNI (8 dígitos) o un RUC (11 dígitos)',
      );
    }
  }

  private async assertDocumentAvailable(numberDocument?: string | null, exceptId?: number) {
    if (!numberDocument) return;
    const duplicated = await this.prisma.supplier.findFirst({
      where: {
        numberDocument,
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (duplicated) {
      throw new ConflictException('Ya existe un proveedor con ese documento');
    }
  }

  async create(dto: CreateSupplierDto): Promise<ApiResourcesResponse<unknown>> {
    const type = dto.type ?? TypeSupplier.EMPRESA;
    this.validateDocument(type, dto.numberDocument);
    await this.assertDocumentAvailable(dto.numberDocument);
    const supplier = await this.prisma.supplier.create({
      data: {
        type,
        fullName: dto.fullName.trim(),
        numberDocument: dto.numberDocument,
        email: dto.email,
        phone: dto.phone,
        cellphone: dto.cellphone.trim(),
        status: dto.status,
      },
      select: SELECT,
    });
    return {
      data: supplier,
      message: 'Proveedor creado correctamente',
      success: true,
    };
  }

  async findAll(query: GetSuppliersDto) {
    const search = query.search?.trim();
    const where: Prisma.SupplierWhereInput = search
      ? {
          OR: [
            { fullName: { contains: search, mode: 'insensitive' } },
            { numberDocument: { contains: search } },
            { email: { contains: search, mode: 'insensitive' } },
            { cellphone: { contains: search } },
          ],
        }
      : {};
    return paginate(this.prisma.supplier, query, {
      where,
      select: SELECT,
      orderBy: { fullName: 'asc' },
    });
  }

  async findOne(id: number) {
    const supplier = await this.prisma.supplier.findUnique({
      where: { id },
      select: SELECT,
    });
    if (!supplier) {
      throw new NotFoundException(`Proveedor no encontrado con el id ${id}`);
    }
    return supplier;
  }

  async update(id: number, dto: UpdateSupplierDto): Promise<ApiResourcesResponse<unknown>> {
    const current = await this.findOne(id);
    const type = dto.type ?? current.type;
    // "numberDocument" ausente conserva el valor; vacío ("") llega como null y lo borra.
    const numberDocument =
      dto.numberDocument !== undefined ? dto.numberDocument : current.numberDocument;
    this.validateDocument(type, numberDocument);
    await this.assertDocumentAvailable(numberDocument, id);
    const supplier = await this.prisma.supplier.update({
      where: { id },
      data: {
        type,
        fullName: dto.fullName?.trim(),
        numberDocument,
        email: dto.email,
        phone: dto.phone,
        cellphone: dto.cellphone?.trim(),
        status: dto.status,
      },
      select: SELECT,
    });
    return {
      data: supplier,
      message: 'Proveedor actualizado correctamente',
      success: true,
    };
  }

  async remove(id: number): Promise<ApiResourcesResponse<unknown>> {
    await this.findOne(id);
    await this.prisma.supplier.delete({ where: { id } });
    return { message: 'Proveedor eliminado correctamente', success: true };
  }
}
