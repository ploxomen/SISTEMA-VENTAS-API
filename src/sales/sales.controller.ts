import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { SalesService } from './sales.service.js';
import { CreateSaleDto } from './dto/create-sale.dto.js';
import { PaginationDto } from '../common/dto/pagination.dto.js';
import { RequireModule } from '../auth/decorators/require-module.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { AppModules } from '../auth/app-modules.js';

@Controller('sales')
@RequireModule(AppModules.POS)
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Post()
  create(@Body() dto: CreateSaleDto, @CurrentUser('sub') userId: number) {
    return this.salesService.create(dto, userId);
  }

  @Get()
  findAll(@Query() pagination: PaginationDto) {
    return this.salesService.findAll(pagination);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.salesService.findOne(id);
  }
}
