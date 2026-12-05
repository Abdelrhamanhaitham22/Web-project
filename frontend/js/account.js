import { apiRequest, ApiError } from "./api.js";
import { renderFooter, renderHeader } from "./components.js";
import { setStatusMessage, createTextElement } from "./utils.js";

const header = document.querySelector("#site-header");
const footer = document.querySelector("#site-footer");
const notice = document.querySelector("#notice");
if (header) renderHeader(header);
if (footer) renderFooter(footer);
const accountLink = document.querySelector(".site-nav__account");
if (accountLink) {
  apiRequest("/auth/me").then(() => {
    accountLink.href = "/pages/profile.html";
    accountLink.textContent = "My account";
  }).catch(() => {});
}

function announce(message, kind = "info") {
  if (notice) {
    const status = document.createElement("p");
    setStatusMessage(status, message, kind);
    notice.replaceChildren(status);
  }
}

function clearFieldErrors(form) {
  form.querySelectorAll("[data-error]").forEach((element) => { element.textContent = ""; });
  form.querySelectorAll("[aria-invalid='true']").forEach((element) => {
    element.removeAttribute("aria-invalid");
    element.removeAttribute("aria-describedby");
  });
}

function showApiErrors(form, error) {
  if (error instanceof ApiError && error.details.length) {
    for (const detail of error.details) {
      const input = form.elements.namedItem(detail.field);
      const message = form.querySelector(`[data-error="${CSS.escape(detail.field)}"]`);
      if (input instanceof HTMLElement) input.setAttribute("aria-invalid", "true");
      if (message) message.textContent = detail.message;
    }
  }
  announce(error.message || "The request could not be completed.", "error");
}

function formObject(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function bindAuthForm(form, endpoint, successPath) {
  if (!form) return;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors(form);
    if (!form.reportValidity()) return;
    const button = form.querySelector("button[type='submit']");
    button.disabled = true;
    try {
      const data = await apiRequest(endpoint, { method: "POST", body: formObject(form) });
      announce(data.message || "Signed in successfully.", "success");
      const returnTo = new URLSearchParams(window.location.search).get("returnTo");
      const safeReturnTo = returnTo?.startsWith("/") && !returnTo.startsWith("//") ? returnTo : successPath;
      window.location.assign(safeReturnTo);
    } catch (error) {
      showApiErrors(form, error);
    } finally {
      button.disabled = false;
    }
  });
}

bindAuthForm(document.querySelector("#register-form"), "/auth/register", "/pages/profile.html");
bindAuthForm(document.querySelector("#login-form"), "/auth/login", "/pages/profile.html");

const profileForm = document.querySelector("#profile-form");
const addressList = document.querySelector("#address-list");
let currentUser = null;

function renderAddresses(addresses) {
  if (!addressList) return;
  addressList.replaceChildren();
  if (!addresses.length) {
    addressList.append(createTextElement("p", "No shipping addresses saved yet."));
    return;
  }
  for (const address of addresses) {
    const card = document.createElement("article");
    card.className = "address-card";
    const title = document.createElement("h3");
    title.textContent = address.fullName + (address.isDefault ? " · Default" : "");
    const lines = document.createElement("p");
    lines.textContent = [address.street, address.buildingNumber, address.apartmentNumber, address.city, address.governorate, address.country, address.phone].filter(Boolean).join(", ");
    const controls = document.createElement("div");
    controls.className = "button-row";
    if (!address.isDefault) {
      const makeDefault = document.createElement("button");
      makeDefault.type = "button";
      makeDefault.className = "button button--secondary";
      makeDefault.textContent = "Make default";
      makeDefault.addEventListener("click", () => updateAddress(`/users/addresses/${encodeURIComponent(address._id)}/default`, { method: "PATCH" }));
      controls.append(makeDefault);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "button button--secondary";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => updateAddress(`/users/addresses/${encodeURIComponent(address._id)}`, { method: "DELETE" }));
    controls.append(remove);
    card.append(title, lines, controls);
    addressList.append(card);
  }
}

