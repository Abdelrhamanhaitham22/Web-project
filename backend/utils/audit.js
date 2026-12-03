import { AuditLog } from "../models/AuditLog.js";

export async function recordAudit({ actorId, action, resourceType, resourceId, metadata = {} }) {
  try {
    await AuditLog.create({ actorId, action, resourceType, resourceId, metadata });
  } catch {
    console.warn("An administrative audit event could not be recorded.");
  }
}
