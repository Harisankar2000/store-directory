import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateStoreDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  ownerName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  storeName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  location!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  branchName!: string;
}
