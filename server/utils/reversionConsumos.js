function planificarReversionConsumos(consumos, cantidadPerdida) {
  if (!Array.isArray(consumos)) throw new TypeError('Los consumos deben ser una lista');
  if (!Number.isInteger(cantidadPerdida) || cantidadPerdida < 0) {
    throw new RangeError('La cantidad perdida debe ser un entero no negativo');
  }

  let pendientePerdida = cantidadPerdida;
  const plan = consumos.map((consumo) => {
    const cantidad = Number(consumo.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1) {
      throw new RangeError('Cada consumo debe tener una cantidad entera positiva');
    }

    const cantidadPerdidaFila = Math.min(cantidad, pendientePerdida);
    pendientePerdida -= cantidadPerdidaFila;

    return {
      consumo,
      cantidadPerdida: cantidadPerdidaFila,
      cantidadRepuesta: cantidad - cantidadPerdidaFila,
    };
  });

  if (pendientePerdida > 0) {
    throw new RangeError('La pérdida supera la cantidad consumida en los lotes');
  }

  return plan;
}

module.exports = { planificarReversionConsumos };
