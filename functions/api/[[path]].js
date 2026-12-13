// Catch-all Pages Function for /api/* — all routing lives in ../_lib/api.js.
import { handleApi } from "../_lib/api.js";

export async function onRequest(context) {
  return handleApi(context.request, context.env);
}
