export class ApiError extends Error {
  constructor(status, message, code = "REQUEST_FAILED", errors = undefined) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    if (errors?.length) this.errors = errors;
  }
}
