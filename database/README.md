# Railway database backup

`bookstore.archive.gz` is the MongoDB archive provided for the Railway bookstore database. It is kept out of Git because it contains production user and order data. Share or store it only in an approved private location.

## Archive verification

- File size: 7,830 bytes
- SHA-256: `5BA799E43F2666D8EB31789AEFD9EBB0F828C4B2D8DF90225C62715A05BE5ED0`
- Database namespace in the archive: `test`
- Source MongoDB version recorded by the archive: `8.0.38`
- Collections: 12; documents: 91

The archive was restored successfully into a temporary local MongoDB instance for verification. That temporary database was removed afterward. The installed local MongoDB server is version 9.0.8, and the restore tool warned that restoring across the 8.0.38 to 9.0.8 version gap is unsupported. Use MongoDB 8.0.x for a local restore.

## Restore into a local development database

Start a local MongoDB 8.0.x server, then run from the repository root. The command imports into a separate database so it leaves your current local database untouched:

```powershell
mongorestore --uri="mongodb://127.0.0.1:27017" --gzip --archive="database/bookstore.archive.gz" --nsFrom="test.*" --nsTo="rechapter_production_snapshot.*"
```

To run the app against this restored snapshot, set `MONGODB_URI=mongodb://127.0.0.1:27017/rechapter_production_snapshot` in `backend/.env`. The app still connects through `MONGODB_URI`; an archive file is a backup and cannot be used as a live database connection. Do not point this restore command at Railway; restore only into local or disposable development databases.
