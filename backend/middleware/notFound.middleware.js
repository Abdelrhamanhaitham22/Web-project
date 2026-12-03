export function apiNotFound(_req, res) {
  res.status(404).json({
    success: false,
    message: "API endpoint not found.",
    code: "NOT_FOUND",
  });
}

export function pageNotFound(req, res) {
  const notFoundPage = req.app.locals.notFoundPage;
  if (notFoundPage) {
    return res.status(404).sendFile(notFoundPage);
  }

  return res.status(404).json({
    success: false,
    message: "Resource not found.",
    code: "NOT_FOUND",
  });
}
