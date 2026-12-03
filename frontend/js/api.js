import { config } from "./config.js";

export class ApiError extends Error {
  constructor(message, { status = 0, code = "REQUEST_FAILED", details = [] } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function readCookie(name) {
  const prefix = encodeURIComponent(name) + "=";
  const part = document.cookie.split("; ").find((entry) => entry.startsWith(prefix));
  return part ? decodeURIComponent(part.slice(prefix.length)) : null;
}

export async function apiRequest(endpoint, {
  method = "GET",
  body = null,
  headers: additionalHeaders = {},
  csrfToken = readCookie("bookstore_csrf"),
  signal,
} = {}) {
  const normalizedEndpoint = endpoint.startsWith("/") ? endpoint : "/" + endpoint;
  const url = new URL(config.apiBaseUrl + normalizedEndpoint, window.location.origin);
  const headers = new Headers(additionalHeaders);
  headers.set("Accept", "application/json");

  const options = {
    method,
    headers,
    credentials: "include",
    signal,
  };

  if (csrfToken) headers.set("X-CSRF-Token", csrfToken);

  if (body instanceof FormData) {
    options.body = body;
  } else if (body !== null) {
    headers.set("Content-Type", "application/json");
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError("Unable to reach the bookstore server.", {
      code: "NETWORK_ERROR",
    });
  }

  if (response.status === 204) return null;

  const contentType = response.headers.get("content-type") || "";
  let result = null;
  if (contentType.includes("application/json")) {
    result = await response.json().catch(() => null);
  }

  if (!response.ok) {
    throw new ApiError(result?.message || "The request could not be completed.", {
      status: response.status,
      code: result?.code || "REQUEST_FAILED",
      details: result?.errors || [],
    });
  }

  if (result === null) {
    throw new ApiError("The server returned an unexpected response.", {
      status: response.status,
      code: "INVALID_SERVER_RESPONSE",
    });
  }

  return result;
}
