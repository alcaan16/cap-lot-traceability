// Pruebas de registrarProduccion (FEFO) y stockProducto sobre los datos de ejemplo de db/data
const cds = require('@sap/cds');

const { GET, POST, expect } = cds.test(__dirname + '/..');

const ACEITE = '30000000-0000-0000-0000-000000000004';
const BASE = '/api/logistica';

const disponibles = async () => {
  const { data } = await GET(`${BASE}/LotesProveedor?$orderby=numeroLote`);
  return Object.fromEntries(data.value.map(l => [l.numeroLote, Number(l.cantidadDisponible)]));
};

describe('registrarProduccion', () => {
  beforeEach(async () => { await cds.test.data.reset(); });

  it('reparte el consumo por FEFO: agota el lote que caduca antes y sigue con el siguiente', async () => {
    const { data } = await POST(`${BASE}/registrarProduccion`, {
      productoId: ACEITE, cantidadProducida: 100, fechaProduccion: '2026-08-20'
    });
    expect(data.numeroLoteInterno).to.equal('LI-20260820-001');
    expect(await disponibles()).to.eql({
      'LOTE-2026-001': 0, 'LOTE-2026-002': 45, 'LOTE-2026-003': 50
    });
    const { data: consumos } = await GET(`${BASE}/ConsumosLote`);
    const total = consumos.value.reduce((s, c) => s + Number(c.cantidadConsumida), 0);
    expect(total).to.equal(100);
  });

  it('sin stock suficiente devuelve 400 con disponible y necesario, y no escribe nada', async () => {
    const err = await POST(`${BASE}/registrarProduccion`, {
      productoId: ACEITE, cantidadProducida: 500, fechaProduccion: '2026-08-21'
    }).catch(e => e);
    expect(err.response.status).to.equal(400);
    expect(err.message).to.match(/Disponible: 195, necesario: 500/);
    const { data: internos } = await GET(`${BASE}/LotesInternos`);
    const { data: consumos } = await GET(`${BASE}/ConsumosLote`);
    expect(internos.value).to.have.length(0);
    expect(consumos.value).to.have.length(0);
    expect(await disponibles()).to.eql({
      'LOTE-2026-001': 80, 'LOTE-2026-002': 65, 'LOTE-2026-003': 50
    });
  });

  it('rechaza una cantidad igual o menor que cero', async () => {
    const err = await POST(`${BASE}/registrarProduccion`, {
      productoId: ACEITE, cantidadProducida: 0, fechaProduccion: '2026-08-21'
    }).catch(e => e);
    expect(err.response.status).to.equal(400);
  });

  it('numera los lotes internos del mismo día de forma correlativa', async () => {
    const body = { productoId: ACEITE, cantidadProducida: 10, fechaProduccion: '2026-08-22' };
    await POST(`${BASE}/registrarProduccion`, body);
    const { data } = await POST(`${BASE}/registrarProduccion`, body);
    expect(data.numeroLoteInterno).to.equal('LI-20260822-002');
  });
});

describe('stockProducto', () => {
  beforeEach(async () => { await cds.test.data.reset(); });

  it('suma lo disponible en los lotes de proveedor del producto', async () => {
    const { data } = await GET(`${BASE}/stockProducto(productoId=${ACEITE})`);
    expect(Number(data.value)).to.equal(195);
  });
});
