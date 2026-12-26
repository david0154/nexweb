function actorOf(req) {
  const session = req.session;
  if (session?.user) return { actorType: 'user', actorId: String(session.user.id), userId: session.user.id };
  if (req.actor?.type === 'api_key') return { actorType: 'api_key', actorId: 'ADMIN_API_KEY' };
  return { actorType: 'system', actorId: null };
}

// Fire-and-forget audit logging. Never blocks or breaks the request.
export async function auditReq(db, req, action, target = null, detail = null) {
  try {
    const actor = actorOf(req);
    await db.auditLog.create({
      data: {
        ...actor,
        action: String(action).slice(0, 80),
        target: target != null ? String(target).slice(0, 255) : null,
        detail: detail ?? undefined,
        ip: req.ip ? String(req.ip).slice(0, 64) : null,
      },
    });
  } catch {}
}
