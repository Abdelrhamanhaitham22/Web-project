import { apiRequest, ApiError } from "./api.js";
import { createEmptyState, createListingCard, createBookImage, createLoadingState, renderFooter, renderHeader } from "./components.js";
import { createTextElement, formatCurrency } from "./utils.js";

const header = document.querySelector("#site-header");
const footer = document.querySelector("#site-footer");
if (header) renderHeader(header);
if (footer) renderFooter(footer);
const accountLink = document.querySelector(".site-nav__account");
if (accountLink) apiRequest("/auth/me").then(() => { accountLink.href = "/pages/profile.html"; accountLink.textContent = "My account"; }).catch(() => {});

const filters = document.querySelector("#marketplace-filters");
const results = document.querySelector("#listing-results");
const status = document.querySelector("#marketplace-status");
const pagination = document.querySelector("#pagination");
const categorySelect = document.querySelector("#category");

function announce(message, isError = false) {
  if (!status) return;
  const element = createTextElement("p", message, "status-message" + (isError ? " status-message--error" : ""));
  element.setAttribute("role", isError ? "alert" : "status");
  status.replaceChildren(element);
}

function queryFromForm() {
  const params = new URLSearchParams();
  const data = new FormData(filters);
  for (const key of ["search", "category", "condition", "sort"]) {
    const value = String(data.get(key) || "").trim();
    if (value) params.set(key, value);
  }
  for (const key of ["minPrice", "maxPrice"]) {
    const value = String(data.get(key) || "").trim();
    if (value) params.set(key, String(Math.round(Number(value) * 100)));
  }
  params.set("page", "1"); params.set("limit", "12");
  return params;
}

function renderPagination(meta, params) {
  pagination?.replaceChildren();
  if (!pagination || !meta || meta.totalPages < 2) return;
  const button = (label, page, disabled) => {
    const control = document.createElement("button");
    control.type = "button"; control.className = "button button--secondary"; control.textContent = label; control.disabled = disabled;
    control.addEventListener("click", () => {
      params.set("page", String(page));
      const next = new URL(window.location.href); next.search = params.toString(); window.history.pushState({}, "", next);
      loadListings(params);
    });
    pagination.append(control);
  };
  button("Previous", meta.page - 1, !meta.hasPreviousPage);
  pagination.append(createTextElement("span", `Page ${meta.page} of ${meta.totalPages}`, "pagination__label"));
  button("Next", meta.page + 1, !meta.hasNextPage);
}

async function loadListings(params = new URLSearchParams(window.location.search)) {
  if (!results) return;
  results.replaceChildren(createLoadingState("Loading marketplace listings"));
  announce("Loading approved listings…"); pagination?.replaceChildren();
  try {
    const result = await apiRequest("/listings?" + params.toString());
    results.replaceChildren();
    for (const listing of result.data) results.append(createListingCard(listing));
    if (!result.data.length) results.append(createEmptyState("No books match these filters", "Try another search or clear a filter to see more pre-loved books."));
    announce(`${result.pagination.totalItems} approved ${result.pagination.totalItems === 1 ? "listing" : "listings"} found.`);
    renderPagination(result.pagination, params);
  } catch (error) {
    results.replaceChildren(createEmptyState("The marketplace couldn’t load", error.message || "Check your connection and try again."));
    announce(error.message || "The marketplace could not be loaded.", true);
    const retry = document.createElement("button"); retry.type = "button"; retry.className = "button button--secondary catalog-retry"; retry.textContent = "Try again";
    retry.addEventListener("click", () => loadListings(params)); results.append(retry);
  }
}

async function loadCategories() {
  if (!categorySelect) return;
  try {
    const result = await apiRequest("/categories");
    for (const category of result.data.categories) {
      const option = document.createElement("option"); option.value = category.slug; option.textContent = category.name; categorySelect.append(option);
    }
    categorySelect.value = new URLSearchParams(window.location.search).get("category") || "";
  } catch { /* Listings can still load without category filter options. */ }
}

