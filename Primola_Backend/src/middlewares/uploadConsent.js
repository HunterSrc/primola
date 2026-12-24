const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const MAX_CONSENT_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const getConsentsDir = () => {
  const baseDir = process.env.UPLOADS_DIR || path.join(__dirname, '../../uploads');
  const consentsDir = path.join(baseDir, 'consents');
  fs.mkdirSync(consentsDir, { recursive: true });
  return consentsDir;
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      const dir = getConsentsDir();
      cb(null, dir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    cb(null, `${crypto.randomUUID()}.pdf`);
  }
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();
  if (ext !== '.pdf' || mime !== 'application/pdf') {
    const err = new Error('Solo file PDF (.pdf, application/pdf) sono consentiti.');
    err.status = 400;
    return cb(err, false);
  }
  cb(null, true);
};

const multerUpload = multer({
  storage,
  limits: { fileSize: MAX_CONSENT_FILE_SIZE },
  fileFilter
});

/**
 * Express middleware wrapping multer single('file') so multer errors
 * are normalized to HTTP 400 and passed to the global errorHandler.
 */
const uploadConsentMiddleware = (req, res, next) => {
  multerUpload.single('file')(req, res, (err) => {
    if (err) {
      if (!err.status) {
        err.status = 400;
      }
      return next(err);
    }
    next();
  });
};

/**
 * Verify PDF magic bytes (%PDF-) on disk; unlinks invalid file before throwing 400.
 */
const verifyPdfMagicBytes = (filePath) => {
  const buf = Buffer.alloc(5);
  let fd;
  let bytesRead = 0;
  try {
    fd = fs.openSync(filePath, 'r');
    bytesRead = fs.readSync(fd, buf, 0, 5, 0);
  } finally {
    if (fd !== undefined) {
      fs.closeSync(fd);
    }
  }

  if (bytesRead < 5 || buf.toString('ascii', 0, 5) !== '%PDF-') {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (_) {
      // ignore cleanup error
    }
    const err = new Error('Il file caricato non è un PDF valido (magic bytes %PDF- mancanti).');
    err.status = 400;
    throw err;
  }

  return true;
};

module.exports = {
  getConsentsDir,
  uploadConsentMiddleware,
  verifyPdfMagicBytes,
  MAX_CONSENT_FILE_SIZE
};
