/**
 * Shared PostgreSQL / Supabase write-error logger & HTTP response mapper
 * and lightweight Auth user email batch resolver.
 */

export const formatDbWriteError = (scope, res, prefix, err) => {
  console.error(`[${scope}] ${prefix}:`, {
    code: err?.code || null,
    message: err?.message || String(err),
    details: err?.details || null,
    hint: err?.hint || null
  });

  const isDuplicateError = err?.code === '23505';
  const isFkRestrictError = err?.code === '23503';
  const isConstraintError = ['23514', '23502', 'P0001'].includes(err?.code);
  const status = isDuplicateError ? 409 : isFkRestrictError ? 409 : isConstraintError ? 400 : 500;
  const detailSuffix = err?.details ? ` (${err.details})` : '';

  return res.status(status).json({
    success: false,
    code: err?.code || 'DATABASE_ERROR',
    error: isDuplicateError
      ? `${prefix}: This entry already exists.`
      : `${prefix}: ${err?.message || 'Database write failed.'}${detailSuffix}`
  });
};

export const getAuthEmailsMap = async (db, userIds = []) => {
  const uniqueIds = [...new Set((userIds || []).filter(Boolean))];
  const map = {};
  if (!uniqueIds.length || !db?.auth?.admin?.getUserById) return map;

  await Promise.all(
    uniqueIds.map(async (uid) => {
      try {
        const { data } = await db.auth.admin.getUserById(uid);
        if (data?.user?.email) {
          map[uid] = data.user.email;
        }
      } catch {
        // Best-effort lookup only
      }
    })
  );
  return map;
};
