const { Usuario } = require('../models');

// Bloquear primero al operador y luego el turno. La desactivación y el cobro
// quedan ordenados incluso cuando la petición ya pasó por verificarToken.
module.exports = async function verificarOperador(actor, transaction) {
  const actual = await Usuario.findByPk(actor.id, {
    attributes: ['activo', 'sesion_activa', 'session_version', 'rol'],
    transaction, lock: transaction.LOCK.UPDATE,
  });
  if (!actual?.activo || !actual.sesion_activa || actual.session_version !== actor.sessionVersion || actual.rol !== actor.rol) {
    throw { status: 401, mensaje: 'La sesión cambió. Revisa el historial antes de repetir la operación.' };
  }
};
