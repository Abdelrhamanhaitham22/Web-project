import { renderFooter, renderHeader } from "./components.js";
import { apiRequest } from "./api.js";

const header = document.querySelector("#site-header");
const footer = document.querySelector("#site-footer");

if (header) renderHeader(header);
if (footer) renderFooter(footer);

const accountLink = document.querySelector(".site-nav__account");
if (accountLink) {
  apiRequest("/auth/me").then(() => {
    accountLink.href = "/pages/profile.html";
    accountLink.textContent = "My account";
  }).catch(() => {});
}
