import { apiRequest, ApiError } from "./api.js";
import { confirmAction, createBookImage, createEmptyState, createLoadingState, renderFooter, renderHeader } from "./components.js";
import { createTextElement, formatCurrency } from "./utils.js";

renderHeader(document.querySelector("#site-header")); renderFooter(document.querySelector("#site-footer"));
const notice = document.querySelector("#admin-status");
const bookNotice = document.querySelector("#admin-book-status");
let books = []; let categories = [];

function announce(text, error = false) {
  const item = createTextElement("p", text, "status-message" + (error ? " status-message--error" : ""));
  item.setAttribute("role", error ? "alert" : "status"); notice.replaceChildren(item);
}

function announceBook(text, error = false) {
  const item = createTextElement("p", text, "status-message" + (error ? " status-message--error" : ""));
  item.setAttribute("role", error ? "alert" : "status");
  bookNotice.replaceChildren(item);
}

function recordLine(title, description = "") {
  const card = document.createElement("article"); card.className = "admin-record card";
  const content = document.createElement("div"); content.className = "admin-record__content";
  content.append(createTextElement("h3", title)); if (description) content.append(createTextElement("p", description));
  const actions = document.createElement("div"); actions.className = "admin-record__actions";
  card.append(content, actions); return { card, actions, content };
}

function actionButton(label, action, kind = "secondary") {
  const button = document.createElement("button"); button.type = "button"; button.className = `button button--${kind}`; button.textContent = label; button.addEventListener("click", action); return button;
}

async function loadStats() {
  const root = document.querySelector("#admin-stats");
  const [result, salesResult] = await Promise.all([apiRequest("/admin/dashboard"), apiRequest("/admin/reports/sales")]); const stats = result.data;
  const values = [
    ["Active books", `${stats.books.active} / ${stats.books.total}`], ["Active categories", stats.categories],
    ["Users", stats.users], ["Active sellers", stats.activeSellers],
    ["Pending listings", stats.listings.pending || 0], ["Active listings", stats.listings.active || 0],
    ["Open orders", (stats.orders.CONFIRMED || 0) + (stats.orders.PROCESSING || 0) + (stats.orders.SHIPPED || 0)],
    ["Completed orders", stats.orders.COMPLETED || 0], ["Reviews", stats.reviews || 0],
  ];
  root.replaceChildren();
  for (const [label, value] of values) {
    const card = document.createElement("article"); card.className = "admin-stat card";
    card.append(createTextElement("p", label), createTextElement("strong", String(value))); root.append(card);
  }
  const salesRoot = document.querySelector("#admin-sales"); const sales = salesResult.data; salesRoot.replaceChildren();
  for (const [label, value] of [["Recognized sales", formatCurrency(sales.total.grossMinor, sales.currency)], ["Paid/completed orders", sales.total.orders]]) {
    const card = document.createElement("article"); card.className = "admin-stat card"; card.append(createTextElement("p", label), createTextElement("strong", String(value))); salesRoot.append(card);
  }
}

async function loadCategories() {
  const [publicResult, adminResult] = await Promise.all([apiRequest("/categories"), apiRequest("/admin/categories")]);
  categories = adminResult.data.categories;
  const select = document.querySelector("#admin-book-category");
  select.replaceChildren(new Option("Choose a category", ""));
  for (const category of publicResult.data.categories) select.append(new Option(category.name, category.id));
  renderCategories();
}

