// Formato común de consulta e índice. La regla distingue acentos, pero
// trata las mayúsculas y las representaciones Unicode equivalentes por igual.
const columnasIdentidadProducto = ['nombre', 'marca'].map((campo) =>
  `lower(normalize(btrim("${campo}")) COLLATE "und-x-icu")`
);

module.exports = { columnasIdentidadProducto };
