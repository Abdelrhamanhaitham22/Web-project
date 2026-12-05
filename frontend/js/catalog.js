import { apiRequest, ApiError } from "./api.js";
import { createBookCard, createBookImage, createEmptyState, createLoadingState, renderFooter, renderHeader } from "./components.js";
import { createTextElement, formatCurrency } from "./utils.js";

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

const categorySelect = document.querySelector("#category");
const catalogForm = document.querySelector("#catalog-filters");
const resultsRegion = document.querySelector("#book-results");
const statusRegion = document.querySelector("#catalog-status");
const pagination = document.querySelector("#pagination");

function setMessage(container, message, kind = "info") {
  if (!container) return;
  const element = createTextElement("p", message, "status-message" + (kind === "error" ? " status-message--error" : ""));
  element.setAttribute("role", kind === "error" ? "alert" : "status");
  container.replaceChildren(element);
}

function renderPagination(meta, params) {
  if (!pagination) return;
  pagination.replaceChildren();
  if (!meta || meta.totalPages < 2) return;

  const addButton = (label, page, disabled) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button--secondary";
    button.textContent = label;
    button.disabled = disabled;
    button.addEventListener("click", () => {
      params.set("page", String(page));
      const next = new URL(window.location.href);
      next.search = params.toString();
      window.history.pushState({}, "", next);
      loadCatalog(params);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    pagination.append(button);
  };

  addButton("Previous", meta.page - 1, !meta.hasPreviousPage);
  const label = createTextElement("span", `Page ${meta.page} of ${Math.max(meta.totalPages, 1)}`, "pagination__label");
  pagination.append(label);
  addButton("Next", meta.page + 1, !meta.hasNextPage);
}

function filterParamsFromForm() {
  const params = new URLSearchParams();
  const values = new FormData(catalogForm);
  for (const name of ["search", "category", "format", "sort", "minRating"]) {
    const value = String(values.get(name) || "").trim();
    if (value) params.set(name, value);
  }
  for (const name of ["minPrice", "maxPrice"]) {
    const value = String(values.get(name) || "").trim();
    if (value) params.set(name, String(Math.round(Number(value) * 100)));
  }
  if (catalogForm.elements.inStock.checked) params.set("inStock", "true");
  params.set("page", "1");
  params.set("limit", "12");
  return params;
}

function displayParamsInForm(params) {
  if (!catalogForm) return;
  for (const name of ["search", "category", "format", "sort", "minRating"]) {
    if (params.has(name) && catalogForm.elements[name]) catalogForm.elements[name].value = params.get(name);
  }
  for (const name of ["minPrice", "maxPrice"]) {
    if (params.has(name)) catalogForm.elements[name].value = (Number(params.get(name)) / 100).toFixed(2);
  }
  catalogForm.elements.inStock.checked = params.get("inStock") === "true";
}

async function loadCategories() {
  if (!categorySelect) return;
  try {
    const result = await apiRequest("/categories");
    const selected = new URLSearchParams(window.location.search).get("category") || "";
    for (const category of result.data.categories) {
      const option = document.createElement("option");
      option.value = category.slug;
      option.textContent = category.name;
      categorySelect.append(option);
    }
    categorySelect.value = selected;
  } catch {
    // Catalog results remain available when category options fail to load.
  }
}

async function loadCatalog(params = new URLSearchParams(window.location.search)) {
  if (!resultsRegion) return;
  resultsRegion.replaceChildren(createLoadingState("Loading books"));
  setMessage(statusRegion, "Loading the catalog…");
  pagination?.replaceChildren();
  try {
    const query = new URLSearchParams(params);
    query.set("page", query.get("page") || "1");
    query.set("limit", query.get("limit") || "12");
    const result = await apiRequest("/books?" + query.toString());
    const books = result.data || [];
    resultsRegion.replaceChildren();
    if (books.length === 0) {
      resultsRegion.append(createEmptyState("No books found", "Try another search or clear one of your filters."));
      setMessage(statusRegion, "No matching books.");
    } else {
      for (const book of books) resultsRegion.append(createBookCard(book));
      const count = result.pagination.totalItems;
      setMessage(statusRegion, `${count} ${count === 1 ? "book" : "books"} found`);
    }
    renderPagination(result.pagination, query);
  } catch (error) {
    resultsRegion.replaceChildren(createEmptyState("We couldn’t load the catalog", "Check your connection and try again."));
    setMessage(statusRegion, error.message || "The catalog could not be loaded.", "error");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "button button--secondary catalog-retry";
    retry.textContent = "Try again";
    retry.addEventListener("click", () => loadCatalog(params));
    resultsRegion.append(retry);
  }
}

if (catalogForm) {
  displayParamsInForm(new URLSearchParams(window.location.search));
  catalogForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!catalogForm.reportValidity()) return;
    const min = Number(catalogForm.elements.minPrice.value || 0);
    const max = Number(catalogForm.elements.maxPrice.value || 0);
    if (catalogForm.elements.minPrice.value && catalogForm.elements.maxPrice.value && min > max) {
      setMessage(statusRegion, "Minimum price cannot be greater than maximum price.", "error");
      catalogForm.elements.minPrice.focus();
      return;
    }
    const params = filterParamsFromForm();
    const next = new URL(window.location.href);
    next.search = params.toString();
    window.history.pushState({}, "", next);
    loadCatalog(params);
  });
  document.querySelector("#clear-filters")?.addEventListener("click", () => {
    catalogForm.reset();
    const params = new URLSearchParams("page=1&limit=12");
    const next = new URL(window.location.href);
    next.search = params.toString();
    window.history.pushState({}, "", next);
    loadCatalog(params);
  });
  window.addEventListener("popstate", () => {
    const params = new URLSearchParams(window.location.search);
    displayParamsInForm(params);
    loadCatalog(params);
  });
  loadCategories().finally(() => loadCatalog(new URLSearchParams(window.location.search)));
}

