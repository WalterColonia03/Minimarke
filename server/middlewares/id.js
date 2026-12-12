module.exports = function validarId(req, res, next, id) {
  if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647) {
    return res.status(400).json({ mensaje: 'Identificador inválido.' });
  }
  return next();
};
