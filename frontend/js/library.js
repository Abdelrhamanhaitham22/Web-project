import { apiRequest, ApiError } from "./api.js";
import { createBookImage, createEmptyState, createLoadingState, renderFooter, renderHeader } from "./components.js";
import { createTextElement } from "./utils.js";

renderHeader(document.querySelector("#site-header")); renderFooter(document.querySelector("#site-footer"));
const root = document.querySelector("#library-list"); const status = document.querySelector("#library-status");
function announce(message, error = false) {
  const node = createTextElement("p", message, "status-message" + (error ? " status-message--error" : ""));
  node.setAttribute("role", error ? "alert" : "status"); status.replaceChildren(node);
}
async function loadLibrary() {
  root.replaceChildren(createLoadingState("Loading your digital books"));
  try {
    const response = await apiRequest("/library"); root.replaceChildren();
    if (!response.data.items.length) root.append(createEmptyState("Your library is empty", "Paid digital book purchases will appear here."));
    for (const item of response.data.items) {
      const card = document.createElement("article"); card.className = "product-card card";
      card.append(createBookImage(item.image, item.title, "product-card__image"), createTextElement("h2", item.title), createTextElement("p", item.author));
      const actions = document.createElement("div"); actions.className = "button-row";
      const read = document.createElement("a"); read.className = "button button--primary"; read.href = `/pages/read-book.html?id=${encodeURIComponent(item.bookId)}`; read.textContent = "Read online";
      const download = document.createElement("a"); download.className = "button button--secondary"; download.href = `/api/v1/library/${encodeURIComponent(item.bookId)}/download`; download.textContent = "Download PDF";
      actions.append(read, download); card.append(actions); root.append(card);
    }
    announce(`${response.data.items.length} digital ${response.data.items.length === 1 ? "book" : "books"} in your library.`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent("/pages/library.html")); return; }
    root.replaceChildren(createEmptyState("Library couldn’t load", error.message || "Check your connection and try again.")); announce(error.message || "Unable to load your library.", true);
  }
}
loadLibrary();