function renderBookDetails(book, editions = [book]) {
  const root = document.querySelector("#book-detail");
  if (!root) return;
  document.title = `${book.title} — ReChapter`;

  const section = document.createElement("article");
  section.className = "book-detail card";
  const figure = document.createElement("div");
  figure.className = "book-detail__cover";
  const image = createBookImage(book.image, book.title, "book-detail__image");
  if (image instanceof HTMLImageElement) image.loading = "eager";
  figure.append(image);

  const content = document.createElement("div");
  content.className = "book-detail__content";
  const category = document.createElement("a");
  category.className = "eyebrow";
  category.textContent = book.category?.name || "Book";
  category.href = book.category?.slug ? `/pages/books.html?category=${encodeURIComponent(book.category.slug)}` : "/pages/books.html";
  const title = createTextElement("h1", book.title);
  const author = createTextElement("p", `by ${book.author}`, "book-detail__author");
  const meta = document.createElement("div");
  meta.className = "book-detail__meta";
  meta.append(createTextElement("span", book.format === "digital" ? "Digital edition" : "Physical book", "badge"));
  if (book.isbn) meta.append(createTextElement("span", "ISBN " + book.isbn));
  if (book.publisher) meta.append(createTextElement("span", book.publisher));
  if (book.language) meta.append(createTextElement("span", book.language));
  const price = createTextElement("p", book.format === "digital" ? "Free PDF" : formatCurrency(book.priceMinor, book.currency || "EGP"), "book-detail__price");
  const stock = createTextElement("p", book.format === "digital" ? "Available" : book.inStock ? `${book.availableStock} in stock` : "Currently unavailable", book.inStock ? "stock-status" : "stock-status stock-status--unavailable");
  const description = createTextElement("p", book.description, "book-detail__description");
  content.append(category, title, author, meta, price, stock, description);
  if (book.averageRating > 0) {
    content.append(createTextElement("p", `★ ${book.averageRating.toFixed(1)} · ${book.reviewCount} ratings`, "book-detail__rating"));
  } else {
    content.append(createTextElement("p", "Not yet rated", "book-detail__rating"));
  }
  if (editions.length > 1) {
    const options = document.createElement("div"); options.className = "book-format-options";
    options.append(createTextElement("h2", "Choose your format"));
    for (const edition of editions) {
      const option = document.createElement("section"); option.className = "book-format-option card";
      const formatName = edition.format === "digital" ? "Digital edition" : "Physical book";
      const optionPrice = edition.format === "digital" ? "Free PDF" : formatCurrency(edition.priceMinor, edition.currency || "EGP");
      option.append(createTextElement("h3", formatName), createTextElement("p", optionPrice));
      if (edition.format === "digital") {
        const read = document.createElement("a"); read.className = "button button--primary";
        read.href = `/pages/read-book.html?id=${encodeURIComponent(edition.id)}`; read.textContent = "Read PDF";
        const download = document.createElement("a"); download.className = "button button--secondary";
        download.href = `/api/v1/books/${encodeURIComponent(edition.id)}/download`; download.textContent = "Download PDF";
        option.append(read, download);
      } else if (edition.inStock) {
        const add = document.createElement("button"); add.type = "button"; add.className = "button button--primary cart-add-button";
        add.textContent = "Add physical book to cart"; add.dataset.cartItemType = "book"; add.dataset.cartItemId = edition.id; option.append(add);
      } else option.append(createTextElement("p", "Currently unavailable", "stock-status stock-status--unavailable"));
      options.append(option);
    }
    content.append(options);
  } else if (book.format === "digital") {
    const read = document.createElement("a"); read.className = "button button--primary";
    read.href = `/pages/read-book.html?id=${encodeURIComponent(book.id)}`; read.textContent = "Read PDF for free";
    const download = document.createElement("a"); download.className = "button button--secondary";
    download.href = `/api/v1/books/${encodeURIComponent(book.id)}/download`; download.textContent = "Download free PDF";
    content.append(read, download);
  } else if (book.inStock) {
    const add = document.createElement("button"); add.type = "button"; add.className = "button button--primary cart-add-button";
    add.textContent = book.format === "digital" ? "Add digital edition to cart" : "Add to cart"; add.dataset.cartItemType = "book"; add.dataset.cartItemId = book.id;
    content.append(add);
  }
  const save = document.createElement("button"); save.type = "button"; save.className = "button button--secondary wishlist-toggle";
  save.textContent = "Save"; save.dataset.wishlistItemType = "book"; save.dataset.wishlistItemId = book.id; content.append(save);
  section.append(figure, content);
  root.replaceChildren(section);
}

