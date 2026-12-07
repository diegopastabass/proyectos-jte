import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

export class DateRangeDto {
  @IsOptional()
  @Matches(DAY_FORMAT, { message: 'start debe tener formato YYYY-MM-DD' })
  @IsDateString({ strict: true }, { message: 'start no es una fecha válida' })
  start?: string;

  @IsOptional()
  @Matches(DAY_FORMAT, { message: 'end debe tener formato YYYY-MM-DD' })
  @IsDateString({ strict: true }, { message: 'end no es una fecha válida' })
  end?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  limit?: number;
}
