import { apiRequest, ApiError } from "./api.js";
import { confirmAction, createBookImage, createEmptyState, createLoadingState, renderFooter, renderHeader } from "./components.js";
import { createTextElement, formatCurrency } from "./utils.js";

renderHeader(document.querySelector("#site-header")); renderFooter(document.querySelector("#site-footer"));
const list = document.querySelector("#cart-items"); const status = document.querySelector("#cart-status"); const summary = document.querySelector("#cart-summary");

function announce(text, error = false) {
  const element = createTextElement("p", text, "status-message" + (error ? " status-message--error" : ""));
  element.setAttribute("role", error ? "alert" : "status"); status.replaceChildren(element);
}

function renderCart(cart) {
  list.replaceChildren(); summary.replaceChildren();
  if (!cart.items.length) {
    list.append(createEmptyState("Your cart is empty", "Browse the new-book collection or the marketplace and add a book."));
    summary.hidden = true; return;
  }
  summary.hidden = false;
  for (const item of cart.items) {
    const row = document.createElement("article"); row.className = "cart-item card";
    const image = createBookImage(item.image ? { secureUrl: item.image, alt: item.imageAlt } : null, item.title, "cart-item__image");
    const body = document.createElement("div"); body.className = "cart-item__body";
    const title = document.createElement(item.available && item.itemUrl ? "a" : "h2"); title.textContent = item.title;
    if (title instanceof HTMLAnchorElement) title.href = item.itemUrl;
    if (title.tagName === "H2") title.className = "cart-item__title";
    body.append(title);
    if (item.author) body.append(createTextElement("p", `by ${item.author}`));
    if (item.conditionGrade) body.append(createTextElement("p", item.conditionGrade.replaceAll("_", " "), "eyebrow"));
    const line = item.lineTotalMinor === null ? "Price unavailable" : formatCurrency(item.lineTotalMinor, cart.currency || "EGP");
    body.append(createTextElement("p", line, "cart-item__price"));
    if (!item.available) body.append(createTextElement("p", item.warning || "This item is unavailable. Remove it to continue.", "status-message status-message--error"));
    const controls = document.createElement("div"); controls.className = "cart-item__controls";
    if (item.itemType === "book") {
      if (item.format === "digital") {
        controls.append(createTextElement("span", "One digital copy", "badge"));
      } else {
        const quantityField = document.createElement("label"); quantityField.className = "cart-quantity";
        quantityField.append(document.createTextNode("Quantity "));
        const quantity = document.createElement("input"); quantity.type = "number"; quantity.min = "1";
        quantity.max = String(Math.max(1, Math.min(99, item.availableStock ?? 99)));
        quantity.step = "1"; quantity.value = String(item.quantity); quantity.setAttribute("aria-label", `Quantity for ${item.title}`);
        quantity.addEventListener("change", async () => {
          try { await apiRequest(`/cart/items/${encodeURIComponent(item.id)}`, { method: "PATCH", body: { quantity: Number(quantity.value) } }); await loadCart(); }
          catch (error) { const message = error.message || "Could not update quantity."; await loadCart(); announce(message, true); }
        });
        quantityField.append(quantity); controls.append(quantityField);
      }
    } else controls.append(createTextElement("span", "One copy", "badge"));
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "button button--secondary"; remove.textContent = "Remove";
    remove.addEventListener("click", async () => {
      remove.disabled = true;
      try { await apiRequest(`/cart/items/${encodeURIComponent(item.id)}`, { method: "DELETE" }); await loadCart(); }
      catch (error) { announce(error.message || "Could not remove this item.", true); remove.disabled = false; }
    });
    controls.append(remove); row.append(image, body, controls); list.append(row);
  }
  summary.append(createTextElement("h2", "Summary"));
  summary.append(createTextElement("p", `${cart.itemCount} ${cart.itemCount === 1 ? "item" : "items"}`));
  summary.append(createTextElement("p", `Subtotal · ${formatCurrency(cart.subtotalMinor, cart.currency || "EGP")}`, "cart-summary__total"));
  summary.append(createTextElement("p", "Shipping is calculated at checkout."));
  if (cart.warnings.length) summary.append(createTextElement("p", "Remove unavailable items before checkout.", "status-message status-message--error"));
  const actions = document.createElement("div"); actions.className = "button-row";
  const checkout = document.createElement("a"); checkout.href = "/pages/checkout.html"; checkout.className = "button button--primary"; checkout.textContent = "Continue to checkout";
  if (cart.warnings.length || !cart.items.some((item) => item.available)) checkout.setAttribute("aria-disabled", "true");
  checkout.addEventListener("click", (event) => { if (checkout.getAttribute("aria-disabled")) event.preventDefault(); });
  actions.append(checkout);
  const clear = document.createElement("button"); clear.type = "button"; clear.className = "button button--secondary"; clear.textContent = "Clear cart";
  clear.addEventListener("click", async () => {
    if (!await confirmAction({ title: "Clear your cart?", message: "This removes all items from your cart.", confirmLabel: "Clear cart" })) return;
    try { await apiRequest("/cart", { method: "DELETE" }); await loadCart(); }
    catch (error) { announce(error.message || "Could not clear your cart.", true); }
  });
  actions.append(clear); summary.append(actions);
}

async function loadCart() {
  list.replaceChildren(createLoadingState("Loading your cart"));
  try {
    const result = await apiRequest("/cart"); renderCart(result.data); announce("Cart updated.");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent("/pages/cart.html")); return; }
    list.replaceChildren(createEmptyState("Your cart couldn’t load", error.message || "Check your connection and try again."));
    summary.hidden = true; announce(error.message || "Unable to load the cart.", true);
  }
}

loadCart();
