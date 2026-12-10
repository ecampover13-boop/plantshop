// MFA_REQUIRED: 'admin' (por defecto, obligatorio para administradores), 'all' o 'off'.
const mode = () => (process.env.MFA_REQUIRED || 'admin').toLowerCase();
exports.mfaRequiredFor = (role) => mode() === 'all' || (mode() === 'admin' && role === 'admin');
