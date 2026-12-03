import { apiRequest, ApiError } from "./api.js";
import { createTextElement } from "./utils.js";

document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-wishlist-item-type][data-wishlist-item-id]");
  if (!button || button.disabled) return;
  button.disabled = true; const original = button.textContent; button.textContent = "Saving…";
  try {
    const itemType = button.dataset.wishlistItemType;
    await apiRequest("/wishlist/items", { method: "POST", body: { itemType, [itemType === "book" ? "bookId" : "listingId"]: button.dataset.wishlistItemId } });
    button.textContent = "Saved";
    const status = createTextElement("span", "Saved to wishlist.", "cart-action-status"); status.setAttribute("role", "status");
    button.insertAdjacentElement("afterend", status);
    window.setTimeout(() => { button.textContent = original; button.disabled = false; status.remove(); }, 1600);
  } catch (error) {
    button.textContent = original; button.disabled = false;
    if (error instanceof ApiError && error.status === 401) { window.location.assign("/pages/login.html?returnTo=" + encodeURIComponent(window.location.pathname + window.location.search)); return; }
    const status = createTextElement("span", error.message || "Could not save this item.", "cart-action-status cart-action-status--error"); status.setAttribute("role", "alert"); button.insertAdjacentElement("afterend", status);
    window.setTimeout(() => status.remove(), 3500);
  }
});
