import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseInterceptors,
  BadRequestException,
  UploadedFiles,
  Query,
  Req,
  ParseIntPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { ProductsService } from './products.service.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { GetProductsDto } from './dto/get-product.dto.js';

const productImagesInterceptor = FilesInterceptor('imageFile', 10, {
  storage: memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
  fileFilter: (_req, file, callback) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.mimetype)) {
      return callback(
        new BadRequestException('Formato de imagen no permitido'),
        false,
      );
    }

    callback(null, true);
  },
});

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post()
  @UseInterceptors(productImagesInterceptor)
  create(
    @Body() createProductDto: CreateProductDto,
    @UploadedFiles() imageFile: Express.Multer.File[],
  ) {
    return this.productsService.create(createProductDto, imageFile ?? []);
  }

  @Get()
  findAll(@Query() paginationDto: GetProductsDto) {
    return this.productsService.findAll(paginationDto);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.productsService.findOne(+id);
  }

  @Patch(':id')
  @UseInterceptors(productImagesInterceptor)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateProductDto: UpdateProductDto,
    @UploadedFiles() imageFile: Express.Multer.File[],
    @Req() request: Request,
  ) {
    // El DTO parcial rellena `lots` con [] aunque no se envíe: se consulta el cuerpo original.
    const body = (request.body ?? {}) as Record<string, unknown>;
    return this.productsService.update(id, updateProductDto, imageFile ?? [], {
      lots: 'lots' in body,
      images: 'images' in body,
    });
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.productsService.remove(+id);
  }
}
