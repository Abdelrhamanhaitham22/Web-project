export function formatCurrency(amountMinor, currency = "EGP", locale = "en-EG") {
  if (!Number.isInteger(amountMinor)) {
    throw new TypeError("Currency amounts must be integer minor units.");
  }

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  }).format(amountMinor / 100);
}

export function setStatusMessage(element, message, kind = "info") {
  element.textContent = message;
  element.className = "status-message";
  if (kind === "error" || kind === "success") {
    element.classList.add("status-message--" + kind);
  }
  element.setAttribute("role", kind === "error" ? "alert" : "status");
}

export function createTextElement(tagName, text, className = "") {
  const element = document.createElement(tagName);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}
