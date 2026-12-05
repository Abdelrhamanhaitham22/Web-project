import { formatCurrency } from "./utils.js";

const navigation = [
  { label: "Home", href: "/" },
  { label: "New books", href: "/pages/books.html" },
  { label: "Marketplace", href: "/pages/marketplace.html" },
  { label: "Cart", href: "/pages/cart.html" },
  { label: "Wishlist", href: "/pages/wishlist.html" },
  { label: "Orders", href: "/pages/orders.html" },
  { label: "Digital library", href: "/pages/library.html" },
];

function createLink(label, href, className = "") {
  const link = document.createElement("a");
  link.href = href;
  link.textContent = label;
  if (className) link.className = className;
  return link;
}

function createText(tagName, text, className = "") {
  const element = document.createElement(tagName);
  element.textContent = text ?? "";
  if (className) element.className = className;
  return element;
}

export function createBookImage(image, title, className = "") {
  const source = typeof image === "string" ? image : image?.secureUrl;
  const element = document.createElement("img");
  element.alt = (typeof image === "object" && image?.alt) || title || "Book cover";
  element.loading = "lazy";
  element.decoding = "async";
  if (className) element.className = className;

  if (source) {
    try {
      const url = new URL(source, window.location.origin);
      if (url.protocol === "https:" || url.origin === window.location.origin) {
        element.src = url.href;
      }
    } catch {
      // Leave the image without a source when the API value is invalid.
    }
  }

  if (!element.hasAttribute("src")) {
    const placeholder = document.createElement("div");
    placeholder.className = `${className} book-cover-placeholder`.trim();
    placeholder.setAttribute("role", "img");
    placeholder.setAttribute("aria-label", element.alt);
    placeholder.textContent = "ReChapter";
    return placeholder;
  }

  return element;
}

export function renderHeader(container) {
  const wrapper = document.createElement("div");
  wrapper.className = "page-shell site-header__inner";

  const brand = createLink("", "/", "brand");
  const mark = document.createElement("img");
  mark.src = "/assets/rechapter-icon.png";
  mark.alt = "";
  mark.className = "brand__icon";
  mark.setAttribute("aria-hidden", "true");
  brand.append(mark, document.createTextNode("ReChapter"));

  const nav = document.createElement("nav");
  nav.className = "site-nav";
  nav.setAttribute("aria-label", "Main navigation");

  for (const item of navigation) {
    const link = createLink(item.label, item.href);
    if (window.location.pathname === item.href) {
      link.setAttribute("aria-current", "page");
    }
    nav.append(link);
  }

  nav.append(createLink("Sign in", "/pages/login.html", "site-nav__account"));
  wrapper.append(brand, nav);
  container.className = "site-header";
  container.replaceChildren(wrapper);
}

export function renderFooter(container) {
  const wrapper = document.createElement("div");
  wrapper.className = "page-shell site-footer__inner";
  wrapper.append(
    createText("p", "Every book deserves another chapter."),
    createText("p", "© " + new Date().getFullYear() + " ReChapter"),
  );
  container.className = "site-footer";
  container.replaceChildren(wrapper);
}

export function createBookCard(book) {
  const card = document.createElement("article");
  card.className = "book-card card";

  const link = createLink("", "/pages/book-details.html?id=" + encodeURIComponent(book.id));
  link.className = "book-card__cover-link";
  link.append(createBookImage(book.image, book.title, "book-card__image"));

  const content = document.createElement("div");
  content.className = "book-card__content";
  content.append(
    createText("p", book.category?.name || book.categoryName || "Book", "eyebrow"),
    createText("h3", book.title, "book-card__title"),
    createText("p", book.author, "book-card__author"),
  );

  const details = document.createElement("div");
  details.className = "book-card__details";
  details.append(
    createText("span", book.format || "Format not specified", "badge"),
    createText("span", Number.isFinite(book.averageRating) ? "★ " + book.averageRating.toFixed(1) : "Not yet rated", "book-card__rating"),
  );

  const priceText = Number.isInteger(book.priceMinor)
    ? formatCurrency(book.priceMinor, book.currency || "EGP")
    : "Price unavailable";
  content.append(details, createText("p", priceText, "book-card__price"));
  link.append(content);
  const add = document.createElement("button");
  add.type = "button"; add.className = "button button--primary cart-add-button";
  if (book.format === "digital") { add.textContent = "Digital checkout coming soon"; add.disabled = true; }
  else if (!book.inStock) { add.textContent = "Currently unavailable"; add.disabled = true; }
  else { add.textContent = "Add to cart"; add.dataset.cartItemType = "book"; add.dataset.cartItemId = book.id; }
  const wishlist = document.createElement("button"); wishlist.type = "button"; wishlist.className = "button button--secondary wishlist-toggle"; wishlist.textContent = "Save";
  wishlist.dataset.wishlistItemType = "book"; wishlist.dataset.wishlistItemId = book.id;
  card.append(link, add, wishlist);
  return card;
}

