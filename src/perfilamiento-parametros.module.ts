import { Module } from '@nestjs/common';
import { ParametrosModule } from '@andestec/api-parametros';
import { DispositivoModule } from '@andestec/api-dispositivos';
import { PerfilamientoParametrosService } from './perfilamiento-parametros.service.js';

@Module({
  imports: [ParametrosModule, DispositivoModule],
  providers: [PerfilamientoParametrosService],
  exports: [PerfilamientoParametrosService],
})
export class PerfilamientoParametrosModule {}