if (filters) {
  const params = new URLSearchParams(window.location.search);
  for (const key of ["search", "category", "condition", "sort"]) if (params.has(key)) filters.elements[key].value = params.get(key);
  for (const key of ["minPrice", "maxPrice"]) if (params.has(key)) filters.elements[key].value = (Number(params.get(key)) / 100).toFixed(2);
  filters.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!filters.reportValidity()) return;
    const min = Number(filters.elements.minPrice.value || 0); const max = Number(filters.elements.maxPrice.value || 0);
    if (filters.elements.minPrice.value && filters.elements.maxPrice.value && min > max) { announce("Minimum price cannot be greater than maximum price.", true); return; }
    const nextParams = queryFromForm(); const next = new URL(window.location.href); next.search = nextParams.toString(); window.history.pushState({}, "", next); loadListings(nextParams);
  });
  document.querySelector("#clear-filters")?.addEventListener("click", () => {
    filters.reset(); const nextParams = new URLSearchParams("page=1&limit=12"); const next = new URL(window.location.href); next.search = nextParams.toString(); window.history.pushState({}, "", next); loadListings(nextParams);
  });
  window.addEventListener("popstate", () => {
    const nextParams = new URLSearchParams(window.location.search);
    for (const key of ["search", "category", "condition", "sort"]) if (filters.elements[key]) filters.elements[key].value = nextParams.get(key) || (key === "sort" ? "newest" : "");
    for (const key of ["minPrice", "maxPrice"]) filters.elements[key].value = nextParams.has(key) ? (Number(nextParams.get(key)) / 100).toFixed(2) : "";
    loadListings(nextParams);
  });
  loadCategories().finally(() => loadListings(params));
}

function renderListingDetails(listing) {
  const root = document.querySelector("#listing-detail");
  document.title = `${listing.title} — Chapter & Co.`;
  const card = document.createElement("article"); card.className = "listing-detail card";
  const gallery = document.createElement("div"); gallery.className = "listing-detail__gallery";
  for (const image of listing.images) gallery.append(createBookImage(image, listing.title, "listing-detail__image"));
  const content = document.createElement("div"); content.className = "listing-detail__content";
  const eyebrow = createTextElement("p", `${listing.conditionLabel} · ${listing.category?.name || "Pre-loved book"}`, "eyebrow");
  const title = createTextElement("h1", listing.title); const author = createTextElement("p", `by ${listing.author}`, "book-detail__author");
  const price = createTextElement("p", formatCurrency(listing.priceMinor, listing.currency || "EGP"), "book-detail__price");
  const seller = createTextElement("p", `Listed by ${listing.seller?.displayName || "a Chapter & Co. reader"}`, "listing-card__seller");
  const score = createTextElement("p", `Condition estimate: ${listing.conditionScore}/100 · ${listing.conditionLabel}`, "condition-score");
  const descriptionTitle = createTextElement("h2", "About this copy"); const description = createTextElement("p", listing.description, "book-detail__description");
  content.append(eyebrow, title, author, price, seller, score, descriptionTitle, description);
  if (listing.damageDescription) content.append(createTextElement("h2", "Wear and defects"), createTextElement("p", listing.damageDescription));
  const gradeBreakdown = document.createElement("dl"); gradeBreakdown.className = "condition-breakdown";
  for (const [label, value] of [["Cover", listing.conditionDetails.cover], ["Pages", listing.conditionDetails.pages], ["Binding", listing.conditionDetails.binding], ["No-markings score", listing.conditionDetails.markings]]) {
    gradeBreakdown.append(createTextElement("dt", label), createTextElement("dd", `${value}/100`));
  }
  const flags = [listing.conditionDetails.missingPages && "Missing pages", listing.conditionDetails.severeDamage && "Severe damage"].filter(Boolean);
  if (flags.length) gradeBreakdown.append(createTextElement("dt", "Condition notes"), createTextElement("dd", flags.join(", ")));
  content.append(gradeBreakdown);
  const add = document.createElement("button"); add.type = "button"; add.className = "button button--primary cart-add-button";
  add.textContent = "Add to cart"; add.dataset.cartItemType = "listing"; add.dataset.cartItemId = listing.id;
  const save = document.createElement("button"); save.type = "button"; save.className = "button button--secondary wishlist-toggle";
  save.textContent = "Save"; save.dataset.wishlistItemType = "listing"; save.dataset.wishlistItemId = listing.id;
  content.append(add, save);
  card.append(gallery, content); root.replaceChildren(card);
}

async function loadListingDetail() {
  const root = document.querySelector("#listing-detail"); if (!root) return;
  const id = new URLSearchParams(window.location.search).get("id");
  if (!id) { root.replaceChildren(createEmptyState("Listing not found", "Return to the marketplace and choose a book.")); return; }
  root.replaceChildren(createLoadingState("Loading listing details"));
  try { const result = await apiRequest(`/listings/${encodeURIComponent(id)}`); renderListingDetails(result.data.listing); }
  catch (error) { root.replaceChildren(createEmptyState(error instanceof ApiError && error.status === 404 ? "Listing not found" : "We couldn’t load this listing", error.message || "Check your connection and try again.")); }
}

if (document.querySelector("#listing-detail")) loadListingDetail();
