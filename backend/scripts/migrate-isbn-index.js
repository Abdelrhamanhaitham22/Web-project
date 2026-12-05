import mongoose from "mongoose";
import { env } from "../config/env.js";
import { Book } from "../models/Book.js";

mongoose.set("autoIndex", false);

try {
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 });
  const indexes = await Book.collection.indexes();
  const uniqueIsbnIndex = indexes.find((index) => index.key?.isbn === 1 && index.unique === true);
  if (uniqueIsbnIndex) {
    await Book.collection.dropIndex(uniqueIsbnIndex.name);
    console.info(`Dropped unique ISBN index ${uniqueIsbnIndex.name}.`);
  }
  const existingIsbnIndex = (await Book.collection.indexes()).find((index) => index.key?.isbn === 1);
  if (!existingIsbnIndex) {
    await Book.collection.createIndex({ isbn: 1 }, { name: "isbn_lookup", sparse: true });
    console.info("Created non-unique ISBN lookup index.");
  } else if (existingIsbnIndex.unique) {
    throw new Error("Unique ISBN index still exists; verify the migration and database permissions.");
  }
} finally {
  await mongoose.disconnect();
}
