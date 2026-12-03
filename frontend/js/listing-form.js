import { apiRequest, ApiError } from "./api.js";
import { createEmptyState, renderFooter, renderHeader } from "./components.js";
import { createTextElement } from "./utils.js";

renderHeader(document.querySelector("#site-header"));
renderFooter(document.querySelector("#site-footer"));
const form = document.querySelector("#listing-form");
const notice = document.querySelector("#form-status");
const preview = document.querySelector("#condition-preview");
const imagePreview = document.querySelector("#image-preview");
const editId = new URLSearchParams(window.location.search).get("id");
const newlyUploaded = [];
let editListing = null;

function announce(text, error = false) {
  const item = createTextElement("p", text, "status-message" + (error ? " status-message--error" : ""));
  item.setAttribute("role", error ? "alert" : "status"); notice.replaceChildren(item);
}

function conditionPayload() {
  return {
    cover: Number(form.elements.cover.value), pages: Number(form.elements.pages.value),
    binding: Number(form.elements.binding.value), markings: Number(form.elements.markings.value),
    missingPages: form.elements.missingPages.checked, severeDamage: form.elements.severeDamage.checked,
  };
}

let conditionTimer;
async function updateConditionPreview() {
  const scoreInputs = ["cover", "pages", "binding", "markings"];
  if (scoreInputs.some((key) => !form.elements[key].value || !form.elements[key].validity.valid)) return;
  window.clearTimeout(conditionTimer);
  conditionTimer = window.setTimeout(async () => {
    try {
      const result = await apiRequest("/listings/calculate-condition", { method: "POST", body: { conditionDetails: conditionPayload() } });
      preview.textContent = `Estimated grade: ${result.data.label} (${result.data.score}/100). The server will recalculate this when you submit.`;
      preview.classList.toggle("condition-preview--blocked", !result.data.eligible);
    } catch (error) { preview.textContent = error.message || "Condition estimate is unavailable."; }
  }, 250);
}

for (const key of ["cover", "pages", "binding", "markings", "missingPages", "severeDamage"]) form.elements[key].addEventListener("input", updateConditionPreview);

async function loadCategories() {
  const result = await apiRequest("/categories");
  for (const category of result.data.categories) {
    const option = document.createElement("option"); option.value = category.id; option.textContent = category.name; form.elements.categoryId.append(option);
  }
}

async function loadExisting() {
  if (!editId) return;
  const result = await apiRequest("/listings/my-listings?limit=50");
  editListing = result.data.find((item) => item.id === editId);
  if (!editListing) throw new ApiError("This listing is not available in your seller account.", { status: 404, code: "LISTING_NOT_FOUND" });
  document.querySelector("#form-title").textContent = "Edit your listing";
  document.querySelector("#submit-listing").textContent = "Save and resubmit";
  for (const key of ["title", "author", "description", "isbn", "damageDescription"]) form.elements[key].value = editListing[key] || "";
  form.elements.categoryId.value = editListing.category.id;
  form.elements.price.value = (editListing.priceMinor / 100).toFixed(2);
  for (const key of ["cover", "pages", "binding", "markings"]) form.elements[key].value = editListing.conditionDetails[key];
  for (const key of ["missingPages", "severeDamage"]) form.elements[key].checked = editListing.conditionDetails[key];
  const existing = document.createElement("p"); existing.className = "status-message"; existing.textContent = `Current photos: ${editListing.images.length}. Choose 2–6 new photos to replace them, or leave photos unchanged.`; imagePreview.append(existing);
  updateConditionPreview();
}

form.elements.images.addEventListener("change", () => {
  imagePreview.querySelectorAll(".image-preview__item").forEach((item) => item.remove());
  const files = [...form.elements.images.files];
  for (const file of files) {
    const figure = document.createElement("figure"); figure.className = "image-preview__item";
    const image = document.createElement("img"); image.src = URL.createObjectURL(file); image.alt = file.name; image.addEventListener("load", () => URL.revokeObjectURL(image.src), { once: true });
    const caption = document.createElement("figcaption"); caption.textContent = file.name; figure.append(image, caption); imagePreview.append(figure);
  }
});

async function uploadPhotos(files) {
  if (files.length < 2 || files.length > 6) throw new Error("Choose between 2 and 6 photos.");
  for (const file of files) if (file.size > 5 * 1024 * 1024) throw new Error("Each photo must be 5 MB or smaller.");
  const data = new FormData();
  for (const file of files) data.append("images", file, file.name);
  const result = await apiRequest("/uploads/images", { method: "POST", body: data });
  newlyUploaded.push(...result.data.images);
  return result.data.images.map((image) => ({ assetId: image.assetId, alt: image.alt }));
}

async function cleanUnusedUploads() {
  await Promise.all(newlyUploaded.map((image) => apiRequest(`/uploads/images/${encodeURIComponent(image.assetId)}`, { method: "DELETE" }).catch(() => {})));
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const files = [...form.elements.images.files];
  const submit = document.querySelector("#submit-listing"); submit.disabled = true;
  try {
    const body = {
      title: form.elements.title.value.trim(), author: form.elements.author.value.trim(), description: form.elements.description.value.trim(),
      categoryId: form.elements.categoryId.value, priceMinor: Math.round(Number(form.elements.price.value) * 100),
      isbn: form.elements.isbn.value.trim(), damageDescription: form.elements.damageDescription.value.trim(), conditionDetails: conditionPayload(),
    };
    if (files.length) body.images = await uploadPhotos(files);
    else if (!editId) throw new Error("Add at least two photos to your listing.");
    if (editId) await apiRequest(`/listings/${encodeURIComponent(editId)}`, { method: "PATCH", body });
    else await apiRequest("/listings", { method: "POST", body });
    newlyUploaded.length = 0;
    announce("Your listing was submitted for review.");
    window.setTimeout(() => window.location.assign("/pages/seller-dashboard.html"), 700);
  } catch (error) {
    await cleanUnusedUploads();
    if (error instanceof ApiError && error.status === 401) { window.location.assign("/pages/login.html?returnTo=" + encodeURIComponent(window.location.pathname + window.location.search)); return; }
    announce(error.message || "The listing could not be saved.", true);
  } finally { submit.disabled = false; }
});

try {
  const session = await apiRequest("/auth/me");
  if (session.data.user.role !== "seller") {
    window.location.replace("/pages/profile.html");
    throw new ApiError("Activate seller capabilities in your profile before creating a listing.", { status: 403, code: "SELLER_REQUIRED" });
  }
  await loadCategories(); await loadExisting();
}
catch (error) {
  form.hidden = true;
  notice.replaceChildren(createEmptyState("Listing form unavailable", error.message || "Sign in with an active seller account to continue."));
  if (error instanceof ApiError && error.status === 401) window.location.replace("/pages/login.html?returnTo=" + encodeURIComponent(window.location.pathname + window.location.search));
}