async function loadBookDetails() {
  const root = document.querySelector("#book-detail");
  if (!root) return;
  const bookId = new URLSearchParams(window.location.search).get("id");
  if (!bookId) {
    root.replaceChildren(createEmptyState("Book not found", "Return to the catalog and choose a book."));
    return;
  }
  root.replaceChildren(createLoadingState("Loading book details"));
  try {
    const result = await apiRequest(`/books/${encodeURIComponent(bookId)}`);
    let editions = [result.data.book];
    try {
      const editionResult = await apiRequest(`/books/${encodeURIComponent(bookId)}/editions`);
      editions = editionResult.data.editions;
    } catch {}
    renderBookDetails(result.data.book, editions);
    await loadBookReviews(bookId, result.data.book, editions);
    const related = document.querySelector("#related-books");
    try {
      const relatedResult = await apiRequest(`/books/${encodeURIComponent(bookId)}/related`);
      for (const book of relatedResult.data.books) related.append(createBookCard(book));
      if (!related.childElementCount) related.append(createEmptyState("No related books yet", "Explore the full collection for more reads."));
    } catch {
      related.append(createTextElement("p", "Related books are temporarily unavailable.", "status-message"));
    }
  } catch (error) {
    root.replaceChildren(createEmptyState(error instanceof ApiError && error.status === 404 ? "Book not found" : "We couldn’t load this book", error.message || "Check your connection and try again."));
  }
}

