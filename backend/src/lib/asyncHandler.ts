import type { Request, Response, NextFunction, RequestHandler } from "express";

/*
  Express 4 does not catch errors thrown from async route handlers: a rejected
  promise escapes the request, and Node 20 exits the process on an unhandled
  rejection - so a single DB error (e.g. a duplicate-key race on signup) used
  to take the whole API down. Wrap every async handler with this so failures
  reach the error middleware in index.ts and become a normal error response.
*/
export function ah(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}
