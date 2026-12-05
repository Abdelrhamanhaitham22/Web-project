import { apiRequest, ApiError } from "./api.js";
import { confirmAction, createBookImage, createEmptyState, createLoadingState, renderFooter, renderHeader } from "./components.js";
import { createTextElement, formatCurrency } from "./utils.js";

renderHeader(document.querySelector("#site-header")); renderFooter(document.querySelector("#site-footer"));
const accountLink = document.querySelector(".site-nav__account");
if (accountLink) apiRequest("/auth/me").then(() => { accountLink.href = "/pages/profile.html"; accountLink.textContent = "My account"; }).catch(() => {});

function announce(region, text, error = false) {
  if (!region) return;
  const element = createTextElement("p", text, "status-message" + (error ? " status-message--error" : ""));
  element.setAttribute("role", error ? "alert" : "status"); region.replaceChildren(element);
}

function statusName(value) {
  return String(value || "").toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function deliveryStatus(value) {
  return ({ CONFIRMED: "Order confirmed", PROCESSING: "Processing", SHIPPED: "Shipped", DELIVERED: "Delivered", COMPLETED: "Delivered", CANCELLED: "Cancelled", EXPIRED: "Expired" })[value] || statusName(value);
}

function renderMoneyLine(label, amount, currency = "EGP", className = "") {
  const row = document.createElement("div"); row.className = "summary-line";
  row.append(createTextElement("span", label), createTextElement("strong", formatCurrency(amount, currency), className));
  return row;
}

async function initializeCheckout() {
  const form = document.querySelector("#checkout-form"); if (!form) return;
  const region = document.querySelector("#checkout-status"); const selector = form.elements.addressId; const paymentSelector = form.elements.paymentMethod;
  const summary = document.querySelector("#checkout-summary"); const place = document.querySelector("#place-order");
  const addressField = selector.closest(".form-field");
  let canPlaceOrder = false;
  let requiresAddress = true;
  let idempotencyKey = crypto.randomUUID();
  const login = () => window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent("/pages/checkout.html"));

  try {
    const result = await apiRequest("/users/addresses");
    for (const address of result.data.addresses) {
      const option = document.createElement("option"); option.value = address._id;
      option.textContent = `${address.fullName} · ${address.city}, ${address.governorate}${address.isDefault ? " (Default)" : ""}`;
      selector.append(option);
    }
    const defaultAddress = result.data.addresses.find((address) => address.isDefault) || result.data.addresses[0];
    if (defaultAddress) selector.value = defaultAddress._id;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { login(); return; }
    announce(region, error.message || "Could not load your saved addresses.", true); return;
  }

  async function previewCheckout(event) {
    event?.preventDefault(); canPlaceOrder = false; place.disabled = true;
    if (requiresAddress && !selector.value) { announce(region, "Choose a saved delivery address first.", true); return; }
    const previewButton = document.querySelector("#preview-checkout"); previewButton.disabled = true; previewButton.textContent = "Checking…";
    try {
      const method = paymentSelector.value;
      const result = await apiRequest("/checkout/preview", { method: "POST", body: { addressId: selector.value || undefined, paymentMethod: method } });
      const data = result.data; summary.replaceChildren(createTextElement("h2", "Order summary"));
      const address = data.address;
      if (address) {
        const addressBox = document.createElement("div"); addressBox.className = "checkout-address";
        addressBox.append(createTextElement("strong", address.fullName), createTextElement("p", [address.street, address.buildingNumber, address.apartmentNumber, address.city, address.governorate, address.country, address.phone].filter(Boolean).join(", ")));
        summary.append(addressBox);
      } else summary.append(createTextElement("p", "Digital delivery · available in your library after payment."));
      const items = document.createElement("div"); items.className = "checkout-items";
      for (const item of data.items) {
        const row = document.createElement("div"); row.className = "summary-line";
        const label = createTextElement("span", `${item.title} × ${item.quantity}`);
        const amount = createTextElement("strong", item.lineTotalMinor === null ? "Unavailable" : formatCurrency(item.lineTotalMinor, data.currency));
        row.append(label, amount); items.append(row);
      }
      summary.append(items, renderMoneyLine("Subtotal", data.subtotalMinor, data.currency), renderMoneyLine("Shipping", data.shippingCostMinor, data.currency), renderMoneyLine(method === "cod" ? "Total due on delivery" : "Total", data.totalMinor, data.currency, "summary-total"));
      if (data.warnings.length) {
        const warnings = document.createElement("ul"); warnings.className = "checkout-warnings";
        for (const warning of data.warnings) warnings.append(createTextElement("li", warning.message));
        summary.append(warnings);
        announce(region, "Review the cart to resolve the unavailable items before ordering.", true);
      } else announce(region, method === "cod" ? "Your order total is ready. You will pay on delivery." : "Your total is ready. Continue to secure card payment.");
      place.textContent = method === "cod" ? "Place order" : "Continue to payment";
      canPlaceOrder = data.canCheckout === true; place.disabled = !canPlaceOrder;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) { login(); return; }
      announce(region, error.message || "Could not prepare checkout.", true);
    } finally { previewButton.disabled = false; previewButton.textContent = "Review total"; }
  }

  form.addEventListener("submit", previewCheckout);
  const invalidatePreview = () => { canPlaceOrder = false; place.disabled = true; announce(region, "Review the updated checkout details before continuing."); };
  selector.addEventListener("change", invalidatePreview); paymentSelector.addEventListener("change", invalidatePreview);
  place.addEventListener("click", async () => {
    if (!canPlaceOrder || (requiresAddress && !selector.value)) return;
    place.disabled = true; place.textContent = "Placing order…";
    try {
      if (paymentSelector.value === "stripe") {
        const result = await apiRequest("/payments/stripe/session", { method: "POST", body: { addressId: selector.value || undefined, idempotencyKey } });
        window.location.assign(result.data.checkoutUrl); return;
      }
      const result = await apiRequest("/checkout", { method: "POST", body: { addressId: selector.value, paymentMethod: "cod", idempotencyKey } });
      window.location.assign(`/pages/order-success.html?id=${encodeURIComponent(result.data.order.id)}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) { login(); return; }
      idempotencyKey = crypto.randomUUID(); canPlaceOrder = false;
      announce(region, error.message || "Your order could not be placed. Review your cart and try again.", true);
      place.textContent = "Place order";
    }
  });
  try {
    const cartResult = await apiRequest("/cart");
    const items = cartResult.data.items;
    const hasDigital = items.some((item) => item.available && item.format === "digital");
    const hasPhysical = items.some((item) => item.available && item.format === "physical");
    requiresAddress = hasPhysical;
    addressField.hidden = !requiresAddress;
    if (hasDigital) {
      paymentSelector.value = "stripe";
      const codOption = [...paymentSelector.options].find((option) => option.value === "cod");
      if (codOption) codOption.disabled = true;
      if (!hasPhysical) selector.value = "";
      if (hasPhysical) announce(region, "This cart contains a digital book, so pay online. A delivery address is still needed for physical books.");
    }
    if (requiresAddress && !selector.value) {
      document.querySelector("#checkout-address-note").append(createTextElement("p", "Add a shipping address in your profile before checkout."));
      const link = document.createElement("a"); link.href = "/pages/profile.html"; link.className = "button button--secondary"; link.textContent = "Manage addresses";
      document.querySelector("#checkout-address-note").append(link);
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { login(); return; }
    announce(region, error.message || "Could not load your cart.", true); return;
  }
  previewCheckout();
}

function orderCard(order) {
  const card = document.createElement("article"); card.className = "order-card card";
  const top = document.createElement("div"); top.className = "order-card__header";
  const heading = createTextElement("h2", order.orderNumber);
  const status = createTextElement("span", deliveryStatus(order.status), "badge");
  top.append(heading, status);
  const date = new Date(order.createdAt).toLocaleDateString();
  card.append(top, createTextElement("p", `Placed ${date} · ${order.items.length} ${order.items.length === 1 ? "item" : "items"}`));
  card.append(createTextElement("p", `Delivery status: ${deliveryStatus(order.status)}`, "order-delivery-status"));
  const summary = document.createElement("div"); summary.className = "summary-line";
  summary.append(createTextElement("span", `${order.paymentMethod === "stripe" ? "Online card" : "Cash on delivery"} · ${statusName(order.paymentStatus)}`), createTextElement("strong", formatCurrency(order.totalMinor, order.currency)));
  const link = document.createElement("a"); link.href = `/pages/order-details.html?id=${encodeURIComponent(order.id)}`; link.className = "button button--secondary"; link.textContent = "Order details";
  card.append(summary, link); return card;
}

async function loadOrders() {
  const root = document.querySelector("#orders-list"); if (!root) return;
  const region = document.querySelector("#orders-status"); const nav = document.querySelector("#orders-pagination");
  const params = new URLSearchParams(window.location.search); params.set("page", params.get("page") || "1"); params.set("limit", "10");
  root.replaceChildren(createLoadingState("Loading orders"));
  try {
    const result = await apiRequest("/orders?" + params.toString()); root.replaceChildren();
    if (!result.data.length) root.append(createEmptyState("No orders yet", "Your completed checkout orders will appear here."));
    else result.data.forEach((order) => root.append(orderCard(order)));
    announce(region, `${result.pagination.totalItems} ${result.pagination.totalItems === 1 ? "order" : "orders"}.`);
    nav.replaceChildren();
    if (result.pagination.totalPages > 1) {
      const button = (label, page, disabled) => { const control = document.createElement("button"); control.type = "button"; control.className = "button button--secondary"; control.textContent = label; control.disabled = disabled; control.addEventListener("click", () => { params.set("page", String(page)); window.location.search = params.toString(); }); nav.append(control); };
      button("Previous", result.pagination.page - 1, !result.pagination.hasPreviousPage);
      nav.append(createTextElement("span", `Page ${result.pagination.page} of ${result.pagination.totalPages}`, "pagination__label"));
      button("Next", result.pagination.page + 1, !result.pagination.hasNextPage);
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent("/pages/orders.html")); return; }
    root.replaceChildren(createEmptyState("Orders couldn’t load", error.message || "Check your connection and try again.")); announce(region, error.message || "Unable to load orders.", true);
  }
}

function renderOrderDetail(order, root, { success = false } = {}) {
  root.replaceChildren();
  if (success) {
    const paid = order.paymentStatus === "PAID";
    const message = paid ? `Order ${order.orderNumber} is paid and confirmed.` : order.paymentMethod === "stripe" ? `Payment for order ${order.orderNumber} is still processing. Refresh this page shortly to see confirmation.` : `Order ${order.orderNumber} is confirmed. Total due on delivery: ${formatCurrency(order.totalMinor, order.currency)}.`;
    root.append(createTextElement("p", message, "status-message status-message--success"));
    const link = document.createElement("a"); link.href = `/pages/order-details.html?id=${encodeURIComponent(order.id)}`; link.className = "button button--secondary"; link.textContent = "View order details"; root.append(link); return;
  }
  const article = document.createElement("article"); article.className = "order-detail card";
  const header = document.createElement("div"); header.className = "order-card__header";
  header.append(createTextElement("h1", `Order ${order.orderNumber}`), createTextElement("span", deliveryStatus(order.status), "badge"));
  article.append(header, createTextElement("p", `Placed ${new Date(order.createdAt).toLocaleString()} · ${order.paymentMethod === "stripe" ? "Card payment" : "Cash on delivery"} · ${statusName(order.paymentStatus)}`));
  article.append(createTextElement("p", `Delivery status: ${deliveryStatus(order.status)}`, "order-delivery-status"));
  const items = document.createElement("section"); items.className = "order-detail__items"; items.append(createTextElement("h2", "Items"));
  for (const item of order.items) {
    const row = document.createElement("div"); row.className = "order-item";
    row.append(createBookImage(item.image ? { secureUrl: item.image, alt: item.title } : null, item.title, "order-item__image"));
    const content = document.createElement("div"); content.append(createTextElement("h3", item.title), createTextElement("p", `${item.author} · ${item.quantity} × ${formatCurrency(item.unitPriceMinor, order.currency)}`), createTextElement("p", `Fulfillment: ${statusName(item.fulfillmentStatus)}`));
    const link = document.createElement("a"); link.href = item.itemUrl; link.textContent = "View book"; content.append(link);
    row.append(content, createTextElement("strong", formatCurrency(item.lineTotalMinor, order.currency))); items.append(row);
  }
  article.append(items);
  const address = order.shippingAddress;
  const addressSection = document.createElement("section"); addressSection.className = "order-address";
  if (address) {
    addressSection.append(createTextElement("h2", "Delivery address"), createTextElement("p", `${address.fullName} · ${address.phone}`), createTextElement("p", [address.street, address.buildingNumber, address.apartmentNumber, address.city, address.governorate, address.country, address.postalCode].filter(Boolean).join(", ")));
    article.append(addressSection);
  }
  const totals = document.createElement("section"); totals.className = "order-totals"; totals.append(createTextElement("h2", "Payment summary"), renderMoneyLine("Subtotal", order.subtotalMinor, order.currency), renderMoneyLine("Shipping", order.shippingCostMinor, order.currency), renderMoneyLine(order.paymentMethod === "cod" ? "Total due on delivery" : "Total", order.totalMinor, order.currency, "summary-total")); article.append(totals);
  root.append(article);
  if (["CONFIRMED", "PROCESSING"].includes(order.status) && order.paymentStatus === "UNPAID") {
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "button button--secondary order-cancel"; cancel.textContent = "Cancel order";
    cancel.addEventListener("click", async () => {
      if (!await confirmAction({ title: "Cancel this order?", message: "This returns eligible books to stock and restores secondhand listings that are still eligible.", confirmLabel: "Cancel order" })) return;
      cancel.disabled = true;
      try { const result = await apiRequest(`/orders/${encodeURIComponent(order.id)}/cancel`, { method: "POST", body: {} }); renderOrderDetail(result.data.order, root); }
      catch (error) { cancel.disabled = false; const note = createTextElement("p", error.message || "The order could not be cancelled.", "status-message status-message--error"); note.setAttribute("role", "alert"); root.prepend(note); }
    }); root.append(cancel);
  }
}

async function loadOrderPage() {
  const root = document.querySelector("#order-detail"); const successRoot = document.querySelector("#order-success-detail");
  if (!root && !successRoot) return;
  const orderId = new URLSearchParams(window.location.search).get("id");
  if (!orderId) { (root || successRoot).replaceChildren(createEmptyState("Order not found", "Open an order from your order history.")); return; }
  const target = root || successRoot; target.replaceChildren(createLoadingState("Loading order details"));
  try {
    const result = await apiRequest(`/orders/${encodeURIComponent(orderId)}`);
    renderOrderDetail(result.data.order, target, { success: Boolean(successRoot) });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent(window.location.pathname + window.location.search)); return; }
    target.replaceChildren(createEmptyState("Order couldn’t load", error.message || "Check your connection and try again."));
  }
}

initializeCheckout(); loadOrders(); loadOrderPage();
