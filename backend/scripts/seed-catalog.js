import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { env } from "../config/env.js";
import { Book } from "../models/Book.js";
import { Category } from "../models/Category.js";

const categories = [
  { name: "Fiction", slug: "fiction", description: "Novels, short stories, and imagined worlds." },
  { name: "Personal Growth", slug: "personal-growth", description: "Books for learning, habits, and a more thoughtful life." },
  { name: "Business", slug: "business", description: "Ideas and practical guides for work and entrepreneurship." },
  { name: "Science & Technology", slug: "science-technology", description: "Discoveries, computing, and the world around us." },
];

const books = [
  { isbn: "9780000000001", title: "The Quiet Map", author: "Nadia Hassan", category: "fiction", description: "A young cartographer returns to her coastal hometown and finds that the maps she draws are changing the place itself.", language: "English", format: "physical", priceMinor: 18500, stock: 14, publisher: "Chapter House Press", featured: true },
  { isbn: "9780000000002", title: "Small Habits, Long Roads", author: "Mariam Saleh", category: "personal-growth", description: "A gentle, practical guide to building routines that make room for the life you want to live.", language: "English", format: "physical", priceMinor: 24000, stock: 9, publisher: "North Window Books", featured: true },
  { isbn: "9780000000003", title: "The Thoughtful Founder", author: "Omar Nabil", category: "business", description: "Clear tools for testing an idea, understanding customers, and building a business with care.", language: "English", format: "physical", priceMinor: 31500, stock: 7, publisher: "Field Notes Press", featured: true },
  { isbn: "9780000000004", title: "A Brief Atlas of Light", author: "Layla Farouk", category: "science-technology", description: "Stories from physics and astronomy that illuminate how light shapes our view of the universe.", language: "English", format: "physical", priceMinor: 27500, stock: 11, publisher: "Open Sky Editions", featured: true },
  { isbn: "9780000000005", title: "Letters from the Garden", author: "Salma Youssef", category: "fiction", description: "A box of old letters brings two generations of a family together across a changing city.", language: "English", format: "physical", priceMinor: 16500, stock: 0, publisher: "Chapter House Press", featured: false },
  { isbn: "9780000000006", title: "Working with Wonder", author: "Karim Adel", category: "business", description: "A collection of essays on creativity, collaboration, and making useful things with other people.", language: "English", format: "physical", priceMinor: 22000, stock: 5, publisher: "Field Notes Press", featured: false },
];

async function seedCatalog() {
  if (env.isProduction) throw new Error("Catalog seeding is disabled in production.");
  if (process.env.CATALOG_SEED_CONFIRM !== "YES") throw new Error("Set CATALOG_SEED_CONFIRM=YES to confirm a local development seed.");
  const isLocal = /^(mongodb:\/\/)(localhost|127\.0\.0\.1)([:/]|$)/i.test(env.mongodbUri);
  if (!isLocal && process.env.ALLOW_REMOTE_CATALOG_SEED !== "YES") {
    throw new Error("Remote database seeding requires ALLOW_REMOTE_CATALOG_SEED=YES in addition to the confirmation flag.");
  }

  await connectDatabase();
  const categoryIds = new Map();
  for (const category of categories) {
    const saved = await Category.findOneAndUpdate(
      { slug: category.slug }, { $setOnInsert: { ...category, isActive: true } }, { upsert: true, returnDocument: "after", runValidators: true },
    );
    if (!saved.isActive) throw new Error(`Seed category ${category.slug} exists but is inactive; reactivate it before seeding books.`);
    categoryIds.set(category.slug, saved._id);
  }
  for (const book of books) {
    const { category, ...fields } = book;
    await Book.findOneAndUpdate(
      { isbn: fields.isbn },
      { $setOnInsert: { ...fields, categoryId: categoryIds.get(category), isActive: true, averageRating: 0, reviewCount: 0, reservedStock: 0 } },
      { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true },
    );
  }
  console.info(`Seeded ${categories.length} categories and ${books.length} sample books.`);
}

seedCatalog()
  .catch((error) => {
    console.error("Catalog seed failed: " + error.message);
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
