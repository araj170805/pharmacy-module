import { ValidationError } from '../utils/errors.js';

export function validate({ body, query, params } = {}) {
  return (req, res, next) => {
    try {
      if (body) {
        const result = body.safeParse(req.body);
        if (!result.success) {
          const issues = formatZodIssues(result.error);
          const summary = issues.map((i) => i.message).join('; ') || 'Invalid request body';
          return next(new ValidationError(summary, issues));
        }
        req.body = result.data;
      }

      if (query) {
        const result = query.safeParse(req.query);
        if (!result.success) {
          const issues = formatZodIssues(result.error);
          const summary = issues.map((i) => i.message).join('; ') || 'Invalid query parameters';
          return next(new ValidationError(summary, issues));
        }
        req.query = result.data;
      }

      if (params) {
        const result = params.safeParse(req.params);
        if (!result.success) {
          const issues = formatZodIssues(result.error);
          const summary = issues.map((i) => i.message).join('; ') || 'Invalid route parameters';
          return next(new ValidationError(summary, issues));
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