function renderCategories() {
  const root = document.querySelector("#admin-categories"); root.replaceChildren();
  if (!categories.length) { root.append(createEmptyState("No categories yet", "Add a category to organize the catalog.")); return; }
  for (const category of categories) {
    const { card, actions, content } = recordLine(category.name, `/${category.slug} · ${category.isActive ? "Active" : "Inactive"}`);
    const edit = actionButton("Edit", () => {
      const form = document.querySelector("#admin-category-form"); form.elements.categoryId.value = category.id;
      form.elements.name.value = category.name; form.elements.slug.value = category.slug; form.elements.description.value = category.description || "";
      document.querySelector("#admin-category-form-title").textContent = "Edit category"; form.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const toggle = actionButton(category.isActive ? "Deactivate" : "Activate", async () => {
      try { await apiRequest(`/categories/${encodeURIComponent(category.id)}`, { method: "PATCH", body: { isActive: !category.isActive } }); announce("Category visibility updated."); await loadCategories(); }
      catch (error) { announce(error.message || "Could not update category.", true); }
    });
    actions.append(edit, toggle); root.append(card);
  }
}

function setBookForm(book = null) {
  const form = document.querySelector("#admin-book-form"); form.reset(); form.elements.bookId.value = book?.id || "";
  form.elements.language.value = book?.language || "English"; form.elements.stock.value = String(book?.stock ?? 0);
  document.querySelector("#admin-book-form-title").textContent = book ? "Edit book" : "Add a book";
  const formatOptions = [...form.querySelectorAll("input[name='formats']")];
  for (const option of formatOptions) { option.checked = book ? option.value === book.format : option.value === "physical"; option.disabled = Boolean(book); }
  if (!book) { form.elements.isActive.value = "true"; syncBookFormatFields(); return; }
  for (const key of ["title", "author", "categoryId", "isbn", "publisher", "description"]) form.elements[key].value = book[key] || "";
  form.elements.price.value = book.format === "digital" ? "0" : (book.priceMinor / 100).toFixed(2);
  form.elements.stock.value = String(book.stock || 0); form.elements.isActive.value = String(book.isActive);
  syncBookFormatFields();
}

function syncBookFormatFields() {
  const form = document.querySelector("#admin-book-form");
  const selected = [...form.querySelectorAll("input[name='formats']:checked")].map((option) => option.value);
  const physical = selected.includes("physical"); const digital = selected.includes("digital");
  const editing = Boolean(form.elements.bookId.value);
  if (!physical) { form.elements.price.value = "0"; form.elements.stock.value = "0"; }
  form.elements.price.disabled = !physical; form.elements.price.required = physical;
  form.elements.stock.disabled = !physical; form.elements.stock.required = physical;
  form.elements.digitalFile.required = digital && !editing;
}

async function loadBooks() {
  const result = await apiRequest("/admin/books?limit=50"); books = result.data;
  const root = document.querySelector("#admin-books"); root.replaceChildren();
  if (!books.length) { root.append(createEmptyState("No books yet", "Add the first retail book above.")); return; }
  for (const book of books) {
    const { card, actions } = recordLine(book.title, `${book.author} · ${book.category?.name || "No category"} · ${formatCurrency(book.priceMinor, book.currency)} · ${book.format === "physical" ? `Stock ${book.availableStock}/${book.stock}` : "Digital"} · ${book.isActive ? "Active" : "Inactive"}`);
    const image = createBookImage(book.image, book.title, "admin-record__image"); card.prepend(image);
    actions.append(actionButton("Edit", () => { setBookForm(book); document.querySelector("#admin-book-form").scrollIntoView({ behavior: "smooth", block: "center" }); }));
    if (book.format === "physical") actions.append(actionButton("Update stock", async () => {
      const amount = window.prompt("Enter the new physical stock count:", String(book.stock));
      if (amount === null || !/^\d+$/.test(amount)) return;
      try { await apiRequest(`/books/${encodeURIComponent(book.id)}/stock`, { method: "PATCH", body: { stock: Number(amount) } }); announce("Stock updated."); await loadBooks(); }
      catch (error) { announce(error.message || "Could not update stock.", true); }
    }));
    actions.append(actionButton(book.isActive ? "Deactivate" : "Activate", async () => {
      if (book.isActive && !await confirmAction({ title: "Deactivate this book?", message: "It will disappear from the public catalog but remain in order history.", confirmLabel: "Deactivate" })) return;
      try { await apiRequest(`/books/${encodeURIComponent(book.id)}`, { method: "PATCH", body: { isActive: !book.isActive } }); announce("Book visibility updated."); await loadBooks(); }
      catch (error) { announce(error.message || "Could not update book.", true); }
    }));
    root.append(card);
  }
}

document.querySelector("#admin-book-reset").addEventListener("click", () => setBookForm());
document.querySelectorAll("#admin-book-form input[name='formats']").forEach((checkbox) => checkbox.addEventListener("change", syncBookFormatFields));
document.querySelector("#admin-book-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = event.currentTarget; if (!form.reportValidity()) return;
  bookNotice.replaceChildren();
  const submit = form.querySelector("button[type='submit']"); submit.disabled = true;
  const uploaded = [];
  let uploadedDigital = null;
  try {
    const formats = [...form.querySelectorAll("input[name='formats']:checked")].map((option) => option.value);
    if (!formats.length) throw new Error("Select at least one format.");
    const digitalSelected = formats.includes("digital");
    const physicalSelected = formats.includes("physical");
    const body = {
      title: form.elements.title.value.trim(), author: form.elements.author.value.trim(), description: form.elements.description.value.trim(),
      language: form.elements.language.value.trim(), categoryId: form.elements.categoryId.value,
      priceMinor: physicalSelected ? Math.round(Number(form.elements.price.value) * 100) : 0,
      stock: physicalSelected ? Number(form.elements.stock.value) : 0, format: physicalSelected ? "physical" : "digital",
      isbn: form.elements.isbn.value.trim(), publisher: form.elements.publisher.value.trim(), isActive: form.elements.isActive.value === "true",
    };
    const files = [...form.elements.images.files];
    if (files.length > 5) throw new Error("Choose no more than five cover photos.");
    if (files.length) {
      const payload = new FormData(); files.forEach((file) => payload.append("images", file, file.name));
      const response = await apiRequest("/uploads/images", { method: "POST", body: payload }); uploaded.push(...response.data.images);
      body.images = uploaded.map((image) => ({ secureUrl: image.secureUrl, publicId: image.publicId, alt: image.alt || body.title + " cover" }));
    }
    const digitalFile = form.elements.digitalFile.files[0];
    if (digitalFile) {
      if (!digitalSelected) throw new Error("Select the Digital format before adding a PDF.");
      if (digitalFile.size > 50 * 1024 * 1024) throw new Error("Digital PDF files must be 50 MB or smaller.");
      const payload = new FormData(); payload.append("file", digitalFile, digitalFile.name);
      const response = await apiRequest("/uploads/digital", { method: "POST", body: payload }); uploadedDigital = response.data.asset;
      body.digitalAssetId = uploadedDigital.id;
    }
    if (digitalSelected && !form.elements.bookId.value && !digitalFile) throw new Error("Upload the digital book PDF before adding the Digital format.");
    if (form.elements.bookId.value) {
      delete body.format;
      await apiRequest(`/books/${encodeURIComponent(form.elements.bookId.value)}`, { method: "PATCH", body });
    } else {
      body.formats = formats;
      body.physicalPriceMinor = Math.round(Number(form.elements.price.value) * 100);
      body.physicalStock = Number(form.elements.stock.value);
      await apiRequest("/books/bundle", { method: "POST", body });
    }
    uploaded.length = 0;
    uploadedDigital = null;
    announceBook("Book saved to the catalog."); setBookForm();
    await Promise.all([loadBooks(), loadStats()]).catch((error) => announceBook(`The book was saved, but the admin list could not refresh: ${error.message || "request failed"}`, true));
  } catch (error) {
    await Promise.all(uploaded.map((image) => apiRequest(`/uploads/images/${encodeURIComponent(image.assetId)}`, { method: "DELETE" }).catch(() => {})));
    if (uploadedDigital) await apiRequest(`/uploads/digital/${encodeURIComponent(uploadedDigital.id)}`, { method: "DELETE" }).catch(() => {});
    const details = error instanceof ApiError && error.details.length
      ? " " + error.details.map(({ field, message }) => `${field}: ${message}`).join("; ")
      : "";
    announceBook((error.message || "Could not save the book.") + details, true);
  } finally { submit.disabled = false; }
});

document.querySelector("#admin-category-reset").addEventListener("click", () => {
  const form = document.querySelector("#admin-category-form"); form.reset(); form.elements.categoryId.value = ""; document.querySelector("#admin-category-form-title").textContent = "Add a category";
});
document.querySelector("#admin-category-name").addEventListener("input", (event) => {
  const form = document.querySelector("#admin-category-form"); if (!form.elements.categoryId.value) form.elements.slug.value = event.currentTarget.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
});
document.querySelector("#admin-category-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = event.currentTarget; if (!form.reportValidity()) return;
  const body = { name: form.elements.name.value.trim(), slug: form.elements.slug.value.trim().toLowerCase(), description: form.elements.description.value.trim() };
  try {
    const id = form.elements.categoryId.value;
    if (id) await apiRequest(`/categories/${encodeURIComponent(id)}`, { method: "PATCH", body }); else await apiRequest("/categories", { method: "POST", body });
    form.reset(); form.elements.categoryId.value = ""; document.querySelector("#admin-category-form-title").textContent = "Add a category";
    announce("Category saved."); await loadCategories(); await loadStats(); await loadBooks();
  } catch (error) { announce(error.message || "Could not save the category.", true); }
});

