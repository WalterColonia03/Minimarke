export function obtenerEstadoDocumentoInterno(venta) {
  const anulado = venta?.estado === 'Anulada';

  return {
    anulado,
    etiqueta: anulado ? 'REGISTRO INTERNO ANULADO' : 'REGISTRO INTERNO DE VENTA',
    sufijoArchivo: anulado ? '_ANULADO' : '',
  };
}
