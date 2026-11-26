import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { HttpError } from '../../shared/access.js';
export const errorHandler: ErrorRequestHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) => {
  if (err instanceof z.ZodError)
    return res.status(400).json({
      error: 'Invalid input.',
      fields: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  if (err instanceof HttpError)
    return res
      .status(err.status)
      .json(
        err.fields.length ? { error: err.message, fields: err.fields } : { error: err.message },
      );
  const code = (err as { code?: string })?.code;
  if (code === '23505') {
    const constraint = (err as { constraint?: string }).constraint;
    if (
      constraint === 'document_one_current' ||
      constraint === 'document_terms_previous_term_id_key'
    )
      return res
        .status(409)
        .json({ error: 'This document changed. Reload the current record before trying again.' });
    const field =
      constraint === 'vehicles_asset_code_unique'
        ? 'assetCode'
        : constraint === 'vehicles_registration_unique'
          ? 'registrationNumber'
          : null;
    if (field)
      return res.status(409).json({
        error: `This ${field === 'assetCode' ? 'asset code' : 'registration number'} is already used by an active or archived vehicle.`,
        fields: [{ field, message: 'Already in use.' }],
      });
    return res.status(409).json({ error: 'This username is already in use.' });
  }
  if ((err as { type?: string })?.type === 'entity.parse.failed')
    return res.status(400).json({ error: 'Invalid JSON.' });
  if ((err as { type?: string })?.type === 'entity.too.large')
    return res.status(413).json({ error: 'Request too large.' });
  console.error('Request failed', { code: code ?? 'internal' }); // Never log request bodies or session data.
  res.status(500).json({ error: 'Unable to complete the request.' });
};
