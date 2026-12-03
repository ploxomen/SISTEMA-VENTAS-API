import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PaymentMethod } from '../../generated/prisma/enums.js';

export class SaleLotDto {
  @IsInt()
  @IsPositive()
  lotId: number;

  @IsInt()
  @IsPositive()
  quantity: number;
}

export class SaleItemDto {
  @IsInt()
  @IsPositive()
  productId: number;

  @IsInt()
  @IsPositive()
  quantity: number;

  /** Precio que vio el cajero; si cambió en el servidor se rechaza la venta. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  unitPrice?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaleLotDto)
  lots?: SaleLotDto[];
}

export class SalePaymentDto {
  // El frontend envía "cash", "yape", "plin", "digital_wallet": se normaliza a mayúsculas.
  @Transform(({ value }) =>
    typeof value === 'string' ? value.toUpperCase() : value,
  )
  @IsEnum(PaymentMethod, { message: 'Método de pago no válido' })
  method: PaymentMethod;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  receivedAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  reference?: string;
}

export class CreateSaleDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'La venta debe tener al menos un producto' })
  @ValidateNested({ each: true })
  @Type(() => SaleItemDto)
  items: SaleItemDto[];

  @IsArray()
  @ArrayMinSize(1, { message: 'Debe registrarse al menos un pago' })
  @ValidateNested({ each: true })
  @Type(() => SalePaymentDto)
  payments: SalePaymentDto[];

  /** Total que vio el cajero; se contrasta con los precios vigentes. */
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  total: number;
}
