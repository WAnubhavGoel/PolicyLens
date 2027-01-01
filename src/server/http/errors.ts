export function errorResponse(args: {
  status: number;
  code: string;
  message: string;
  requestId: string;
  retryAfterSeconds?: number;
}) {
  const headers: HeadersInit =
    args.retryAfterSeconds !== undefined
      ? {
          "Cache-Control": "no-store",
          "Retry-After": String(Math.max(1, Math.ceil(args.retryAfterSeconds))),
        }
      : { "Cache-Control": "no-store" };

  return Response.json(
    {
      code: args.code,
      message: args.message,
      requestId: args.requestId,
    },
    { status: args.status, headers },
  );
}
