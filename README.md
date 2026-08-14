# @andestec/api-parametros-perfilamiento

Capa de abstracción de parámetros para la aplicación **Perfilamiento** como **librería NestJS** de servicios inyectables (sin controladores HTTP). Construida sobre
[`@andestec/api-parametros`](https://github.com/CristobalEfveliz/APIParametros-NestJS) y
[`@andestec/api-dispositivos`](https://github.com/CristobalEfveliz/APIDispositivo-NestJS).

## Arquitectura

```
        ┌─────────────────────┐
        │   BFF (middleware)   │  importa PerfilamientoParametrosModule
        └──────────┬──────────┘
                   │
        ┌──────────▼──────────────┐
        │  @andestec/              │
        │  api-parametros-         │  encapsula reglas Perfilamiento (aplicacionId, ambiente)
        │  perfilamiento           │
        └───┬─────────────────┬───┘
            │ importa         │ importa (solo ConsumoParametrosService, NO GetParametro)
   ┌────────▼──────┐ ┌────────▼──────────────┐
   │ api-          │ │ api-parametros        │──►  Backend ObtencionParametros
   │ dispositivos  │ │ (ConsumoParametros-   │      (GetParametrosValues)
   │ (AmbienteId,  │ │  Service)             │
   │  DispositivoId)│ └───────────────────────┘
   └───────────────┘
```

## ⚠️ Por qué esta librería no usa `ParametrosService.GetParametro()`

A diferencia de [`@andestec/api-parametros-pos`](https://github.com/nait0u/api-pos-parametros)
(que sí delega en `GetParametro()`), esta librería llama **directo** a
`ConsumoParametrosService.getParametrosValues()` y resuelve ella misma la ventana de
vigencia `[Ini, Fin)` del valor.

Razón: `ParametrosService.GetParametro()` resuelve primero la **definición** del
parámetro vía `GetParametroDefinicion`, y ese endpoint del backend
`ObtencionParametros` devuelve `403 - Token Invalido` específicamente para
`Aplicacion_Idl="Perfilamiento"` (confirmado en producción — es un problema del
backend para esa app puntual, no de este código ni de `@andestec/api-parametros`).
`GetParametrosValues` (el endpoint que trae el *valor*), en cambio, sí autentica
correctamente con el mismo contexto. Si en algún momento se corrige el 403 del lado
del backend, esta librería puede simplificarse para delegar en `GetParametro()` como
la variante POS — hoy no puede.

**Nota adicional:** la forma real de la respuesta de `GetParametrosValues`
observada en producción (`ParametrosValuesApp` como array directo de items) no
coincide con el tipo publicado por `@andestec/api-parametros`
(`ParametrosValuesApp: { ParametroValueArray: [...] }`). Esta librería parsea la
respuesta de forma defensiva, aceptando ambas formas.

## Instalación

Se instala como dependencia. Desde git:

```bash
npm install git+https://github.com/CristobalEfveliz/APIParametros-Perfilamiento-NestJS.git#main
```

> Reemplazar por la URL real del repositorio una vez publicado.

El paquete compila su `dist/` automáticamente al instalarse (script `prepare`).

**Dependencias incluidas automáticamente:** `@andestec/api-parametros` y
`@andestec/api-dispositivos` son dependencias directas de este paquete — no hay que
instalarlas por separado.

### Peer dependencies

El proyecto consumidor debe proveer (npm 7+ las instala automáticamente):

```
@nestjs/common
```

### Resolución de tipos (importante)

El `tsconfig.json` del consumidor debe usar una resolución de módulos moderna:

```jsonc
{
  "compilerOptions": {
    "moduleResolution": "NodeNext" // o "node16" / "bundler"
  }
}
```

## Configuración

Esta librería no requiere variables de entorno propias. Hereda la configuración de sus
dependencias:

- `REDIS_*`, `DISPOSITIVO_*`, `ADMIN_DISP_*` — ver [`.env.example` de `@andestec/api-dispositivos`](https://github.com/CristobalEfveliz/APIDispositivo-NestJS/blob/main/.env.example)
- `PARAM_*` — ver [`.env.example` de `@andestec/api-parametros`](https://github.com/CristobalEfveliz/APIParametros-NestJS/blob/main/.env.example)

## Uso

Importa el módulo en el módulo consumidor:

```ts
import { Module } from '@nestjs/common';
import { PerfilamientoParametrosModule } from '@andestec/api-parametros-perfilamiento';

@Module({
  imports: [PerfilamientoParametrosModule],
})
export class SetsessionModule {}
```

Luego inyecta el servicio donde lo necesites:

```ts
import { Injectable } from '@nestjs/common';
import { PerfilamientoParametrosService } from '@andestec/api-parametros-perfilamiento';

@Injectable()
export class MiServicio {
  constructor(private readonly perfilamientoParametros: PerfilamientoParametrosService) {}

  async obtenerUrlClavePublica(empKey: number) {
    const valor = await this.perfilamientoParametros.GetParametroPerfilamiento('PublicKeyPrfURL', { empKey });

    if (!valor) {
      // El parámetro no existe o no tiene valor vigente — manejar caso a caso
      return null;
    }

    return valor;
  }
}
```

## API pública (`PerfilamientoParametrosService`)

| Método | Descripción |
|---|---|
| `GetParametroPerfilamiento(parametroId, contexto)` | Obtiene el valor vigente de un parámetro de la app Perfilamiento, llamando directo a `GetParametrosValues`. Retorna `''` si no existe, no está vigente, o si el backend devuelve `'--Nulo--'`. |

### `GetParametroPerfilamiento(parametroId, contexto): Promise<string>`

```ts
interface ContextoPerfilamientoBase {
  empKey: number;
}
```

**Flujo interno:**

1. **Ambiente** — resuelto desde el dispositivo físico vía `DispositivoService.GetDispositivoAmbiente()`. Si el dispositivo no está configurado, usa `'PRUEBAS'` como fallback.
2. **Alcance** — todos los parámetros conocidos de esta app son de tipo `"Disp"` (dispositivo); se usa `DispositivoService.GetDispositivoId()` directamente, sin depender de que `@andestec/api-parametros` resuelva el `TipoDefinicionId` (porque no se pasa por esa capa).
3. **Consulta** — `ConsumoParametrosService.getParametrosValues()` con `Aplicacion_Idl='Perfilamiento'`, `Modo='WebApp'`.
4. **Selección de vigencia** — de los items devueltos con el `ParametroId` pedido, se descartan los que no caen dentro de su ventana `[Ini, Fin)` al momento de la consulta; si hay más de un candidato vigente, se toma el de `Ini` más reciente.
5. **Valor vacío** — si no hay candidato vigente, o el valor es `'--Nulo--'`, el método retorna `''`. No aplica fallbacks de negocio.

### Responsabilidad del consumidor

Cuando `GetParametroPerfilamiento` retorna `''`, significa que el parámetro no tiene
valor vigente configurado para ese contexto. **El consumidor decide qué hacer** en
cada caso (valor por defecto, error, omisión, etc.). Esta librería no asume ningún
comportamiento de negocio ante el vacío.

## Desarrollo

```bash
npm install
npm test        # jest
npm run typecheck
npm run build    # tsc → dist/ (corre solo al instalar como dependencia git)
```

## Licencia

Restringido (`publishConfig.access: restricted`).
