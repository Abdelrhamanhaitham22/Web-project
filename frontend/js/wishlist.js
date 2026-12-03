import { apiRequest, ApiError } from "./api.js";
import { createBookImage, createEmptyState, createLoadingState, renderFooter, renderHeader } from "./components.js";
import { createTextElement, formatCurrency } from "./utils.js";

renderHeader(document.querySelector("#site-header")); renderFooter(document.querySelector("#site-footer"));
const root = document.querySelector("#wishlist-items"); const status = document.querySelector("#wishlist-status");
function announce(text, error = false) { const item = createTextElement("p", text, "status-message" + (error ? " status-message--error" : "")); item.setAttribute("role", error ? "alert" : "status"); status.replaceChildren(item); }

async function loadWishlist() {
  root.replaceChildren(createLoadingState("Loading your wishlist"));
  try {
    const result = await apiRequest("/wishlist"); root.replaceChildren();
    if (!result.data.items.length) root.append(createEmptyState("Nothing saved yet", "Use Save on a book or marketplace listing to keep it here."));
    for (const item of result.data.items) {
      const card = document.createElement("article"); card.className = "wishlist-card card";
      card.append(createBookImage(item.image, item.title, "wishlist-card__image"));
      const details = document.createElement("div"); details.append(createTextElement("p", item.itemType === "listing" ? "Pre-loved" : "New book", "eyebrow"), createTextElement("h2", item.title));
      if (item.author) details.append(createTextElement("p", item.author));
      if (item.priceMinor !== undefined) details.append(createTextElement("p", formatCurrency(item.priceMinor, item.currency || "EGP"), "book-detail__price"));
      if (!item.available) details.append(createTextElement("p", "This item is currently unavailable.", "status-message status-message--error"));
      const actions = document.createElement("div"); actions.className = "button-row";
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "button button--secondary"; remove.textContent = "Remove";
      remove.addEventListener("click", async () => { remove.disabled = true; try { await apiRequest(`/wishlist/items/${encodeURIComponent(item.id)}`, { method: "DELETE" }); await loadWishlist(); } catch (error) { announce(error.message || "Could not remove this item.", true); remove.disabled = false; } });
      actions.append(remove);
      if (item.available && item.itemUrl) { const link = document.createElement("a"); link.href = item.itemUrl; link.className = "button button--primary"; link.textContent = "View"; actions.append(link); }
      details.append(actions); card.append(details); root.append(card);
    }
    announce(`${result.data.items.length} saved ${result.data.items.length === 1 ? "item" : "items"}.`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent("/pages/wishlist.html")); return; }
    root.replaceChildren(createEmptyState("Wishlist couldn’t load", error.message || "Request failed.")); announce(error.message || "Unable to load wishlist.", true);
  }
}

loadWishlist();
