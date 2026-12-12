// An error we throw on purpose, with an HTTP status the client can rely on.
export default class ApiError extends Error {
  constructor(statusCode, message, errors) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors; // optional: [{ field, message }]
  }
}