async function loadListings() {
  const root = document.querySelector("#admin-listings");
  const result = await apiRequest("/admin/listings?status=pending&limit=50"); root.replaceChildren();
  if (!result.data.length) { root.append(createEmptyState("No listings need review", "New seller submissions will appear here.")); return; }
  for (const listing of result.data) {
    const { card, actions, content } = recordLine(listing.title, `${listing.author} · ${listing.conditionLabel} (${listing.conditionScore}/100) · ${formatCurrency(listing.priceMinor, listing.currency)} · Seller: ${listing.seller?.displayName || "Reader"}`);
    const gallery = document.createElement("div"); gallery.className = "admin-listing-photos";
    listing.images.forEach((image) => gallery.append(createBookImage(image, listing.title, "admin-listing-photos__image")));
    content.append(gallery, createTextElement("p", listing.damageDescription || "No wear notes provided."));
    actions.append(actionButton("Approve", async () => {
      try { await apiRequest(`/admin/listings/${encodeURIComponent(listing.id)}/approve`, { method: "PATCH", body: {} }); announce("Listing approved and published."); await loadListings(); await loadStats(); }
      catch (error) { announce(error.message || "Could not approve listing.", true); }
    }, "primary"));
    actions.append(actionButton("Reject", async () => {
      const reason = window.prompt("Explain what the seller needs to change:"); if (!reason?.trim()) return;
      try { await apiRequest(`/admin/listings/${encodeURIComponent(listing.id)}/reject`, { method: "PATCH", body: { rejectionReason: reason.trim() } }); announce("Listing rejected with feedback."); await loadListings(); await loadStats(); }
      catch (error) { announce(error.message || "Could not reject listing.", true); }
    }));
    root.append(card);
  }
}