async function loadBookReviews(bookId, book, editions = [book]) {
  const list = document.querySelector("#review-list"); const summary = document.querySelector("#review-summary"); const form = document.querySelector("#review-form");
  if (!list) return;
  list.replaceChildren(createLoadingState("Loading reader reviews"));
  try {
    const result = await apiRequest(`/books/${encodeURIComponent(bookId)}/reviews?limit=20`);
    list.replaceChildren();
    const average = book.averageRating > 0 ? `★ ${book.averageRating.toFixed(1)} · ` : "";
    summary.replaceChildren(createTextElement("p", `${average}${book.reviewCount} ${book.reviewCount === 1 ? "reader review" : "reader reviews"}.`, "book-detail__rating"));
    if (!result.data.length) list.append(createEmptyState("No reviews yet", "Sign in to share the first reader review."));
    for (const review of result.data) {
      const card = document.createElement("article"); card.className = "review-card card";
      const heading = document.createElement("div"); heading.className = "order-card__header";
      heading.append(createTextElement("h3", review.reviewer?.displayName || "Reader"), createTextElement("span", `★ ${review.rating}/5`, "badge"));
      card.append(heading, createTextElement("p", new Date(review.createdAt).toLocaleDateString()));
      if (review.comment) card.append(createTextElement("p", review.comment));
      list.append(card);
    }
  } catch (error) {
    list.replaceChildren(createEmptyState("Reviews couldn’t load", error.message || "Request failed."));
  }
  form?.addEventListener("submit", async (event) => {
    event.preventDefault(); if (!form.reportValidity()) return;
    const button = form.querySelector("button[type='submit']"); button.disabled = true;
    try {
      await apiRequest(`/books/${encodeURIComponent(bookId)}/reviews`, { method: "POST", body: { rating: Number(form.elements.rating.value), comment: form.elements.comment.value.trim() } });
      form.reset();
      const refreshed = await apiRequest(`/books/${encodeURIComponent(bookId)}`);
      renderBookDetails(refreshed.data.book, editions);
      await loadBookReviews(bookId, refreshed.data.book, editions);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) { window.location.assign("/pages/login.html?returnTo=" + encodeURIComponent(window.location.pathname + window.location.search)); return; }
      const message = createTextElement("p", error.message || "Review could not be submitted.", "status-message status-message--error"); message.setAttribute("role", "alert"); form.prepend(message);
    } finally { button.disabled = false; }
  }, { once: true });
}

async function loadHomeFeatures() {
  const booksRoot = document.querySelector("#featured-books");
  const categoriesRoot = document.querySelector("#home-categories");
  if (!booksRoot && !categoriesRoot) return;
  if (booksRoot) booksRoot.replaceChildren(createLoadingState("Loading featured books"));
  const requests = await Promise.allSettled([
    booksRoot ? apiRequest("/books/featured?limit=4") : Promise.resolve(null),
    categoriesRoot ? apiRequest("/categories") : Promise.resolve(null),
  ]);
  const [featured, categories] = requests;
  if (booksRoot) {
    booksRoot.replaceChildren();
    if (featured.status === "fulfilled" && featured.value.data.length) {
      featured.value.data.forEach((book) => booksRoot.append(createBookCard(book)));
    } else if (featured.status === "fulfilled") {
      booksRoot.append(createEmptyState("Featured books are coming soon", "Browse the catalog to see all available new books."));
    } else {
      booksRoot.append(createEmptyState("Featured books couldn’t load", "The catalog service may be offline. Try again in a moment."));
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "button button--secondary catalog-retry";
      retry.textContent = "Try again";
      retry.addEventListener("click", loadHomeFeatures);
      booksRoot.append(retry);
    }
  }
  if (categoriesRoot && categories.status === "fulfilled") {
    categoriesRoot.replaceChildren();
    for (const category of categories.value.data.categories) {
      const link = document.createElement("a");
      link.className = "category-chip";
      link.href = "/pages/books.html?category=" + encodeURIComponent(category.slug);
      link.textContent = category.name;
      categoriesRoot.append(link);
    }
    if (!categoriesRoot.childElementCount) {
      categoriesRoot.append(createTextElement("p", "Book categories are coming soon.", "status-message"));
    }
  } else if (categoriesRoot) {
    const message = createTextElement("p", "Categories are temporarily unavailable.", "status-message status-message--error");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "button button--secondary";
    retry.textContent = "Reload categories";
    retry.addEventListener("click", loadHomeFeatures);
    categoriesRoot.replaceChildren(message, retry);
  }
}

if (document.querySelector("#book-detail")) loadBookDetails();
if (document.querySelector("#featured-books") || document.querySelector("#home-categories")) loadHomeFeatures();
