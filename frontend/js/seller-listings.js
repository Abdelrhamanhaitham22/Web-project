import { apiRequest, ApiError } from "./api.js";
import { confirmAction, createEmptyState, createBookImage, createLoadingState, renderFooter, renderHeader } from "./components.js";
import { createTextElement, formatCurrency } from "./utils.js";

renderHeader(document.querySelector("#site-header"));
renderFooter(document.querySelector("#site-footer"));
const root = document.querySelector("#seller-listings");
const ordersRoot = document.querySelector("#seller-orders");
const notice = document.querySelector("#seller-status");

function message(text, error = false) {
  const item = createTextElement("p", text, "status-message" + (error ? " status-message--error" : ""));
  item.setAttribute("role", error ? "alert" : "status"); notice.replaceChildren(item);
}

function statusLabel(status) {
  return ({ pending: "Waiting for review", active: "Published", rejected: "Needs changes", reserved: "Reserved", sold: "Sold", inactive: "Inactive" })[status] || status;
}

function renderListings(items) {
  root.replaceChildren();
  if (!items.length) { root.append(createEmptyState("No listings yet", "Add your first pre-loved book to share it with another reader.")); return; }
  for (const listing of items) {
    const card = document.createElement("article"); card.className = "seller-listing card";
    card.append(createBookImage(listing.images?.[0], listing.title, "seller-listing__image"));
    const body = document.createElement("div"); body.className = "seller-listing__body";
    body.append(createTextElement("p", statusLabel(listing.status), "badge"), createTextElement("h2", listing.title), createTextElement("p", `${listing.conditionLabel} · ${formatCurrency(listing.priceMinor, listing.currency || "EGP")}`));
    if (listing.rejectionReason) body.append(createTextElement("p", `Review note: ${listing.rejectionReason}`, "status-message status-message--error"));
    const actions = document.createElement("div"); actions.className = "button-row";
    if (["pending", "active", "rejected"].includes(listing.status)) {
      const edit = document.createElement("a"); edit.href = `/pages/edit-listing.html?id=${encodeURIComponent(listing.id)}`; edit.className = "button button--secondary"; edit.textContent = "Edit"; actions.append(edit);
      const deactivate = document.createElement("button"); deactivate.type = "button"; deactivate.className = "button button--secondary"; deactivate.textContent = "Deactivate";
      deactivate.addEventListener("click", async () => {
        if (!await confirmAction({ title: "Deactivate listing?", message: "This removes the listing from the marketplace. You can’t reactivate it from this page.", confirmLabel: "Deactivate" })) return;
        deactivate.disabled = true;
        try { await apiRequest(`/listings/${encodeURIComponent(listing.id)}`, { method: "DELETE" }); message("Listing deactivated."); await loadListings(); }
        catch (error) { message(error.message, true); deactivate.disabled = false; }
      }); actions.append(deactivate);
    }
    if (listing.status === "active") { const view = document.createElement("a"); view.href = `/pages/listing-details.html?id=${encodeURIComponent(listing.id)}`; view.className = "button button--primary"; view.textContent = "View listing"; actions.append(view); }
    body.append(actions); card.append(body); root.append(card);
  }
}

async function loadListings() {
  root.replaceChildren(createLoadingState("Loading your listings"));
  try {
    const result = await apiRequest("/listings/my-listings?limit=50");
    renderListings(result.data); message(`${result.pagination.totalItems} ${result.pagination.totalItems === 1 ? "listing" : "listings"} in your seller space.`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent("/pages/seller-dashboard.html")); return; }
    root.replaceChildren(createEmptyState("Your listings couldn’t load", error.message || "Check your connection and try again."));
    message(error.message || "Unable to load listings.", true);
  }
}

function fulfillmentLabel(status) { return String(status).replaceAll("_", " "); }

async function loadSellerOrders() {
  ordersRoot.replaceChildren(createLoadingState("Loading seller orders"));
  try {
    const result = await apiRequest("/seller/orders?limit=50"); ordersRoot.replaceChildren();
    if (!result.data.length) { ordersRoot.append(createEmptyState("No sales yet", "Orders containing your approved books will appear here.")); return; }
    for (const order of result.data) {
      const card = document.createElement("article"); card.className = "seller-listing card";
      const details = document.createElement("div"); details.className = "seller-listing__body";
      details.append(createTextElement("p", `${order.orderNumber} · ${fulfillmentLabel(order.status)}`, "badge"), createTextElement("p", `Placed ${new Date(order.createdAt).toLocaleDateString()}`));
      const items = document.createElement("div");
      for (const item of order.items) {
        const line = document.createElement("div"); line.className = "seller-order-item";
        line.append(createTextElement("strong", item.title), createTextElement("span", `${item.quantity} · ${formatCurrency(item.lineTotalMinor, "EGP")} · ${fulfillmentLabel(item.fulfillmentStatus)}`));
        const nextStatus = { pending: "processing", processing: "shipped", shipped: "delivered", delivered: "completed" }[item.fulfillmentStatus];
        if (nextStatus) {
          const update = document.createElement("button"); update.type = "button"; update.className = "button button--secondary"; update.textContent = `Mark ${nextStatus}`;
          update.addEventListener("click", async () => {
            update.disabled = true;
            try { await apiRequest(`/seller/orders/${encodeURIComponent(order.id)}/items/${encodeURIComponent(item.id)}`, { method: "PATCH", body: { fulfillmentStatus: nextStatus } }); await loadSellerOrders(); }
            catch (error) { message(error.message || "Could not update fulfillment.", true); update.disabled = false; }
          }); line.append(update);
        }
        items.append(line);
      }
      details.append(items); card.append(details); ordersRoot.append(card);
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent("/pages/seller-dashboard.html")); return; }
    ordersRoot.replaceChildren(createEmptyState("Seller orders couldn’t load", error.message || "Request failed."));
  }
}

loadListings(); loadSellerOrders();
