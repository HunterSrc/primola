const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const userRepository = require('../repositories/userRepository');
const auditRepository = require('../repositories/auditRepository');
const boardRepository = require('../repositories/boardRepository');
const { sendSuccess, sendError } = require('../utils/responseFormat');

const ACCESS_TOKEN_EXPIRY = '60m';
const REFRESH_TOKEN_EXPIRY = '7d';

const getAccessSecret = () => process.env.JWT_SECRET || 'primola_access_secret_fallback';
const getRefreshSecret = () => process.env.JWT_REFRESH_SECRET || 'primola_refresh_secret_fallback';

const generateTokens = (user) => {
  const groups = user.groups && user.groups.length > 0 
    ? user.groups 
    : [user.role === 'STAFF' ? 'TEACHER' : (user.role || 'TEACHER')];

  const payload = {
    id: user.id,
    email: user.email,
    groups: groups,
    role: groups[0], // retrocompatibilità per client legacy
    first_name: user.first_name || user.nome || '',
    last_name: user.last_name || user.cognome || '',
    name: `${user.first_name || user.nome || ''} ${user.last_name || user.cognome || ''}`.trim()
  };

  const accessToken = jwt.sign(payload, getAccessSecret(), { expiresIn: ACCESS_TOKEN_EXPIRY });
  const refreshToken = jwt.sign(payload, getRefreshSecret(), { expiresIn: REFRESH_TOKEN_EXPIRY });

  return { accessToken, refreshToken, groups };
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return sendError(res, 400, 'Email e password sono obbligatorie.');
    }

    const user = await userRepository.findByEmail(email);
    if (!user) {
      return sendError(res, 401, 'Credenziali non valide.');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return sendError(res, 401, 'Credenziali non valide.');
    }

    if (user.status === 'PENDING') {
      return sendError(res, 403, 'Il tuo account è in attesa di approvazione da parte di un amministratore.');
    }
    if (user.status === 'REJECTED' || user.status === 'DISABLED') {
      return sendError(res, 403, 'Il tuo account è stato disabilitato o respinto dall\'amministratore.');
    }

    const { accessToken, refreshToken, groups } = generateTokens(user);
    const fullName = `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.email;

    await auditRepository.logAction({
      actorUserId: user.id,
      actorName: fullName,
      actorRole: groups[0],
      entityType: 'AUTH',
      entityId: user.id,
      action: 'LOGIN',
      summary: `Accesso effettuato da ${user.email}`
    });

    return sendSuccess(res, 200, {
      user: {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        phone: user.phone,
        nome: user.nome,
        cognome: user.cognome,
        status: user.status || 'APPROVED',
        must_change_password: Boolean(user.must_change_password),
        groups: groups,
        role: groups[0]
      },
      accessToken,
      refreshToken
    });
  } catch (error) {
    console.error('Errore nel login:', error);
    return sendError(res, 500, 'Errore interno del server durante il login.');
  }
};

const register = async (req, res) => {
  try {
    const { email, password, first_name, last_name, phone, nome, cognome } = req.body;

    const fn = (first_name || nome || '').trim();
    const ln = (last_name || cognome || '').trim();
    const normalizedEmail = (email || '').toLowerCase().trim();

    if (!normalizedEmail) {
      return sendError(res, 400, 'L\'indirizzo email è obbligatorio.');
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      return sendError(res, 400, 'Inserisci un indirizzo email valido.');
    }

    if (!fn) {
      return sendError(res, 400, 'Il nome è obbligatorio.');
    }
    if (!ln) {
      return sendError(res, 400, 'Il cognome è obbligatorio.');
    }

    if (!password || password.length < 6) {
      return sendError(res, 400, 'La password deve contenere almeno 6 caratteri.');
    }

    const existingUser = await userRepository.findByEmail(normalizedEmail);
    if (existingUser) {
      return sendError(res, 409, 'Un utente con questo indirizzo email è già registrato.');
    }

    const newUser = await userRepository.create({
      email: normalizedEmail,
      password,
      first_name: fn,
      last_name: ln,
      phone: phone ? phone.trim() : null,
      role: 'TEACHER',
      groups: ['TEACHER'],
      status: 'PENDING'
    });

    await auditRepository.logAction({
      actorUserId: newUser.id,
      actorName: `${fn} ${ln}`.trim(),
      actorRole: 'TEACHER',
      entityType: 'USER',
      entityId: newUser.id,
      action: 'REGISTER',
      summary: `Nuova registrazione utente ${newUser.email} (PENDING)`
    });

    return sendSuccess(res, 201, {
      message: 'Registrazione completata con successo. Il tuo account è in attesa di approvazione da parte di un amministratore.',
      userId: newUser.id,
      email: newUser.email,
      status: 'PENDING'
    });
  } catch (error) {
    console.error('Errore nella registrazione utente:', error);
    return sendError(res, 500, 'Errore interno del server durante la registrazione.');
  }
};

const refresh = async (req, res) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return sendError(res, 400, 'Refresh token obbligatorio.');
    }

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, getRefreshSecret());
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return sendError(res, 401, 'Refresh token scaduto. Effettua nuovamente il login.');
      }
      return sendError(res, 403, 'Refresh token non valido.');
    }

    const user = await userRepository.findById(decoded.id);
    if (!user) {
      return sendError(res, 401, 'Utente non più valido.');
    }

    if (user.status === 'PENDING') {
      return sendError(res, 403, 'Il tuo account è in attesa di approvazione da parte di un amministratore.');
    }
    if (user.status === 'REJECTED' || user.status === 'DISABLED') {
      return sendError(res, 403, 'Il tuo account è stato disabilitato o respinto dall\'amministratore.');
    }

    const tokens = generateTokens(user);

    return sendSuccess(res, 200, {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        phone: user.phone,
        nome: user.nome,
        cognome: user.cognome,
        status: user.status || 'APPROVED',
        must_change_password: Boolean(user.must_change_password),
        groups: tokens.groups,
        role: tokens.groups[0]
      }
    });
  } catch (error) {
    console.error('Errore nel refresh del token:', error);
    return sendError(res, 500, 'Errore interno del server durante il refresh.');
  }
};

const getMe = async (req, res) => {
  try {
    const user = await userRepository.findById(req.user.id);
    if (!user) {
      return sendError(res, 404, 'Utente non trovato.');
    }

    return sendSuccess(res, 200, {
      id: user.id,
      email: user.email,
      first_name: user.first_name,
      last_name: user.last_name,
      phone: user.phone,
      nome: user.nome,
      cognome: user.cognome,
      status: user.status || 'APPROVED',
      must_change_password: Boolean(user.must_change_password),
      password_reset_requested_at: user.password_reset_requested_at || null,
      groups: user.groups,
      role: user.groups[0]
    });
  } catch (error) {
    console.error('Errore nel recupero utente:', error);
    return sendError(res, 500, 'Errore interno nel recupero utente.');
  }
};

const forgotPassword = async (req, res) => {
  const genericMessage = 'Se l\'indirizzo email è registrato, la richiesta di reset password è stata inviata alla segreteria.';
  try {
    const email = req.body && req.body.email ? String(req.body.email).trim() : '';
    if (email) {
      const user = await userRepository.findByEmail(email);
      if (user) {
        await userRepository.requestPasswordReset(user.id);
        const fullName = `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.email;
        const primaryRole = (user.groups && user.groups[0]) || user.role || 'TEACHER';

        await auditRepository.logAction({
          actorUserId: user.id,
          actorName: fullName,
          actorRole: primaryRole,
          entityType: 'USER',
          entityId: user.id,
          action: 'PASSWORD_RESET_REQUESTED',
          summary: `Richiesta reset password per ${user.email}`
        });

        await boardRepository.createMessage({
          authorId: user.id,
          targetScope: 'OFFICE_ONLY',
          title: 'Richiesta reset password',
          body: `L'utente ${fullName} (${user.email}) ha richiesto il reset della password.`,
          workflowStatus: 'DA_GESTIRE',
          markAuthorRead: false
        });
      }
    }

    return sendSuccess(res, 200, { message: genericMessage });
  } catch (error) {
    console.error('Errore in forgotPassword:', error);
    return sendError(res, 500, 'Errore interno durante la richiesta di reset password.');
  }
};