export function createListingCard(listing) {
  const card = document.createElement("article");
  card.className = "listing-card card";

  const link = createLink("", "/pages/listing-details.html?id=" + encodeURIComponent(listing.id));
  link.className = "book-card__cover-link";
  link.append(createBookImage(listing.images?.[0], listing.title, "book-card__image"));

  const content = document.createElement("div");
  content.className = "book-card__content";
  content.append(
    createText("p", listing.conditionLabel || listing.conditionGrade || "Condition pending", "eyebrow"),
    createText("h3", listing.title, "book-card__title"),
    createText("p", listing.author, "book-card__author"),
    createText("p", "Seller: " + (listing.seller?.displayName || "Book community"), "listing-card__seller"),
  );

  const priceText = Number.isInteger(listing.priceMinor)
    ? formatCurrency(listing.priceMinor, listing.currency || "EGP")
    : "Price unavailable";
  content.append(createText("p", priceText, "book-card__price"));
  link.append(content);
  const add = document.createElement("button");
  add.type = "button"; add.className = "button button--primary cart-add-button"; add.textContent = "Add to cart";
  add.dataset.cartItemType = "listing"; add.dataset.cartItemId = listing.id;
  const wishlist = document.createElement("button"); wishlist.type = "button"; wishlist.className = "button button--secondary wishlist-toggle"; wishlist.textContent = "Save";
  wishlist.dataset.wishlistItemType = "listing"; wishlist.dataset.wishlistItemId = listing.id;
  card.append(link, add, wishlist);
  return card;
}

export function createLoadingState(label = "Loading") {
  const region = document.createElement("div");
  region.className = "loading-state";
  region.setAttribute("role", "status");
  region.setAttribute("aria-live", "polite");
  region.append(createText("span", label, "visually-hidden"));
  const bar = document.createElement("span");
  bar.className = "skeleton";
  bar.setAttribute("aria-hidden", "true");
  region.append(bar);
  return region;
}

export function createEmptyState(title, message) {
  const region = document.createElement("section");
  region.className = "empty-state card";
  region.append(createText("h2", title), createText("p", message));
  return region;
}

export function showNotification(container, message, kind = "info") {
  const notice = createText("p", message, "notification notification--" + kind);
  notice.setAttribute("role", kind === "error" ? "alert" : "status");
  notice.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
  container.append(notice);
  return notice;
}

export function confirmAction({ title, message, confirmLabel = "Confirm" }) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "confirmation-dialog card";
    dialog.setAttribute("aria-labelledby", "confirmation-title");

    const heading = createText("h2", title);
    heading.id = "confirmation-title";
    const description = createText("p", message);
    const actions = document.createElement("div");
    actions.className = "button-row button-row--end";

    const cancel = document.createElement("button");
    cancel.className = "button button--secondary";
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => dialog.close("cancel"));

    const confirm = document.createElement("button");
    confirm.className = "button button--primary";
    confirm.type = "button";
    confirm.textContent = confirmLabel;
    confirm.addEventListener("click", () => dialog.close("confirm"));

    actions.append(cancel, confirm);
    dialog.append(heading, description, actions);
    document.body.append(dialog);
    dialog.addEventListener("close", () => {
      resolve(dialog.returnValue === "confirm");
      dialog.remove();
    }, { once: true });
    dialog.showModal();
    cancel.focus();
  });
}

