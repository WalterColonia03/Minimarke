function planificarReversionConsumos(consumos, cantidadPerdida, devolver) {
  if (!Array.isArray(consumos)) throw new TypeError('Los consumos deben ser una lista');
  if (!Number.isInteger(cantidadPerdida) || cantidadPerdida < 0) {
    throw new RangeError('La cantidad perdida debe ser un entero no negativo');
  }

  let pendiente = devolver ?? consumos.reduce((s, c) => s + Number(c.cantidad), 0);
  if (!Number.isSafeInteger(pendiente) || pendiente < 0) throw new RangeError('Cantidad a devolver inválida');
  let pendientePerdida = cantidadPerdida;
  const plan = consumos.map((consumo) => {
    const cantidad = Number(consumo.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1) {
      throw new RangeError('Cada consumo debe tener una cantidad entera positiva');
    }

    const seleccion = Math.min(cantidad, pendiente);
    pendiente -= seleccion;
    const cantidadPerdidaFila = Math.min(seleccion, pendientePerdida);
    pendientePerdida -= cantidadPerdidaFila;

    return {
      consumo,
      cantidadPerdida: cantidadPerdidaFila,
      cantidadRepuesta: seleccion - cantidadPerdidaFila,
      cantidadConservada: cantidad - seleccion,
    };
  });

  if (pendiente > 0) throw new RangeError('Devolución mayor al consumo disponible');
  if (pendientePerdida > 0) {
    throw new RangeError('La pérdida supera la cantidad consumida en los lotes');
  }

  return plan;
}

module.exports = { planificarReversionConsumos };
