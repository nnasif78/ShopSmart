import { ObjectId } from "mongodb";
import { fromNodeHeaders } from "better-auth/node";

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

export function isMongoObjectIdString(value) {
  return typeof value === "string" && OBJECT_ID_PATTERN.test(value);
}

export async function getAuthenticatedUser(req, auth, users) {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session?.user?.id || !isMongoObjectIdString(session.user.id)) return null;
  return users.findOne({ _id: new ObjectId(session.user.id) });
}