async function loadUsers() {
  const root = document.querySelector("#admin-users"); root.replaceChildren(createLoadingState("Loading users"));
  const filters = new URLSearchParams();
  for (const [key, value] of new FormData(document.querySelector("#admin-user-filters"))) if (String(value).trim()) filters.set(key, String(value).trim());
  filters.set("limit", "50");
  try {
    const result = await apiRequest("/admin/users?" + filters.toString()); root.replaceChildren();
    if (!result.data.length) { root.append(createEmptyState("No matching users", "Change the filters and try again.")); return; }
    for (const user of result.data) {
      const { card, actions } = recordLine(user.fullName, `${user.email} · ${user.role} · ${user.status}`);
      const role = document.createElement("select"); role.setAttribute("aria-label", `Role for ${user.fullName}`);
      for (const value of ["buyer", "seller", "admin"]) role.append(new Option(value, value)); role.value = user.role;
      role.addEventListener("change", async () => {
        try { await apiRequest(`/admin/users/${encodeURIComponent(user.id)}/role`, { method: "PATCH", body: { role: role.value } }); announce("User role updated. Their existing session is invalidated."); await loadUsers(); await loadStats(); }
        catch (error) { announce(error.message || "Could not update role.", true); await loadUsers(); }
      }); actions.append(role);
      actions.append(actionButton(user.status === "active" ? "Suspend" : "Activate", async () => {
        try { await apiRequest(`/admin/users/${encodeURIComponent(user.id)}/status`, { method: "PATCH", body: { status: user.status === "active" ? "suspended" : "active" } }); announce("User status updated."); await loadUsers(); await loadStats(); }
        catch (error) { announce(error.message || "Could not update user status.", true); }
      })); root.append(card);
    }
  } catch (error) { root.replaceChildren(createEmptyState("Users couldn’t load", error.message || "Request failed.")); }
}

