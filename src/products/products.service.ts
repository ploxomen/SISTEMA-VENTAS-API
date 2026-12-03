import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FilesService } from '../files/files.service.js';
import { ApiListResponse } from '../common/interfaces/api-response.interface.js';
import { paginate } from '../common/utils/paginate.utils.js';
import { Prisma } from '../generated/prisma/client.js';
import { REQUEST } from '@nestjs/core';
import type { Request } from 'express';
import { GetProductsDto } from './dto/get-product.dto.js';
type ProductWithRelations = Prisma.ProductGetPayload<{
  select: {
    id: true;
    name: true;
    description: true;
    salePrice: true;
    initialStock: true;
    hasExpiration: true;
    minimunStock: true;
    category: { select: { name: true } };
    brand: { select: { name: true } };
    productImg: { where: { isPrincipal: true }; select: { url: true } };
  };
}>;
@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly filesService: FilesService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}
  getUrlBase(): string {
    return `${this.request.protocol}://${this.request.get('host')}`;
  }
  async create(
    createProductDto: CreateProductDto,
    imageFile: Express.Multer.File[],
  ) {
    const savedImages = await this.filesService.saveProductImages(imageFile);
    const { lots, images, ...productData } = createProductDto;
    try {
      // 2. Crear el producto y sus imágenes en Prisma.
      return await this.prisma.product.create({
        data: {
          ...productData,
          productImg: {
            create: savedImages.map((file, key) => ({
              url: file.path,
              name: file.originalName,
              isPrincipal: images?.some(
                (img, kImg) => kImg === key && img.isPrimary,
              ),
            })),
          },
          productLote: {
            create: lots.map((lot) => ({
              ...lot,
              expirationDate: new Date(`${lot.expirationDate}T00:00:00.000Z`),
            })),
          },
        },
        include: {
          productImg: true,
          productLote: true,
        },
      });
    } catch (error) {
      // Si falla Prisma, deben eliminarse los archivos
      // que ya se guardaron en el disco.
      await this.filesService.deleteProductImages(savedImages);

      throw new InternalServerErrorException(
        'No se pudo registrar el producto',
      );
    }
  }

  async findAll(paginationDto: GetProductsDto): Promise<ApiListResponse<any>> {
    let whereProduct: { categoryId?: number; subcategoryId?: number } = {};
    if (
      paginationDto?.categoryId !== undefined &&
      paginationDto.categoryId !== 0
    ) {
      whereProduct.categoryId = paginationDto.categoryId;
    }
    if (
      paginationDto?.subcategoryId !== undefined &&
      paginationDto.subcategoryId !== 0
    ) {
      whereProduct.subcategoryId = paginationDto.subcategoryId;
    }
    const products = await paginate<ProductWithRelations, any>(
      this.prisma.product as any,
      paginationDto,
      {
        select: {
          id: true,
          name: true,
          description: true,
          salePrice: true,
          initialStock: true,
          hasExpiration: true,
          minimunStock: true,
          brand: {
            select : {
              name:  true
            }
          },
          category: {
            select: {
              name: true,
            },
          },
          productImg: {
            where: {
              isPrincipal: true,
            },
            select: {
              url: true,
            },
            take: 1,
          },
        },
        where: {
          ...whereProduct,
        },
      },
    );
    return {
      data: products.data.map((product) => {
        const principalImage = product.productImg?.[0]; // O product.images?.[0]
        return {
          id: product.id,
          name: product.name,
          description: product.description,
          price: parseFloat(product.salePrice.toString()),
          stock: product.initialStock,
          minimunStock: product.minimunStock,
          url: principalImage
            ? principalImage.url.startsWith('http')
              ? principalImage.url
              : this.getUrlBase() + principalImage.url
            : null,
          categoryName: product.category.name ?? 'Sin categoría',
          brand: product.brand.name ?? 'Sin marca',
          hasExpiration: product.hasExpiration
        };
      }),
      pagination: { ...products.pagination },
    };
  }

  async findOne(id: number) {
    const product = await this.prisma.product.findFirst({
      include : {
        productLote: true,
        productImg: true
      },
      where : {
        id
      }
    });
    if (!product) {
      throw new NotFoundException(`El producto #${id} no existe`);
    }
    return product;
  }

  /**
   * Edición completa del producto (multipart, igual que la creación).
   * - `images`: JSON con TODAS las imágenes que deben quedar, en orden. Las existentes
   *   llevan `id`; las nuevas no lo llevan y se asocian en orden a los archivos `imageFile`.
   *   Las imágenes existentes que no aparezcan se eliminan (BD y almacenamiento).
   * - `lots`: JSON con TODOS los lotes que deben quedar (con `id` los existentes).
   * `provided` indica qué claves llegaron realmente en el cuerpo, porque el DTO parcial
   *   rellena `lots` con [] cuando no se envía.
   */
  async update(
    id: number,
    dto: UpdateProductDto,
    files: Express.Multer.File[],
    provided: { lots: boolean; images: boolean },
  ) {
    const current = await this.findOne(id);
    const { lots: lotsInput, images: imagesInput, id: _ignoredId, ...fields } = dto;

    // --- Integridad de relaciones (evita errores 500 por llaves foráneas) ---
    const categoryId = fields.categoryId ?? current.categoryId;
    const subcategoryId = fields.subcategoryId ?? current.subcategoryId;
    if (fields.categoryId !== undefined || fields.subcategoryId !== undefined) {
      const sub = await this.prisma.subCategory.findFirst({
        where: { id: subcategoryId, categoryId },
        select: { id: true },
      });
      if (!sub) {
        throw new BadRequestException(
          'La subcategoría no pertenece a la categoría seleccionada',
        );
      }
    }
    if (fields.brandId !== undefined) {
      const brand = await this.prisma.brand.findUnique({
        where: { id: fields.brandId },
        select: { id: true },
      });
      if (!brand) throw new BadRequestException('La marca seleccionada no existe');
    }
    const hasExpiration = fields.hasExpiration ?? current.hasExpiration;

    // --- Lotes ---
    const currentLotIds = new Set(current.productLote.map((l) => l.id));
    const lotsPlan = provided.lots
      ? (lotsInput ?? []).map((l: any) => {
          const quantity = Number(l.quantity);
          const lotNumber = String(l.lotNumber ?? '').trim();
          const expirationDate = new Date(`${String(l.expirationDate).slice(0, 10)}T00:00:00.000Z`);
          if (!lotNumber) throw new BadRequestException('Cada lote requiere un número');
          if (!Number.isInteger(quantity) || quantity < 0) {
            throw new BadRequestException(`La cantidad del lote ${lotNumber} no es válida`);
          }
          if (Number.isNaN(expirationDate.getTime())) {
            throw new BadRequestException(`La fecha de vencimiento del lote ${lotNumber} no es válida`);
          }
          if (l.id !== undefined && l.id !== null && !currentLotIds.has(Number(l.id))) {
            throw new BadRequestException(`El lote #${l.id} no pertenece al producto`);
          }
          return { id: l.id ? Number(l.id) : undefined, lotNumber, quantity, expirationDate };
        })
      : undefined;
    // Con vencimiento, el stock es la suma de los lotes; sin vencimiento, el indicado.
    const finalLotQuantity = hasExpiration
      ? (lotsPlan ?? current.productLote).reduce((s, l) => s + l.quantity, 0)
      : undefined;
    const initialStock = hasExpiration
      ? finalLotQuantity
      : (fields.initialStock ?? current.initialStock);

    // --- Imágenes ---
    const currentImgById = new Map(current.productImg.map((i) => [i.id, i]));
    let entries: { id?: number; isPrimary: boolean }[] | undefined;
    if (provided.images) {
      entries = (imagesInput ?? []).map((e: any) => ({
        id: e.id ? Number(e.id) : undefined,
        isPrimary: e.isPrimary === true || e.isPrimary === 'true',
      }));
      const unknown = entries.find((e) => e.id !== undefined && !currentImgById.has(e.id));
      if (unknown) {
        throw new BadRequestException(`La imagen #${unknown.id} no pertenece al producto`);
      }
      if (entries.filter((e) => e.id === undefined).length !== files.length) {
        throw new BadRequestException(
          'La cantidad de archivos no coincide con las imágenes nuevas indicadas',
        );
      }
    } else if (files.length > 0) {
      entries = [
        ...current.productImg.map((i) => ({ id: i.id, isPrimary: i.isPrincipal })),
        ...files.map(() => ({ isPrimary: false })),
      ];
    }
    const keptIds = (entries ?? []).filter((e) => e.id !== undefined).map((e) => e.id as number);
    const removedImages = entries
      ? current.productImg.filter((i) => !keptIds.includes(i.id))
      : [];

    const saved = files.length ? await this.filesService.saveProductImages(files) : [];
    try {
      await this.prisma.$transaction(async (tx) => {
        if (!hasExpiration) {
          await tx.productLote.deleteMany({ where: { productId: id } });
        } else if (lotsPlan) {
          await tx.productLote.deleteMany({
            where: {
              productId: id,
              id: { notIn: lotsPlan.filter((l) => l.id).map((l) => l.id as number) },
            },
          });
          for (const l of lotsPlan) {
            const data = { lotNumber: l.lotNumber, quantity: l.quantity, expirationDate: l.expirationDate };
            if (l.id) await tx.productLote.update({ where: { id: l.id }, data });
            else await tx.productLote.create({ data: { ...data, productId: id } });
          }
        }
        if (entries) {
          await tx.productImg.deleteMany({ where: { productId: id, id: { notIn: keptIds } } });
          const rowIds: number[] = [];
          let next = 0;
          for (const e of entries) {
            if (e.id !== undefined) {
              rowIds.push(e.id);
            } else {
              const file = saved[next++];
              const row = await tx.productImg.create({
                data: { productId: id, url: file.path, name: file.originalName, isPrincipal: false },
              });
              rowIds.push(row.id);
            }
          }
          await tx.productImg.updateMany({ where: { productId: id }, data: { isPrincipal: false } });
          const primaryIdx = entries.findIndex((e) => e.isPrimary);
          const principalId = rowIds[primaryIdx >= 0 ? primaryIdx : 0];
          if (principalId !== undefined) {
            await tx.productImg.update({ where: { id: principalId }, data: { isPrincipal: true } });
          }
        }
        await tx.product.update({ where: { id }, data: { ...fields, initialStock } });
      });
    } catch (error) {
      // Si falla la transacción no deben quedar archivos huérfanos.
      await this.filesService.deleteProductImages(saved);
      throw new InternalServerErrorException('No se pudo actualizar el producto');
    }
    await this.filesService.deleteProductImages(removedImages.map((i) => ({ path: i.url })));
    return {
      success: true,
      message: 'Producto actualizado correctamente',
      data: await this.findOne(id),
    };
  }

  async remove(id: number) {
    const product = await this.findOne(id);
    const sold = await this.prisma.saleItem.count({ where: { productId: id } });
    if (sold > 0) {
      throw new ConflictException(
        'No se puede eliminar: el producto tiene ventas registradas',
      );
    }
    // Lotes e imágenes se eliminan en cascada (onDelete: Cascade).
    await this.prisma.product.delete({ where: { id } });
    await this.filesService.deleteProductImages(
      product.productImg.map((img) => ({ path: img.url })),
    );
    return { success: true, message: 'Producto eliminado correctamente' };
  }
}
