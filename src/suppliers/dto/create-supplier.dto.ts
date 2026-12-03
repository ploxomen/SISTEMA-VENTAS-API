import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { StatusGlobal, TypeSupplier } from '../../generated/prisma/enums.js';

// Un campo opcional vacío del formulario ("") equivale a null: permite borrar el dato al editar.
const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

export class CreateSupplierDto {
  @IsOptional()
  @IsEnum(TypeSupplier, { message: 'El tipo de proveedor no es válido' })
  type?: TypeSupplier;

  @IsString()
  @IsNotEmpty({ message: 'El nombre o razón social es obligatorio' })
  @MaxLength(150)
  fullName: string;

  /** RUC (11 dígitos) para empresas; DNI (8) o RUC (11) para persona natural. */
  @Transform(emptyToNull)
  @IsOptional()
  @IsString()
  numberDocument?: string | null;

  @Transform(emptyToNull)
  @IsOptional()
  @IsEmail({}, { message: 'El correo no es válido' })
  email?: string | null;

  @Transform(emptyToNull)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string | null;

  @IsString()
  @IsNotEmpty({ message: 'El celular es obligatorio' })
  @MaxLength(20)
  cellphone: string;

  @IsOptional()
  @IsEnum(StatusGlobal, { message: 'El estado no es válido' })
  status?: StatusGlobal;
}
