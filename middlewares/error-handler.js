function isApiRequest(req) {
  return req.originalUrl === '/api' || req.originalUrl.startsWith('/api/');
}

const STATUS_TITLES = {
  400: 'Bad Request',
  404: 'Not Found',
  409: 'Conflict',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  504: 'Gateway Timeout',
};

const STATUS_CODES = {
  400: 'ValidationError',
  404: 'NotFound',
  409: 'Conflict',
  500: 'InternalServerError',
  502: 'BadGateway',
  504: 'GatewayTimeout',
};

const PG_ERROR_CODES = new Set(['23505', '23503', '23001', '23514', '22P02']);

function mapDatabaseError(err, req) {
  if (!err || !PG_ERROR_CODES.has(err.code)) {
    return null;
  }

  // Always log raw database details on the server; never expose raw DB text to the client.
  if (process.env.LOG_SILENT !== '1') {
    console.error('[Database Error]', {
      code: err.code,
      constraint: err.constraint || null,
      table: err.table || null,
      message: err.message,
    });
  }

  switch (err.code) {
    case '23505': {
      if (err.constraint === 'uq_doctors_room') {
        const msg = 'Consultation room is already assigned to another doctor.';
        return {
          status: 409,
          code: 'Conflict',
          message: msg,
          errors: { room: msg },
        };
      }
      if (err.constraint === 'uq_appointments_doctor_starts_at') {
        const msg = 'This doctor already has an appointment scheduled at the requested start time.';
        return {
          status: 409,
          code: 'Conflict',
          message: msg,
          errors: { startsAt: msg },
        };
      }
      if (err.constraint === 'uq_patients_email') {
        const msg = 'A patient with this email address already exists.';
        return {
          status: 409,
          code: 'Conflict',
          message: msg,
          errors: { email: msg },
        };
      }
      return {
        status: 409,
        code: 'Conflict',
        message: 'A record with the same unique value already exists.',
        errors: null,
      };
    }

    case '23001':
    case '23503': {
      const isDeleteAttempt =
        err.code === '23001' ||
        req.method === 'DELETE' ||
        (req.method === 'POST' && req.path.endsWith('/delete'));
      if (isDeleteAttempt) {
        return {
          status: 409,
          code: 'Conflict',
          message: 'Cannot delete this doctor because related appointment records still reference it.',
          errors: null,
        };
      }
      return {
        status: 400,
        code: 'ValidationError',
        message: 'Referenced doctor or patient record does not exist.',
        errors: null,
      };
    }

    case '23514':
      return {
        status: 400,
        code: 'ValidationError',
        message: 'Submitted values violate database domain constraints.',
        errors: null,
      };

    case '22P02':
      return {
        status: 400,
        code: 'ValidationError',
        message: 'Invalid identifier or value syntax (expected a valid UUID and data format).',
        errors: null,
      };

    default:
      return null;
  }
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const mappedDbError = mapDatabaseError(err, req);
  const effectiveError = mappedDbError || err;

  const allowedStatuses = [400, 404, 409, 502, 504];
  const status = allowedStatuses.includes(effectiveError.status) ? effectiveError.status : 500;

  if (status === 500) {
    if (process.env.LOG_SILENT !== '1') {
      console.error(err.stack || err);
    }
  }

  const publicMessage =
    status === 500
      ? 'An unexpected internal server error occurred. Please try again later.'
      : effectiveError.message || STATUS_TITLES[status];

  if (isApiRequest(req)) {
    const payload = {
      error: status === 500 ? 'InternalServerError' : effectiveError.code || STATUS_CODES[status],
      message: publicMessage,
    };
    if (status !== 500 && effectiveError.errors) {
      payload.errors = effectiveError.errors;
    }
    return res.status(status).json(payload);
  }

  if (res.locals.formContext && (status === 400 || status === 409)) {
    const viewLocals = res.locals.formContext(req, effectiveError, status);
    return res.status(status).render(viewLocals.view, viewLocals.locals);
  }

  return res.status(status).render('error', {
    title: `${status} — ${STATUS_TITLES[status]}`,
    status,
    message: publicMessage,
    errors: status === 500 ? null : effectiveError.errors || null,
  });
}

module.exports = errorHandler;