const changePassword = async (req, res) => {
  try {
    const body = req.body || {};
    const currentPassword = body.current_password !== undefined ? body.current_password : body.currentPassword;
    const newPassword = body.new_password !== undefined ? body.new_password : body.newPassword;

    if (!newPassword || String(newPassword).length < 6) {
      return sendError(res, 400, 'La nuova password deve contenere almeno 6 caratteri.');
    }

    const user = await userRepository.findAuthById(req.user.id);
    if (!user) {
      return sendError(res, 404, 'Utente non trovato.');
    }

    if (!user.must_change_password) {
      if (!currentPassword) {
        return sendError(res, 400, 'La password attuale è obbligatoria.');
      }
      const isValid = await bcrypt.compare(String(currentPassword), user.password_hash);
      if (!isValid) {
        return sendError(res, 401, 'La password attuale non è corretta.');
      }
    }

    await userRepository.changePassword(req.user.id, String(newPassword));

    await auditRepository.logAction({
      req,
      entityType: 'USER',
      entityId: req.user.id,
      action: 'PASSWORD_CHANGED',
      summary: `Password aggiornata per ${user.email}`
    });

    return sendSuccess(res, 200, { message: 'Password aggiornata con successo.' });
  } catch (error) {
    console.error('Errore in changePassword:', error);
    return sendError(res, 500, 'Errore interno durante il cambio password.');
  }
};

module.exports = {
  login,
  register,
  refresh,
  getMe,
  forgotPassword,
  changePassword
};
