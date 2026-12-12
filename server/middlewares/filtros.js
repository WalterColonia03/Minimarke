const estados = {
  ventas: ['Completada', 'Anulada'],
  caja: ['Abierto', 'Cerrado'],
  inventario: ['Pendiente', 'Aprobada', 'Rechazada', 'Completada', 'Cancelada'],
};

function fechaValida(valor) {
  if (typeof valor !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(valor);
  return Number.isFinite(fecha.getTime()) && fecha.toISOString().startsWith(valor);
}

module.exports = function filtros(req, res, next) {
  const q = req.query;
  const error = mensaje => res.status(400).json({ mensaje });
  const modulo = req.path.split('/')[1];
  if ([q.fecha_inicio, q.fecha_hasta].some(v => v !== undefined && !fechaValida(v))) {
    return error('Usa una fecha válida en formato AAAA-MM-DD.');
  }
  if (q.fecha_inicio && q.fecha_hasta && q.fecha_inicio > q.fecha_hasta) {
    return error('La fecha de inicio no puede ser posterior a la fecha final');
  }
  for (const campo of ['usuario_id', 'producto_id', 'solicitud_id', 'pagina', 'limite', 'dias']) {
    const v = q[campo];
    const max = campo === 'limite' ? 100 : campo === 'dias' ? 36500 : 2147483647;
    if (v !== undefined && (typeof v !== 'string' || !/^[1-9]\d*$/.test(v) || Number(v) > max)) {
      return error('Revisa el filtro ' + campo + '.');
    }
  }
  if (q.umbral !== undefined && (typeof q.umbral !== 'string' || !/^\d+$/.test(q.umbral) || Number(q.umbral) > 2147483647)) {
    return error('El umbral de stock debe ser un entero no negativo.');
  }
  if (q.estado !== undefined && Object.hasOwn(estados, modulo) && !estados[modulo].includes(q.estado)) return error('Estado inválido.');
  if (q.metodo_pago !== undefined && !['Efectivo', 'Yape', 'Plin'].includes(q.metodo_pago)) return error('Método de pago inválido.');
  if (q.soloActivos !== undefined && !['true', 'false'].includes(q.soloActivos)) return error('Filtro de proveedores inválido.');
  if (q.nombre !== undefined && (typeof q.nombre !== 'string' || q.nombre.length > 255)) return error('Filtro de nombre inválido.');
  return next();
};