async function loadOrders() {
  const root = document.querySelector("#admin-orders"); root.replaceChildren(createLoadingState("Loading orders"));
  const filters = new URLSearchParams();
  for (const [key, value] of new FormData(document.querySelector("#admin-order-filters"))) if (String(value).trim()) filters.set(key, String(value).trim());
  filters.set("limit", "50");
  try {
    const result = await apiRequest("/admin/orders?" + filters.toString()); root.replaceChildren();
    if (!result.data.length) { root.append(createEmptyState("No matching orders", "New orders will appear here.")); return; }
    const nextStatus = { CONFIRMED: "PROCESSING", PROCESSING: "SHIPPED", SHIPPED: "DELIVERED", DELIVERED: "COMPLETED" };
    for (const order of result.data) {
      const { card, actions } = recordLine(order.orderNumber, `${order.buyer?.fullName || "Customer"} · ${order.status} · ${statusName(order.paymentStatus)} · ${formatCurrency(order.totalMinor, order.currency)}`);
      const detail = document.createElement("a"); detail.href = `/pages/order-details.html?id=${encodeURIComponent(order.id)}`; detail.className = "button button--secondary"; detail.textContent = "Details"; actions.append(detail);
      if (nextStatus[order.status]) actions.append(actionButton(`Mark ${nextStatus[order.status].toLowerCase()}`, async () => {
        try { await apiRequest(`/admin/orders/${encodeURIComponent(order.id)}/status`, { method: "PATCH", body: { status: nextStatus[order.status] } }); announce("Order fulfillment updated."); await loadOrders(); await loadStats(); }
        catch (error) { announce(error.message || "Could not update order.", true); }
      }));
      root.append(card);
    }
  } catch (error) { root.replaceChildren(createEmptyState("Orders couldn’t load", error.message || "Request failed.")); }
}

async function loadReviews() {
  const root = document.querySelector("#admin-reviews"); root.replaceChildren(createLoadingState("Loading reviews"));
  const filters = new URLSearchParams();
  const visibility = document.querySelector("#admin-review-visibility").value;
  if (visibility !== "") filters.set("isVisible", visibility);
  filters.set("limit", "50");
  try {
    const result = await apiRequest("/admin/reviews?" + filters.toString()); root.replaceChildren();
    if (!result.data.length) { root.append(createEmptyState("No reviews here", "Customer reviews will appear after verified purchases.")); return; }
    for (const review of result.data) {
      const state = review.isVisible ? "Visible" : "Hidden";
      const { card, actions, content } = recordLine(`${review.book?.title || "Book"} · ${review.rating}/5`, `${review.reviewer?.displayName || "Reader"} · ${state}`);
      if (review.comment) content.append(createTextElement("p", review.comment));
      actions.append(actionButton(review.isVisible ? "Hide" : "Show", async () => {
        try { await apiRequest(`/admin/reviews/${encodeURIComponent(review.id)}/visibility`, { method: "PATCH", body: { isVisible: !review.isVisible } }); announce("Review visibility updated."); await loadReviews(); await loadStats(); }
        catch (error) { announce(error.message || "Could not update review.", true); }
      }));
      actions.append(actionButton("Delete", async () => {
        if (!await confirmAction({ title: "Delete this review?", message: "This removes the review and recalculates the book rating.", confirmLabel: "Delete" })) return;
        try { await apiRequest(`/reviews/${encodeURIComponent(review.id)}`, { method: "DELETE", body: {} }); announce("Review deleted."); await loadReviews(); await loadStats(); }
        catch (error) { announce(error.message || "Could not delete review.", true); }
      }));
      root.append(card);
    }
  } catch (error) { root.replaceChildren(createEmptyState("Reviews couldn’t load", error.message || "Request failed.")); }
}

function statusName(status) { return String(status || "").toLowerCase().replaceAll("_", " "); }

document.querySelector("#admin-user-filters").addEventListener("submit", (event) => { event.preventDefault(); loadUsers(); });
document.querySelector("#admin-order-filters").addEventListener("submit", (event) => { event.preventDefault(); loadOrders(); });
document.querySelector("#admin-review-filters").addEventListener("submit", (event) => { event.preventDefault(); loadReviews(); });

async function initialize() {
  try {
    const session = await apiRequest("/auth/me");
    if (session.data.user.role !== "admin") { announce("This dashboard is for administrators. Sign in with an administrator account to continue.", true); return; }
    document.querySelector("#admin-controls").hidden = false;
    await Promise.all([loadStats(), loadCategories(), loadBooks(), loadListings(), loadUsers(), loadOrders(), loadReviews()]);
    announce("Administration data loaded.");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent("/pages/admin-dashboard.html")); return; }
    announce(error.message || "The admin dashboard could not load.", true);
  }
}

initialize();
