import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public extra?: Record<string, unknown>) {
    super(message)
  }
}

export const bad = (message: string, code = 'bad_request') => new HttpError(400, code, message)
export const unauthorized = (message = 'Please sign in again') => new HttpError(401, 'unauthorized', message)
export const forbidden = (message = 'You do not have access to this', code = 'forbidden', extra?: Record<string, unknown>) => new HttpError(403, code, message, extra)
export const notFound = (what = 'Not found') => new HttpError(404, 'not_found', what)
export const conflict = (message: string, code = 'conflict') => new HttpError(409, code, message)
export const tooMany = (message = 'Too many attempts. Please wait a few minutes.') => new HttpError(429, 'rate_limited', message)

/** Validates a body or query with zod and turns the first problem into a readable 400. */
export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data)
  if (!r.success) {
    const i = r.error.issues[0]
    throw bad(`${i.path.join('.') || 'input'}: ${i.message}`, 'invalid_input')
  }
  return r.data
}

export const ip = (req: FastifyRequest) => req.ip

export function sendError(reply: FastifyReply, e: unknown) {
  if (e instanceof HttpError) return reply.code(e.status).send({ error: e.code, message: e.message, ...e.extra })
  const err = e as { statusCode?: number; validation?: unknown; message?: string }
  if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: 'bad_request', message: err.message })
  reply.log.error(e)
  return reply.code(500).send({ error: 'server_error', message: 'Something went wrong on our side. Please try again.' })
}
