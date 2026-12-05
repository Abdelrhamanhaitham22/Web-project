import { apiRequest, ApiError } from "./api.js";
import { renderFooter, renderHeader } from "./components.js";
import { createTextElement } from "./utils.js";

renderHeader(document.querySelector("#site-header"));
renderFooter(document.querySelector("#site-footer"));
const status = document.querySelector("#reader-status");
const frame = document.querySelector("#book-reader");
const download = document.querySelector("#reader-download");
const bookId = new URLSearchParams(window.location.search).get("id");

try {
  if (!bookId) throw new ApiError("Choose a digital edition from the books catalog.", { status: 404 });
  const result = await apiRequest(`/books/${encodeURIComponent(bookId)}`);
  const book = result.data.book;
  if (book.format !== "digital") throw new ApiError("This book does not have a digital edition.", { status: 404 });
  document.title = `${book.title} — ReChapter`;
  document.querySelector("#reader-title").textContent = book.title;
  frame.title = `Reading ${book.title}`;
  frame.src = `/api/v1/books/${encodeURIComponent(bookId)}/read`;
  frame.hidden = false;
  download.href = `/api/v1/books/${encodeURIComponent(bookId)}/download`;
  download.hidden = false;
  status.replaceChildren();
} catch (error) {
  if (error instanceof ApiError && error.status === 401) {
    window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent(window.location.pathname + window.location.search));
  } else {
    const message = createTextElement("p", error.message || "This book could not be opened.", "status-message status-message--error");
    message.setAttribute("role", "alert");
    status.replaceChildren(message);
  }
}
