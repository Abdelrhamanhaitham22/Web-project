const configuredBaseUrl = document.documentElement.dataset.apiBaseUrl || "/api/v1";

export const config = Object.freeze({
  apiBaseUrl: configuredBaseUrl.replace(/\/+$/, ""),
});