async function updateAddress(endpoint, options) {
  try {
    const result = await apiRequest(endpoint, options);
    renderAddresses(result.data.addresses);
    announce(result.message || "Address updated.", "success");
  } catch (error) { announce(error.message, "error"); }
}

async function loadProfile() {
  if (!profileForm) return;
  try {
    const result = await apiRequest("/auth/me");
    currentUser = result.data.user;
    profileForm.elements.fullName.value = currentUser.fullName;
    profileForm.elements.email.value = currentUser.email;
    profileForm.elements.phone.value = currentUser.phone || "";
    renderAddresses(currentUser.addresses || []);
    const roleSummary = document.querySelector("#role-summary");
    const roleSwitchButton = document.querySelector("#role-switch-button");
    const sellerDashboardLink = document.querySelector("#seller-dashboard-link");
    const adminDashboardLink = document.querySelector("#admin-dashboard-link");
    if (currentUser.role === "admin") {
      roleSummary.textContent = "Administrator account";
      adminDashboardLink.hidden = false;
    } else {
      roleSummary.textContent = `Current mode: ${currentUser.role === "seller" ? "Seller" : "Buyer"}`;
      roleSwitchButton.textContent = currentUser.role === "seller" ? "Switch to buyer mode" : "Switch to seller mode";
      roleSwitchButton.hidden = false;
      sellerDashboardLink.hidden = currentUser.role !== "seller";
    }
  } catch {
    window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent("/pages/profile.html"));
  }
}

profileForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearFieldErrors(profileForm);
  if (!profileForm.reportValidity()) return;
  try {
    const result = await apiRequest("/users/profile", { method: "PATCH", body: { fullName: profileForm.elements.fullName.value, phone: profileForm.elements.phone.value } });
    currentUser = result.data.user;
    announce(result.message || "Profile updated.", "success");
  } catch (error) { showApiErrors(profileForm, error); }
});

const addressForm = document.querySelector("#address-form");
addressForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!addressForm.reportValidity()) return;
  const values = formObject(addressForm);
  values.isDefault = addressForm.elements.isDefault.checked;
  try {
    const result = await apiRequest("/users/addresses", { method: "POST", body: values });
    renderAddresses(result.data.addresses);
    addressForm.reset();
    announce(result.message || "Address saved.", "success");
  } catch (error) { showApiErrors(addressForm, error); }
});

document.querySelector("#role-switch-button")?.addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const role = currentUser.role === "seller" ? "buyer" : "seller";
    const result = await apiRequest("/users/role", { method: "PATCH", body: { role } });
    currentUser = result.data.user;
    document.querySelector("#role-summary").textContent = `Current mode: ${role === "seller" ? "Seller" : "Buyer"}`;
    button.textContent = role === "seller" ? "Switch to buyer mode" : "Switch to seller mode";
    document.querySelector("#seller-dashboard-link").hidden = role !== "seller";
    announce(result.message || `Switched to ${role} mode.`, "success");
  } catch (error) {
    announce(error.message, "error");
  } finally { button.disabled = false; }
});

document.querySelector("#logout-button")?.addEventListener("click", async (event) => {
  event.currentTarget.disabled = true;
  try {
    await apiRequest("/auth/logout", { method: "POST", body: {} });
    window.location.assign("/");
  } catch (error) {
    event.currentTarget.disabled = false;
    announce(error.message, "error");
  }
});

document.querySelector("#password-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  try {
    const result = await apiRequest("/auth/change-password", { method: "PATCH", body: formObject(form) });
    announce(result.message || "Password changed. Sign in again.", "success");
    window.setTimeout(() => window.location.assign("/pages/login.html"), 900);
  } catch (error) { announce(error.message, "error"); }
});

await loadProfile();
