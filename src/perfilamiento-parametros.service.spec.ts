import { PerfilamientoParametrosService } from './perfilamiento-parametros.service.js';

const AHORA = new Date('2026-08-10T12:00:00Z').getTime();

function fakeDispositivoService(ambiente: string | null = 'Desarrollo') {
  return {
    GetDispositivoId: () => 'VMDesaConiPos18',
    GetDispositivoAmbiente: async () => ambiente,
  } as any;
}

function fakeConsumo(respuesta: unknown) {
  return { getParametrosValues: async () => respuesta } as any;
}

function fakeConsumoQueLanza() {
  return {
    getParametrosValues: async () => {
      throw new Error('network down');
    },
  } as any;
}

describe('PerfilamientoParametrosService.GetParametroPerfilamiento', () => {
  const nowSpy = () => jest.spyOn(Date, 'now').mockReturnValue(AHORA);

  afterEach(() => jest.restoreAllMocks());

  it('resuelve el valor vigente cuando ParametrosValuesApp es un array directo', async () => {
    nowSpy();
    const service = new PerfilamientoParametrosService(
      fakeConsumo({
        ParametrosValuesApp: [
          {
            ParametroId: 'PublicKeyPrfURL',
            ValorParametroIni: '2026-08-05T18:34:00',
            ValorParametroFin: '2090-12-31T23:59:00',
            ValorParametroValor: 'https://g001-meta18.enternet.cl/PublicKey/jwt_public.pem',
          },
        ],
      }),
      fakeDispositivoService(),
    );

    const valor = await service.GetParametroPerfilamiento('PublicKeyPrfURL', { empKey: 1008 });
    expect(valor).toBe('https://g001-meta18.enternet.cl/PublicKey/jwt_public.pem');
  });

  it('resuelve el valor cuando ParametrosValuesApp viene anidado en ParametroValueArray', async () => {
    nowSpy();
    const service = new PerfilamientoParametrosService(
      fakeConsumo({
        ParametrosValuesApp: {
          ParametroValueArray: [
            {
              ParametroId: 'PublicKeyPrfURL',
              ValorParametroIni: '2026-08-05T18:34:00',
              ValorParametroFin: '2090-12-31T23:59:00',
              ValorParametroValor: 'https://ejemplo.cl/pub.pem',
            },
          ],
        },
      }),
      fakeDispositivoService(),
    );

    const valor = await service.GetParametroPerfilamiento('PublicKeyPrfURL', { empKey: 1008 });
    expect(valor).toBe('https://ejemplo.cl/pub.pem');
  });

  it('ignora otros ParametroId presentes en la misma respuesta', async () => {
    nowSpy();
    const service = new PerfilamientoParametrosService(
      fakeConsumo({
        ParametrosValuesApp: [
          { ParametroId: 'OtroParametro', ValorParametroValor: 'otro-valor' },
          {
            ParametroId: 'PublicKeyPrfURL',
            ValorParametroIni: '2026-08-05T18:34:00',
            ValorParametroFin: '2090-12-31T23:59:00',
            ValorParametroValor: 'https://ejemplo.cl/pub.pem',
          },
        ],
      }),
      fakeDispositivoService(),
    );

    const valor = await service.GetParametroPerfilamiento('PublicKeyPrfURL', { empKey: 1008 });
    expect(valor).toBe('https://ejemplo.cl/pub.pem');
  });

  it('con varios candidatos vigentes, elige el de Ini más reciente', async () => {
    nowSpy();
    const service = new PerfilamientoParametrosService(
      fakeConsumo({
        ParametrosValuesApp: [
          {
            ParametroId: 'PublicKeyPrfURL',
            ValorParametroIni: '2020-01-01T00:00:00',
            ValorParametroFin: '2090-12-31T23:59:00',
            ValorParametroValor: 'viejo',
          },
          {
            ParametroId: 'PublicKeyPrfURL',
            ValorParametroIni: '2026-01-01T00:00:00',
            ValorParametroFin: '2090-12-31T23:59:00',
            ValorParametroValor: 'nuevo',
          },
        ],
      }),
      fakeDispositivoService(),
    );

    const valor = await service.GetParametroPerfilamiento('PublicKeyPrfURL', { empKey: 1008 });
    expect(valor).toBe('nuevo');
  });

  it('descarta candidatos vencidos (Fin en el pasado) y devuelve vacío si no queda ninguno vigente', async () => {
    nowSpy();
    const service = new PerfilamientoParametrosService(
      fakeConsumo({
        ParametrosValuesApp: [
          {
            ParametroId: 'PublicKeyPrfURL',
            ValorParametroIni: '2020-01-01T00:00:00',
            ValorParametroFin: '2021-01-01T00:00:00',
            ValorParametroValor: 'vencido',
          },
        ],
      }),
      fakeDispositivoService(),
    );

    const valor = await service.GetParametroPerfilamiento('PublicKeyPrfURL', { empKey: 1008 });
    expect(valor).toBe('');
  });

  it('trata fechas centinela (0000-00-00) como sin límite', async () => {
    nowSpy();
    const service = new PerfilamientoParametrosService(
      fakeConsumo({
        ParametrosValuesApp: [
          {
            ParametroId: 'PublicKeyPrfURL',
            ValorParametroIni: '0000-00-00T00:00:00',
            ValorParametroFin: '0000-00-00T00:00:00',
            ValorParametroValor: 'sin-limite',
          },
        ],
      }),
      fakeDispositivoService(),
    );

    const valor = await service.GetParametroPerfilamiento('PublicKeyPrfURL', { empKey: 1008 });
    expect(valor).toBe('sin-limite');
  });

  it("normaliza el centinela '--Nulo--' a string vacío", async () => {
    nowSpy();
    const service = new PerfilamientoParametrosService(
      fakeConsumo({
        ParametrosValuesApp: [
          {
            ParametroId: 'PublicKeyPrfURL',
            ValorParametroIni: '2020-01-01T00:00:00',
            ValorParametroFin: '2090-12-31T23:59:00',
            ValorParametroValor: '--Nulo--',
          },
        ],
      }),
      fakeDispositivoService(),
    );

    const valor = await service.GetParametroPerfilamiento('PublicKeyPrfURL', { empKey: 1008 });
    expect(valor).toBe('');
  });

  it('si getParametrosValues falla (red/backend), devuelve vacío sin lanzar', async () => {
    const service = new PerfilamientoParametrosService(fakeConsumoQueLanza(), fakeDispositivoService());
    const valor = await service.GetParametroPerfilamiento('PublicKeyPrfURL', { empKey: 1008 });
    expect(valor).toBe('');
  });

  it('respuesta sin ParametrosValuesApp (forma inesperada) se tolera como vacío', async () => {
    const service = new PerfilamientoParametrosService(fakeConsumo({}), fakeDispositivoService());
    const valor = await service.GetParametroPerfilamiento('PublicKeyPrfURL', { empKey: 1008 });
    expect(valor).toBe('');
  });
});
