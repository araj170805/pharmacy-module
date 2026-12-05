import { ValidationError } from '../utils/errors.js';

export function validate({ body, query, params } = {}) {
  return (req, res, next) => {
    try {
      if (body) {
        const result = body.safeParse(req.body);
        if (!result.success) {
          return next(new ValidationError('Invalid request body', formatZodIssues(result.error)));
        }
        req.body = result.data;
      }

      if (query) {
        const result = query.safeParse(req.query);
        if (!result.success) {
          return next(new ValidationError('Invalid query parameters', formatZodIssues(result.error)));
        }
        req.query = result.data;
      }

      if (params) {
        const result = params.safeParse(req.params);
        if (!result.success) {
          return next(new ValidationError('Invalid route parameters', formatZodIssues(result.error)));
        }
        req.params = result.data;
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function formatZodIssues(zodError) {
  return zodError.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
}
