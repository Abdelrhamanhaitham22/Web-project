import { apiRequest, ApiError } from "./api.js";
import { createTextElement } from "./utils.js";

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-cart-item-type][data-cart-item-id]");
  if (!button || button.disabled) return;
  button.disabled = true;
  const original = button.textContent;
  button.textContent = "Adding…";
  try {
    const itemType = button.dataset.cartItemType;
    await apiRequest("/cart/items", {
      method: "POST",
      body: { itemType, [itemType === "book" ? "bookId" : "listingId"]: button.dataset.cartItemId, quantity: 1 },
    });
    button.textContent = "Added to cart";
    button.insertAdjacentElement("afterend", createTextElement("span", "Item added.", "cart-action-status"));
    window.setTimeout(() => { button.textContent = original; button.disabled = false; button.parentElement?.querySelector(".cart-action-status")?.remove(); }, 1800);
  } catch (error) {
    button.textContent = original;
    button.disabled = false;
    if (error instanceof ApiError && error.status === 401) {
      window.location.assign("/pages/login.html?returnTo=" + encodeURIComponent(window.location.pathname + window.location.search));
      return;
    }
    const previous = button.parentElement?.querySelector(".cart-action-status");
    previous?.remove();
    const message = createTextElement("span", error.message || "Could not add this item.", "cart-action-status cart-action-status--error");
    message.setAttribute("role", "alert"); button.insertAdjacentElement("afterend", message);
  }
});
