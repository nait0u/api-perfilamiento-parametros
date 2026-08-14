import { Injectable, Logger } from '@nestjs/common';
import { ConsumoParametrosService } from '@andestec/api-parametros';
import { DispositivoService } from '@andestec/api-dispositivos';

export interface ContextoPerfilamientoBase {
  /** Empresa (EmpKey). Participa en el strControl de autenticación del backend
   * ObtencionParametros — el parámetro es de alcance "Disp", no depende de esto
   * para resolver el valor. */
  empKey: number;
}

interface ValorParametroItemCrudo {
  ParametroId?: string;
  ValorParametroIni?: string;
  ValorParametroFin?: string;
  ValorParametroValor?: string;
}

const APLICACION_ID = 'Perfilamiento';
const MODO = 'WebApp';

/** Centinela de "sin límite" usado por el backend (fecha nula GeneXus). */
function esFechaSinLimite(fecha?: string): boolean {
  return !fecha || fecha.startsWith('0000-00-00');
}

function aEpoch(fecha: string | undefined, siVacio: number): number {
  if (esFechaSinLimite(fecha)) return siVacio;
  const t = Date.parse(fecha!);
  return Number.isNaN(t) ? siVacio : t;
}

/**
 * Extrae la lista de items de valor de la respuesta cruda de `getParametrosValues`,
 * tolerando dos formas observadas en producción: `ParametrosValuesApp` como array
 * directo, o como `{ ParametroValueArray: [...] }` (el tipo publicado por
 * `@andestec/api-parametros`, que no coincide con lo que devuelve el backend real
 * para todas las apps).
 */
function extraerItems(respuesta: unknown): ValorParametroItemCrudo[] {
  const raw = (respuesta as { ParametrosValuesApp?: unknown } | undefined)?.ParametrosValuesApp;
  if (Array.isArray(raw)) return raw as ValorParametroItemCrudo[];
  const anidado = (raw as { ParametroValueArray?: unknown } | undefined)?.ParametroValueArray;
  return Array.isArray(anidado) ? (anidado as ValorParametroItemCrudo[]) : [];
}

/** Elige, entre los candidatos vigentes `[Ini, Fin)` en `ahora`, el de `Ini` más reciente. */
function seleccionarVigente(items: ValorParametroItemCrudo[], ahora: number): ValorParametroItemCrudo | undefined {
  const vigentes = items.filter((item) => {
    const ini = aEpoch(item.ValorParametroIni, -Infinity);
    const fin = aEpoch(item.ValorParametroFin, Infinity);
    return ahora >= ini && ahora < fin;
  });
  if (vigentes.length === 0) return undefined;
  return vigentes.reduce((mejor, actual) =>
    aEpoch(actual.ValorParametroIni, -Infinity) > aEpoch(mejor.ValorParametroIni, -Infinity) ? actual : mejor,
  );
}

/**
 * Homólogo de `GetParametroPos` (de `@andestec/api-parametros-pos`) para la app
 * **Perfilamiento**. No puede delegar en `ParametrosService.GetParametro()` como
 * hace la variante POS: el backend `ObtencionParametros` devuelve 403 en
 * `GetParametroDefinicion` para `Aplicacion_Idl="Perfilamiento"` (confirmado en
 * producción), y `GetParametro()` depende de esa llamada para resolver la
 * definición antes de leer el valor. Este servicio llama directo a
 * `GetParametrosValues` (que sí funciona) y resuelve la ventana de vigencia
 * `[Ini, Fin)` él mismo.
 */
@Injectable()
export class PerfilamientoParametrosService {
  private readonly logger = new Logger(PerfilamientoParametrosService.name);

  constructor(
    private readonly consumoParametrosService: ConsumoParametrosService,
    private readonly dispositivoService: DispositivoService,
  ) {}

  async GetParametroPerfilamiento(parametroId: string, contexto: ContextoPerfilamientoBase): Promise<string> {
    const alcanceId = this.dispositivoService.GetDispositivoId() ?? '';
    const ambienteId = (await this.dispositivoService.GetDispositivoAmbiente()) || 'PRUEBAS';

    let respuesta: unknown;
    try {
      respuesta = await this.consumoParametrosService.getParametrosValues({
        empKey: contexto.empKey,
        parametroId,
        alcanceId,
        ambienteId,
        aplicacionIdl: APLICACION_ID,
        modo: MODO,
      });
    } catch (error) {
      this.logger.warn(`GetParametroPerfilamiento(${parametroId}): falló getParametrosValues — ${(error as Error).message}`);
      return '';
    }

    const items = extraerItems(respuesta).filter((item) => item.ParametroId === parametroId);
    const vigente = seleccionarVigente(items, Date.now());
    const valor = vigente?.ValorParametroValor ?? '';

    return valor === '--Nulo--' ? '' : valor;
  }
}
